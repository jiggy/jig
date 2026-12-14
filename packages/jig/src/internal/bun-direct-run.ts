import { unavailable } from '../diagnostics.js'
import type { JsonValue } from '../json.js'
import { nativeSlotRoutes } from '../project/invocation-slots.js'
import { OFFLINE_TOOL_LIMITS } from '../project/offline-tool.js'
import {
  type PrivateActivationRequest,
  requirePrivateActivationRequest,
} from '../project/package-resolution.js'
import { CHANNEL_LIMITS, PRESENTATION_CHANNEL_LIMITS } from '../run/channels.js'
import type { PrivateAcpAgentProvider } from './acp-agent-provider.js'
import {
  createPrivateActivationRecipeObservation,
  type PrivateActivationRecipeObservation,
} from './activation-planning.js'
import {
  normalizePrivateBunExecutionArtifact,
  type PrivateBunExecutionArtifact,
  privateBunExecutionArtifact,
} from './bun-execution-layout.js'
import {
  type PrivateExecutionBackend,
  type PrivateExecutionBackendMechanismSupport,
  requirePrivateExecutionBackend,
} from './execution-backend.js'
import { PRIVATE_CAPTURE_LIMITS, PRIVATE_FILE_LIMITS } from './file-input-policy.js'
import { type HttpGrant, type PrivateHttpGrants, selectHttpGrants } from './http-grants.js'
import { privateDomainDigest } from './identity.js'
import {
  type PrivateInstalledBunSupport,
  requirePrivateInstalledBunSupport,
} from './installed-bun-support.js'
import {
  inspectPrivateOfflineToolRuntime,
  type PrivateOfflineToolRuntime,
} from './offline-tool-runtime.js'
import {
  type PrivateAcpResources,
  PrivateAcpResourceUnavailableError,
  selectPrivateAcpResources,
} from './private-acp-resources.js'
import { PROJECT_COMMAND_LIMITS } from './private-project-command.js'
import { RUN_CHECKPOINT_LIMITS } from './private-run-checkpoint.js'
import {
  PRIVATE_ROOT_RESOURCE_POLICY,
  PRIVATE_FLOW_RESOURCE_CEILINGS as RESOURCE_CEILINGS,
} from './root-operation-limits.js'
import { PRIVATE_MAX_ROOT_RUN_TIMEOUT_MS } from './root-run-timeout-policy.js'

const ADAPTER_REVISION = 'private-bun-direct/1'
const DEFAULT_SELECTOR = 'bun'
const PACKAGE_DESTINATION = '/package'
const SCRATCH = '/work'
const BUN_POLICY = Object.freeze(['--no-env-file', '--no-install', '--config=/dev/null'] as const)
const RUNTIME_PREDICATES = Object.freeze([
  'private-process-filesystem/1',
  'private-runtime-devices/1',
] as const)
const authenticRecipes = new WeakSet<object>()

export interface PrivateBunDirectRecipe {
  readonly kind: 'private-bun-direct-recipe/1'
  readonly digest: string
  readonly request: PrivateActivationRequest
  readonly execution: PrivateBunExecutionArtifact
  readonly command: readonly [string, ...string[]]
  readonly runtimeMounts: PrivateInstalledBunSupport['runtimeMounts']
  readonly installedSupport: PrivateInstalledBunSupport
  readonly backend: PrivateExecutionBackend
  readonly mechanismDigest: string
  readonly observation: PrivateActivationRecipeObservation
  readonly sandboxExecutablePath: '/jig-runtime/bun'
  readonly packageDestination: '/package'
  readonly scratch: '/work'
  readonly wallClockCeilingMs: number
  readonly resourceCeilings: typeof RESOURCE_CEILINGS
  readonly bunPolicy: typeof BUN_POLICY
  readonly privateProcessFilesystem: true
  readonly privateRuntimeDevices: true
  readonly http: Readonly<Record<string, HttpGrant>>
  readonly acp: Readonly<Record<string, PrivateAcpAgentProvider>>
  readonly tools: Readonly<Record<string, PrivateOfflineToolRuntime>>
}

interface PrivateBunDirectRunInput {
  readonly request: PrivateActivationRequest
  readonly installedSupport: PrivateInstalledBunSupport
  readonly backend: PrivateExecutionBackend
  readonly execution?: PrivateBunExecutionArtifact
  readonly selector?: string
  readonly httpGrants?: PrivateHttpGrants | undefined
  readonly acpResources?: PrivateAcpResources | undefined
  readonly signal?: AbortSignal | undefined
}

/** Plan one exact, dependency-closed Bun Run. */
export async function planPrivateBunDirectRun(
  input: PrivateBunDirectRunInput,
): Promise<PrivateBunDirectRecipe> {
  const backend = requirePrivateExecutionBackend(input.backend)
  return mintRecipe(input, backend, async () => (await backend.observeMechanism()).support)
}

/** Observe one current mechanism for one Candidate. Launch still makes its own observation. */
export function privateBunReviewPlanner(
  input: Omit<PrivateBunDirectRunInput, 'request' | 'execution' | 'selector'>,
): (
  request: PrivateActivationRequest,
  execution: PrivateBunExecutionArtifact,
) => Promise<PrivateBunDirectRecipe> {
  const backend = requirePrivateExecutionBackend(input.backend)
  let observed: Promise<PrivateExecutionBackendMechanismSupport> | undefined
  const observe = () => (observed ??= backend.observeMechanism().then(({ support }) => support))
  return (request, execution) => mintRecipe({ ...input, request, execution }, backend, observe)
}

async function mintRecipe(
  input: PrivateBunDirectRunInput,
  backend: PrivateExecutionBackend,
  observeSupport: () => Promise<PrivateExecutionBackendMechanismSupport>,
): Promise<PrivateBunDirectRecipe> {
  const fields = await describePrivateBunDirectRun(input, observeSupport)
  const recipe = Object.freeze({ ...fields, backend })
  authenticRecipes.add(recipe)
  return recipe
}

/** Same recipe identity as planning, without manufacturing an executable recipe. */
export async function inspectPrivateBunDirectIdentity(
  input: Omit<Parameters<typeof planPrivateBunDirectRun>[0], 'backend'>,
  support: PrivateExecutionBackendMechanismSupport,
): Promise<{ readonly digest: string; readonly observationDigest: string }> {
  const fields = await describePrivateBunDirectRun(input, async () => support)
  return { digest: fields.digest, observationDigest: fields.observation.digest }
}

async function describePrivateBunDirectRun(
  input: Omit<Parameters<typeof planPrivateBunDirectRun>[0], 'backend'>,
  observeSupport: () => Promise<PrivateExecutionBackendMechanismSupport>,
): Promise<Omit<PrivateBunDirectRecipe, 'backend'>> {
  const request = requirePrivateActivationRequest(input.request)
  const installedSupport = requirePrivateInstalledBunSupport(input.installedSupport)
  const execution = normalizePrivateBunExecutionArtifact(
    input.execution ?? privateBunExecutionArtifact(request.package),
  )
  const selector = input.selector ?? DEFAULT_SELECTOR
  if (
    request.mode !== 'run' ||
    !['FLOW.ts', 'FLOW.md'].includes(request.entrypoint.path) ||
    !['ts', 'md'].includes(request.entrypoint.suffix) ||
    (request.entrypoint.selector !== undefined && request.entrypoint.selector !== selector)
  ) {
    throw new TypeError('private Bun recipe requires one matching FLOW.ts or FLOW.md activation')
  }
  if (
    request.entrypoint.suffix === 'md' &&
    (execution.package.digest !== request.package.digest ||
      execution.layout.flowRoot !== '' ||
      execution.layout.aliases.length !== 0)
  )
    throw new TypeError(
      'Markdown runs use only their captured package, without dependency preparation',
    )
  if (request.target.kind === 'flow') {
    if (Object.keys(request.settings).length !== 0) {
      throw new TypeError('private Bun direct Flow recipe requires zero configuration')
    }
  }
  const nativeRoutes = nativeSlotRoutes(request.slots)
  let acp: Readonly<Record<string, PrivateAcpAgentProvider>>
  try {
    acp = await selectPrivateAcpResources(input.acpResources, request.slots, installedSupport)
  } catch (error) {
    unavailable(
      error instanceof PrivateAcpResourceUnavailableError ? error.code : 'PROJECT_ACP_UNAVAILABLE',
      error instanceof PrivateAcpResourceUnavailableError
        ? error.message
        : 'the target requires private operator resources for its selected ACP grants',
      `${request.packagePath}/${request.entrypoint.path}`,
      error instanceof PrivateAcpResourceUnavailableError
        ? `/slots/${error.slot.replace(/~/g, '~0').replace(/\//g, '~1')}`
        : undefined,
    )
  }
  let http: Readonly<Record<string, HttpGrant>>
  const usesHttp = nativeRoutes.some(({ native }) => native === 'http-request')
  try {
    http = selectHttpGrants(input.httpGrants, request.slots)
    if (usesHttp && Object.keys(http).length === 0) throw new Error('missing resource')
    if (!usesHttp && Object.keys(http).length !== 0) throw new Error('undeclared resource')
  } catch {
    unavailable(
      'PROJECT_HTTP_UNAVAILABLE',
      'configure matching slot grants and selected bearer environment variables before review',
      `${request.packagePath}/${request.entrypoint.path}`,
    )
  }
  const toolSlots = Object.entries(request.slots).filter(
    ([, route]) => route.kind === 'native' && route.native === 'offline-tool',
  )
  const tools: Record<string, PrivateOfflineToolRuntime> = Object.create(null)
  for (const [slot, route] of toolSlots) {
    if (route.kind !== 'native' || route.grant?.kind !== 'tool')
      throw new TypeError('missing offline tool grant')
    try {
      tools[slot] = await inspectPrivateOfflineToolRuntime(route.grant, input.signal)
    } catch {
      input.signal?.throwIfAborted()
      unavailable(
        'PROJECT_TOOL_UNAVAILABLE',
        'provision the reviewed runtime in a system-managed Linux Nix store before review',
        `${request.packagePath}/${request.entrypoint.path}`,
        `/slots/${slot}`,
      )
    }
  }
  const support = await observeSupport()
  const { digest, observation } = directIdentity(
    request,
    execution,
    installedSupport,
    { artifactDigest: support.trustedSupervisorDigest, revision: support.kind },
    support.digest,
    http,
    acp,
    tools,
    selector,
  )
  const recipe = Object.freeze({
    kind: 'private-bun-direct-recipe/1' as const,
    digest,
    request,
    execution,
    http,
    acp,
    tools: Object.freeze(tools),
    installedSupport,
    runtimeMounts: Object.freeze([
      ...installedSupport.runtimeMounts,
      ...(request.entrypoint.suffix === 'md'
        ? [
            {
              source: installedSupport.markdownRuntimePath,
              destination: installedSupport.sandboxMarkdownRuntimePath,
            },
          ]
        : []),
    ]),
    mechanismDigest: support.digest,
    observation,
    sandboxExecutablePath: installedSupport.sandboxExecutablePath,
    packageDestination: PACKAGE_DESTINATION,
    command: Object.freeze([
      installedSupport.sandboxExecutablePath,
      ...BUN_POLICY,
      ...(request.entrypoint.suffix === 'md' ? [installedSupport.sandboxMarkdownRuntimePath] : []),
      `${PACKAGE_DESTINATION}/${execution.layout.flowRoot ? `${execution.layout.flowRoot}/` : ''}${request.entrypoint.path}`,
    ]) as readonly [string, ...string[]],
    scratch: SCRATCH,
    wallClockCeilingMs: PRIVATE_MAX_ROOT_RUN_TIMEOUT_MS,
    resourceCeilings: RESOURCE_CEILINGS,
    bunPolicy: BUN_POLICY,
    privateProcessFilesystem: true,
    privateRuntimeDevices: true,
  })
  return recipe
}

export function requirePrivateBunDirectRecipe(value: unknown): PrivateBunDirectRecipe {
  if (value === null || typeof value !== 'object' || !authenticRecipes.has(value)) {
    throw new TypeError('Bun recipe was not produced by the private planner')
  }
  return value as PrivateBunDirectRecipe
}

/** Recompute historical identity under a current authentic environment for display only.
 * Never creates an executable recipe, changes approval, or rediscovers a client.
 * Callers must first establish identical recipient routes.
 */
export function inspectPrivateBunDirectIdentityWithCurrentEnvironment(
  value: PrivateBunDirectRecipe,
  retainedRequest: PrivateActivationRequest,
  retainedExecution: PrivateBunExecutionArtifact,
): { readonly digest: string; readonly observationDigest: string } {
  const current = requirePrivateBunDirectRecipe(value)
  const request = requirePrivateActivationRequest(retainedRequest)
  const execution = normalizePrivateBunExecutionArtifact(retainedExecution)
  const identity = directIdentity(
    request,
    execution,
    current.installedSupport,
    current.observation.backend,
    current.mechanismDigest,
    current.http,
    current.acp,
    current.tools,
    request.entrypoint.selector ?? DEFAULT_SELECTOR,
  )
  return { digest: identity.digest, observationDigest: identity.observation.digest }
}

function directIdentity(
  request: PrivateActivationRequest,
  execution: PrivateBunExecutionArtifact,
  installedSupport: PrivateInstalledBunSupport,
  backendIdentity: PrivateActivationRecipeObservation['backend'],
  mechanismDigest: string,
  http: Readonly<Record<string, HttpGrant>>,
  acp: Readonly<Record<string, PrivateAcpAgentProvider>>,
  tools: Readonly<Record<string, PrivateOfflineToolRuntime>>,
  selector: string,
): { readonly digest: string; readonly observation: PrivateActivationRecipeObservation } {
  const adapterDigest = privateDomainDigest('JIG-Private-Bun-Direct-Adapter/1', {
    revision: ADAPTER_REVISION,
    installedSupportDigest: installedSupport.digest,
  })
  const adapter = Object.freeze({ artifactDigest: adapterDigest, revision: ADAPTER_REVISION })
  const inspectionDigest = privateDomainDigest('JIG-Private-Bun-Inspection/1', {
    package: request.package,
    execution,
    entrypoint: request.entrypoint,
    selector,
  } as unknown as JsonValue)
  const authorityDigest = privateDomainDigest('JIG-Private-Bun-Authority/1', {
    attachments: request.attachments,
    ...(request.boundAttachments === undefined
      ? {}
      : { boundAttachments: request.boundAttachments }),
    slots: request.slots,
    http,
  } as unknown as JsonValue)
  const launchEnvelopeDigest = logicalLaunchDigest(
    request,
    execution,
    installedSupport,
    { digest: mechanismDigest },
    http,
    acp,
    tools,
  )
  const observation = createPrivateActivationRecipeObservation({
    requestDigest: request.digest,
    adapter,
    toolchainDigest: installedSupport.digest,
    inspectionDigest,
    launchPlanner: adapter,
    backend: backendIdentity,
    launchEnvelopeDigest,
    installedSupportDigest: installedSupport.digest,
    runtimePredicates: [],
    requestedAuthorityDigest: authorityDigest,
    wouldGrantAuthorityDigest: authorityDigest,
    plannedAuthorityDigest: authorityDigest,
  })
  const identity = Object.freeze({
    kind: 'private-bun-direct-recipe/1' as const,
    requestDigest: request.digest,
    installedSupportDigest: installedSupport.digest,
    mechanismDigest,
    observationDigest: observation.digest,
  })
  return {
    digest: privateDomainDigest(
      'JIG-Private-Bun-Direct-Recipe/1',
      identity as unknown as JsonValue,
    ),
    observation,
  }
}

function logicalLaunchDigest(
  request: PrivateActivationRequest,
  execution: PrivateBunExecutionArtifact,
  installedSupport: PrivateInstalledBunSupport,
  mechanism: Pick<PrivateExecutionBackendMechanismSupport, 'digest'>,
  http: Readonly<Record<string, HttpGrant>>,
  acp: Readonly<Record<string, PrivateAcpAgentProvider>>,
  tools: Readonly<Record<string, PrivateOfflineToolRuntime>>,
): string {
  return privateDomainDigest('JIG-Private-Bun-Logical-Launch/1', {
    requestDigest: request.digest,
    package: request.package,
    execution,
    entrypoint: request.entrypoint,
    installedSupportDigest: installedSupport.digest,
    executableDigest: installedSupport.executableDigest,
    backendMechanismDigest: mechanism.digest,
    packageDestination: PACKAGE_DESTINATION,
    scratch: SCRATCH,
    resourceCeilings: RESOURCE_CEILINGS,
    wallClockCeilingMs: PRIVATE_MAX_ROOT_RUN_TIMEOUT_MS,
    rootResourcePolicy: PRIVATE_ROOT_RESOURCE_POLICY,
    channelLimits: CHANNEL_LIMITS,
    presentationChannelLimits: PRESENTATION_CHANNEL_LIMITS,
    http,
    acp: Object.fromEntries(Object.entries(acp).map(([slot, provider]) => [slot, provider.digest])),
    ...(Object.keys(tools).length === 0
      ? {}
      : {
          tools: Object.fromEntries(
            Object.entries(tools).map(([slot, tool]) => [slot, tool.digest]),
          ),
          toolLimits: OFFLINE_TOOL_LIMITS,
        }),
    environment: Object.freeze({
      LD_LIBRARY_PATH: '/jig-runtime/lib',
    }),
    bunPolicy: BUN_POLICY,
    runtimePredicates: RUNTIME_PREDICATES,
    fileProfile: {
      inputBytes: PRIVATE_CAPTURE_LIMITS.input,
      inputFiles: PRIVATE_FILE_LIMITS.files,
      outputBytes: PRIVATE_CAPTURE_LIMITS.output,
      invocationScoped: true,
    },
    slots: request.slots,
    ...(nativeSlotRoutes(request.slots).some((route) => route.native === 'project-command')
      ? { commandLimits: PROJECT_COMMAND_LIMITS }
      : {}),
    ...(nativeSlotRoutes(request.slots).some(
      (route) => route.native === 'run-checkpoint' || route.native === 'child-checkpoint',
    )
      ? {
          checkpointLimits: RUN_CHECKPOINT_LIMITS,
          checkpointScope: 'invocation',
          checkpointRetrieval: 'settled-direct-child',
        }
      : {}),
  } as unknown as JsonValue)
}
