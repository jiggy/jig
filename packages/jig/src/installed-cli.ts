import { realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  main,
  type PrivateCliCommandHost,
  privateCliCommandLifetimeMs,
  privateCliInteractiveRun,
  privateCliPrepareArguments,
  privateCliRequiresHost,
  privateCliSavedResultInspection,
  privateCliVerification,
  publicTerminal,
} from './cli.js'
import { executePrivateCliAttempt } from './cli-attempt-execution.js'
import { generateProjectTypes } from './cli-call-types.js'
import { privateExploreHandoff, privateInstalledExploreLaunch } from './cli-explore-launch.js'
import { privateCliStderrDiagnostic } from './cli-presentation.js'
import { PrivateCliOutput } from './internal/cli-output.js'
import {
  privateConnectFileOwner,
  privateFileRecovery,
  privateNeedsFileOwner,
  privateOwnFileCommand,
} from './internal/file-command.js'
import type { FlowInspectionOptions } from './internal/flow-inspection-scope.js'
import {
  PrivateInstallationVerificationConfigurationError,
  withPrivateInstallationVerification,
} from './internal/installation-verification.js'
import {
  inspectPrivateInstalledRunApproval,
  openPrivateInstalledBunHost,
  openPrivateInstalledDeclarationEvaluator,
  privateInstalledEnvironmentCheck,
} from './internal/installed-bun-host.js'
import { PrivateRootlessLinuxAcquisitionError } from './internal/linux-rootless-acquisition.js'
import {
  acquireOrReexecutePrivateRootlessLinux,
  privateRootlessLinuxDiagnosticOwnedByParent,
} from './internal/linux-rootless-delegation.js'
import {
  privateProfileActivate,
  privateProfileFailureSink,
  privateProfileFinish,
  privateProfileOperatorEnvironment,
  privateProfileSpan,
} from './internal/private-profile.js'
import {
  openPrivateProjectSession,
  recoverPrivateCheckpointRun,
} from './internal/project-session-controller.js'
import { privatePresentationDeadline } from './internal/root-run-timeout-policy.js'
import { type SlotSpecialization, specializeWorkingSlot } from './internal/specialize-slot.js'
import { inspectWorkingFlow, inspectWorkingFlowReport } from './internal/working-flow-inspection.js'
import { canonicalJson } from './json.js'
import { parseRunExport } from './run-arguments.js'

interface InstalledCliOutcome {
  readonly exitCode: number | null
  readonly signal: NodeJS.Signals | null
}

const BUN_POLICY = Object.freeze(['--no-env-file', '--no-install', '--config=/dev/null'] as const)
let installedCliPath: string
let releaseRoot: string
let executablePath: string
try {
  installedCliPath = await realpath(fileURLToPath(import.meta.url))
  releaseRoot = dirname(dirname(installedCliPath))
  executablePath = await realpath(process.execPath)
  const runningExecutablePath =
    process.platform === 'linux' ? await realpath('/proc/self/exe') : executablePath
  if (
    process.argv[0] !== executablePath ||
    process.argv[1] !== installedCliPath ||
    runningExecutablePath !== executablePath ||
    process.execArgv.length !== BUN_POLICY.length ||
    process.execArgv.some((value, index) => value !== BUN_POLICY[index])
  ) {
    throw new Error('the installed Jig command has an invalid startup posture')
  }
} catch {
  process.stderr.write(
    privateCliStderrDiagnostic(
      'JIG_COMMAND_UNAVAILABLE',
      'Jig could not validate its installed launcher. Invoke the installed jig command directly. If that fails, restore the complete installation; see https://jig.md/start/#install.',
    ),
  )
  process.exit(2)
}

/** The one installed alpha entrypoint. It is bundled into `libexec`. */
async function runPrivateInstalledCli(
  arguments_: readonly string[] = process.argv.slice(2),
  signal?: AbortSignal,
): Promise<InstalledCliOutcome> {
  const preparedMarker = process.env.JIG_PRIVATE_RUN_PREPARED
  const selectedAdmission = process.env.JIG_PRIVATE_RUN_ADMISSION
  if (
    (preparedMarker !== undefined && preparedMarker !== '1') ||
    (selectedAdmission !== undefined && !/^sha256:[a-f0-9]{64}$/.test(selectedAdmission))
  ) {
    process.stderr.write(
      privateCliStderrDiagnostic(
        'JIG_COMMAND_UNAVAILABLE',
        'The retained Run selection is invalid. No Flow was started. Start a fresh jig run command.',
      ),
    )
    return exit(2)
  }
  const preparation = {
    runArgumentsPrepared: preparedMarker === '1',
    ...(selectedAdmission === undefined ? {} : { expectedAdmissionDigest: selectedAdmission }),
    ...(signal === undefined ? {} : { signal }),
  }
  const reviewBeforeRun = privateCliInteractiveRun(arguments_, preparation)
  if (!reviewBeforeRun) {
    const prepared = await privateCliPrepareArguments(arguments_, preparation)
    if ('exitCode' in prepared) return exit(prepared.exitCode)
    arguments_ = prepared.arguments
    if (arguments_[0] === 'run') process.env.JIG_PRIVATE_RUN_PREPARED = '1'
    if (selectedAdmission === undefined && prepared.admissionDigest !== undefined)
      process.env.JIG_PRIVATE_RUN_ADMISSION = prepared.admissionDigest
  }
  if (privateCliSavedResultInspection(arguments_)) return runWithEnvironment(arguments_, {}, signal)
  let verification: string | undefined
  try {
    verification = privateCliVerification(arguments_)
  } catch {
    // Let the ordinary command parser explain invalid syntax before host work.
    return runWithEnvironment(arguments_, privateProfileOperatorEnvironment(process.env), signal)
  }
  const operatorEnvironment = privateProfileOperatorEnvironment({
    ...process.env,
    ...(verification === undefined ? {} : { JIG_VERIFICATION: verification }),
  })
  const run = () => runWithEnvironment(arguments_, operatorEnvironment, signal)
  if (
    !privateCliRequiresHost(arguments_) &&
    (arguments_[0] !== 'inspect' || arguments_.includes('--help') || arguments_.includes('-h'))
  )
    return run()
  try {
    return await withPrivateInstallationVerification(operatorEnvironment, run, {
      readOnly: ['check', 'inspect', 'specialize-slot', 'types'].includes(arguments_[0] ?? ''),
    })
  } catch (error) {
    if (!(error instanceof PrivateInstallationVerificationConfigurationError)) throw error
    process.stderr.write(
      privateCliStderrDiagnostic(
        'JIG_VERIFICATION_INVALID',
        `${
          arguments_[0] === 'check' || arguments_[0] === 'types'
            ? 'Set JIG_VERIFICATION to cached (default), strict, or fast.'
            : 'Choose --verification cached (default), strict, or fast, or set JIG_VERIFICATION to one of those values.'
        } Fast reuses installation identities without checking file freshness.\nNo Flow was started.\nNext step: https://jig.md/reference/configuration#startup-verification`,
      ),
    )
    return exit(2)
  }
}

async function runWithEnvironment(
  arguments_: readonly string[],
  operatorEnvironment: Readonly<Record<string, string | undefined>>,
  signal?: AbortSignal,
): Promise<InstalledCliOutcome> {
  if (privateCliSavedResultInspection(arguments_)) {
    const outputStop = new AbortController()
    const stdout = new PrivateCliOutput(process.stdout, outputStop)
    const stderr = new PrivateCliOutput(process.stderr, outputStop)
    try {
      const code = await main(arguments_, {
        presentationDeadline: privatePresentationDeadline(process.env),
        ...(signal === undefined ? {} : { signal }),
        writeOutput: (text) => {
          void stdout.write(text).catch(() => undefined)
        },
        writeRecord: async (text) => {
          await stderr.flush()
          await stdout.write(text)
        },
        writeError: (text) => {
          void stderr.write(text).catch(() => undefined)
        },
        writeStderr: (text) => stderr.write(text),
      })
      await Promise.all([stdout.flush(), stderr.flush()])
      return exit(signal?.aborted ? 2 : outputStop.signal.aborted ? 1 : code)
    } catch {
      return exit(signal?.aborted ? 2 : 1)
    }
  }
  if (!privateCliRequiresHost(arguments_)) {
    if (arguments_[0] === 'attempt') {
      const localExport = parseRunExport(arguments_) !== undefined
      if (privateNeedsFileOwner(arguments_)) {
        try {
          return await privateOwnFileCommand(
            [executablePath, ...BUN_POLICY, installedCliPath],
            arguments_,
            signal,
            privateCliCommandLifetimeMs(arguments_),
          )
        } catch (error) {
          if (!localExport) throw error
          return runExportConnectionFailure()
        }
      }
      const profileResult = arguments_[1] === 'result'
      let delivery: Awaited<ReturnType<typeof privateConnectFileOwner>>
      try {
        delivery = await privateConnectFileOwner()
      } catch (error) {
        if (!localExport) throw error
        return runExportConnectionFailure()
      }
      const outputStop = new AbortController()
      const stdout = new PrivateCliOutput(process.stdout, outputStop)
      const stderr = new PrivateCliOutput(process.stderr, outputStop)
      if (profileResult) privateProfileActivate()
      try {
        const code = await main(arguments_, {
          executeAttempt: executePrivateCliAttempt,
          ...(delivery === undefined
            ? {}
            : {
                host: {
                  delivery,
                  acquire: async () => {
                    throw new Error('observational commands cannot acquire an execution host')
                  },
                },
              }),
          standardContractDirectory: join(releaseRoot, 'libexec/contracts'),
          signal: AbortSignal.any([outputStop.signal, ...(signal === undefined ? [] : [signal])]),
          writeRecord: async (text) => {
            await stderr.flush()
            await stdout.write(text)
          },
          writeOutput: (text) => {
            void stdout.write(text).catch(() => undefined)
          },
          writeError: (text) => {
            void stderr.write(text).catch(() => undefined)
          },
          writeStderr: (text) => stderr.write(text),
        })
        await Promise.all([stdout.flush(), stderr.flush()])
        return exit(signal?.aborted ? 2 : outputStop.signal.aborted ? 1 : code)
      } finally {
        try {
          await Promise.all([stdout.flush(), stderr.flush()])
        } finally {
          try {
            delivery?.close()
          } finally {
            if (profileResult) privateProfileFinish()
          }
        }
      }
    }
    return exit(
      await main(arguments_, {
        standardContractDirectory: join(releaseRoot, 'libexec/contracts'),
        ...(signal === undefined ? {} : { signal }),
        ...(arguments_[0] !== 'explore'
          ? {}
          : {
              exploreLaunch: privateInstalledExploreLaunch({ releaseRoot }),
              presentationDeadline: privatePresentationDeadline(process.env),
            }),
        ...(arguments_[0] !== 'inspect'
          ? {}
          : {
              inspectEnvironment: privateInstalledEnvironmentCheck(
                { releaseRoot, executablePath, installedCliPath },
                operatorEnvironment,
                process.cwd(),
              ),
            }),
      }),
    )
  }

  try {
    const declarationOnly = arguments_[0] === 'check' || arguments_[0] === 'types'
    const recovery = declarationOnly ? undefined : privateFileRecovery()
    const reviewBeforeRun = privateCliInteractiveRun(arguments_, {
      runArgumentsPrepared: process.env.JIG_PRIVATE_RUN_PREPARED === '1',
      ...(process.env.JIG_PRIVATE_RUN_ADMISSION === undefined
        ? {}
        : { expectedAdmissionDigest: process.env.JIG_PRIVATE_RUN_ADMISSION }),
    })
    const commandLifetimeMs = privateCliCommandLifetimeMs(
      arguments_,
      process.stdin.isTTY === true &&
        process.stderr.isTTY === true &&
        typeof process.stdin.setRawMode === 'function' &&
        process.env.TERM !== 'dumb',
      process.stderr.isTTY === true,
      process.stdout.isTTY === true,
      reviewBeforeRun,
    )
    if (recovery === undefined && privateNeedsFileOwner(arguments_, reviewBeforeRun)) {
      return await privateOwnFileCommand(
        [executablePath, ...BUN_POLICY, installedCliPath],
        arguments_,
        signal,
        commandLifetimeMs,
      )
    }
    if (process.platform === 'linux') {
      const delegation = await acquireOrReexecutePrivateRootlessLinux({
        commandLifetimeMs,
        commandArguments: arguments_,
        ...(signal === undefined ? {} : { signal }),
      })
      if (delegation.kind === 'private-rootless-linux-reexecuted/1') return delegation
    }

    if (!declarationOnly) privateProfileActivate()

    const delivery = declarationOnly ? undefined : await privateConnectFileOwner()
    try {
      const location = Object.freeze({
        releaseRoot: await realpath(releaseRoot),
        executablePath,
        installedCliPath,
      })

      if (recovery !== undefined) {
        delete process.env.JIG_PRIVATE_FILE_RECOVERY
        const installedHost = await privateProfileSpan('installed-host-opening', () =>
          openPrivateInstalledBunHost(location, operatorEnvironment, recovery.project),
        )
        const terminal = await recoverPrivateCheckpointRun(recovery, installedHost)
        process.stdout.write(`${Buffer.from(canonicalJson(publicTerminal(terminal))).toString()}\n`)
        return exit(0)
      }
      const host: PrivateCliCommandHost = Object.freeze({
        inspectRunApproval: (project: string, signal?: AbortSignal) =>
          inspectPrivateInstalledRunApproval(
            location,
            operatorEnvironment,
            project,
            signal ?? new AbortController().signal,
          ),
        generateProjectTypes: async (project: string, signal?: AbortSignal) =>
          generateProjectTypes(
            project,
            await openPrivateInstalledDeclarationEvaluator(location, project),
            signal,
          ),
        specializeSlot: async (
          project: string,
          request: SlotSpecialization,
          signal?: AbortSignal,
        ) =>
          specializeWorkingSlot(
            project,
            await openPrivateInstalledDeclarationEvaluator(location, project),
            request,
            signal,
          ),
        inspectFlow: async (
          project: string,
          options: FlowInspectionOptions,
          signal?: AbortSignal,
        ) =>
          inspectWorkingFlow(
            project,
            await openPrivateInstalledDeclarationEvaluator(location, project),
            options,
            signal,
          ),
        ...(delivery === undefined ? {} : { delivery }),
        inspectFlowReport: async (
          project: string,
          options: FlowInspectionOptions,
          signal?: AbortSignal,
        ) =>
          inspectWorkingFlowReport(
            project,
            await openPrivateInstalledDeclarationEvaluator(location, project),
            options,
            signal,
          ),

        acquire: async (
          project: string,
          options?: Parameters<PrivateCliCommandHost['acquire']>[1],
        ) => {
          const installedHost = await privateProfileSpan('installed-host-opening', () =>
            openPrivateInstalledBunHost(location, operatorEnvironment, project, options?.onStage),
          )

          options?.onStage?.('Opening project state and checking recovery')
          const failureSink = privateProfileFailureSink()
          return privateProfileSpan('project-session-opening', () =>
            openPrivateProjectSession({
              directory: project,
              ...(failureSink === undefined
                ? {}
                : {
                    onRootExecutionFailure: (evidence: {
                      readonly phase: string
                      readonly causes: readonly string[]
                    }) => failureSink(evidence.phase, evidence.causes),
                    onOperationFailure: (evidence: {
                      readonly operation: 'plan' | 'apply'
                      readonly causes: readonly string[]
                    }) => failureSink(`project-${evidence.operation}`, evidence.causes),
                  }),
              host: Object.freeze({
                ...installedHost,
                ...(options?.expectedAdmissionDigest === undefined
                  ? {}
                  : { expectedAdmissionDigest: options.expectedAdmissionDigest }),
                ...(options?.onStage === undefined ? {} : { onStage: options.onStage }),
                ...(options?.onAgentReadiness === undefined
                  ? {}
                  : { onAgentReadiness: options.onAgentReadiness }),
                ...(options?.agentOverride === undefined
                  ? {}
                  : { agentOverride: options.agentOverride }),
                ...(options?.onAgentSelection === undefined
                  ? {}
                  : { onAgentSelection: options.onAgentSelection }),
                ...(options?.onApproval === undefined ? {} : { onApproval: options.onApproval }),
                ...(options?.confirmResolutionNetwork === undefined
                  ? {}
                  : { confirmResolutionNetwork: options.confirmResolutionNetwork }),
                ...(options?.generateContracts ? { generateContracts: true } : {}),
                ...(options?.onGeneration ? { onGeneration: options.onGeneration } : {}),
                ...(options?.runTimeoutMs === undefined
                  ? {}
                  : { runTimeoutMs: options.runTimeoutMs }),
                ...(options?.files === undefined ? {} : { files: options.files }),
                ...(options?.channelOutput === undefined
                  ? {}
                  : { channelOutput: options.channelOutput }),
                ...(options?.sourceRoots === undefined ? {} : { sourceRoots: options.sourceRoots }),
                ...(options?.allowResolutionNetwork !== true
                  ? {}
                  : {
                      allowResolutionNetwork: true,
                      ...(options.onResolution === undefined
                        ? {}
                        : { onResolution: options.onResolution }),
                    }),
              }),
            }),
          )
        },
      })
      const outputStop = new AbortController()
      const stdout = new PrivateCliOutput(process.stdout, outputStop)
      const stderr = new PrivateCliOutput(process.stderr, outputStop)
      try {
        return exit(
          await main(arguments_, {
            host,
            executeAttempt: executePrivateCliAttempt,
            ...(arguments_[0] === 'run' ? privateExploreHandoff() : {}),
            runArgumentsPrepared: process.env.JIG_PRIVATE_RUN_PREPARED === '1',
            presentationDeadline: privatePresentationDeadline(process.env),
            ...(process.env.JIG_PRIVATE_RUN_ADMISSION === undefined
              ? {}
              : { expectedAdmissionDigest: process.env.JIG_PRIVATE_RUN_ADMISSION }),
            writeOutput: (text) => {
              void stdout.write(text).catch(() => undefined)
            },
            writeRecord: async (text) => {
              await stderr.flush()
              await stdout.write(text)
            },
            writeError: (text) => {
              void stderr.write(text).catch(() => undefined)
            },
            writeStderr: (text) => stderr.write(text),
            signal: AbortSignal.any([
              outputStop.signal,
              ...(signal === undefined ? [] : [signal]),
              ...(delivery === undefined ? [] : [delivery.signal]),
            ]),
          }),
        )
      } finally {
        await Promise.all([stdout.flush(), stderr.flush()])
      }
    } finally {
      delivery?.close()
    }
  } catch (error) {
    if (privateRootlessLinuxDiagnosticOwnedByParent(error)) return exit(2)
    if (error instanceof PrivateRootlessLinuxAcquisitionError) {
      process.stderr.write(
        privateCliStderrDiagnostic(
          'SANDBOX_UNAVAILABLE',
          'Check the supported-host requirements: systemd user service, delegated cgroups, namespaces and Bubblewrap >= 0.12.\nIf Bubblewrap is outside the normal host-tool locations, set JIG_BWRAP_PATH to its absolute executable path; adding it to PATH alone does not select it.\nNext step: https://jig.md/start/#supported-host',
        ),
      )
    } else {
      process.stderr.write(
        privateCliStderrDiagnostic(
          'JIG_COMMAND_UNAVAILABLE',
          'The cause could not be determined. Inspect any result and effects before starting new work.\nNext step: Check https://jig.md/build/results and include this code when reporting the failure.',
        ),
      )
    }
    return exit(2)
  }
}

function runExportConnectionFailure(): InstalledCliOutcome {
  process.stderr.write(
    privateCliStderrDiagnostic(
      'JIG_RUN_EXPORT_UNAVAILABLE',
      'The file-delivery connection could not be confirmed. Inspect the destination before trying another export. No Flow was started.',
    ),
  )
  return exit(2)
}

function exit(exitCode: number): InstalledCliOutcome {
  return Object.freeze({ exitCode, signal: null })
}

function applyOutcome(outcome: InstalledCliOutcome): void {
  if (outcome.signal !== null) {
    process.kill(process.pid, outcome.signal)
    return
  }
  process.exitCode = outcome.exitCode ?? 2
}

if (import.meta.main) {
  const controller = new AbortController()
  const interrupt = () => {
    controller.abort()
  }
  process.once('SIGINT', interrupt)
  process.once('SIGTERM', interrupt)
  let outcome: InstalledCliOutcome
  try {
    outcome = await runPrivateInstalledCli(process.argv.slice(2), controller.signal)
  } finally {
    privateProfileFinish()
    process.removeListener('SIGINT', interrupt)
    process.removeListener('SIGTERM', interrupt)
  }
  applyOutcome(outcome)
}
