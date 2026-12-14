import { isAbsolute } from 'node:path'
import type { NativeAcpClient } from '../project/grants.js'
import type { InvocationSlots } from '../project/invocation-slots.js'
import {
  type PrivateAcpAgentProvider,
  privateAcpAgentRuntime,
  privateAcpExecutionProjections,
  requirePrivateAcpAgentProvider,
} from './acp-agent-provider.js'
import {
  acpSetupCode,
  isExpectedAcpRefusal,
  markExpectedAcpRefusal,
  PrivateAcpSetupError,
} from './acp-setup-diagnostics.js'
import { openPrivateClaudeAgentProvider } from './claude-agent-provider.js'
import {
  openPrivateCodexAgentProvider,
  PrivateCodexExecutableUnavailableError,
  PrivateCodexLoginUnavailableError,
  PrivateCodexRuntimeUnavailableError,
  PrivateCodexSandboxUnavailableError,
} from './codex-agent-provider.js'
import {
  type PrivateInstalledBunSupport,
  requirePrivateInstalledBunSupport,
} from './installed-bun-support.js'
import { privateLinuxProtectedDestination } from './linux-rootless-backend.js'
import { PrivateNativeAgentExecutableUnavailableError } from './native-agent-executable.js'
import {
  type PrivateNativeAgentRuntimeInspector,
  privateNativeAgentRuntimeInspector,
} from './native-agent-runtime.js'

/** Private operator authority, not a provider registry or a Flow-visible resource. */
export interface PrivateAcpResources {
  readonly kind: 'private-acp-resources/1'
}

/** Package-private fault injection; never selected by project code or exported by Jig. */
export type PrivateAcpClientOpener = (
  client: NativeAcpClient,
  support: PrivateInstalledBunSupport,
  environment: Readonly<Record<string, string | undefined>>,
  projectDirectory: string,
  model?: string,
  authProfile?: string,
  reasoningEffort?: string,
  inspectRuntime?: PrivateNativeAgentRuntimeInspector,
) => Promise<PrivateAcpAgentProvider>

export class PrivateAcpResourceUnavailableError extends Error {
  readonly code: string
  readonly expected: boolean
  readonly overrideRejected: boolean
  constructor(
    readonly slot: string,
    client: NativeAcpClient,
    error?: unknown,
  ) {
    super(`ACP slot ${JSON.stringify(slot)} could not open its selected ${client} runtime`)
    this.name = 'PrivateAcpResourceUnavailableError'
    const stage =
      error instanceof PrivateAcpSetupError
        ? error.stage
        : error instanceof PrivateNativeAgentExecutableUnavailableError ||
            error instanceof PrivateCodexExecutableUnavailableError
          ? 'executable'
          : error instanceof PrivateCodexLoginUnavailableError
            ? 'login'
            : error instanceof PrivateCodexSandboxUnavailableError
              ? 'sandbox'
              : error instanceof PrivateCodexRuntimeUnavailableError
                ? 'installation'
                : undefined
    this.expected = isExpectedAcpRefusal(error)
    this.overrideRejected =
      this.expected &&
      stage === 'executable' &&
      (error instanceof PrivateNativeAgentExecutableUnavailableError ||
        error instanceof PrivateCodexExecutableUnavailableError) &&
      error.overrideRejected
    this.code = stage === undefined ? 'PROJECT_ACP_UNAVAILABLE' : acpSetupCode(client, stage)
  }
}

interface ResourceOwner {
  readonly support: PrivateInstalledBunSupport
  readonly environment: Readonly<Record<string, string | undefined>>
  readonly projectDirectory: string
  readonly clients: Map<string, Promise<PrivateAcpAgentProvider>>
  readonly openClient: PrivateAcpClientOpener
  readonly inspectRuntime: PrivateNativeAgentRuntimeInspector
}
const owners = new WeakMap<PrivateAcpResources, ResourceOwner>()
/** Select a single operator-owned native authentication source; no credential bytes enter a grant. */
export function privateAcpProfileEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
  client: 'codex' | 'claude',
  profile: string,
): Readonly<Record<string, string | undefined>> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(profile) || profile.length > 64)
    throw markExpectedAcpRefusal(new PrivateAcpSetupError('login'))
  const prefix = `JIG_ACP_PROFILE_${profile.toUpperCase().replaceAll('-', '_')}__`
  const shared = [
    'CODEX_HOME',
    'OPENAI_API_KEY',
    'OPENAI_MODEL',
    'OPENAI_BASE_URL',
    'OPENAI_API',
    'CODEX_MODEL',
    'CLAUDE_CODE_OAUTH_TOKEN',
    'CLAUDE_MODEL',
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_AUTH_TOKEN',
    'ANTHROPIC_MODEL',
    'ANTHROPIC_BASE_URL',
  ] as const
  const permitted: Readonly<Record<typeof client, readonly string[]>> = {
    codex: ['CODEX_HOME', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_API'],
    claude: [
      'CLAUDE_CODE_OAUTH_TOKEN',
      'ANTHROPIC_API_KEY',
      'ANTHROPIC_AUTH_TOKEN',
      'ANTHROPIC_BASE_URL',
    ],
  }
  const selected: Record<string, string> = Object.create(null)
  for (const [key, value] of Object.entries(environment)) {
    if (!key.startsWith(prefix)) continue
    const field = key.slice(prefix.length)
    if (!permitted[client].includes(field) || typeof value !== 'string' || value.length === 0)
      throw markExpectedAcpRefusal(new PrivateAcpSetupError('login'))
    selected[field] = value
  }
  const valid =
    client === 'codex'
      ? (selected.CODEX_HOME !== undefined) !== (selected.OPENAI_API_KEY !== undefined) &&
        (selected.OPENAI_API_KEY !== undefined ||
          (selected.OPENAI_BASE_URL === undefined && selected.OPENAI_API === undefined))
      : client === 'claude'
        ? Number(selected.CLAUDE_CODE_OAUTH_TOKEN !== undefined) +
            Number(selected.ANTHROPIC_API_KEY !== undefined) +
            Number(selected.ANTHROPIC_AUTH_TOKEN !== undefined) ===
            1 &&
          (selected.CLAUDE_CODE_OAUTH_TOKEN === undefined ||
            selected.ANTHROPIC_BASE_URL === undefined)
        : false
  if (!valid) throw markExpectedAcpRefusal(new PrivateAcpSetupError('login'))
  const isolated: Record<string, string | undefined> = { ...environment }
  for (const key of shared) delete isolated[key]
  // No profile selectors are passed through to a native client's launch recipe.
  for (const key of Object.keys(isolated))
    if (key.startsWith('JIG_ACP_PROFILE_')) delete isolated[key]
  return Object.freeze({ ...isolated, ...selected })
}

const CLIENT_IDENTITIES = {
  codex: 'openai-codex',
  claude: 'anthropic-claude-code',
} as const

/** Capture operator settings before project loading; do not discover any client yet. */
export function openPrivateAcpResources(
  installedSupport: PrivateInstalledBunSupport,
  environment: Readonly<Record<string, string | undefined>>,
  projectDirectory: string,
  openClient: PrivateAcpClientOpener = openQualifiedClient,
): PrivateAcpResources {
  const support = requirePrivateInstalledBunSupport(installedSupport)
  if (!isAbsolute(projectDirectory) || projectDirectory.includes('\0'))
    throw new TypeError('ACP resources require the fixed absolute project directory')
  const owner = Object.freeze({ kind: 'private-acp-resources/1' as const })
  owners.set(owner, {
    support,
    environment: Object.freeze({ ...environment }),
    projectDirectory,
    clients: new Map(),
    openClient,
    inspectRuntime: privateNativeAgentRuntimeInspector(),
  })
  return owner
}

/** Scope provider and installation observations to one planning or launch operation. */
export function freshPrivateAcpResources(
  owner: PrivateAcpResources | undefined,
): PrivateAcpResources | undefined {
  if (owner === undefined) return undefined
  const state = owners.get(owner)
  if (state === undefined) throw new TypeError('invalid private ACP resource owner')
  return openPrivateAcpResources(
    state.support,
    state.environment,
    state.projectDirectory,
    state.openClient,
  )
}

/** Resolve only this target's admitted clients, without falling back to a global selection. */
export async function selectPrivateAcpResources(
  owner: PrivateAcpResources | undefined,
  slots: InvocationSlots,
  installedSupport: PrivateInstalledBunSupport,
  onRefusal?: (error: PrivateAcpResourceUnavailableError) => void,
): Promise<Readonly<Record<string, PrivateAcpAgentProvider>>> {
  const selected: Record<string, PrivateAcpAgentProvider> = Object.create(null)
  for (const [name, route] of Object.entries(slots).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    if (route.kind !== 'native' || route.native !== 'finite-acp') continue
    const state = owner === undefined ? undefined : owners.get(owner)
    if (
      state === undefined ||
      state.support !== requirePrivateInstalledBunSupport(installedSupport) ||
      route.grant?.kind !== 'acp' ||
      route.grant.client === undefined ||
      !['codex', 'claude'].includes(route.grant.client)
    )
      throw new TypeError('the selected ACP resource has no matching private operator owner')
    const client = route.grant.client
    const { model, authProfile, reasoningEffort } = route.grant
    const key = JSON.stringify([
      client,
      model ?? null,
      authProfile ?? null,
      reasoningEffort ?? null,
    ])
    let provider: PrivateAcpAgentProvider
    try {
      let pending = state.clients.get(key)
      if (pending === undefined) {
        pending = state.openClient(
          client,
          state.support,
          authProfile === undefined
            ? state.environment
            : privateAcpProfileEnvironment(state.environment, client, authProfile),
          state.projectDirectory,
          model,
          authProfile,
          reasoningEffort,
          state.inspectRuntime,
        )
        state.clients.set(key, pending)
      }
      provider = requirePrivateAcpAgentProvider(await pending)
      const runtime = privateAcpAgentRuntime(provider)
      if (
        [
          runtime.sandboxExecutablePath,
          runtime.sandboxAdapterPath,
          ...runtime.readOnlyMounts.map((mount) => mount.destination),
        ].some(privateLinuxProtectedDestination)
      )
        throw new PrivateAcpSetupError('location')
      privateAcpExecutionProjections(installedSupport.runtimeMounts, runtime)
    } catch (error) {
      // Native errors may include private paths or host configuration. Publish only the selection.
      const refusal = new PrivateAcpResourceUnavailableError(name, client, error)
      if (!refusal.expected || onRefusal === undefined) throw refusal
      onRefusal(refusal)
      continue
    }
    if (provider.client !== CLIENT_IDENTITIES[client])
      throw new TypeError('the selected ACP client does not match')
    selected[name] = provider
  }
  return Object.freeze(selected)
}

async function openQualifiedClient(
  client: NativeAcpClient,
  support: PrivateInstalledBunSupport,
  environment: Readonly<Record<string, string | undefined>>,
  projectDirectory: string,
  model?: string,
  authProfile?: string,
  reasoningEffort?: string,
  inspectRuntime?: PrivateNativeAgentRuntimeInspector,
): Promise<PrivateAcpAgentProvider> {
  const open = client === 'codex' ? openPrivateCodexAgentProvider : openPrivateClaudeAgentProvider
  return await open(
    support.releaseRoot,
    environment,
    projectDirectory,
    model,
    authProfile,
    reasoningEffort,
    inspectRuntime,
  )
}
