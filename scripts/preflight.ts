import { spawnSync } from 'node:child_process'
import { arch, platform, release } from 'node:os'
import { isAbsolute, resolve } from 'node:path'
import { NATIVE_PREREQUISITE_TESTS } from './ci/macos-host-test-shards.mjs'
import QUALIFIED_BUN from './ci/qualified-bun.json' with { type: 'json' }
import { discoverRepositoryTests, filesForTarget, suiteTestFiles } from './ci/suite-inventory.mjs'
import manifest from './ci/test-suites.json'

const repository = resolve(import.meta.dir, '..')
const timeoutMs = 10 * 60_000

export function requireMacHost(host: {
  arch: string
  kernel: string
  build: string
  uid: number | undefined
  bunVersion: string
  bunRevision: string
}) {
  const kernel = /^(\d+)\.\d+\.\d+$/.exec(host.kernel)
  const selected =
    host.arch === 'arm64' &&
    kernel &&
    kernel[0] === host.kernel &&
    Number(kernel[1]) >= 24 &&
    host.build.trim() === host.build &&
    /^[0-9]{2}[A-Z][0-9A-Za-z]{2,15}$/.test(host.build)
  if (!selected || host.uid === undefined || host.uid === 0) {
    throw Error(
      'Native preflight requires an unprivileged operator on native ARM macOS 15+. Use hosted Mac CI for other hosts.',
    )
  }
  if (host.bunVersion !== QUALIFIED_BUN.version || host.bunRevision !== QUALIFIED_BUN.revision) {
    throw Error(
      `Native preflight requires the qualified Bun ${QUALIFIED_BUN.version} revision ${QUALIFIED_BUN.revision}.`,
    )
  }
}

export function nativeTestFiles(files: readonly string[]): string[] {
  const native = suiteTestFiles([...files], ['macos-native'], manifest, 'macos-arm64')
  if (new Set(native).size !== native.length)
    throw Error('Native preflight inventory repeats a test file')
  for (const prerequisite of NATIVE_PREREQUISITE_TESTS) {
    if (!native.includes(prerequisite))
      throw Error(`Native preflight test is missing: ${prerequisite}`)
  }
  return [
    ...NATIVE_PREREQUISITE_TESTS,
    ...native.filter((file) => !NATIVE_PREREQUISITE_TESTS.includes(file)).sort(),
  ]
}

// Retain tool locations and compiler selection, but no ambient model opt-ins,
// API credentials or native-client paths. Test fixtures supply their own peers.
export function testEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {}
  for (const key of [
    'PATH',
    'HOME',
    'TMPDIR',
    'XDG_RUNTIME_DIR',
    'DBUS_SESSION_BUS_ADDRESS',
    'FLOW_NODE',
    'JIG_AUTHORING_NODE_PATH',
    'PYTHON',
    'NO_COLOR',
    'TERM',
  ]) {
    if (source[key] !== undefined) environment[key] = source[key]
  }
  return environment
}

type NodeProbe = (
  selected: string,
  environment: NodeJS.ProcessEnv,
) => {
  status: number | null
  stdout: string
}

export function compilerEnvironment(
  source: NodeJS.ProcessEnv,
  probe: NodeProbe = (selected, environment) =>
    spawnSync(
      selected,
      [
        '-p',
        'JSON.stringify({name:process.release.name,major:Number(process.versions.node.split(".")[0]),bun:!!process.versions.bun,executable:process.execPath})',
      ],
      { env: environment, encoding: 'utf8', timeout: 5000, maxBuffer: 4096 },
    ),
): NodeJS.ProcessEnv {
  const environment = testEnvironment(source)
  const resolved = new Map<string, string>()
  for (const key of ['FLOW_NODE', 'JIG_AUTHORING_NODE_PATH']) {
    const selected = source[key] || source.FLOW_NODE || 'node'
    let executable = resolved.get(selected)
    if (!executable) {
      const result = probe(selected, environment)
      let identity: { name?: unknown; major?: unknown; bun?: unknown; executable?: unknown } = {}
      try {
        identity = JSON.parse(result.stdout) ?? {}
      } catch {}
      if (
        result.status !== 0 ||
        identity.name !== 'node' ||
        typeof identity.major !== 'number' ||
        !Number.isInteger(identity.major) ||
        identity.major < 22 ||
        identity.bun !== false ||
        typeof identity.executable !== 'string' ||
        !isAbsolute(identity.executable)
      ) {
        throw Error(
          `Local preflight requires real Node 22+; cannot resolve ${key} from ${selected}.`,
        )
      }
      executable = identity.executable
      resolved.set(selected, executable)
    }
    environment[key] = executable
  }
  return environment
}

type Execute = (command: string, args: string[], environment: NodeJS.ProcessEnv) => number

export function runNativeTests(
  files: readonly string[],
  environment: NodeJS.ProcessEnv,
  execute: Execute,
  snapshot: () => string,
  report: (message: string) => void,
): number {
  const before = snapshot()
  let status = 0
  try {
    for (const file of files) {
      report(`Native Mac regression check: ${file}`)
      status = execute(process.execPath, ['test', `./${file}`, '--bail=1', '--timeout', '420000'], {
        ...environment,
        JIG_MACOS_PROCESS_TEST: '1',
      })
      if (status !== 0) break
    }
  } finally {
    try {
      const after = snapshot()
      if (after !== before) {
        report(
          'Native preflight changed host ownership residue. Preserve failed fixtures and investigate; do not remove unconfirmed work.',
        )
        report(`Ownership before:\n${before || '(empty)'}\nOwnership after:\n${after || '(empty)'}`)
        if (status === 0) status = 1
      }
    } catch {
      report(
        'Native preflight could not verify final host ownership residue. Preserve failed fixtures and investigate.',
      )
      if (status === 0) status = 1
    }
  }
  if (status === 0)
    report(
      `Native Mac regression checks passed (${files.length} files). Full hosted qualification remains required.`,
    )
  return status
}

function capture(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 5000 })
  if (result.error || result.status !== 0)
    throw Error(`Cannot read native host evidence with ${command}`)
  return result.stdout
}

export function macosOwnershipSnapshot(read = capture) {
  return [
    ...read('/bin/launchctl', ['list'])
      .split('\n')
      .filter((line) => /\borg\.jig\./.test(line))
      .map((line) => `job ${line.trim().split(/\s+/).at(-1)}`),
    ...read('/sbin/mount', [])
      .split('\n')
      .filter((line) => line.includes('jig-') || line.includes(' on /Volumes/Jig-'))
      .map((line) => `mount ${line}`),
    ...read('/bin/ps', ['-axo', 'pid=,command='])
      .split('\n')
      .filter((line) =>
        /macos-native-supervisor|macos-exec|macos-codex-preferences|\/jig-guardian-/.test(line),
      )
      .map((line) => `process ${line.trim().split(/\s+/)[0]}`),
  ]
    .sort()
    .join('\n')
}

function execute(
  command: string,
  args: string[],
  environment: NodeJS.ProcessEnv,
  commandTimeoutMs = timeoutMs,
) {
  const result = spawnSync(command, args, {
    cwd: repository,
    env: environment,
    stdio: 'inherit',
    timeout: commandTimeoutMs,
  })
  if (result.error) console.error(`Preflight could not finish ${command}: ${result.error.message}`)
  return result.status ?? 1
}

export function localTestFiles(
  files: string[],
  profile: 'portable' | 'portable-linux',
  requested: string[],
) {
  const portable = filesForTarget(files, 'source-portable', manifest, profile)
  const protocol = filesForTarget(files, 'source-protocol', manifest, profile)
  if (!requested.length && (!portable.length || !protocol.length))
    throw Error('The local portable and protocol suites must each contain test files.')
  const defaultFiles = [...portable, ...protocol]
  const tooling = new Set<string>(filesForTarget(files, 'quick-checks', manifest))
  const allowed = new Set([
    ...defaultFiles,
    ...filesForTarget(files, 'source-applications', manifest, profile),
    ...tooling,
  ])
  const selected = requested.length
    ? [...new Set(requested.map((file) => file.replace(/^\.\//, '')))]
    : defaultFiles
  for (const file of selected) {
    if (!allowed.has(file) || !/\.[cm]?[jt]sx?$/.test(file) || /[\r\n]/.test(file))
      throw Error(
        `Select an exact local JavaScript or TypeScript test file. Received ${JSON.stringify(file)}.`,
      )
  }
  const usesNode = (file: string) =>
    file.endsWith('.node.mjs') || (tooling.has(file) && file.endsWith('.mjs'))
  return {
    nodeFiles: selected.filter(usesNode).map((file) => `./${file}`),
    bunFiles: selected.filter((file) => !usesNode(file)).map((file) => `./${file}`),
  }
}

function runLocalTests(requested: string[], environment: NodeJS.ProcessEnv) {
  const { nodeFiles, bunFiles } = localTestFiles(
    discoverRepositoryTests(repository, manifest),
    platform() === 'linux' ? 'portable-linux' : 'portable',
    requested,
  )
  if (bunFiles.length) {
    const status = execute(
      process.execPath,
      ['--no-env-file', 'test', '--timeout', '420000', ...bunFiles],
      { ...environment, CI: 'true' },
    )
    if (status !== 0) return status
  }
  if (nodeFiles.length) {
    if (!environment.FLOW_NODE) throw Error('Local Node tests require a verified FLOW_NODE.')
    return execute(environment.FLOW_NODE, ['--test', ...nodeFiles], environment)
  }
  return 0
}

async function main() {
  const mode = process.argv[2] ?? 'all'
  if (mode === 'tests')
    return runLocalTests(process.argv.slice(3), compilerEnvironment(process.env))
  if (mode === 'source') {
    // Preserve the source runner's stage limits; a shell-only timeout cannot
    // establish that its active build or test child has stopped.
    const status = execute(
      'bash',
      [resolve(repository, 'scripts/test-release.sh'), ...process.argv.slice(3)],
      compilerEnvironment(process.env),
      0,
    )
    if (status === 0)
      console.log(
        'Selected source stages passed. Complete native host qualification remains in CI.',
      )
    return status
  }
  if (!['all', 'native'].includes(mode) || process.argv.length > 3)
    throw Error(
      'Usage: just preflight, just test [files], just test-source [options], or package-local just check',
    )
  const mac = platform() === 'darwin'
  if (mac) {
    requireMacHost({
      arch: arch(),
      kernel: release(),
      build: capture('/usr/bin/sw_vers', ['-buildVersion']).trim(),
      uid: process.getuid?.(),
      bunVersion: Bun.version,
      bunRevision: Bun.revision,
    })
  }
  const files = mac ? nativeTestFiles(discoverRepositoryTests(repository, manifest)) : []
  if (mode === 'all') {
    for (const tool of ['just', 'node', 'jq']) {
      if (!Bun.which(tool))
        throw Error(
          `Local preflight requires ${tool} on PATH before building; install the repository development prerequisites.`,
        )
    }
  }
  const environment =
    mac || mode === 'all' ? compilerEnvironment(process.env) : testEnvironment(process.env)
  if (mode === 'all') {
    for (const recipe of ['jig::build', 'test-tooling']) {
      console.log(`Preflight: ${recipe}`)
      const status = execute(
        'just',
        ['--justfile', resolve(repository, 'justfile'), recipe],
        environment,
      )
      if (status !== 0) return status
    }
    console.log('Preflight: test')
    const status = runLocalTests([], environment)
    if (status !== 0) return status
  }
  if (!mac) {
    console.log(
      'Portable checks only on this host; native Mac and delegated Linux coverage require host CI.',
    )
    return 0
  }
  return runNativeTests(files, environment, execute, macosOwnershipSnapshot, console.log)
}

if (import.meta.main) {
  try {
    process.exitCode = await main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Preflight failed')
    process.exitCode = 1
  }
}
