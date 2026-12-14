import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { closeSync, constants, fstatSync } from 'node:fs'
import { type FileHandle, open } from 'node:fs/promises'
import { connect, createServer, type Socket } from 'node:net'
import { dirname, join } from 'node:path'
import { parseAttemptFrame } from '../attempt-contract.js'
import { privateCliStderrDiagnostic } from '../cli-presentation.js'
import { canonicalJson, decodeJson1, type JsonValue } from '../json.js'
import { parseRunExport } from '../run-arguments.js'
import {
  acquirePrivateAttemptRunCheckpointExport,
  readPrivateAttemptRunCheckpoint,
  releasePrivateAttemptExport,
} from './activation-admission-store.js'
import { copyPrivateAttemptExport } from './attempt-export-copier.js'
import {
  capturePrivateLinuxTransferredOutput,
  capturePrivateRetainedOutput,
  requirePrivateCapturedOutput,
} from './captured-output.js'
import {
  PRIVATE_INSPECTION_COMPLETION_MS,
  PrivateDeliveryAuthorityRetirement,
  PrivateDeliveryCompletion,
  PrivateDeliveryInspectionError,
  privateBoundInspection,
} from './delivery-inspection.js'
import { closePrivateExecutionOutput } from './execution-output.js'
import {
  type PrivateDeliveryConnection,
  type PrivateDeliveryInspectionOptions,
  type PrivateDeliveryInspectionPreview,
  type PrivateDeliveryReceipt,
  PrivateFileDeliveryOwner,
} from './file-delivery.js'
import { privateOpenFileRoot } from './file-input.js'
import { PRIVATE_PREVIEW_LIMITS, privateValidImagePreview } from './image-preview-policy.js'
import { sendPrivateMacosDescriptors } from './macos-descriptor-handoff.js'
import { createPrivateMacosFileCommand, requirePrivateMacosFilePeer } from './macos-file-command.js'
import { PrivateAttemptError } from './prepared-attempt-store.js'
import {
  PrivateCheckpointRejected,
  parseRunCheckpointIdentity,
  type RunCheckpointIdentity,
} from './private-run-checkpoint.js'
import {
  PRIVATE_PRESENTATION_DEADLINE_ENV,
  privateConstrainPresentationDeadline,
  privatePresentationDeadline,
  privatePresentationNow,
} from './root-run-timeout-policy.js'
import { readPrivateSavedCalls, retainPrivateSavedCalls } from './saved-call-evidence.js'

const MARKER = 'JIG_PRIVATE_FILE_OWNER'
const RECOVERY = 'JIG_PRIVATE_FILE_RECOVERY'
export interface PrivateFileRecovery {
  readonly project: string
  readonly device: string
  readonly inode: string
  readonly epoch: number
  readonly runId: string
}
export function privateFileRecovery(): PrivateFileRecovery | undefined {
  const text = process.env[RECOVERY]
  if (text === undefined) return undefined
  const value = JSON.parse(text) as PrivateFileRecovery
  if (
    !value.project?.startsWith('/') ||
    !/^sha256:[a-f0-9]{64}$/.test(value.runId) ||
    !/^\d+$/.test(value.device) ||
    !/^\d+$/.test(value.inode) ||
    !Number.isSafeInteger(value.epoch) ||
    value.epoch < 1
  )
    throw new Error('invalid recovery identity')
  return value
}
const MAX_BYTES = 16 * 1024 * 1024
export const PRIVATE_FILE_COMMAND_STOP_GRACE_MS = 250
export const PRIVATE_FILE_COMMAND_SETTLEMENT_MS = 60_000
export function privateFileCompletionAllowance(lifetimeMs: number | null): number {
  return lifetimeMs === null ? PRIVATE_INSPECTION_COMPLETION_MS : PRIVATE_FILE_COMMAND_SETTLEMENT_MS
}
export function privateFileCompletionBudget(
  environment: Readonly<NodeJS.ProcessEnv>,
  lifetimeMs: number | null,
): PrivateDeliveryCompletion {
  return new PrivateDeliveryCompletion(
    privatePresentationDeadline(environment),
    privateFileCompletionAllowance(lifetimeMs),
  )
}
type Marker =
  | { readonly platform: 'linux'; readonly socket: string; readonly token: string }
  | {
      readonly platform: 'darwin'
      readonly socket: string
      readonly token: string
      readonly peer: { readonly pid: number; readonly version: number }
    }
function marker(): Marker | undefined {
  const text = process.env[MARKER]
  if (text === undefined) return undefined
  if (text.length > 1024) throw new Error('invalid file-command owner')
  const value = JSON.parse(text) as Marker
  if (
    value === null ||
    typeof value !== 'object' ||
    !/^[a-f0-9]{64}$/.test(value.token) ||
    value.platform !== process.platform
  )
    throw new Error('invalid file-command owner')
  if (value.platform === 'linux') {
    if (
      Object.keys(value).sort().join() !== 'platform,socket,token' ||
      !/^jig-file-owner-[a-f0-9]{32}$/.test(value.socket)
    )
      throw new Error('invalid file-command owner')
  } else if (
    value.platform !== 'darwin' ||
    Object.keys(value).sort().join() !== 'peer,platform,socket,token' ||
    !/^\/private\/tmp\/jig-file-owner-[a-zA-Z0-9]+\/control$/.test(value.socket) ||
    value.peer === null ||
    typeof value.peer !== 'object' ||
    Object.keys(value.peer).sort().join() !== 'pid,version' ||
    !Number.isSafeInteger(value.peer.pid) ||
    value.peer.pid < 1 ||
    !Number.isSafeInteger(value.peer.version) ||
    value.peer.version < 1
  )
    throw new Error('invalid file-command owner')
  return value
}
const address = (marker: Marker) =>
  marker.platform === 'linux' ? `\0${marker.socket}` : marker.socket
export function privateNeedsFileOwner(
  arguments_: readonly string[],
  reviewBeforeRun = false,
): boolean {
  const exportsRetained =
    arguments_.length === 3 &&
    arguments_[0] === 'attempt' &&
    arguments_[1] === 'export' &&
    arguments_[2] === '--json'
  return (
    (exportsRetained ||
      parseRunExport(arguments_) !== undefined ||
      (arguments_[0] === 'run' && (reviewBeforeRun || arguments_.includes('--out')))) &&
    marker() === undefined
  )
}

/** Stay outside the delegated execution scope and own only delivery resources. */
export async function privateOwnFileCommand(
  command: readonly string[],
  arguments_: readonly string[],
  signal: AbortSignal | undefined,
  lifetimeMs: number | null,
  onStaged?: () => Promise<void>,
): Promise<{ exitCode: number | null; signal: NodeJS.Signals | null }> {
  if (!['linux', 'darwin'].includes(process.platform))
    throw new Error('no native file-command host')
  const native = process.platform === 'darwin' ? await createPrivateMacosFileCommand() : undefined
  const token = randomBytes(32).toString('hex')
  const selected: Marker =
    native === undefined
      ? { platform: 'linux', socket: `jig-file-owner-${randomBytes(16).toString('hex')}`, token }
      : {
          platform: 'darwin',
          socket: native.socket,
          token,
          peer: { pid: native.peer.pid, version: native.peer.version },
        }
  let childPid: number | undefined
  const cancellation = new AbortController()
  const coordinatorLost = new AbortController()
  const owner = new PrivateFileDeliveryOwner(cancellation.signal, onStaged)
  let publication: Promise<void> | undefined
  let task: Promise<void> | undefined, connection: Socket | undefined
  let cleanupFailed = false
  let prepared = false
  let recoveryFailed = false
  let checkpoints:
    | {
        identity: RunCheckpointIdentity
        latest?: import('./private-run-checkpoint.js').RetainedRunCheckpoint | undefined
      }
    | undefined
  let recovery: PrivateFileRecovery | undefined
  let projectFd: number | undefined
  let serverClose: Promise<void> | undefined
  let serverSettlement: Promise<void> | undefined
  let acknowledgedRetirement = false
  let presentationDeadline = privatePresentationDeadline(process.env)
  // Ordinary bounded commands retain their existing crash-recovery settlement
  // allowance. Authenticated retirement always tightens it to twenty seconds.
  const completionBudget = privateFileCompletionBudget(process.env, lifetimeMs)
  const completionDeadline = (requestedDeadline?: number) =>
    completionBudget.start(requestedDeadline)
  const stopAdmissions = () => {
    if (serverClose) return
    let failure: unknown
    try {
      native?.beforeServerClose()
    } catch (error) {
      failure = error
    }
    // Closing the listener is immediate. Its callback waits for this request's
    // spent socket, so authority retirement must not await it before the ACK.
    serverClose = new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    void serverClose.catch(() => {
      cleanupFailed = true
    })
    if (failure) throw failure
  }
  const retirement = new PrivateDeliveryAuthorityRetirement(async () => {
    completionDeadline()
    const failures: unknown[] = []
    try {
      if (publication) await completionBudget.join(publication)
    } catch (error) {
      // An uncertain original publication never authorizes fallback or a late
      // ACK. Independent endpoint release still runs within the same allowance.
      cancellation.abort()
      coordinatorLost.abort()
      failures.push(error)
    }
    const heldProject = projectFd
    checkpoints = undefined
    projectFd = undefined
    recovery = undefined
    try {
      if (heldProject !== undefined) closeSync(heldProject)
    } catch (error) {
      failures.push(error)
    }
    try {
      stopAdmissions()
    } catch (error) {
      failures.push(error)
    }
    const closed = await Promise.allSettled(
      [owner.close(), native?.close({ deadline: completionDeadline() })].map((operation) =>
        completionBudget.join(operation ?? Promise.resolve()),
      ),
    )
    failures.push(
      ...closed.filter((result) => result.status === 'rejected').map((result) => result.reason),
    )
    if (failures.length) throw new AggregateError(failures, 'file authority retirement failed')
  })
  const server = createServer((socket) => {
    if (retirement.retiring || connection !== undefined) {
      socket.destroy()
      return
    }
    let peer: { readonly pid: number; readonly version: number } | undefined
    try {
      if (native !== undefined) {
        if (childPid === undefined) throw new Error('native file coordinator is unavailable')
        peer = requirePrivateMacosFilePeer(socket, { pid: childPid })
      }
    } catch {
      socket.destroy()
      return
    }
    connection = socket
    const lost = () => {
      if (acknowledgedRetirement) return
      coordinatorLost.abort()
      cancellation.abort()
    }
    socket.once('close', lost)
    socket.on('error', lost)
    task = (async () => {
      for await (const value of messages(socket)) {
        const request = value as Record<string, JsonValue>
        if (request.token !== selected.token) throw new Error('file owner authentication failed')
        try {
          if (retirement.retiring && request.type !== 'retire')
            throw new Error('file authority retired')
          if (request.type === 'retire') {
            retirement.fence()
            completionDeadline(privatePresentationNow() + PRIVATE_INSPECTION_COMPLETION_MS)
            if (!Number.isSafeInteger(request.deadline))
              throw new Error('invalid retirement deadline')
            const deadline = completionDeadline(Number(request.deadline))
            const options = { deadline, signal: coordinatorLost.signal }
            // Observe this task while the retirement bound is live; rejoining
            // its success after indefinite inspection must not invent expiry.
            void completionBudget.join(task!).catch(() => {
              cleanupFailed = true
            })
            await retirement.retire(options)
            const completion = socketCompletion(socket)
            await privateBoundInspection(
              sendAcknowledgment(socket, { ok: true, retired: true }),
              options,
            )
            acknowledgedRetirement = true
            // Authority is spent. Only bounded channel completion remains.
            socket.end()
            socket.resume()
            await privateBoundInspection(completion, options)
            serverSettlement ??= privateBoundInspection(serverClose!, options)
            await serverSettlement
            break
          } else if (request.type === 'export-attempt') {
            if (publication !== undefined || prepared || checkpoints !== undefined)
              throw new Error('delivery already requested')
            const input =
              request.input as unknown as import('./attempt-export-copier.js').PrivateAttemptExportRequest
            if (
              !input ||
              typeof input.projectRoot !== 'string' ||
              (typeof input.ticket !== 'string' && typeof input.runId !== 'string') ||
              typeof input.destination !== 'string' ||
              (input.source !== undefined &&
                input.source !== 'final' &&
                input.source !== 'checkpoint') ||
              (input.artifactResult !== undefined && typeof input.artifactResult !== 'string')
            )
              throw new Error('invalid retained export')
            if (request.cancelled === true) cancellation.abort()
            // Do not bind retained export to the original Run's recovery owner.
            // This process acquires, copies, records the outcome and retires pins.
            publication = copyPrivateAttemptExport(input, owner, cancellation.signal).then(
              (result) => send(socket, { ok: true, result } as unknown as JsonValue),
              (error) =>
                send(socket, {
                  ok: false,
                  ...(error instanceof PrivateAttemptError ? { exportCode: error.code } : {}),
                }),
            )
          } else if (request.type === 'prepare') {
            if (typeof request.destination !== 'string')
              throw new Error('invalid delivery preparation')
            if (native !== undefined) {
              if (Object.hasOwn(request, 'pid') || Object.hasOwn(request, 'roots'))
                throw new Error('native input authority must be transferred')
              await native.roots(
                peer!,
                request.rootCount as number,
                coordinatorLost.signal,
                (roots) => owner.prepare(request.destination as string, roots),
              )
            } else {
              if (!Array.isArray(request.roots)) throw new Error('invalid input roots')
              await withLinuxDirectories(request.pid, request.roots, 8, (roots) =>
                owner.prepare(
                  request.destination as string,
                  roots.map((root) => root.fd),
                ),
              )
            }
            prepared = true
            send(socket, { ok: true })
          } else if (request.type === 'bind-checkpoint') {
            cancellation.signal.throwIfAborted()
            if (
              checkpoints !== undefined ||
              typeof request.project !== 'string' ||
              !Number.isSafeInteger(request.epoch) ||
              Number(request.epoch) < 1
            )
              throw new Error('invalid checkpoint binding')
            const identity = parseRunCheckpointIdentity(request.identity)
            projectFd = privateOpenFileRoot(request.project)
            const info = fstatSync(projectFd, { bigint: true })
            recovery = {
              project: request.project,
              device: String(info.dev),
              inode: String(info.ino),
              epoch: Number(request.epoch),
              runId: identity.runId,
            }
            checkpoints = { identity }
            send(socket, { ok: true })
          } else if (request.type === 'checkpoint') {
            cancellation.signal.throwIfAborted()
            if (checkpoints === undefined || publication !== undefined)
              throw new Error('checkpoint owner unavailable')
            if (recovery === undefined) throw new Error('checkpoint binding unavailable')
            const latest = await readPrivateAttemptRunCheckpoint({
              projectRoot: recovery.project,
              runId: checkpoints.identity.runId,
            })
            if (!latest) throw new Error('protected checkpoint unavailable')
            const input =
              request.input as unknown as import('./private-run-checkpoint.js').RunCheckpointInput
            if (input.sequence !== latest.sequence) throw new Error('checkpoint mirror differs')
            checkpoints.latest = latest
            const receipt = { sequence: latest.sequence, digest: latest.digest }
            send(socket, { ok: true, receipt: receipt as unknown as JsonValue })
          } else if (request.type === 'publish') {
            if (publication !== undefined) throw new Error('delivery already requested')
            if (request.inspection === true) owner.enableInspection()
            if (request.cancelled === true) cancellation.abort()
            if (checkpoints && recovery) {
              try {
                checkpoints.latest = await readPrivateAttemptRunCheckpoint({
                  projectRoot: recovery.project,
                  runId: checkpoints.identity.runId,
                })
              } catch {
                checkpoints.latest = undefined
              }
            }
            const record = checkpointRecord(request.record!, checkpoints)
            // Only the trusted coordinator publishes, after settling its Run.
            // Cancellation may retain that record, not unfinished output files.
            const interruptedRecord =
              request.cancelled === true &&
              request.output === null &&
              record !== null &&
              typeof record === 'object' &&
              !Array.isArray(record) &&
              !Object.hasOwn(record, 'cleanup')
            const publish = async (
              output: import('./file-delivery.js').PrivateDeliveryOutput | undefined,
            ) => {
              let retained: Awaited<ReturnType<typeof acquirePrivateAttemptRunCheckpointExport>>
              if (output === undefined && checkpoints?.latest !== undefined && recovery) {
                try {
                  retained = await acquirePrivateAttemptRunCheckpointExport({
                    projectRoot: recovery.project,
                    runId: recovery.runId,
                  })
                } catch {}
              }
              let capture: ReturnType<typeof capturePrivateRetainedOutput> | undefined
              try {
                capture =
                  retained === undefined ? undefined : capturePrivateRetainedOutput(retained)
                return await owner.publish(
                  record,
                  output,
                  retained?.record,
                  checkpoints !== undefined || interruptedRecord,
                  coordinatorLost.signal,
                  undefined,
                  capture,
                  readPrivateSavedCalls(
                    request.callEvidence,
                    (record as Record<string, JsonValue> | null)?.runId,
                  ),
                )
              } finally {
                if (capture)
                  await closePrivateExecutionOutput({
                    kind: 'snapshot',
                    ready: Promise.resolve(capture),
                  })
                if (retained && recovery)
                  await releasePrivateAttemptExport({
                    projectRoot: recovery.project,
                    pinId: retained.pinId,
                  })
              }
            }
            let delivered: Promise<PrivateDeliveryReceipt>
            if (native !== undefined) {
              if (Object.hasOwn(request, 'pid') || Object.hasOwn(request, 'outputFd'))
                throw new Error('native output authority must be transferred')
              delivered =
                request.output === null
                  ? publish(undefined)
                  : native.output(peer!, request.output, cancellation.signal, (capture) =>
                      publish({ kind: 'snapshot', capture }),
                    )
            } else if (
              request.output !== null &&
              typeof request.output === 'object' &&
              !Array.isArray(request.output)
            ) {
              delivered = withLinuxSnapshot(
                request.pid,
                request.output as Record<string, JsonValue>,
                (capture) => publish({ kind: 'snapshot', capture }),
              )
            } else {
              delivered = withLinuxDirectories(
                request.pid,
                request.output === null ? [] : [request.output],
                1,
                (outputs) =>
                  publish(
                    outputs[0] === undefined
                      ? undefined
                      : { kind: 'linux-directory', fd: outputs[0].fd },
                  ),
              )
            }
            publication = delivered
              .then((receipt) => {
                // Inspection owns immutable bytes only. The original absolute
                // command timer remains effective through presentation and exit.
                send(socket, {
                  ok: true,
                  receipt,
                  ...(owner.callEvidenceRetained ? { callEvidenceRetained: true } : {}),
                  ...(checkpoints === undefined ? {} : { checkpoint: checkpoints.latest ?? null }),
                } as unknown as JsonValue)
              })
              .catch(() => {
                cancellation.abort()
                socket.destroy()
              })
          } else if (request.type === 'preview') {
            if (
              typeof request.path !== 'string' ||
              !Number.isSafeInteger(request.deadline) ||
              !publication
            )
              throw new Error('preview unavailable')
            await publication
            const preview = await owner.inspectionPreview(request.path, Number(request.deadline))
            send(socket, {
              ok: true,
              preview,
            } as unknown as JsonValue)
          } else if (request.type === 'read') {
            if (
              typeof request.path !== 'string' ||
              !Number.isSafeInteger(request.offset) ||
              !Number.isSafeInteger(request.deadline) ||
              !publication ||
              privatePresentationNow() >= Number(request.deadline)
            )
              throw new Error('inspection read unavailable')
            await publication
            if (privatePresentationNow() >= Number(request.deadline))
              throw new Error('inspection read expired')
            const value = owner.inspectionRead(request.path, Number(request.offset), 65536)
            if (!value) throw new Error('inspection read unavailable')
            send(socket, {
              ok: true,
              bytes: value.bytes,
              chunk: Buffer.from(value.chunk).toString('base64'),
            })
          } else if (request.type === 'cancel') {
            cancellation.abort()
          } else throw new Error('invalid file owner request')
        } catch {
          if (request.type === 'retire') {
            cleanupFailed = true
            socket.destroy()
            break
          }
          send(socket, { ok: false })
          if (
            request.type !== 'checkpoint' &&
            request.type !== 'preview' &&
            request.type !== 'read'
          )
            cancellation.abort()
        }
      }
    })().catch(() => {
      cancellation.abort()
      socket.destroy()
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(address(selected), resolve)
  })
    .then(() => native?.controlReady())
    .catch(async (error) => {
      const deadline = completionDeadline()
      await Promise.allSettled([
        completionBudget.join(new Promise<void>((resolve) => server.close(() => resolve()))),
        completionBudget.join(native?.close({ deadline }) ?? Promise.resolve()),
      ])
      throw error
    })
  // Interactive inspection has no default command cap. An explicit outer
  // constraint remains inherited, and cancellation still owns bounded teardown.
  presentationDeadline =
    lifetimeMs === null
      ? privatePresentationDeadline(process.env)
      : privateConstrainPresentationDeadline(process.env, lifetimeMs)
  const child = spawn(command[0]!, [...command.slice(1), ...arguments_], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      [MARKER]: JSON.stringify(selected),
      ...(presentationDeadline === undefined
        ? {}
        : { [PRIVATE_PRESENTATION_DEADLINE_ENV]: String(presentationDeadline) }),
    },
    stdio: 'inherit',
  })
  childPid = child.pid
  let escalation: ReturnType<typeof setTimeout> | undefined
  let escalationDeadline = Infinity
  const completion = new Promise<{ exitCode: number | null; signal: NodeJS.Signals | null }>(
    (resolve, reject) => {
      child.once('error', reject)
      child.once('close', (exitCode, signal) => resolve({ exitCode, signal }))
    },
  )
  const stop = (graceMs: number) => {
    cancellation.abort()
    if (child.exitCode !== null || child.signalCode !== null) return
    const deadline = performance.now() + graceMs
    if (deadline >= escalationDeadline) return
    escalationDeadline = deadline
    if (escalation === undefined) child.kill('SIGTERM')
    clearTimeout(escalation)
    // This is our exact trusted child, not the payload tree. Payload fencing
    // remains the independent cgroup owner's responsibility after its loss.
    escalation = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }, graceMs)
  }
  // Do not race cooperative Run cancellation, fencing and publication with
  // the much shorter last-resort grace for an expired command. The absolute
  // command deadline can still shorten this wait; payload deadlines never move.
  const interrupt = () => stop(PRIVATE_FILE_COMMAND_SETTLEMENT_MS)
  signal?.addEventListener('abort', interrupt, { once: true })
  if (signal?.aborted) interrupt()
  const timer =
    lifetimeMs === null
      ? undefined
      : setTimeout(() => stop(PRIVATE_FILE_COMMAND_STOP_GRACE_MS), lifetimeMs)
  let exit: { exitCode: number | null; signal: NodeJS.Signals | null }
  try {
    exit = await completion
    completionDeadline()
    cancellation.abort()
    coordinatorLost.abort()
    connection?.destroy()
    try {
      if (task) await completionBudget.join(task)
    } catch {
      cleanupFailed = true
      retirement.fence()
    }
    if (
      !retirement.retiring &&
      recovery !== undefined &&
      checkpoints !== undefined &&
      publication === undefined
    ) {
      const recoveryDeadline = completionDeadline()
      const recoveryCancellation = new AbortController()
      const recoveryTimer = setTimeout(
        () => recoveryCancellation.abort(),
        Math.max(0, recoveryDeadline - privatePresentationNow()),
      )
      try {
        if (privatePresentationNow() >= recoveryDeadline)
          throw new PrivateDeliveryInspectionError('DEADLINE_EXCEEDED')
        const recovered = await recoverCommand(
          command,
          arguments_,
          recovery,
          Math.min(presentationDeadline ?? Infinity, recoveryDeadline),
          recoveryDeadline,
        )
        let retained: Awaited<ReturnType<typeof acquirePrivateAttemptRunCheckpointExport>>
        try {
          retained = await acquirePrivateAttemptRunCheckpointExport({
            projectRoot: recovery.project,
            runId: recovery.runId,
          })
        } catch {}
        try {
          checkpoints.latest = await readPrivateAttemptRunCheckpoint({
            projectRoot: recovery.project,
            runId: recovery.runId,
          })
        } catch {
          checkpoints.latest = undefined
        }
        let capture: ReturnType<typeof capturePrivateRetainedOutput> | undefined
        const record = checkpointRecord(
          { ...recovered, ...checkpoints.identity } as JsonValue,
          checkpoints,
        )
        let receipt: PrivateDeliveryReceipt
        try {
          capture = retained === undefined ? undefined : capturePrivateRetainedOutput(retained)
          receipt = await completionBudget.join(
            owner.publish(
              record,
              undefined,
              retained?.record,
              true,
              recoveryCancellation.signal,
              undefined,
              capture,
            ),
          )
        } finally {
          if (capture)
            await closePrivateExecutionOutput({ kind: 'snapshot', ready: Promise.resolve(capture) })
          if (retained)
            await releasePrivateAttemptExport({
              projectRoot: recovery.project,
              pinId: retained.pinId,
            })
        }
        process.stdout.write(
          `${Buffer.from(canonicalJson({ ...(record as Record<string, JsonValue>), delivery: receipt } as unknown as JsonValue)).toString()}\n`,
        )
        if (receipt.status !== 'written') {
          process.stderr.write(
            privateCliStderrDiagnostic(
              'JIG_DELIVERY_FAILED',
              `Retained-result publication failed (${receipt.code}). Inspect the output destination before starting new work; repeating the command starts a new Run. See https://jig.md/build/results.`,
            ),
          )
          recoveryFailed = true
        }
      } catch {
        process.stderr.write(
          privateCliStderrDiagnostic(
            'JIG_CHECKPOINT_UNAVAILABLE',
            'Cleanup or retained-result delivery could not be confirmed. Inspect the destination and settle existing work before starting another command. See https://jig.md/build/results.',
          ),
        )
        recoveryFailed = true
      } finally {
        clearTimeout(recoveryTimer)
      }
    }
  } finally {
    clearTimeout(timer)
    clearTimeout(escalation)
    signal?.removeEventListener('abort', interrupt)
    connection?.destroy()
    const cleanupDeadline = completionDeadline()
    try {
      if (task) await completionBudget.join(task)
    } catch {
      cleanupFailed = true
      retirement.fence()
    }
    try {
      await retirement.retire({ deadline: cleanupDeadline })
    } catch {
      cleanupFailed = true
    }
    try {
      stopAdmissions()
      serverSettlement ??= privateBoundInspection(serverClose!, { deadline: cleanupDeadline })
      await serverSettlement
    } catch {
      cleanupFailed = true
    }
  }
  if (cleanupFailed) {
    process.stderr.write(
      privateCliStderrDiagnostic(
        'JIG_DELIVERY_CLEANUP_FAILED',
        'Unfinished delivery storage could not be removed. Preserve any published result and inspect destination permissions before starting new work. See https://jig.md/build/results.',
      ),
    )
    return { exitCode: 2, signal: null }
  }
  if (recoveryFailed) return { exitCode: 2, signal: null }
  return exit
}

/** Only the actual coordinator connects, after rootless delegation has settled. */
export async function privateConnectFileOwner(): Promise<
  (PrivateDeliveryConnection & { close(): void; readonly signal: AbortSignal }) | undefined
> {
  const selected = marker()
  if (selected === undefined) return undefined
  delete process.env[MARKER]
  const socket = connect(address(selected))
  const connectionTimer = setTimeout(
    () => socket.destroy(new Error('file owner connection timed out')),
    5000,
  )
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve)
      socket.once('error', reject)
    })
  } finally {
    clearTimeout(connectionTimer)
  }
  if (selected.platform === 'darwin') {
    try {
      requirePrivateMacosFilePeer(socket, selected.peer)
    } catch (error) {
      socket.destroy()
      throw error
    }
  }
  return privateFileDeliveryConnection(socket, selected)
}

/** Private transport seam; native callers authenticate the peer before entry. */
export function privateFileDeliveryConnection(
  socket: Socket,
  selected: Marker,
): PrivateDeliveryConnection & { close(): void; readonly signal: AbortSignal } {
  const cancellation = new AbortController()
  let intentionallyRetired = false
  let retiring = false
  let retirement: Promise<void> | undefined
  const lost = () => {
    if (!intentionallyRetired) cancellation.abort()
  }
  socket.on('error', lost)
  socket.once('close', lost)
  const iterator = messages(socket)[Symbol.asyncIterator]()
  let destination: string | undefined
  let checkpoint: import('./private-run-checkpoint.js').RetainedRunCheckpoint | null | undefined
  let inspection = false
  let callEvidenceRetained = false
  let pending: Promise<Record<string, JsonValue>> | undefined
  const request = (
    fields: Record<string, JsonValue>,
    allowRetire = false,
    callEvidence?: JsonValue,
  ): Promise<Record<string, JsonValue>> => {
    if ((retiring && !allowRetire) || pending)
      return Promise.reject(new Error('file delivery boundary unavailable'))
    const operation = (async () => {
      const message = {
        ...fields,
        token: selected.token,
        ...(selected.platform === 'linux' ? { pid: process.pid } : {}),
      }
      send(
        socket,
        callEvidence === undefined ? message : retainPrivateSavedCalls(message, callEvidence),
      )
      const next = await iterator.next()
      if (
        !next.done &&
        (next.value as Record<string, JsonValue>).ok === false &&
        fields.type === 'checkpoint'
      )
        throw new PrivateCheckpointRejected('checkpoint replacement was rejected')
      if (
        !next.done &&
        fields.type === 'export-attempt' &&
        (next.value as Record<string, JsonValue>).ok === false
      ) {
        const code = (next.value as Record<string, JsonValue>).exportCode
        throw new PrivateAttemptError(
          code === 'RESOURCE_EXHAUSTED' ? code : 'UNAVAILABLE',
          'Retained export was not confirmed. Reconcile the same destination before requesting another delivery.',
        )
      }
      if (next.done || (next.value as Record<string, JsonValue>).ok !== true)
        throw new Error('file delivery boundary rejected the request')
      return next.value as Record<string, JsonValue>
    })()
    pending = operation
    void operation.then(
      () => {
        if (pending === operation) pending = undefined
      },
      () => {
        if (pending === operation) pending = undefined
      },
    )
    return operation
  }
  const inspectionPreview = async (
    path: string,
    options?: PrivateDeliveryInspectionOptions,
  ): Promise<PrivateDeliveryInspectionPreview> => {
    if (!inspection) return { state: 'unavailable', bytes: 0, clipped: false }
    const deadline = Math.min(
      options?.previewDeadline ?? Infinity,
      options?.deadline ?? privatePresentationNow() + PRIVATE_PREVIEW_LIMITS.renderMs,
    )
    if (!Number.isSafeInteger(deadline)) throw new Error('Invalid preview deadline')
    const operation = request({ type: 'preview', path, deadline })
    const reply = options ? await privateBoundInspection(operation, options) : await operation
    const preview = reply.preview as Record<string, JsonValue> | null
    if (
      !preview ||
      !['text', 'empty', 'image', 'non-text', 'unavailable'].includes(String(preview.state)) ||
      !Number.isSafeInteger(preview.bytes) ||
      Number(preview.bytes) < 0 ||
      Number(preview.bytes) > 16 * 1024 * 1024 ||
      typeof preview.clipped !== 'boolean' ||
      (preview.state === 'image'
        ? !privateValidImagePreview(preview.image)
        : preview.image !== undefined) ||
      (preview.state === 'text' || preview.state === 'empty') !==
        (typeof preview.text === 'string') ||
      (typeof preview.text === 'string' &&
        Buffer.byteLength(preview.text) > PRIVATE_PREVIEW_LIMITS.textBytes) ||
      (preview.state === 'empty' && (preview.bytes !== 0 || preview.text !== '' || preview.clipped))
    )
      throw new Error('Invalid preview response')
    return {
      state: preview.state as PrivateDeliveryInspectionPreview['state'],
      ...(typeof preview.text === 'string' ? { text: preview.text } : {}),
      ...(preview.state === 'image'
        ? {
            image: preview.image as unknown as NonNullable<
              PrivateDeliveryInspectionPreview['image']
            >,
          }
        : {}),
      bytes: Number(preview.bytes),
      clipped: preview.clipped,
    }
  }
  return {
    enableInspection() {
      inspection = true
    },
    async preview(path) {
      if (!inspection) return undefined
      const preview = await inspectionPreview(path)
      return preview.text === undefined
        ? undefined
        : { text: preview.text, bytes: preview.bytes, clipped: preview.clipped }
    },
    inspectionPreview,
    async read(path, options) {
      if (!inspection) return undefined
      const deadline =
        options?.deadline ?? privatePresentationNow() + PRIVATE_INSPECTION_COMPLETION_MS
      const chunks: Uint8Array[] = []
      let offset = 0,
        total: number | undefined
      do {
        if (
          !Number.isSafeInteger(deadline) ||
          privatePresentationNow() >= deadline ||
          options?.signal?.aborted
        )
          throw new Error('inspection read expired')
        const operation = request({ type: 'read', path, offset, deadline })
        const reply = options ? await privateBoundInspection(operation, options) : await operation
        if (
          !Number.isSafeInteger(reply.bytes) ||
          Number(reply.bytes) < 0 ||
          Number(reply.bytes) > 16 * 1024 * 1024 ||
          typeof reply.chunk !== 'string' ||
          reply.chunk.length > 4 * Math.ceil(65536 / 3)
        )
          throw new Error('Invalid inspection bytes')
        if (total !== undefined && total !== reply.bytes) throw new Error('Changed inspection size')
        total = Number(reply.bytes)
        const chunk = Buffer.from(reply.chunk, 'base64')
        if (
          chunk.toString('base64') !== reply.chunk ||
          chunk.length !== Math.min(65536, total - offset)
        )
          throw new Error('Invalid inspection slice')
        chunks.push(chunk)
        offset += chunk.length
      } while (offset < total!)
      return new Uint8Array(Buffer.concat(chunks, total))
    },
    retire(options) {
      if (retirement) return retirement
      retiring = true
      retirement = (async () => {
        try {
          if (pending)
            await privateBoundInspection(
              pending.catch(() => undefined),
              options,
            )
          const reply = await privateBoundInspection(
            request({ type: 'retire', deadline: options.deadline }, true),
            options,
          )
          if (reply.retired !== true) throw new PrivateDeliveryInspectionError('RETIREMENT_FAILED')
          // Only receipt of the valid timely ACK disarms command interruption.
          intentionallyRetired = true
          const completion = socketCompletion(socket)
          socket.end()
          socket.resume()
          await privateBoundInspection(completion, options)
        } catch (error) {
          socket.destroy()
          throw error
        }
      })()
      return retirement
    },
    get callEvidenceRetained() {
      return callEvidenceRetained
    },
    get checkpoint() {
      return checkpoint
    },
    signal: cancellation.signal,
    close() {
      socket.end()
    },
    async prepare(path, roots) {
      if (selected.platform === 'linux')
        await request({ type: 'prepare', destination: path, roots: [...roots] })
      else {
        if (!Array.isArray(roots) || roots.length > 8) throw new TypeError('invalid input roots')
        const pending = request({ type: 'prepare', destination: path, rootCount: roots.length })
        const transfer = roots.length
          ? sendPrivateMacosDescriptors(
              join(dirname(selected.socket), 'fd-roots'),
              selected.peer,
              roots,
              5000,
              cancellation.signal,
            )
          : Promise.resolve()
        await Promise.all([pending, transfer]).catch((error) => {
          socket.destroy()
          throw error
        })
      }
      destination = path
    },
    async exportAttempt(input, signal) {
      const cancel = () => send(socket, { type: 'cancel', token: selected.token })
      signal?.addEventListener('abort', cancel, { once: true })
      try {
        const reply = await request({
          type: 'export-attempt',
          input: input as unknown as JsonValue,
          cancelled: signal?.aborted ?? false,
        })
        parseAttemptFrame('export', {
          protocolVersion: 1,
          operation: 'export',
          event: 'result',
          value: reply.result,
        })
        return reply.result as unknown as import('../attempt-contract.js').AttemptResults['export']
      } finally {
        signal?.removeEventListener('abort', cancel)
      }
    },
    async bindCheckpoint(identity, project, epoch) {
      await request({
        type: 'bind-checkpoint',
        identity: identity as unknown as JsonValue,
        project,
        epoch,
      })
    },
    async saveCheckpoint(input) {
      return (await request({ type: 'checkpoint', input: input as unknown as JsonValue }))
        .receipt as unknown as import('./private-run-checkpoint.js').RunCheckpointReceipt
    },
    async publish(record, output, signal, callEvidence) {
      let transferred: ReturnType<typeof requirePrivateCapturedOutput> | undefined
      if (output !== undefined) {
        if (selected.platform === 'darwin' && output.kind !== 'snapshot')
          throw new Error('invalid native output lifetime')
        if (output.kind === 'snapshot') {
          try {
            transferred = requirePrivateCapturedOutput(await output.ready)
          } catch {
            return { status: 'failed', destination: destination!, code: 'INVALID_FILES' }
          }
        }
      }
      const cancel = () => send(socket, { type: 'cancel', token: selected.token })
      signal?.addEventListener('abort', cancel, { once: true })
      try {
        const manifest =
          transferred === undefined
            ? undefined
            : ({
                bytes: transferred.bytes,
                digest: transferred.digest,
                files: transferred.files,
                directories: transferred.directories,
              } as unknown as JsonValue)
        const pending = request(
          {
            type: 'publish',
            record,
            output:
              output === undefined
                ? null
                : selected.platform === 'linux'
                  ? output.kind === 'linux-directory'
                    ? output.directory.fd
                    : { fd: transferred!.fd, manifest: manifest! }
                  : manifest!,
            cancelled: signal?.aborted ?? false,
            inspection,
          },
          false,
          callEvidence,
        )
        const transfer =
          selected.platform === 'darwin' && transferred !== undefined
            ? sendPrivateMacosDescriptors(
                join(dirname(selected.socket), 'fd-output'),
                selected.peer,
                [transferred.fd],
                5000,
                cancellation.signal,
              )
            : Promise.resolve()
        const [reply] = await Promise.all([pending, transfer]).catch((error) => {
          socket.destroy()
          throw error
        })
        callEvidenceRetained = reply.callEvidenceRetained === true
        if (Object.hasOwn(reply, 'checkpoint'))
          checkpoint = reply.checkpoint as unknown as typeof checkpoint
        return reply.receipt as unknown as PrivateDeliveryReceipt
      } finally {
        signal?.removeEventListener('abort', cancel)
      }
    },
  }
}

function checkpointRecord(
  record: JsonValue,
  checkpoints?: {
    identity: RunCheckpointIdentity
    latest?: import('./private-run-checkpoint.js').RetainedRunCheckpoint | undefined
  },
): JsonValue {
  if (checkpoints === undefined) return record
  const value = record as Record<string, JsonValue>
  if (value.runId !== checkpoints.identity.runId) throw new Error('checkpoint Run mismatch')
  const latest = checkpoints.latest
  return { ...value, checkpoint: latest === undefined ? null : (latest as unknown as JsonValue) }
}

async function recoverCommand(
  command: readonly string[],
  args: readonly string[],
  recovery: PrivateFileRecovery,
  inheritedPresentationDeadline: number | undefined,
  completionDeadline: number,
): Promise<Record<string, JsonValue>> {
  const presentationDeadline = privateConstrainPresentationDeadline(
    {
      ...process.env,
      ...(inheritedPresentationDeadline === undefined
        ? {}
        : { [PRIVATE_PRESENTATION_DEADLINE_ENV]: String(inheritedPresentationDeadline) }),
    },
    30_000,
  )
  const child = spawn(command[0]!, [...command.slice(1), ...args], {
    cwd: recovery.project,
    env: {
      ...process.env,
      [MARKER]: undefined,
      [RECOVERY]: JSON.stringify(recovery),
      [PRIVATE_PRESENTATION_DEADLINE_ENV]: String(presentationDeadline),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const chunks: Buffer[] = []
  let size = 0,
    overflow = false
  child.stdout.on('data', (chunk: Buffer) => {
    size += chunk.length
    if (size <= MAX_BYTES) chunks.push(chunk)
    else {
      overflow = true
      child.kill('SIGKILL')
    }
  })
  child.stderr.resume()
  const timer = setTimeout(
    () => child.kill('SIGKILL'),
    Math.max(0, Math.min(30_000, completionDeadline - privatePresentationNow())),
  )
  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })
    if (code !== 0 || overflow) throw new Error('recovery did not confirm cleanup')
    const record = decodeJson1(Buffer.concat(chunks)) as Record<string, JsonValue>
    if (
      record === null ||
      typeof record !== 'object' ||
      Array.isArray(record) ||
      !['failed', 'lost', 'succeeded'].includes(String(record.status))
    )
      throw new Error('invalid recovery result')
    return record
  } finally {
    clearTimeout(timer)
  }
}

function send(socket: Socket, value: JsonValue): void {
  const bytes = canonicalJson(value)
  socket.write(Buffer.concat([bytes, Buffer.from('\n')]))
}
function sendAcknowledgment(socket: Socket, value: JsonValue): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.write(Buffer.concat([canonicalJson(value), Buffer.from('\n')]), (error) =>
      error ? reject(error) : resolve(),
    )
  })
}
function socketCompletion(socket: Socket): Promise<void> {
  if (socket.closed) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      socket.removeListener('close', closed)
      socket.removeListener('error', failed)
      error ? reject(error) : resolve()
    }
    const closed = () => finish()
    const failed = (error: Error) => finish(error)
    socket.once('close', closed)
    socket.once('error', failed)
  })
}
async function* messages(socket: Socket): AsyncGenerator<JsonValue> {
  let chunks: Buffer[] = [],
    size = 0
  for await (const raw of socket) {
    const chunk = Buffer.from(raw)
    let start = 0
    for (let index = 0; index < chunk.length; index++) {
      if (chunk[index] !== 10) continue
      const part = chunk.subarray(start, index)
      if (size + part.length > MAX_BYTES) throw new Error('oversized file-owner message')
      chunks.push(part)
      yield decodeJson1(Buffer.concat(chunks, size + part.length))
      chunks = []
      size = 0
      start = index + 1
    }
    if (start < chunk.length) {
      const remaining = chunk.subarray(start)
      size += remaining.length
      if (size > MAX_BYTES) throw new Error('oversized file-owner message')
      chunks.push(remaining)
    }
  }
  if (size !== 0) throw new Error('truncated file-owner message')
}

/** Linux transport imports remote descriptors before handing local capabilities to delivery. */
async function withLinuxDirectories<T>(
  pid: unknown,
  descriptors: readonly unknown[],
  maximum: number,
  work: (directories: readonly FileHandle[]) => Promise<T>,
): Promise<T> {
  if (
    process.platform !== 'linux' ||
    !Number.isSafeInteger(pid) ||
    Number(pid) < 1 ||
    descriptors.length > maximum ||
    descriptors.some((fd) => !Number.isSafeInteger(fd) || Number(fd) < 0)
  )
    throw new TypeError('invalid Linux file transfer')
  const directories: FileHandle[] = []
  const errors: unknown[] = []
  let result: T | undefined
  try {
    for (const fd of descriptors) {
      const directory = await open(`/proc/${pid}/fd/${fd}`, 0x10000)
      directories.push(directory)
      if (!(await directory.stat()).isDirectory())
        throw new TypeError('file transfer requires directories')
    }
    result = await work(directories)
  } catch (error) {
    errors.push(error)
  } finally {
    const results = await Promise.allSettled(directories.map((directory) => directory.close()))
    errors.push(
      ...results.filter((result) => result.status === 'rejected').map((result) => result.reason),
    )
  }
  if (errors.length === 1) throw errors[0]
  if (errors.length) throw new AggregateError(errors, 'file transfer failed')
  return result as T
}

/** Only the token-authenticated command protocol supplies this live PID/FD pair.
 * Import read-only and retain both holders until publication settles. */
async function withLinuxSnapshot<T>(
  pid: unknown,
  value: Record<string, JsonValue>,
  work: (capture: import('./captured-output.js').PrivateCapturedOutput) => Promise<T>,
): Promise<T> {
  if (
    process.platform !== 'linux' ||
    !Number.isSafeInteger(pid) ||
    Number(pid) < 1 ||
    Object.keys(value).sort().join() !== 'fd,manifest' ||
    !Number.isSafeInteger(value.fd) ||
    Number(value.fd) < 0
  )
    throw new TypeError('invalid Linux snapshot transfer')
  const source = await open(
    `/proc/${pid}/fd/${value.fd}`,
    constants.O_RDONLY | constants.O_NONBLOCK,
  )
  let capture: ReturnType<typeof capturePrivateLinuxTransferredOutput> | undefined
  let result: T | undefined
  const errors: unknown[] = []
  try {
    capture = capturePrivateLinuxTransferredOutput(source.fd, value.manifest)
    result = await work(capture)
  } catch (error) {
    errors.push(error)
  } finally {
    try {
      capture?.close()
    } catch (error) {
      errors.push(error)
    }
    try {
      await source.close()
    } catch (error) {
      errors.push(error)
    }
  }
  if (errors.length === 1) throw errors[0]
  if (errors.length) throw new AggregateError(errors, 'snapshot transfer failed')
  return result as T
}
