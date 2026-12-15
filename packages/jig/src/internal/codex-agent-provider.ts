import { constants } from 'node:fs'
import { type FileHandle, lstat, open, readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

import {
  createPrivateAcpAgentProvider,
  type PrivateAcpAgentProvider,
  type PrivateAcpReadOnlyMount,
} from './acp-agent-provider.js'
import {
  checkAcpSetup,
  configuredAcpModel,
  isExpectedAcpRefusal,
  markExpectedAcpRefusal,
  PrivateAcpSetupError,
} from './acp-setup-diagnostics.js'
import { privateMacosKernelPlatform } from './macos-process-controls.js'
import {
  PrivateNativeAgentExecutableUnavailableError,
  resolvePrivateNativeAgentExecutable,
} from './native-agent-executable.js'
import {
  inspectPrivateNativeAgentRuntime,
  type PrivateNativeAgentRuntimeInspector,
} from './native-agent-runtime.js'

const CODEX_CLIENT = 'openai-codex'
const SANDBOX_LAUNCHER_PATH = '/agent/codex-agent-launcher.js'
const SANDBOX_ADAPTER_PATH = '/agent/codex-acp.js'
const HOST_CERTIFICATES_PATH =
  process.platform === 'darwin' ? '/etc/ssl/cert.pem' : '/etc/ssl/certs/ca-certificates.crt'
const SANDBOX_CERTIFICATES_PATH = '/etc/ssl/certs/ca-certificates.crt'
const SANDBOX_CODEX_HOME = '/tmp/codex-home'
const SANDBOX_SUBSCRIPTION_CREDENTIAL_PATH = '/tmp/codex-home/auth.json'
const SANDBOX_REQUIREMENTS_PATH = '/etc/codex/requirements.toml'
const SUBSCRIPTION_EXPIRY_MARGIN_MS = 5 * 60_000
const MAX_CREDENTIAL_BYTES = 64 * 1024 - 4
const MAX_SECRET_BYTES = 16 * 1024
const MAX_BASE_URL_CHARACTERS = 4_096
const SUBSCRIPTION_CREDENTIAL_KEYS = ['OPENAI_API_KEY', 'auth_mode', 'last_refresh', 'tokens']
const SUBSCRIPTION_TOKEN_KEYS = ['access_token', 'account_id', 'id_token', 'refresh_token']
const encoder = new TextEncoder()

export class PrivateCodexLoginUnavailableError extends Error {}
export class PrivateCodexExecutableUnavailableError extends Error {
  constructor(
    message?: string,
    readonly overrideRejected = false,
  ) {
    super(message)
  }
}
export class PrivateCodexSandboxUnavailableError extends Error {}
export class PrivateCodexRuntimeUnavailableError extends Error {}
const decoder = new TextDecoder('utf-8', { fatal: true })
const OPENAI_API_KEY = 'OPENAI_API_KEY'
const OPENAI_MODEL = 'OPENAI_MODEL'
const OPENAI_BASE_URL = 'OPENAI_BASE_URL'
const OPENAI_API = 'OPENAI_API'
const CLIENT_DEFAULT_MODEL = 'client-default'

export const PRIVATE_CODEX_DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1' as const
export const PRIVATE_CODEX_REQUIREMENTS = [
  'allowed_approval_policies = ["on-request"]',
  'allowed_sandbox_modes = ["read-only", "workspace-write"]',
  '',
  '[permissions.filesystem]',
  `deny_read = ["${SANDBOX_SUBSCRIPTION_CREDENTIAL_PATH}"]`,
  '',
].join('\n')

export interface PrivateCodexAgentSupport {
  readonly authProfile?: string
  readonly reasoningEffort?: string
  /** Exact Jig-owned startup launcher selected by trusted host policy. */
  readonly launcherPath: string
  /** Exact official codex-acp adapter selected by trusted host policy. */
  readonly adapterPath: string
  /** Exact native OpenAI Codex executable selected by trusted host policy. */
  readonly executablePath: string
  /** Exact unprivileged Bubblewrap selected for Codex's nested sandbox. */
  readonly nativeBubblewrapPath: string
  readonly nativeBubblewrapSource: 'path' | 'bundled'
  /** Exact shared libraries and wrapped executable, mounted at installation paths. */
  readonly runtimeMounts: readonly PrivateAcpReadOnlyMount[]
  /** Exact host trust bundle selected by the installed Jig host. */
  readonly certificatesPath: string
  /** Exact Linux managed constraints containing PRIVATE_CODEX_REQUIREMENTS. */
  readonly requirementsPath: string
  /** Exact packaged observer, outside the contained native client. */
  readonly macosPreferencesObserverPath?: string
}

export interface PrivateCodexSubscriptionAgentConfiguration extends PrivateCodexAgentSupport {
  /**
   * In-memory external-bearer projection. A canonical Codex auth.json,
   * refresh token, or complete CODEX_HOME is deliberately rejected.
   */
  readonly credential: Uint8Array
  /** Omission lets the installed Codex client select its own default model. */
  readonly model?: string
}

export interface PrivateCodexOpenAIApiAgentConfiguration extends PrivateCodexAgentSupport {
  readonly apiKey: string
  readonly model: string
  /** Exact OpenAI Responses-compatible endpoint selected by trusted host policy. */
  readonly baseURL?: string
}

function requireQualifiedMacCodexPreferences(): void {
  if (process.platform !== 'darwin') return
  try {
    privateMacosKernelPlatform()
  } catch {
    throw new PrivateAcpSetupError('preferences')
  }
}

/**
 * Open the one native Codex flavor selected by trusted host configuration.
 * A complete OpenAI Responses-compatible API configuration selects API-key
 * mode; otherwise Codex consumes the operator's existing ChatGPT subscription
 * projection. Endpoint configuration does not create a distinct provider.
 */
export async function openPrivateCodexAgentProvider(
  releaseRoot: string,
  environment: Readonly<Record<string, string | undefined>> = process.env,
  projectDirectory: string = process.cwd(),
  selectedModel?: string,
  authProfile?: string,
  reasoningEffort?: string,
  inspectRuntime: PrivateNativeAgentRuntimeInspector = inspectPrivateNativeAgentRuntime,
): Promise<PrivateAcpAgentProvider> {
  environment = Object.freeze({ ...environment })
  let executablePath: string
  try {
    executablePath = await resolvePrivateNativeAgentExecutable(
      'codex',
      environment,
      projectDirectory,
    )
  } catch (error) {
    if (error instanceof PrivateAcpSetupError) throw error
    const refusal = new PrivateCodexExecutableUnavailableError(
      'the native Codex executable is unavailable',
      error instanceof PrivateNativeAgentExecutableUnavailableError && error.overrideRejected,
    )
    throw isExpectedAcpRefusal(error) ? markExpectedAcpRefusal(refusal) : refusal
  }
  let runtime: Awaited<ReturnType<typeof inspectPrivateNativeAgentRuntime>>
  try {
    runtime = await inspectRuntime(executablePath, projectDirectory)
  } catch (error) {
    if (error instanceof PrivateAcpSetupError) throw error
    throw new PrivateCodexRuntimeUnavailableError('the Codex installation runtime is unavailable', {
      cause: error,
    })
  }
  requireQualifiedMacCodexPreferences()
  const nativeBubblewrap =
    process.platform === 'darwin'
      ? { path: '/usr/bin/sandbox-exec', source: 'path' as const }
      : await nativeBubblewrapFor(
          executablePath,
          {
            PATH: [runtime.pathPrefix, environment.PATH].filter(Boolean).join(':'),
          },
          projectDirectory,
        )
  const nativeBubblewrapPath = nativeBubblewrap.path
  let bubblewrapRuntime: Awaited<ReturnType<typeof inspectPrivateNativeAgentRuntime>>
  try {
    bubblewrapRuntime = await inspectRuntime(nativeBubblewrapPath, projectDirectory)
    if (bubblewrapRuntime.pathPrefix) throw new Error('wrapped Bubblewrap is unsupported')
  } catch (error) {
    const refusal = new PrivateCodexSandboxUnavailableError(
      'the Codex sandbox runtime is unavailable',
    )
    throw isExpectedAcpRefusal(error) ? markExpectedAcpRefusal(refusal) : refusal
  }
  const mounts = new Map<string, PrivateAcpReadOnlyMount>()
  for (const mount of [...runtime.mounts, ...bubblewrapRuntime.mounts]) {
    const existing = mounts.get(mount.destination)
    if (existing !== undefined && existing.source !== mount.source) {
      throw new PrivateCodexRuntimeUnavailableError('Codex runtime paths conflict')
    }
    mounts.set(mount.destination, mount)
  }
  const support = Object.freeze({
    ...(authProfile === undefined ? {} : { authProfile }),
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
    launcherPath: join(releaseRoot, 'libexec', 'agent', 'codex-agent-launcher.js'),
    adapterPath: join(releaseRoot, 'libexec', 'agent', 'codex-acp.js'),
    executablePath,
    nativeBubblewrapPath,
    nativeBubblewrapSource: nativeBubblewrap.source,
    runtimeMounts: Object.freeze([...mounts.values()]),
    certificatesPath: await ordinaryFile(HOST_CERTIFICATES_PATH, 'host certificate bundle'),
    requirementsPath: join(releaseRoot, 'libexec', 'agent', 'codex-requirements.toml'),
    ...(process.platform === 'darwin'
      ? { macosPreferencesObserverPath: join(releaseRoot, 'libexec', 'macos-codex-preferences') }
      : {}),
  })
  const apiKey = environment[OPENAI_API_KEY]
  const apiModel = environment[OPENAI_MODEL]
  const apiBaseURL = environment[OPENAI_BASE_URL]
  const api = environment[OPENAI_API]
  if (
    apiKey !== undefined ||
    apiModel !== undefined ||
    apiBaseURL !== undefined ||
    api !== undefined
  ) {
    const model = configuredAcpModel(selectedModel ?? apiModel)
    if (model === undefined) throw markExpectedAcpRefusal(new PrivateAcpSetupError('model'))
    if (apiKey === undefined || apiKey.length === 0)
      throw markExpectedAcpRefusal(new PrivateAcpSetupError('api'))
    if (api !== undefined && api !== 'responses') {
      throw markExpectedAcpRefusal(new PrivateAcpSetupError('api'))
    }
    const provider = await checkAcpSetup('api', () =>
      createPrivateCodexOpenAIApiAgentProvider({
        ...support,
        apiKey,
        model,
        ...(apiBaseURL === undefined ? {} : { baseURL: apiBaseURL }),
      }),
    )
    runtime.verifyProvider(provider)
    bubblewrapRuntime.verifyProvider(provider)
    return provider
  }
  const sourceHome = environment.CODEX_HOME ?? join(homedir(), '.codex')
  let credential: Uint8Array
  try {
    credential = await projectPrivateCodexSubscriptionCredential(join(sourceHome, 'auth.json'))
  } catch (error) {
    if (error instanceof PrivateAcpSetupError) throw error
    const refusal = new PrivateCodexLoginUnavailableError('Codex file-backed login is unavailable')
    throw isExpectedAcpRefusal(error) ? markExpectedAcpRefusal(refusal) : refusal
  }
  const model = configuredAcpModel(selectedModel ?? environment.CODEX_MODEL)
  const provider = await createPrivateCodexSubscriptionAgentProvider({
    ...support,
    credential,
    ...(model === undefined ? {} : { model }),
  })
  runtime.verifyProvider(provider)
  bubblewrapRuntime.verifyProvider(provider)
  return provider
}

async function readSubscriptionFile(path: string): Promise<string> {
  const invalid = () => new Error('Codex subscription credential is invalid')
  let file: FileHandle
  try {
    file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code
    if (code === 'ENOENT' || code === 'ENOTDIR')
      throw markExpectedAcpRefusal(new PrivateAcpSetupError('login'))
    if (code === 'ELOOP') throw invalid()
    throw error
  }
  try {
    const before = await file.stat({ bigint: true })
    if (
      !before.isFile() ||
      before.uid !== BigInt(process.getuid?.() ?? -1) ||
      before.nlink !== 1n ||
      (before.mode & 0o077n) !== 0n ||
      before.size > BigInt(MAX_CREDENTIAL_BYTES) ||
      (await realpath(path)) !== path
    )
      throw invalid()

    // Bound the read even if the file grows. Never reopen the checked name for data.
    const bytes = Buffer.alloc(Number(before.size) + 1)
    try {
      let used = 0
      while (used < bytes.length) {
        const { bytesRead } = await file.read(bytes, used, bytes.length - used, used)
        if (bytesRead === 0) break
        used += bytesRead
      }
      const current = await lstat(path, { bigint: true })
      if (
        used !== Number(before.size) ||
        current.dev !== before.dev ||
        current.ino !== before.ino ||
        current.ctimeNs !== before.ctimeNs ||
        current.mtimeNs !== before.mtimeNs ||
        current.size !== before.size ||
        current.mode !== before.mode ||
        current.nlink !== before.nlink ||
        current.uid !== before.uid
      )
        throw invalid()
      return bytes.toString('utf8', 0, used)
    } finally {
      bytes.fill(0)
    }
  } finally {
    await file.close()
  }
}

/**
 * Read the native client's canonical subscription file in trusted host code
 * and retain only a short-lived, non-refreshable bearer projection for the
 * contained Run. The source file itself is never mounted.
 */
export async function projectPrivateCodexSubscriptionCredential(path: string): Promise<Uint8Array> {
  const sourceBytes = await readSubscriptionFile(path)
  let parsed: unknown
  try {
    parsed = JSON.parse(sourceBytes)
  } catch {
    throw markExpectedAcpRefusal(new PrivateAcpSetupError('login'))
  }
  if (
    !isRecord(parsed) ||
    parsed.auth_mode !== 'chatgpt' ||
    parsed.OPENAI_API_KEY !== null ||
    !isRecord(parsed.tokens)
  ) {
    throw markExpectedAcpRefusal(new PrivateAcpSetupError('login'))
  }
  const source = parsed
  const tokens = parsed.tokens
  if (
    !SUBSCRIPTION_CREDENTIAL_KEYS.every((key) => Object.hasOwn(source, key)) ||
    !SUBSCRIPTION_TOKEN_KEYS.every((key) => Object.hasOwn(tokens, key))
  ) {
    throw markExpectedAcpRefusal(new PrivateAcpSetupError('login'))
  }
  if (
    !exactKeys(parsed, SUBSCRIPTION_CREDENTIAL_KEYS) ||
    !exactKeys(parsed.tokens, SUBSCRIPTION_TOKEN_KEYS, ['oauth_provenance', 'login_owner_id'])
  ) {
    throw markExpectedAcpRefusal(new PrivateAcpSetupError('login-layout'))
  }
  // Known native metadata stays opaque and never supplies Run authority or identity.
  // Build the same non-refreshable projection from the bearer and account alone.
  const accessToken = parsed.tokens.access_token
  const accountId = parsed.tokens.account_id
  if (
    typeof accessToken !== 'string' ||
    typeof accountId !== 'string' ||
    typeof parsed.tokens.id_token !== 'string' ||
    typeof parsed.tokens.refresh_token !== 'string'
  ) {
    throw markExpectedAcpRefusal(new PrivateAcpSetupError('login'))
  }
  const projected = encoder.encode(
    JSON.stringify({
      OPENAI_API_KEY: null,
      auth_mode: 'chatgptAuthTokens',
      last_refresh: new Date().toISOString(),
      tokens: {
        access_token: accessToken,
        account_id: accountId,
        id_token: accessToken,
        refresh_token: '',
      },
    }),
  )
  try {
    return requireSubscriptionCredential(projected).bytes
  } catch {
    throw markExpectedAcpRefusal(new PrivateAcpSetupError('login'))
  } finally {
    projected.fill(0)
  }
}

/**
 * Select native Codex with an existing OpenAI subscription. An explicit model
 * is pinned by trusted host policy; omission preserves the native client's
 * own default and sends no model override.
 */
export async function createPrivateCodexSubscriptionAgentProvider(
  value: PrivateCodexSubscriptionAgentConfiguration,
): Promise<PrivateAcpAgentProvider> {
  await requireManagedRequirements(value.requirementsPath)
  const { bytes: credential, secrets } = requireSubscriptionCredential(value.credential)
  const model = value.model
  return await createPrivateAcpAgentProvider({
    client: CODEX_CLIENT,
    ...(value.macosPreferencesObserverPath === undefined
      ? {}
      : { macosCodexPreferencesObserverPath: value.macosPreferencesObserverPath }),
    ...(value.authProfile === undefined ? {} : { authProfile: value.authProfile }),
    model: model ?? CLIENT_DEFAULT_MODEL,
    credentialMode: 'openai-subscription',
    adapterPath: value.launcherPath,
    sandboxAdapterPath: SANDBOX_LAUNCHER_PATH,
    executablePath: value.executablePath,
    sandboxExecutablePath: value.executablePath,
    environment: codexEnvironment(true, model, value),
    configuration: model === undefined ? [] : [{ configId: 'model', value: model }],
    ...codexReasoningEffort(value.reasoningEffort),
    modeId: 'read-only',
    secrets,
    startupInput: frameStartupInput(credential),
    revalidateStartupInput: (): void => {
      const checked = requireSubscriptionCredential(credential)
      checked.bytes.fill(0)
    },
    nestedUserNamespaces: true,
    readOnlyMounts: [
      ...value.runtimeMounts,
      {
        source: value.requirementsPath,
        destination: SANDBOX_REQUIREMENTS_PATH,
        role: 'support',
      },
      {
        source: value.adapterPath,
        destination: SANDBOX_ADAPTER_PATH,
        role: 'support',
      },
      {
        source: value.nativeBubblewrapPath,
        destination: value.nativeBubblewrapPath,
        role: 'support',
      },
      {
        source: value.certificatesPath,
        destination: SANDBOX_CERTIFICATES_PATH,
        role: 'support',
      },
    ],
  })
}

/**
 * Select an exact OpenAI Responses-compatible API endpoint for native Codex.
 * The endpoint and model are stable identity; the credential is supplied by
 * trusted host policy and never becomes a process environment variable.
 */
export async function createPrivateCodexOpenAIApiAgentProvider(
  value: PrivateCodexOpenAIApiAgentConfiguration,
): Promise<PrivateAcpAgentProvider> {
  requireApiKey(value.apiKey)
  const baseURL = requireBaseURL(value.baseURL ?? PRIVATE_CODEX_DEFAULT_OPENAI_BASE_URL)
  await requireManagedRequirements(value.requirementsPath)
  return await createPrivateAcpAgentProvider({
    client: CODEX_CLIENT,
    ...(value.macosPreferencesObserverPath === undefined
      ? {}
      : { macosCodexPreferencesObserverPath: value.macosPreferencesObserverPath }),
    ...(value.authProfile === undefined ? {} : { authProfile: value.authProfile }),
    model: value.model,
    credentialMode: 'openai-responses-api-key',
    adapterPath: value.launcherPath,
    sandboxAdapterPath: SANDBOX_LAUNCHER_PATH,
    executablePath: value.executablePath,
    sandboxExecutablePath: value.executablePath,
    environment: codexEnvironment(false, value.model, value, baseURL),
    configuration: [{ configId: 'model', value: value.model }],
    ...codexReasoningEffort(value.reasoningEffort),
    modeId: 'read-only',
    nestedUserNamespaces: true,
    readOnlyMounts: [
      ...value.runtimeMounts,
      {
        source: value.requirementsPath,
        destination: SANDBOX_REQUIREMENTS_PATH,
        role: 'support',
      },
      {
        source: value.adapterPath,
        destination: SANDBOX_ADAPTER_PATH,
        role: 'support',
      },
      {
        source: value.nativeBubblewrapPath,
        destination: value.nativeBubblewrapPath,
        role: 'support',
      },
      {
        source: value.certificatesPath,
        destination: SANDBOX_CERTIFICATES_PATH,
        role: 'support',
      },
    ],
    secrets: [value.apiKey],
    authentication: {
      identity: {
        method: 'api-key',
        protocol: 'openai-responses',
        baseURL,
      },
      clientAuthCapabilities: { _meta: { gateway: true } },
      request: {
        methodId: 'gateway',
        _meta: {
          gateway: {
            baseUrl: baseURL,
            headers: { Authorization: `Bearer ${value.apiKey}` },
            providerName: 'OpenAI Responses-compatible endpoint',
          },
        },
      },
    },
  })
}

function codexReasoningEffort(value: string | undefined) {
  return value === undefined ? {} : { reasoningEffort: { configId: 'reasoning_effort', value } }
}

function codexEnvironment(
  subscription: boolean,
  model: string | undefined,
  support: PrivateCodexAgentSupport,
  baseURL?: string,
): Readonly<Record<string, string>> {
  return Object.freeze({
    HOME: '/tmp',
    CODEX_CONFIG: JSON.stringify({
      analytics: { enabled: false },
      check_for_update_on_startup: false,
      features: {
        apps: false,
        code_mode: false,
        code_mode_host: false,
        plugins: false,
        remote_plugin: false,
        tool_suggest: false,
      },
      history: { persistence: 'none' },
      log_dir: '/tmp/codex-log',
      ...(model === undefined ? {} : { model }),
      ...(baseURL === undefined
        ? {}
        : {
            model_provider: 'custom-gateway',
            model_providers: {
              'custom-gateway': {
                name: 'OpenAI Responses-compatible endpoint',
                base_url: baseURL,
                wire_api: 'responses',
              },
            },
          }),
      sqlite_home: '/tmp/codex-state',
    }),
    CODEX_HOME: SANDBOX_CODEX_HOME,
    CODEX_PATH: support.executablePath,
    // Keep a bundled fallback off PATH so Codex performs its vendor digest check.
    PATH:
      support.nativeBubblewrapSource === 'bundled'
        ? '/agent'
        : dirname(support.nativeBubblewrapPath),
    CODEX_SQLITE_HOME: '/tmp/codex-state',
    INITIAL_AGENT_MODE: 'read-only',
    ...(subscription ? { JIG_CODEX_STARTUP_INPUT: 'subscription' } : {}),
    NO_BROWSER: '1',
    SSL_CERT_FILE: SANDBOX_CERTIFICATES_PATH,
  })
}

async function nativeBubblewrapFor(
  executablePath: string,
  environment: Readonly<Record<string, string | undefined>>,
  projectDirectory: string,
): Promise<{ readonly path: string; readonly source: 'path' | 'bundled' }> {
  // Codex prefers operator PATH; bundled fallback still keeps its own bytes.
  // Never put an unrelated helper at Codex's vendor-integrity-bound path.
  let system: string | undefined
  try {
    system = await resolvePrivateNativeAgentExecutable('bwrap', environment, projectDirectory)
  } catch (error) {
    if (!isExpectedAcpRefusal(error))
      throw new PrivateCodexSandboxUnavailableError('Codex Bubblewrap could not be verified', {
        cause: error,
      })
    /* No eligible operator helper; check the installation's bundle. */
  }
  if (system !== undefined) {
    if (((await lstat(system)).mode & 0o6000) !== 0) {
      throw new PrivateCodexSandboxUnavailableError('Codex Bubblewrap must be unprivileged')
    }
    return { path: system, source: 'path' }
  }
  const executableDirectory = dirname(executablePath)
  const adjacent = join(executableDirectory, 'codex-resources', 'bwrap')
  const packageResource = join(executableDirectory, '..', 'codex-resources', 'bwrap')
  const candidates =
    basename(executableDirectory) === 'bin'
      ? [packageResource, adjacent]
      : [adjacent, packageResource]
  try {
    for (const candidate of candidates) {
      let path: string
      try {
        path = await exactFile(candidate, 'Codex bundled Bubblewrap')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        continue
      }
      const information = await lstat(path)
      if ((information.mode & 0o6000) !== 0 || (information.mode & 0o111) === 0) {
        throw new PrivateCodexSandboxUnavailableError('Codex bundled Bubblewrap is invalid')
      }
      return { path, source: 'bundled' }
    }
    throw markExpectedAcpRefusal(
      new PrivateCodexSandboxUnavailableError('Codex bundled Bubblewrap is unavailable'),
    )
  } catch (error) {
    if (error instanceof PrivateCodexSandboxUnavailableError) throw error
    throw new PrivateCodexSandboxUnavailableError('Codex bundled Bubblewrap is unavailable')
  }
}

async function ordinaryFile(path: string, label: string): Promise<string> {
  const exact = await realpath(path)
  const information = await lstat(exact)
  if (!information.isFile() || information.isSymbolicLink()) {
    throw new Error(`${label} is invalid`)
  }
  return exact
}

async function requireManagedRequirements(path: string): Promise<void> {
  const exact = await exactFile(path, 'Codex managed requirements')
  const bytes = await readFile(exact, 'utf8')
  if (bytes !== PRIVATE_CODEX_REQUIREMENTS) {
    throw new Error('Codex managed requirements are invalid')
  }
}

function requireSubscriptionCredential(value: Uint8Array): {
  readonly bytes: Uint8Array
  readonly secrets: readonly string[]
} {
  if (
    !(value instanceof Uint8Array) ||
    value.byteLength === 0 ||
    value.byteLength > MAX_CREDENTIAL_BYTES
  ) {
    throw new Error('Codex subscription credential is invalid')
  }
  const bytes = value.slice()
  let parsed: unknown
  try {
    parsed = JSON.parse(decoder.decode(bytes))
  } catch {
    throw new Error('Codex subscription credential is invalid')
  }
  if (
    !isRecord(parsed) ||
    !exactKeys(parsed, SUBSCRIPTION_CREDENTIAL_KEYS) ||
    parsed.auth_mode !== 'chatgptAuthTokens' ||
    parsed.OPENAI_API_KEY !== null ||
    typeof parsed.last_refresh !== 'string' ||
    !Number.isFinite(Date.parse(parsed.last_refresh)) ||
    !isRecord(parsed.tokens) ||
    !exactKeys(parsed.tokens, SUBSCRIPTION_TOKEN_KEYS)
  ) {
    throw new Error('Codex subscription credential is invalid')
  }
  const {
    access_token: accessToken,
    account_id: accountId,
    id_token: idToken,
    refresh_token: refreshToken,
  } = parsed.tokens
  if (
    typeof accessToken !== 'string' ||
    accessToken.length === 0 ||
    encoder.encode(accessToken).byteLength > MAX_SECRET_BYTES ||
    idToken !== accessToken ||
    refreshToken !== '' ||
    typeof accountId !== 'string' ||
    accountId.length === 0 ||
    accountId.length > 1_024 ||
    accountId.includes('\0')
  ) {
    throw new Error('Codex subscription credential is invalid')
  }
  const claims = jwtClaims(accessToken)
  const auth = claims['https://api.openai.com/auth']
  if (
    !Number.isSafeInteger(claims.exp) ||
    (claims.exp as number) * 1_000 < Date.now() + SUBSCRIPTION_EXPIRY_MARGIN_MS ||
    !isRecord(auth) ||
    auth.chatgpt_account_id !== accountId
  ) {
    throw new Error('Codex subscription credential is invalid')
  }
  return {
    bytes,
    secrets: [accessToken, idToken, refreshToken].filter(
      (token): token is string => typeof token === 'string' && token.length > 0,
    ),
  }
}

async function exactFile(path: string, label: string): Promise<string> {
  const exact = await realpath(path)
  const information = await lstat(exact)
  if (exact !== path || !information.isFile() || information.isSymbolicLink()) {
    throw new Error(`${label} is invalid`)
  }
  return exact
}

function frameStartupInput(value: Uint8Array): Uint8Array {
  const framed = new Uint8Array(4 + value.byteLength)
  new DataView(framed.buffer).setUint32(0, value.byteLength, false)
  framed.set(value, 4)
  return framed
}

function jwtClaims(value: string): Record<string, unknown> {
  const pieces = value.split('.')
  if (pieces.length !== 3 || pieces.some((piece) => piece.length === 0)) {
    throw new Error('Codex subscription credential is invalid')
  }
  try {
    const claims = JSON.parse(Buffer.from(pieces[1]!, 'base64url').toString('utf8'))
    if (!isRecord(claims)) throw new Error()
    return claims
  } catch {
    throw new Error('Codex subscription credential is invalid')
  }
}

function exactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  optional: readonly string[] = [],
): boolean {
  const keys = Object.keys(value)
  return (
    expected.every((key) => Object.hasOwn(value, key)) &&
    keys.every((key) => expected.includes(key) || optional.includes(key))
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function requireApiKey(value: string): void {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0') ||
    encoder.encode(value).byteLength > MAX_SECRET_BYTES
  ) {
    throw new Error('the OpenAI Responses API credential is invalid')
  }
}

function requireBaseURL(value: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_BASE_URL_CHARACTERS) {
    throw new Error('the OpenAI Responses API base URL is invalid')
  }
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('the OpenAI Responses API base URL is invalid')
  }
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    throw new Error('the OpenAI Responses API base URL is invalid')
  }
  return url.href.endsWith('/') ? url.href.slice(0, -1) : url.href
}
