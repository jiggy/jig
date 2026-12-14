import { type BigIntStats, constants } from 'node:fs'
import {
  normalizeProjectApplyRequest,
  normalizeProjectPlanRequest,
  ProjectAdministrationError,
  type ProjectApplyReceipt,
  type ProjectApplyRequest,
  type ProjectPlanRequest,
  type ProjectPlanResult,
  type ProjectSession,
} from '../administration/project.js'
import { RootAdministrationError, type RootRunTerminal } from '../administration/root.js'
import { CheckError } from '../diagnostics.js'
import { validateJson1 } from '../json.js'
import type { CapturedPackage } from '../package/capture.js'
import { EVALUATOR_HINTS } from '../project/evaluator-diagnostics.js'
import type { NativeAcpClient } from '../project/grants.js'
import {
  buildPrivateActivationRequests,
  type PrivateActivationRequest,
  resolveRetainedPackageProjectObservation,
} from '../project/package-resolution.js'
import { withRetainedOpenedPackageProject } from '../project/retained-project.js'
import { ACP_SETUP_HINTS } from './acp-setup-diagnostics.js'
import { createPrivateActivationCandidateV5 } from './activation-admission.js'
import {
  applyPrivateActivationReviewPlan,
  capturePrivateActivationPlanningBase,
  loadPrivateRootRunForCoordinator,
  publishPrivateActivationReviewPlan,
  readPrivateAdmittedExecutionReuse,
  readPrivateAdmittedNpmPreparation,
  PRIVATE_PACKAGE_STORE_DIRECTORY as STORE_DIRECTORY,
} from './activation-admission-store.js'
import {
  createPrivateActivationPlanningObservation,
  privateActivationTargetKey,
} from './activation-planning.js'
import { privateBunReviewPlanner } from './bun-direct-run.js'
import {
  type PrivateBunExecutionArtifact,
  type PrivateBunExecutionLayout,
  privateBunExecutionArtifact,
} from './bun-execution-layout.js'
import { PrivateBunManifestError } from './bun-native-lock-policy.js'
import {
  preparePrivateBunPackage,
  recoverPrivateBunPreparationOwner,
} from './bun-native-preparation.js'
import {
  createPrivateBunPreparationBudget,
  type PrivateBunPreparationBudget,
} from './bun-native-preparation-budget.js'
import {
  inspectPrivateBunPreparationInput,
  type PrivateBunPackageInput,
} from './bun-package-input.js'
import { reviewPrivateBunPreparation } from './bun-review-preparation.js'
import { capturePrivateBunWorkspace, type PrivateBunWorkspace } from './bun-workspace-capture.js'
import { prepareContractGeneration } from './contract-generation.js'
import { captureDependencyFlows } from './dependency-flows.js'
import {
  capturePrivateDependencyPreparationLimitEnvironment,
  type PrivateResolvedDependencyPreparationLimits,
  resolvePrivateDependencyPreparationLimits,
} from './dependency-preparation-limits.js'
import type { PrivateFileLocation } from './descriptor-files.js'
import {
  statPrivateFile as lstat,
  mkdirPrivateFile,
  openPrivateFile as open,
  privateChildLocation,
} from './descriptor-files.js'
import type { PrivateDirectRunRecipe } from './direct-run.js'
import type { PrivateExecutionBackend } from './execution-backend.js'
import type { PrivateFileRecovery } from './file-command.js'
import { checkFlowImportBoundary } from './flow-import-boundary.js'
import type { PrivateHttpGrants } from './http-grants.js'
import { privateDomainDigest } from './identity.js'
import {
  type PrivateInstalledBunSupport,
  revalidatePrivateInstalledBunSupport,
} from './installed-bun-support.js'
import { type PackageArtifactRef, publishCapturedPackage } from './package-artifact-store.js'
import { freshPrivateAcpResources, type PrivateAcpResources } from './private-acp-resources.js'
import { privateProfileSpan } from './private-profile.js'
import { normalizePrivateRetainedProjectEvaluation } from './project-evaluation-retention.js'
import { reviewPrivateProjectEvaluation } from './project-evaluation-review.js'
import { privateProjectFeatureFailures } from './project-feature-qualification.js'
import type { PrivateProjectPlanReview } from './project-plan-review.js'
import { renderPrivateProjectPlanReview } from './project-plan-review.js'
import {
  privateAgentReadinessReport,
  qualifyPrivateProjectAcpResources,
} from './project-resource-qualification.js'
import {
  openPrivateProjectSessionOwner,
  type PrivateProjectSessionOwner,
} from './project-session-owner.js'
import {
  PRIVATE_AGENT_PREFERENCE_HINT,
  type PrivateAgentReadinessReport,
} from './review-agent-setup.js'
import { renderPrivateReviewSourceDiff } from './review-source-diff.js'
import { requireReviewedProjectSource } from './reviewed-project-source.js'
import {
  attachPrivateRootAdministrationController,
  type PrivateRootAdministrationController,
} from './root-administration-controller.js'
import {
  executePrivateRootRunLaunch,
  type PrivateRootExecutionFailurePhase,
} from './root-run-controller.js'
import type { PrivateRootRunFiles } from './root-run-files.js'
import type { PrivateRunChannelOutput } from './run-channels.js'
import { PrivateBunWorkspaceError } from './workspace-source-roots.js'

/** One closed proof-host input. It is not a public host or extension SPI. */
export interface PrivateProjectSessionHost {
  readonly dependencyHttpsProxy?: string | undefined
  readonly dependencyLimitEnvironment?: Readonly<Record<string, string | undefined>>
  readonly expectedAdmissionDigest?: string
  readonly backend: PrivateExecutionBackend
  readonly installedBunSupport: PrivateInstalledBunSupport
  readonly runTimeoutMs: number
  readonly httpGrants?: PrivateHttpGrants | undefined
  readonly acpResources?: PrivateAcpResources | undefined
  readonly files?: PrivateRootRunFiles
  readonly channelOutput?: PrivateRunChannelOutput
  readonly sourceRoots?: readonly string[]
  readonly allowResolutionNetwork?: boolean
  readonly confirmResolutionNetwork?: (packageLabel: string) => Promise<boolean>
  readonly onApproval?: (digest: string) => void
  readonly onAgentReadiness?: (report: PrivateAgentReadinessReport) => void
  readonly agentOverride?: NativeAcpClient
  readonly readAgentPreference?: () => string | undefined
  readonly onAgentSelection?: () => Promise<NativeAcpClient | undefined>
  readonly detectAgentAlternatives?: (
    selected: readonly NativeAcpClient[],
  ) => Promise<readonly NativeAcpClient[]>
  readonly onStage?: (stage: string) => void
  readonly onResolution?: (packageLabel: string) => Promise<void>
  readonly generateContracts?: boolean
  readonly onGeneration?: (packagePath: string, files: readonly string[]) => void
}

/** Recover only the already-bound Run. This entrypoint has no submission or planning surface. */
export async function recoverPrivateCheckpointRun(
  selected: PrivateFileRecovery,
  host: PrivateProjectSessionHost,
): Promise<RootRunTerminal> {
  const owner = await openPrivateProjectSessionOwner(selected.project)
  let store: PreparedPackageStore | undefined
  try {
    if (
      String(owner.root.information.dev) !== selected.device ||
      String(owner.root.information.ino) !== selected.inode
    )
      throw new Error('recovery project changed')
    const run = await loadPrivateRootRunForCoordinator({
      projectRoot: selected.project,
      coordinator: owner.coordinator,
      runId: selected.runId,
    })
    if (run.coordinatorEpoch !== selected.epoch || run.coordinatorEpoch >= owner.coordinator.epoch)
      throw new Error('recovery cannot execute a current or substituted Run')
    store = await preparePackageStore(owner)
    const settled = await executePrivateRootRunLaunch({
      projectRoot: selected.project,
      packageStoreRoot: store.root,
      runId: selected.runId,
      coordinator: owner.coordinator,
      installedSupport: host.installedBunSupport,
      backend: host.backend,
    })
    if (settled.state !== 'terminal' || settled.run.terminal === undefined)
      throw new Error('recovery fence remains unconfirmed')
    await owner.verify()
    const terminal = settled.run.terminal
    return terminal.status === 'succeeded'
      ? {
          status: 'succeeded',
          outcome: terminal.result.outcome,
          output: terminal.result.output,
          diagnostics: terminal.diagnostics,
        }
      : terminal
  } finally {
    try {
      await store?.dispose()
    } finally {
      await owner.dispose()
    }
  }
}

/** Open one finite project session against already selected trusted machinery. */
export async function openPrivateProjectSession(input: {
  readonly directory: string
  readonly host: PrivateProjectSessionHost
  readonly onAcquisitionFailure?: (evidence: {
    readonly phase: 'owner' | 'package-store' | 'preparation-recovery' | 'root-recovery'
    readonly causes: readonly string[]
  }) => void
  readonly onOperationFailure?: (evidence: {
    readonly operation: 'plan' | 'apply'
    readonly causes: readonly string[]
  }) => void
  readonly onRootExecutionFailure?: (evidence: {
    readonly phase: PrivateRootExecutionFailurePhase
    readonly causes: readonly string[]
  }) => void
}): Promise<ProjectSession> {
  let owner: PrivateProjectSessionOwner | undefined
  let roots: PrivateRootAdministrationController | undefined
  let packageStore: PreparedPackageStore | undefined
  let projectIdentityLost = false
  let closeForIdentityLoss: (() => void) | undefined
  let acquisitionPhase: 'owner' | 'package-store' | 'preparation-recovery' | 'root-recovery' =
    'owner'
  try {
    owner = await openPrivateProjectSessionOwner(input.directory)
    acquisitionPhase = 'package-store'
    packageStore = await preparePackageStore(owner)
    const packageStoreRoot = packageStore.root
    acquisitionPhase = 'preparation-recovery'
    await recoverPrivateBunPreparationOwner({
      projectRoot: owner.root.requestedPath,
      coordinator: owner.coordinator,
      backend: input.host.backend,
    })
    acquisitionPhase = 'root-recovery'
    roots = await attachPrivateRootAdministrationController({
      coordinator: owner.coordinator,
      projectRoot: owner.root.requestedPath,
      packageStoreRoot,
      ...(input.host.expectedAdmissionDigest === undefined
        ? {}
        : { expectedAdmissionDigest: input.host.expectedAdmissionDigest }),
      runTimeoutMs: input.host.runTimeoutMs,
      ...(input.host.channelOutput?.terminal === undefined
        ? {}
        : { onTerminal: input.host.channelOutput.terminal }),
      ...(input.host.files === undefined ? {} : { files: input.host.files }),
      execute: (runId, coordinator, signal) =>
        executePrivateRootRunLaunch({
          projectRoot: owner!.root.requestedPath,
          packageStoreRoot,
          runId,
          coordinator,
          installedSupport: input.host.installedBunSupport,
          backend: input.host.backend,
          httpGrants: input.host.httpGrants,
          acpResources: freshPrivateAcpResources(input.host.acpResources),
          ...(input.host.files === undefined ? {} : { files: input.host.files }),
          ...(input.host.channelOutput === undefined
            ? {}
            : { channelOutput: input.host.channelOutput }),
          signal,
          onFailure: (phase, error) => {
            try {
              input.onRootExecutionFailure?.({ phase, causes: closedTestErrorCauses(error) })
            } catch {
              // Optional closed test evidence cannot change execution.
            }
          },
        }),
      onProjectIdentityLoss: () => {
        projectIdentityLost = true
        closeForIdentityLoss?.()
      },
    })
    const created = createSession(owner, roots, packageStore, input.host, input.onOperationFailure)
    closeForIdentityLoss = created.projectIdentityLost
    if (projectIdentityLost) created.projectIdentityLost()
    return created.session
  } catch (error) {
    try {
      input.onAcquisitionFailure?.({
        phase: acquisitionPhase,
        causes: closedTestErrorCauses(error),
      })
    } catch {
      // Optional closed diagnostics cannot replace acquisition or cleanup.
    }
    const failures: unknown[] = [error]
    try {
      await roots?.dispose()
    } catch (cleanup) {
      failures.push(cleanup)
    }
    try {
      await packageStore?.dispose()
    } catch (cleanup) {
      failures.push(cleanup)
    }
    try {
      await owner?.dispose()
    } catch (cleanup) {
      failures.push(cleanup)
    }
    if (failures.length > 1) {
      throw projectError(
        new AggregateError(failures, 'project-session acquisition cleanup failed'),
        'acquire',
      )
    }
    throw projectError(error, 'acquire')
  }
}

/** Bounded host-test evidence. Never retain messages, paths, or rejected values. */
export function closedTestErrorCauses(error: unknown): readonly string[] {
  const result: string[] = []
  const visit = (value: unknown, depth: number): void => {
    if (depth > 3 || result.length >= 8 || !(value instanceof Error)) return
    const name = /^[A-Za-z][A-Za-z0-9]{0,79}$/.test(value.name) ? value.name : 'Error'
    const code = (value as Error & { code?: unknown }).code
    const closedCode =
      typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(code)
        ? code
        : closedNativeTestCause(value)
    result.push(closedCode === undefined ? name : `${name}:${closedCode}`)
    if (value instanceof AggregateError) {
      for (const nested of value.errors.slice(0, 4)) visit(nested, depth + 1)
    }
    visit(value.cause, depth + 1)
  }
  visit(error, 0)
  return result
}

function closedNativeTestCause(error: Error): string | undefined {
  let message: string
  try {
    message = error.message
  } catch {
    return undefined
  }
  switch (message) {
    case 'Bun preparation exchange and cleanup failed':
      return 'PACKAGE_BUN_EXCHANGE_CLEANUP'
    case 'Bun preparation and cleanup did not both complete':
      return 'PACKAGE_BUN_OWNER_CLEANUP'
    case 'native preparation collection is unavailable':
      return 'PACKAGE_BUN_COLLECTION_UNAVAILABLE'
    case 'native preparation capture and collector retirement failed':
      return 'PACKAGE_BUN_COLLECTOR_RETIREMENT'
    case 'native preparation collection and cleanup failed':
      return 'PACKAGE_BUN_NATIVE_CLEANUP'
    case 'native preparation bytes lack successful cleanup':
      return 'PACKAGE_BUN_OUTPUT_UNCONFIRMED'
    case 'native preparation refusal and retirement failed':
      return 'PACKAGE_BUN_REFUSAL_RETIREMENT'
    case 'Bun preparation capture and retirement failed':
      return 'PACKAGE_BUN_CAPTURE_RETIREMENT'
    case 'native output collection is unavailable':
      return 'NATIVE_OUTPUT_COLLECTION_UNAVAILABLE'
    case 'native output was lost during cleanup':
      return 'NATIVE_OUTPUT_LOST_DURING_CLEANUP'
    case 'native output was not captured':
      return 'NATIVE_OUTPUT_NOT_CAPTURED'
    case 'output capture deadline exceeded':
      return 'OUTPUT_CAPTURE_DEADLINE'
    case 'output exceeds its finite file profile':
      return 'OUTPUT_FILE_PROFILE'
    case 'native output cleanup failed':
      return 'NATIVE_OUTPUT_CLEANUP_FAILED'
    case 'macOS control deadline expired':
      return 'MACOS_CONTROL_DEADLINE'
    case 'macOS guardian bootstrap failed':
      return 'MACOS_GUARDIAN_BOOTSTRAP'
    case 'macOS guardian connection lost':
      return 'MACOS_GUARDIAN_CONNECTION_LOST'
    case 'macOS guardian job removal is unconfirmed':
      return 'MACOS_GUARDIAN_REMOVAL_UNCONFIRMED'
    case 'macOS guardian job is still present':
      return 'MACOS_GUARDIAN_JOB_PRESENT'
    case 'macOS storage recovery guardian job is still present':
      return 'MACOS_RECOVERY_JOB_PRESENT'
    case 'macOS storage recovery is unconfirmed':
      return 'MACOS_STORAGE_RECOVERY_UNCONFIRMED'
    case 'macOS volume backing identity changed':
      return 'MACOS_VOLUME_BACKING_CHANGED'
    case 'macOS volume info failed':
      return 'MACOS_VOLUME_INFO'
    case 'macOS volume detach failed':
      return 'MACOS_VOLUME_DETACH'
    case 'macOS guardian contains unexpected state':
      return 'MACOS_GUARDIAN_UNEXPECTED_STATE'
    case 'macOS recovery slot contains unexpected state':
      return 'MACOS_RECOVERY_UNEXPECTED_STATE'
    case 'macOS prepared ownership does not match':
      return 'MACOS_PREPARED_OWNER_MISMATCH'
    case 'native macOS Run was cancelled before admission':
      return 'MACOS_STARTUP_CANCELLED'
    default:
      return message.startsWith('macOS guardian ended before readiness (') && message.endsWith(')')
        ? 'MACOS_GUARDIAN_BEFORE_READINESS'
        : undefined
  }
}

function createSession(
  owner: PrivateProjectSessionOwner,
  roots: PrivateRootAdministrationController,
  packageStore: PreparedPackageStore,
  host: PrivateProjectSessionHost,
  onOperationFailure?: (evidence: {
    readonly operation: 'plan' | 'apply'
    readonly causes: readonly string[]
  }) => void,
): {
  readonly session: ProjectSession
  readonly projectIdentityLost: () => void
} {
  const packageStoreRoot = packageStore.root
  const planningCancellation = new AbortController()
  const operations = new Set<Promise<void>>()
  let state: 'open' | 'closing' | 'closed' = 'open'
  let closure: Promise<void> | undefined
  let rootClosure: Promise<void> | undefined

  const session: ProjectSession = Object.freeze({
    rootAdministration: roots.administration,

    async plan(value: ProjectPlanRequest): Promise<ProjectPlanResult> {
      const leave = enterOperation()
      let preparationBudget: PrivateBunPreparationBudget | undefined
      let dependencyPolicy: PrivateResolvedDependencyPreparationLimits | undefined
      try {
        const sourceRoots =
          host.sourceRoots === undefined ? undefined : Object.freeze([...host.sourceRoots])
        let operatorLimits: ReturnType<typeof capturePrivateDependencyPreparationLimitEnvironment>
        try {
          operatorLimits = capturePrivateDependencyPreparationLimitEnvironment(
            host.dependencyLimitEnvironment ?? {},
          )
        } catch (error) {
          throw new ProjectAdministrationError(
            'INVALID_REQUEST',
            error instanceof TypeError
              ? error.message
              : 'dependency preparation limits are invalid',
          )
        }
        const request = normalizeProjectPlanRequest(value)
        planningCancellation.signal.throwIfAborted()
        await owner.verify()
        const planningBase = await capturePrivateActivationPlanningBase({
          projectRoot: owner.root,
        })
        planningCancellation.signal.throwIfAborted()
        host.onStage?.('Capturing project source and declarations')
        const createdBudget = createPrivateBunPreparationBudget(planningCancellation.signal)
        preparationBudget = createdBudget
        const executions = new Map<string, PrivateBunExecutionArtifact>()
        const dependencySources: Record<string, PackageArtifactRef> = Object.create(null)
        let npmPreparation: Awaited<ReturnType<typeof reviewPrivateBunPreparation>> | undefined
        let supportDigest: Promise<string> | undefined
        let networkConsent: Promise<boolean> | undefined
        const budget = createdBudget

        async function reviewPreparation(input: {
          source: CapturedPackage
          workspace: PrivateBunWorkspace | undefined
          classification: Exclude<PrivateBunPackageInput, { state: 'direct' }>
          previous: PrivateBunExecutionArtifact | undefined
          path: string
          sourceKey: string
          label: string
          validate?: (captured: CapturedPackage, layout: PrivateBunExecutionLayout) => Promise<void>
        }) {
          const policy = dependencyPolicy!
          const workspace = input.workspace === undefined ? {} : { workspace: input.workspace }
          supportDigest ??= Promise.all([
            host.backend.inspectSupport(),
            revalidatePrivateInstalledBunSupport(host.installedBunSupport),
          ]).then(([{ digest }]) =>
            privateDomainDigest('JIG-Bun-Preparation-Support/1', {
              installation: host.installedBunSupport.digest,
              mechanism: digest,
            }),
          )
          const reviewed = await reviewPrivateBunPreparation({
            ...input,
            ...workspace,
            supportDigest: await supportDigest,
            store: packageStoreRoot,
            limits: policy.outputLimits,
            maxPreparations: policy.limits.maxPreparations,
            budget,
            allowResolutionNetwork: () => {
              if (host.allowResolutionNetwork === true) return true
              networkConsent ??=
                host.confirmResolutionNetwork?.(input.label) ?? Promise.resolve(false)
              return networkConsent
            },
            async beforePrepare(unlocked) {
              if (unlocked) await host.onResolution?.(input.label)
              host.onStage?.(`Preparing dependencies for ${input.label}`)
            },
            prepare: (allowResolutionNetwork) =>
              preparePrivateBunPackage({
                captured: input.source,
                ...workspace,
                httpsProxy: host.dependencyHttpsProxy,
                dependencyLimits: policy.outputLimits,
                installedSupport: host.installedBunSupport,
                backend: host.backend,
                projectRoot: owner.root.requestedPath,
                coordinator: owner.coordinator,
                deadlineUnixMs: budget.deadlineUnixMs,
                signal: budget.signal,
                allowResolutionNetwork,
              }),
          })
          try {
            if (input.workspace !== undefined || input.sourceKey === '.')
              dependencySources[input.sourceKey] = await publishCapturedPackage(
                packageStoreRoot,
                input.source,
              )
            if (!reviewed.fresh) host.onStage?.(`Reusing approved dependencies for ${input.label}`)
          } catch (error) {
            await reviewed.captured.dispose()
            throw error
          }
          return reviewed
        }
        const { candidate, recipes, usedPreference } = await withRetainedOpenedPackageProject(
          {
            projectRoot: owner.root,
            storeRoot: packageStoreRoot,
            onProjectLimits: (limits) => {
              try {
                dependencyPolicy = resolvePrivateDependencyPreparationLimits(limits, operatorLimits)
              } catch {
                throw new CheckError(
                  'invalid',
                  'PROJECT_LIMITS_INVALID',
                  'dependency preparation limits are incompatible',
                  'jig.ts',
                  '/limits/dependencies',
                )
              }
            },
            ...(host.agentOverride === undefined ? {} : { agentOverride: host.agentOverride }),
            ...(host.readAgentPreference === undefined
              ? {}
              : { readAgentPreference: host.readAgentPreference }),
            ...(host.onAgentSelection === undefined
              ? {}
              : { onAgentSelection: host.onAgentSelection }),
            reviewEvaluation: async (grant, captured) => {
              budget.reserve(
                captured.digest,
                `${grant.recipe}/package.json`,
                dependencyPolicy!.limits.maxPreparations,
              )
              const reviewed = await reviewPrivateProjectEvaluation({
                grant,
                captured,
                httpsProxy: host.dependencyHttpsProxy,
                installedSupport: host.installedBunSupport,
                backend: host.backend,
                projectRoot: owner.root.requestedPath,
                coordinator: owner.coordinator,
                deadlineUnixMs: budget.deadlineUnixMs,
                signal: budget.signal,
              })
              try {
                budget.retain(reviewed.prepared, Buffer.byteLength(JSON.stringify(reviewed.layout)))
                return normalizePrivateRetainedProjectEvaluation({
                  recipe: await publishCapturedPackage(packageStoreRoot, captured),
                  dependencies: await publishCapturedPackage(packageStoreRoot, reviewed.prepared),
                  layout: reviewed.layout,
                  recipeDigest: reviewed.recipeDigest,
                  dependencyDigest: reviewed.dependencyDigest,
                  configuration: { recipe: reviewed.recipe, compiler: reviewed.compiler },
                })
              } finally {
                await reviewed.prepared.dispose()
              }
            },
            dependencyFlows: (selectors) =>
              captureDependencyFlows({
                root: owner.root,
                selectors,
                signal: budget.signal,
                ...(sourceRoots === undefined ? {} : { sourceRoots }),
                prepare: async (captured, workspace) => {
                  try {
                    const classification = await inspectPrivateBunPreparationInput(
                      captured,
                      workspace !== undefined,
                    )
                    if (classification.state === 'direct')
                      throw new TypeError('selected npm Flow requires dependency preparation')
                    npmPreparation = await reviewPreparation({
                      source: captured,
                      workspace,
                      classification,
                      previous: readPrivateAdmittedNpmPreparation(planningBase),
                      path: 'package.json',
                      sourceKey: '.',
                      label: '"package.json" (project dependency selectors)',
                    })
                    return npmPreparation
                  } catch (error) {
                    throw scopePrivatePackagePlanningError(
                      error,
                      '.',
                      undefined,
                      workspace?.projectRelativeRoot,
                    )
                  }
                },
                retain: async (selector, source, prepared) => {
                  const shared = npmPreparation!
                  if (shared.fresh)
                    budget.retain(
                      prepared.captured,
                      Buffer.byteLength(JSON.stringify(prepared.layout)),
                    )
                  executions.set(
                    `${selector}:${source.digest}`,
                    privateBunExecutionArtifact(
                      shared.execution.package,
                      prepared.layout,
                      shared.execution.preparation,
                    ),
                  )
                },
              }),
            prepareFlow: prepareContractGeneration({
              project: owner.root,
              generate: host.generateContracts === true,
              signal: planningCancellation.signal,
              verify: () => owner.verify(),
              ...(host.onGeneration ? { report: host.onGeneration } : {}),
            }),
            evaluator: {
              backend: host.backend,
              installedSupport: host.installedBunSupport,
            },
          },
          async (aggregate, localFlows) => {
            planningCancellation.signal.throwIfAborted()
            const localSources = new Map(
              localFlows.map(({ provenance, captured }) => [provenance.projectPath, captured]),
            )
            const requests = buildPrivateActivationRequests(aggregate.linked)
            if (requests.length === 0) {
              throw new ProjectAdministrationError(
                'INVALID_CANDIDATE',
                'project has no exact Run target',
              )
            }
            const ready: {
              request: PrivateActivationRequest
              execution: PrivateBunExecutionArtifact
            }[] = []
            const declarations = new Map(
              aggregate.bindings.map((binding) => [binding.id, binding.sourcePath]),
            )
            const featureFailures = privateProjectFeatureFailures(aggregate.linked)
            const acpResources = freshPrivateAcpResources(host.acpResources)
            const resourceFailures = await qualifyPrivateProjectAcpResources({
              requests,
              resources: acpResources,
              installedSupport: host.installedBunSupport,
              featureFailures,
              signal: budget.signal,
              declarationFor: (request) => {
                const id = request.target.kind === 'binding' ? request.target.id : undefined
                return id === undefined
                  ? `${request.packagePath}/${request.entrypoint.path}`
                  : declarations.get(id)!
              },
            })
            if (host.onAgentReadiness) {
              const missing = new Set<NativeAcpClient>()
              for (const { causes } of resourceFailures.values()) {
                for (const cause of causes) {
                  if (cause.kind === 'acp' && cause.diagnostic.endsWith('_EXECUTABLE'))
                    missing.add(cause.client)
                }
              }
              const alternatives =
                missing.size === 0
                  ? []
                  : ((await host.detectAgentAlternatives?.([...missing])) ?? [])
              budget.signal.throwIfAborted()
              host.onAgentReadiness(
                await privateAgentReadinessReport({
                  aggregate,
                  requests,
                  failures: resourceFailures,
                  featureFailures,
                  alternatives,
                }),
              )
            }
            for (const request of requests) {
              const packageLabel = JSON.stringify(request.packagePath).replace(
                /[\u007f-\uffff]/g,
                (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
              )
              budget.signal.throwIfAborted()
              if (
                featureFailures.has(privateActivationTargetKey(request.target)) ||
                resourceFailures.has(privateActivationTargetKey(request.target))
              )
                continue
              if (request.mode !== 'run') {
                throw new ProjectAdministrationError(
                  'UNAVAILABLE',
                  'project target requires a host execution mode which is not available',
                )
              }
              try {
                const executionKey = `${request.packagePath}:${request.package.digest}`
                let execution = executions.get(executionKey)
                // Markdown is an interpreter input, not a Bun dependency project. A
                // package.json resource cannot trigger installation or workspace capture.
                if (execution === undefined && request.entrypoint.suffix === 'md') {
                  execution = privateBunExecutionArtifact(request.package)
                  executions.set(executionKey, execution)
                }
                if (execution === undefined) {
                  const source = localSources.get(request.packagePath)
                  if (source?.digest !== request.package.digest)
                    throw new Error(
                      'planned target does not match the freshly captured local source',
                    )

                  host.onStage?.(`Capturing dependency inputs for ${packageLabel}`)
                  const workspace = await privateProfileSpan('dependency-workspace-capture', () =>
                    capturePrivateBunWorkspace({
                      projectRoot: owner.root,
                      packagePath: request.packagePath,
                      captured: source,
                      signal: budget.signal,
                      ...(sourceRoots === undefined ? {} : { sourceRoots }),
                    }),
                  )
                  try {
                    const captured = workspace?.captured ?? source
                    const classification = await inspectPrivateBunPreparationInput(
                      captured,
                      workspace !== undefined,
                    )
                    const validate = (captured: CapturedPackage, flowRoot: string) =>
                      checkFlowImportBoundary(
                        captured,
                        request.entrypoint.path,
                        request.packagePath,
                        flowRoot,
                        budget.signal,
                      )
                    if (classification.state === 'direct') {
                      await validate(source, '')
                      execution = privateBunExecutionArtifact(request.package)
                    } else {
                      const reviewed = await reviewPreparation({
                        source: captured,
                        workspace,
                        classification,
                        previous: readPrivateAdmittedExecutionReuse(
                          planningBase,
                          request.packagePath,
                        ),
                        path: request.packagePath,
                        sourceKey: request.packagePath,
                        label: packageLabel,
                        validate: (captured, layout) => validate(captured, layout.flowRoot),
                      })
                      try {
                        execution = reviewed.execution
                      } finally {
                        await reviewed.captured.dispose()
                      }
                    }
                  } catch (error) {
                    if (workspace === undefined) throw error
                    throw scopePrivatePackagePlanningError(
                      error,
                      request.packagePath,
                      undefined,
                      workspace.projectRelativeRoot,
                    )
                  } finally {
                    await workspace?.captured.dispose()
                  }
                  executions.set(executionKey, execution)
                }
                ready.push({ request, execution })
              } catch (error) {
                throwTargetError(error, request)
              }
            }
            const recipes: PrivateDirectRunRecipe[] = []
            const planTarget = privateBunReviewPlanner({
              installedSupport: host.installedBunSupport,
              backend: host.backend,
              httpGrants: host.httpGrants,
              acpResources,
              signal: budget.signal,
            })
            for (const { request, execution } of ready) {
              budget.signal.throwIfAborted()
              try {
                recipes.push(await planTarget(request, execution))
              } catch (error) {
                throwTargetError(error, request)
              }
            }
            budget.signal.throwIfAborted()
            host.onStage?.('Checking execution recipes and retaining the review')
            const recipeObservations = new Map(
              recipes.map(({ request, observation }) => [request.digest, observation]),
            )
            const planning = createPrivateActivationPlanningObservation({
              policyDigest: privateDomainDigest('JIG-Private-Project-Session-Policy/1', {
                targetPolicy: 'exact-targets-with-feature-and-resource-qualification',
              }),
              mechanismDigest:
                recipes[0]?.mechanismDigest ?? (await host.backend.inspectSupport()).digest,
              entries: requests.map((request) => {
                const failure = featureFailures.get(privateActivationTargetKey(request.target))
                const resourceFailure = resourceFailures.get(
                  privateActivationTargetKey(request.target),
                )
                return {
                  target: request.target,
                  requestDigest: request.digest,
                  disposition:
                    resourceFailure ??
                    (failure === undefined
                      ? {
                          state: 'planned' as const,
                          observation: recipeObservations.get(request.digest)!,
                        }
                      : {
                          state: 'unavailable' as const,
                          code: 'FEATURE_UNAVAILABLE' as const,
                          evidenceDigests: [failure],
                        }),
                }
              }),
            })
            const candidate = createPrivateActivationCandidateV5(
              aggregate,
              resolveRetainedPackageProjectObservation(aggregate, planning),
              recipes,
              npmPreparation?.execution,
              Object.keys(dependencySources).length > 0 ? dependencySources : undefined,
            )
            budget.signal.throwIfAborted()
            const usedPreference = aggregate.usedAgentPreference
              ? aggregate.agentOverride
              : undefined
            return { candidate, recipes, usedPreference }

            function throwTargetError(error: unknown, request: PrivateActivationRequest): never {
              const target = request.target
              const scoped = scopePrivatePackagePlanningError(
                error,
                request.packagePath,
                target.kind === 'binding' ? declarations.get(target.id) : undefined,
              )
              if (scoped !== error) throw scoped
              if (error instanceof TypeError)
                throw new ProjectAdministrationError(
                  'UNAVAILABLE',
                  'project target has no available exact execution recipe',
                )
              throw error
            }
          },
          planningCancellation.signal,
        )
        budget.signal.throwIfAborted()
        let review: PrivateProjectPlanReview | undefined
        const result = await publishPrivateActivationReviewPlan({
          projectRoot: owner.root,
          packageStoreRoot,
          planningBase,
          candidate,
          lockMode: request.lockMode,
          async beforePersistApplicable(applicable) {
            review = renderPrivateProjectPlanReview(
              applicable,
              undefined,
              recipes,
              usedPreference,
              await renderPrivateReviewSourceDiff(packageStoreRoot, applicable, budget.signal),
            )
          },
        })
        budget.signal.throwIfAborted()
        await owner.verify()
        budget.signal.throwIfAborted()
        if (result.state === 'unchanged') {
          if (host.onApproval !== undefined) {
            await checkSource(owner.root, candidate)
            host.onApproval(result.admissionDigest)
          }
          return Object.freeze({ state: 'unchanged' as const })
        }
        if (review === undefined) throw new Error('applicable project Plan has no validated review')
        const publicResult = Object.freeze({
          state: 'applicable' as const,
          operation: result.plan.operation,
          planDigest: result.planDigest,
          review,
        })
        validateJson1(publicResult)
        return publicResult
      } catch (error) {
        reportOperationFailure('plan', error)
        if (
          error instanceof CheckError &&
          error.preparationLimit !== undefined &&
          error.preparationLimit.profile !== 'evaluation' &&
          dependencyPolicy !== undefined
        ) {
          const field =
            error.preparationLimit.dimension === 'preparations'
              ? 'maxPreparations'
              : error.preparationLimit.dimension === 'bytes'
                ? 'maxPreparedBytes'
                : 'maxPreparedFiles'
          throw handleOperationError(
            new CheckError(
              error.kind,
              error.code,
              error.message,
              error.path,
              error.pointer,
              error.typeMismatch,
              error.lockPath,
              { ...error.preparationLimit, origin: dependencyPolicy.origins[field] },
            ),
            'plan',
          )
        }
        throw handleOperationError(error, 'plan')
      } finally {
        preparationBudget?.dispose()
        leave()
      }
    },

    async apply(value: ProjectApplyRequest): Promise<ProjectApplyReceipt> {
      const leave = enterOperation()
      try {
        const request = normalizeProjectApplyRequest(value)
        await owner.verify()
        const receipt = await applyPrivateActivationReviewPlan({
          projectRoot: owner.root,
          packageStoreRoot,
          planDigest: request.planDigest,
          allowAuthorityChanges: request.allowAuthorityChanges === true,
          ...(host.onApproval === undefined ? {} : { checkSource }),
        })
        await owner.verify()
        host.onApproval?.(receipt.admissionDigest)
        return Object.freeze(
          'admission' in receipt
            ? {
                operation: 'admission' as const,
                planDigest: request.planDigest,
              }
            : {
                operation: 'lock-repair' as const,
                planDigest: request.planDigest,
              },
        )
      } catch (error) {
        reportOperationFailure('apply', error)
        throw handleOperationError(error, 'apply')
      } finally {
        leave()
      }
    },

    close(): Promise<void> {
      return initiateClose()
    },
  })
  return Object.freeze({
    session,
    projectIdentityLost(): void {
      void initiateClose().catch(() => undefined)
    },
  })

  function checkSource(
    root: typeof owner.root,
    candidate: Parameters<typeof requireReviewedProjectSource>[1],
  ): Promise<void> {
    return requireReviewedProjectSource(
      root,
      candidate,
      planningCancellation.signal,
      host.sourceRoots,
    )
  }

  function enterOperation(): () => void {
    if (state !== 'open') {
      throw new ProjectAdministrationError('PROJECT_CLOSED', 'project session is closed')
    }
    let settle!: () => void
    const token = new Promise<void>((resolve) => {
      settle = resolve
    })
    operations.add(token)
    let left = false
    return () => {
      if (left) return
      left = true
      operations.delete(token)
      settle()
    }
  }

  function initiateClose(): Promise<void> {
    if (closure !== undefined) return closure
    state = 'closing'
    planningCancellation.abort(new Error('project session closed'))
    rootClosure = roots.dispose()
    closure = finishClose()
    return closure
  }

  async function finishClose(): Promise<void> {
    const failures: unknown[] = []
    while (operations.size > 0) await Promise.all([...operations])
    try {
      await rootClosure
    } catch (error) {
      failures.push(error)
    }
    try {
      await packageStore.dispose()
    } catch (error) {
      failures.push(error)
    }
    try {
      await owner.dispose()
    } catch (error) {
      failures.push(error)
    }
    state = 'closed'
    if (failures.length > 0) {
      throw new ProjectAdministrationError(
        'UNAVAILABLE',
        'project session cleanup did not complete',
      )
    }
  }

  function handleOperationError(
    error: unknown,
    operation: 'plan' | 'apply',
  ): ProjectAdministrationError {
    if (isRootIdentityLoss(error, owner)) {
      void initiateClose().catch(() => undefined)
      return new ProjectAdministrationError('PROJECT_CLOSED', 'project session identity was lost')
    }
    if (operation === 'plan' && state !== 'open') {
      return new ProjectAdministrationError('PROJECT_CLOSED', 'project session is closed')
    }
    return projectError(error, operation)
  }

  function reportOperationFailure(operation: 'plan' | 'apply', error: unknown): void {
    try {
      onOperationFailure?.({ operation, causes: closedTestErrorCauses(error) })
    } catch {
      // Optional closed diagnostics cannot replace the operation failure.
    }
  }
}

interface PreparedPackageStore {
  readonly root: PrivateFileLocation
  dispose(): Promise<void>
}

async function preparePackageStore(
  owner: PrivateProjectSessionOwner,
): Promise<PreparedPackageStore> {
  await owner.verify()
  const statePath = privateChildLocation(owner.root.handle, '.jig')
  const state = await open(
    statePath,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  try {
    const storePath = privateChildLocation(state, STORE_DIRECTORY)
    try {
      await mkdirPrivateFile(storePath)
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error
    }
    await state.sync()
    const observed = await lstat(storePath)
    requireProtectedStore(observed, owner.root.information.dev)
    const store = await open(
      storePath,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    )
    try {
      const actual = await store.stat({ bigint: true })
      requireProtectedStore(actual, owner.root.information.dev)
      if (observed.dev !== actual.dev || observed.ino !== actual.ino) {
        throw new ProjectAdministrationError(
          'PROJECT_UNSAFE',
          'project package store changed while opening',
        )
      }
    } finally {
      await store.close()
    }
    await owner.verify()
    let closed = false
    return Object.freeze({
      root: storePath,
      async dispose(): Promise<void> {
        if (closed) return
        closed = true
        await state.close()
      },
    })
  } catch (error) {
    await state.close()
    throw error
  }
}

function requireProtectedStore(information: BigIntStats, projectDevice: bigint): void {
  if (
    !information.isDirectory() ||
    information.isSymbolicLink() ||
    information.dev !== projectDevice ||
    information.uid !== BigInt(currentEuid()) ||
    (information.mode & 0o022n) !== 0n
  ) {
    throw new ProjectAdministrationError(
      'PROJECT_UNSAFE',
      'project package store is not a protected local directory',
    )
  }
}

/** Package-private closed projection from implementation failures. */
export function projectError(
  error: unknown,
  operation: 'acquire' | 'plan' | 'apply',
): ProjectAdministrationError {
  if (error instanceof ProjectAdministrationError) return error
  if (error instanceof RootAdministrationError && error.code === 'CLEANUP_UNRESOLVED') {
    return new ProjectAdministrationError(
      'CLEANUP_UNRESOLVED',
      'Jig could not confirm cleanup of a prior Run. Preserve its original recovery record and project state.',
    )
  }
  if (error instanceof RootAdministrationError && error.code === 'PROJECT_BUSY') {
    return new ProjectAdministrationError(
      'PROJECT_BUSY',
      'project changed or is busy. Retry the operation',
    )
  }
  if (error instanceof CheckError) {
    if (
      error.code === 'COORDINATOR_BUSY' ||
      error.code === 'ADMISSION_STATE_BUSY' ||
      error.code === 'PROJECT_BUSY' ||
      error.code === 'PROJECT_SOURCE_CHANGED'
    ) {
      return new ProjectAdministrationError(
        'PROJECT_BUSY',
        'project changed or is busy. Retry the operation',
      )
    }
    if (error.code === 'LOCK_MISMATCH') {
      return new ProjectAdministrationError(
        'LOCK_MISMATCH',
        'visible jig.lock does not match the proposed lock',
      )
    }
    if (error.code === 'ADMISSION_PLAN_MISSING') {
      return new ProjectAdministrationError(
        'PLAN_NOT_FOUND',
        'reviewed project Plan does not exist',
      )
    }
    if (error.code === 'STALE_PLAN') {
      return new ProjectAdministrationError('STALE_PLAN', 'reviewed project Plan is stale')
    }
    if (operation === 'acquire' && error.code === 'PROJECT_ROOT_IO') {
      return new ProjectAdministrationError('PROJECT_NOT_FOUND', 'project directory is unavailable')
    }
    if (
      operation === 'acquire' &&
      [
        'ADMISSION_STATE_CORRUPT',
        'ADMISSION_SCHEMA_VERSION',
        'COORDINATOR_SCHEMA_VERSION',
      ].includes(error.code)
    ) {
      return new ProjectAdministrationError(
        'PROJECT_STATE_INVALID',
        'retained project state is incompatible with this Jig build or damaged',
      )
    }
    if (
      operation === 'acquire' &&
      (error.code.startsWith('PROJECT_ROOT') ||
        error.code.startsWith('ADMISSION_STATE') ||
        error.code.startsWith('COORDINATOR_SCHEMA'))
    ) {
      return new ProjectAdministrationError(
        'PROJECT_UNSAFE',
        'project directory or protected state is unsafe',
      )
    }
    if (
      operation === 'plan' &&
      error.kind === 'invalid' &&
      error.path !== undefined &&
      isCandidateDiagnosticCode(error.code)
    ) {
      try {
        const candidateMessage = [
          'AUTHORING_COMPILE',
          'PACKAGE_FLOW_IMPORT_OUTSIDE_CAPTURE',
          'PROJECT_JIG_VERSION_MISMATCH',
          'PROJECT_JIG_REQUIREMENT_INVALID',
        ].includes(error.code)
          ? error.message
          : 'project candidate is invalid'
        return new ProjectAdministrationError(
          'INVALID_CANDIDATE',
          error.code === 'PROJECT_AGENT_PREFERENCE_INVALID'
            ? PRIVATE_AGENT_PREFERENCE_HINT
            : candidateMessage,
          {
            code: error.code,
            path: error.path,
            ...(error.pointer === undefined ? {} : { pointer: error.pointer }),
            ...(error.typeMismatch === undefined ? {} : { typeMismatch: error.typeMismatch }),
            ...(error.lockPath === undefined ? {} : { lockPath: error.lockPath }),
            ...(error.preparationLimit === undefined
              ? {}
              : { preparationLimit: error.preparationLimit }),
          },
        )
      } catch {
        return new ProjectAdministrationError('INVALID_CANDIDATE', 'project candidate is invalid')
      }
    }
    if (error.kind === 'unavailable') {
      if (
        operation === 'plan' &&
        error.path !== undefined &&
        isUnavailableDiagnosticCode(error.code)
      ) {
        try {
          return new ProjectAdministrationError(
            'UNAVAILABLE',
            error.code === 'PACKAGE_BUN_APPROVED_PREPARATION_DAMAGED'
              ? 'Restore the missing or damaged preparation from the approved project state, then review again.'
              : `${operation} is unavailable`,
            {
              code: error.code,
              path: error.path,
              ...(error.pointer === undefined ? {} : { pointer: error.pointer }),
              ...(error.lockPath === undefined ? {} : { lockPath: error.lockPath }),
            },
          )
        } catch {
          // An invalid or protected location remains a closed unavailability.
        }
      }
      return new ProjectAdministrationError('UNAVAILABLE', `${operation} is unavailable`)
    }
  }
  return new ProjectAdministrationError('INTERNAL', `${operation} failed`)
}

/** Package-private projection of known package-local preparation failures. */
export function scopePrivatePackagePlanningError(
  error: unknown,
  packagePath: string,
  bindingPath?: string,
  workspaceRoot?: string,
): unknown {
  if (
    error instanceof PrivateBunWorkspaceError ||
    (error instanceof PrivateBunManifestError && error.projectRelative)
  )
    return error
  if (!(error instanceof CheckError)) {
    return error
  }
  if (error.lockPath !== undefined) return error
  if (
    error.code === 'PACKAGE_BUN_LOCK_STALE' ||
    error.code === 'PACKAGE_BUN_LOCK_REGISTRY_UNSUPPORTED'
  ) {
    const root = workspaceRoot ?? packagePath
    const atRoot = (path: string) => (root === '.' ? path : `${root}/${path}`)
    return new CheckError(
      error.kind,
      error.code,
      error.message,
      atRoot(error.path ?? 'bun.lock'),
      error.pointer,
      error.typeMismatch,
      atRoot('bun.lock'),
    )
  }
  if (
    bindingPath !== undefined &&
    Object.hasOwn(ACP_SETUP_HINTS, error.code) &&
    error.pointer?.startsWith('/slots/')
  )
    return new CheckError(error.kind, error.code, error.message, bindingPath, error.pointer)
  const relativePath =
    error.code.startsWith('PACKAGE_BUN_') &&
    (error.path === 'bun.lock' || error.path === 'package.json')
      ? error.path
      : error.code === 'PACKAGE_BUN_PREPARATION_FAILED' && error.path === undefined
        ? 'package.json'
        : undefined
  if (relativePath === undefined) return error
  return new CheckError(
    error.kind,
    error.code,
    error.message,
    packagePath === '.' ? relativePath : `${packagePath}/${relativePath}`,
    error.pointer,
    error.typeMismatch,
    error.lockPath,
    error.preparationLimit,
  )
}

function isUnavailableDiagnosticCode(code: string): boolean {
  return (
    Object.hasOwn(ACP_SETUP_HINTS, code) ||
    Object.hasOwn(EVALUATOR_HINTS, code) ||
    [
      'AUTHORING_NODE',
      'AUTHORING_COMPILER',
      'AUTHORING_STALE',
      'AUTHORING_INTERRUPTED',
      'AUTHORING_LIMIT',
      'AUTHORING_STATE',
    ].includes(code) ||
    code === 'PACKAGE_BUN_SOURCE_UNSUPPORTED' ||
    code === 'PACKAGE_BUN_LOCK_REGISTRY_UNSUPPORTED' ||
    code === 'PACKAGE_BUN_LOCK_VERSION_UNSUPPORTED' ||
    code === 'PACKAGE_BUN_RESOLUTION_PERMISSION_REQUIRED' ||
    code === 'PACKAGE_BUN_RESOLUTION_FAILED' ||
    code === 'PACKAGE_BUN_RESOLUTION_VERSION_UNAVAILABLE' ||
    code === 'PACKAGE_BUN_RESOLVED_SOURCE_UNSUPPORTED' ||
    code === 'PACKAGE_BUN_PREPARATION_FAILED' ||
    code === 'PACKAGE_BUN_APPROVED_PREPARATION_DAMAGED' ||
    code === 'PACKAGE_BUN_PROXY_INVALID' ||
    code === 'PACKAGE_BUN_SOURCE_ROOT_UNREADABLE' ||
    code === 'PACKAGE_BUN_SOURCE_ROOT_UNAVAILABLE' ||
    code === 'PACKAGE_BUN_WORKSPACE_SOURCE_ACCESS' ||
    code === 'PACKAGE_BUN_WORKSPACE_SOURCE_UNAVAILABLE' ||
    code === 'PROJECT_ACP_UNAVAILABLE' ||
    code === 'PROJECT_HTTP_UNAVAILABLE' ||
    code === 'PACKAGE_PROFILE_UNSUPPORTED' ||
    code === 'PACKAGE_METADATA_UNSUPPORTED' ||
    code === 'PACKAGE_TOOLS_UNSUPPORTED' ||
    code === 'PROJECT_INTERFACE_ANONYMOUS' ||
    code === 'PROJECT_ATTACHMENTS_UNSUPPORTED'
  )
}

function isCandidateDiagnosticCode(code: string): boolean {
  return (
    [
      'AUTHORING_COMPILE',
      'AUTHORING_CONFLICT',
      'PACKAGE_FLOW_IMPORT_OUTSIDE_CAPTURE',
      'PROJECT_JIG_VERSION_MISMATCH',
      'PROJECT_JIG_REQUIREMENT_INVALID',
      'PROJECT_CHILD_BOUND_ATTACHMENTS_UNSUPPORTED',
      'PROJECT_CHILD_ATTACHMENT_MAPPING_INVALID',
    ].includes(code) ||
    code.startsWith('CONTRACT_') ||
    code.startsWith('MARKDOWN_') ||
    code.startsWith('METADATA_') ||
    code.startsWith('SCHEMA_') ||
    code.startsWith('PACKAGE_BUN_') ||
    code.startsWith('PROJECT_BINDING_') ||
    code.startsWith('PROJECT_DEFAULT_') ||
    code.startsWith('PROJECT_PROVIDER_') ||
    code.startsWith('PROJECT_DEPENDENCY_') ||
    code.startsWith('PROJECT_GRANT') ||
    code.startsWith('PROJECT_DECLARATION_') ||
    code.startsWith('PROJECT_EVALUATION_') ||
    code.startsWith('PROJECT_EVALUATOR_') ||
    code.startsWith('PROJECT_MEMBER_') ||
    code.startsWith('PROJECT_SOURCE_') ||
    code === 'PROJECT_LIMITS_INVALID' ||
    [
      'CHANNEL_FIELD',
      'CHANNEL_LIMIT',
      'CHANNEL_REFERENCE',
      'CHANNEL_EQUIVOCATION',
      'PACKAGE_ENTRYPOINT_AMBIGUOUS',
      'PACKAGE_ENTRYPOINT_MISSING',
      'PACKAGE_METADATA_OWNER',
      'PACKAGE_SCHEMA_OWNER',
      'PACKAGE_FILE_LIMIT',
      'PACKAGE_HARDLINK',
      'PACKAGE_LIMIT',
      'PACKAGE_PATH',
      'PACKAGE_PATH_COLLISION',
      'PACKAGE_PATH_LIMIT',
      'PACKAGE_PATH_NFC',
      'PACKAGE_PATH_UTF8',
      'PACKAGE_REFERENCE_MISSING',
      'PACKAGE_ROOT',
      'PACKAGE_SELECTOR',
      'PACKAGE_SPECIAL_FILE',
      'PACKAGE_SYMLINK',
      'PROJECT_FLOW_COLLISION',
      'PROJECT_FLOW_MODE_UNSUPPORTED',
      'PROJECT_AGENT_OVERRIDE_UNUSED',
      'PROJECT_AGENT_PREFERENCE_INVALID',
      'PROJECT_AGENT_SELECTION_REQUIRED',
    ].includes(code)
  )
}

function isRootIdentityLoss(error: unknown, owner: PrivateProjectSessionOwner): boolean {
  return (
    error instanceof CheckError &&
    (error.code === 'COORDINATOR_PROJECT_MISMATCH' ||
      (error.code === 'PROJECT_SOURCE_CHANGED' && error.path === owner.root.requestedPath))
  )
}

function currentEuid(): number {
  if (typeof process.geteuid !== 'function') {
    throw new ProjectAdministrationError(
      'UNAVAILABLE',
      'project ownership requires a Unix user identity',
    )
  }
  return process.geteuid()
}

function hasCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { readonly code?: unknown }).code === code
  )
}
