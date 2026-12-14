import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { settleTestCommand } from '../fixtures/bounded-command.js'
import { startHostTestTiming } from '../fixtures/host-test-timing.mjs'
import { caller, cli, contract, peer } from '../fixtures/installed-provider.js'
import {
  profilePhaseSummary,
  reportHostTestProfile,
  reviewCommandEnvironment,
} from '../fixtures/private-profile-diagnostics.js'

if (
  !(
    (process.platform === 'linux' && process.env.JIG_LINUX_ROOTLESS_HOSTILE === '1') ||
    (process.platform === 'darwin' && process.env.JIG_MACOS_PROCESS_TEST === '1')
  )
) {
  throw new Error(
    'This suite requires JIG_LINUX_ROOTLESS_HOSTILE=1 on Linux or JIG_MACOS_PROCESS_TEST=1 on macOS',
  )
}

test('installed review charges one prepared tree shared by 22 workspace Flow selectors', async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'jig-shared-preparation-')))
  const workspace = join(directory, 'workspace')
  const profile = join(directory, 'review.jsonl')
  const selectors = Array.from({ length: 22 }, (_, index) => `fixture-flow-${index + 1}`)
  const put = async (path: string, value: unknown) => {
    const file = join(workspace, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, typeof value === 'string' ? value : JSON.stringify(value))
  }
  let passed = false
  try {
    await put('package.json', {
      name: 'shared-review-fixture',
      private: true,
      workspaces: ['packages/*', 'app'],
    })
    await put('app/package.json', {
      name: 'shared-review-app',
      private: true,
      dependencies: Object.fromEntries(selectors.map((name) => [name, 'workspace:*'])),
    })
    await put(
      'app/jig.ts',
      `import { defineJig } from '@jigging/jig'
export default defineJig(${JSON.stringify({
        flows: selectors.map((name) => `npm:${name}`),
        limits: { dependencies: { maxPreparations: 1 } },
      })})`,
    )
    await put('packages/shared/package.json', {
      name: 'fixture-shared',
      version: '1.0.0',
      exports: './index.ts',
      files: ['index.ts', 'payload.bin'],
    })
    await put('packages/shared/index.ts', 'export const value = 42\n')
    await put('packages/shared/payload.bin', '')
    await truncate(join(workspace, 'packages/shared/payload.bin'), 12 * 1024 * 1024)
    for (const name of selectors) {
      await put(`packages/${name}/package.json`, {
        name,
        version: '1.0.0',
        dependencies: { 'fixture-shared': 'workspace:*' },
      })
      await put(
        `packages/${name}/FLOW.ts`,
        'import { value } from "fixture-shared"\nexport default () => value\n',
      )
    }
    execFileSync(
      process.execPath,
      ['--no-env-file', 'install', '--ignore-scripts', '--lockfile-only'],
      {
        cwd: workspace,
        timeout: 15_000,
      },
    )
    const lock = join(workspace, 'bun.lock')
    const before = await readFile(lock)
    const env = reviewCommandEnvironment('review', profile, { ...process.env, NO_COLOR: '1' })
    delete env.JIG_LIMITS_DEPENDENCIES_MAX_PREPARATIONS
    delete env.JIG_LIMITS_DEPENDENCIES_MAX_PREPARED_FILES
    delete env.JIG_LIMITS_DEPENDENCIES_MAX_PREPARED_BYTES
    const review = Bun.spawn([cli, 'review', 'app', '--details'], {
      cwd: workspace,
      env,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const result = await settleTestCommand(review, {
      evidence: join(directory, 'review.command'),
      timeoutMs: 210_000,
    })
    const output = result.stdout + result.stderr
    expect(result.code, output).toBe(2)
    expect(output).toContain('Targets after approval: 22 ready, 0 unavailable.')
    expect(output).toContain('Diagnostic code: JIG_APPROVAL_REQUIRED')
    const events = (await readFile(profile, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((event) => event.phase === 'dependency-preparation' && event.kind === 'end')
    expect(events).toMatchObject([{ outcome: 'returned' }])
    expect(events).toHaveLength(1)
    expect(await readFile(lock)).toEqual(before)
    await expect(stat(join(workspace, 'app', 'jig.lock'))).rejects.toMatchObject({ code: 'ENOENT' })
    passed = true
  } finally {
    if (passed) await rm(directory, { recursive: true, force: true })
    else console.error(`Preserved shared-preparation review fixture: ${directory}`)
  }
}, 240_000)

for (const location of ['member', 'root', 'nested'] as const) {
  test(`installed CLI reviews and runs a workspace dependency (application: ${location})`, async () => {
    const rootApplication = location === 'root'
    const nested = location === 'nested'
    const directory = await mkdtemp(join(tmpdir(), 'jig-npm-consumer-'))
    const setupTiming = startHostTestTiming('workspace', 'setup')
    const evidence = await realpath(await mkdtemp(join(tmpdir(), 'jig-workspace-review-profile-')))
    // Keep command interruption, exit escalation and pipe drain inside the
    // existing 240-second case allowance, including the original cancellation.
    const commandDeadline = performance.now() + 220_000
    let sequence = 0
    const put = async (path: string, value: unknown) => {
      await mkdir(dirname(join(directory, path)), { recursive: true })
      await writeFile(
        join(directory, path),
        typeof value === 'string' ? value : JSON.stringify(value),
      )
    }
    const project = rootApplication ? directory : join(directory, 'apps/consumer')
    const putApp = (path: string, value: unknown) =>
      put(rootApplication ? path : `apps/consumer/${path}`, value)
    const expectPreparation = async (preparations: number, assemblies: number) => {
      const phases = (await readFile(join(evidence, `${sequence}.review.jsonl`), 'utf8'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as { phase?: string; kind: string })
      const starts = (phase: string) =>
        phases.filter((event) => event.phase === phase && event.kind === 'start').length
      expect(starts('dependency-preparation')).toBe(preparations)
      expect(starts('dependency-assembly')).toBe(assemblies)
    }
    const run = async (args: string[], interrupt = false, currentDirectory = project) => {
      const commandTiming = startHostTestTiming(
        'workspace',
        args[0] === 'review'
          ? 'review-command'
          : args[0] === 'run'
            ? 'run-command'
            : 'inspect-command',
      )
      const timeoutMs = commandDeadline - performance.now()
      if (timeoutMs <= 0) throw new Error('Workspace consumer command allowance exhausted')
      const env = reviewCommandEnvironment(args[0], join(evidence, `${++sequence}.review.jsonl`), {
        ...process.env,
        NO_COLOR: '1',
      })
      const child = Bun.spawn([cli, ...args], {
        cwd: currentDirectory,
        env,
        stdin: 'ignore',
        stdout: 'pipe',
        stderr: 'pipe',
      })
      // The host may retain Flow stderr until settlement, so it is not a
      // reliable signal that the held Run is still active.
      let interruptEvidence: { sent: boolean; error?: string } | undefined
      const interruptionTiming = interrupt
        ? startHostTestTiming('workspace', 'interruption-wait')
        : undefined
      const interruptTimer = interrupt
        ? setTimeout(() => {
            try {
              process.kill(child.pid, 'SIGTERM')
              interruptEvidence = { sent: true }
              interruptionTiming?.()
            } catch (error) {
              interruptEvidence = {
                sent: false,
                error: error instanceof Error ? error.message : String(error),
              }
              interruptionTiming?.('failed')
            }
          }, 20_000)
        : undefined
      let collected = false
      try {
        const {
          code: exit,
          stdout,
          stderr,
        } = await settleTestCommand(child, {
          evidence: join(evidence, `${sequence}.command`),
          timeoutMs,
        })
        collected = true
        if (env.JIG_PRIVATE_PROFILE_FILE !== undefined)
          await reportHostTestProfile('workspace', 'review', env.JIG_PRIVATE_PROFILE_FILE)
        const profile =
          exit !== 0 && env.JIG_PRIVATE_PROFILE_FILE !== undefined
            ? await profilePhaseSummary(env.JIG_PRIVATE_PROFILE_FILE, 'review')
            : undefined
        return {
          exit,
          stdout,
          stderr: `${stderr}${profile === undefined ? '' : `\nReview phases: ${profile}`}`,
          interruptEvidence,
        }
      } finally {
        if (interruptTimer !== undefined) clearTimeout(interruptTimer)
        commandTiming(collected ? 'returned' : 'failed')
      }
    }
    let passed = false
    try {
      await put('package.json', {
        private: true,
        workspaces: ['apps/*', 'packages/*', ...(nested ? ['apps/*/flows/*'] : [])],
        patchedDependencies: { 'is-number@6.0.0': 'patches/is-number.patch' },
        ...(rootApplication
          ? { name: 'consumer', type: 'module', dependencies: { 'echo-method': 'workspace:*' } }
          : {}),
      })
      await put(
        'patches/is-number.patch',
        [
          'diff --git a/jig-patch.js b/jig-patch.js',
          'new file mode 100644',
          '--- /dev/null',
          '+++ b/jig-patch.js',
          '@@ -0,0 +1 @@',
          '+module.exports = "captured patch";',
          '',
        ].join('\n'),
      )
      if (!rootApplication)
        await putApp('package.json', {
          name: 'consumer',
          type: 'module',
          dependencies: { 'echo-method': nested ? '1.0.0' : 'workspace:*' },
          ...(nested ? { workspaces: ['flows/*'] } : {}),
        })
      await putApp(
        'jig.ts',
        `import {defineJig,discover} from '@jigging/jig'; export default defineJig({ flows:discover('flows'),bindings:discover('bindings'), defaultProviders: { 'https://example.org/contracts/echo': 'npm:echo-method' } });`,
      )
      await putApp(
        'flows/caller/FLOW.ts',
        nested
          ? `import {marker} from 'workspace-context'; if(marker !== 'outer workspace') throw new Error('wrong workspace source');\n${caller}`
          : caller,
      )
      if (nested) {
        await putApp('flows/caller/package.json', {
          name: 'echo-caller',
          type: 'module',
          dependencies: { 'workspace-context': '0.0.0-alpha.999999' },
        })
        await put('packages/context/package.json', {
          name: 'workspace-context',
          version: '0.0.0-alpha.999999',
          type: 'module',
          exports: './index.js',
        })
        await put('packages/context/index.js', 'export const marker = "outer workspace"')
      }
      await putApp('flows/caller/FLOW.meta.json', {
        uses: { worker: { contract: './echo.json' } },
      })
      await putApp('flows/caller/echo.json', contract)
      await putApp(
        'bindings/echo.ts',
        `import {defineBinding} from '@jigging/jig'; export default defineBinding({package:'npm:echo-method'});`,
      )
      await put('packages/echo/package.json', {
        name: 'echo-method',
        version: '1.0.0',
        type: 'module',
        files: ['FLOW.ts', 'FLOW.contract.json', 'PROMPT.md'],
        dependencies: { 'is-number': '6.0.0' },
      })
      await put('packages/echo/FLOW.ts', peer)
      await put('packages/echo/FLOW.contract.json', contract)
      await put('packages/echo/PROMPT.md', 'original prompt\n')
      setupTiming()
      // Source selections are relative to the CLI cwd, independently of its project argument.
      const review = await run(
        [
          'review',
          rootApplication ? '.' : 'apps/consumer',
          '--source-root',
          'packages',
          '--yes',
          '--allow-resolution-network',
        ],
        false,
        directory,
      )
      expect(review.exit, review.stdout + review.stderr).toBe(0)
      if (location === 'member') {
        expect(await run(['review', '--yes'])).toMatchObject({ exit: 0 })
        await expectPreparation(0, 0)
        // A caller code edit uses the already approved npm provider preparation.
        await putApp('flows/caller/FLOW.ts', `// caller source edit\n${caller}`)
        expect(await run(['review', '--yes'])).toMatchObject({ exit: 0 })
        await expectPreparation(0, 0)
        // A selected provider resource edit reassembles only its source.
        await put('packages/echo/PROMPT.md', 'revised prompt\n')
        expect(await run(['review', '--yes'])).toMatchObject({ exit: 0 })
        await expectPreparation(0, 1)
        await putApp(
          'jig.ts',
          `import {defineJig,discover} from '@jigging/jig'; export default defineJig({ flows:discover('flows'),bindings:discover('bindings'), defaultProviders: { 'https://example.org/contracts/echo': 'binding:echo' } });`,
        )
        expect(await run(['review', '--yes'])).toMatchObject({ exit: 0 })
        await expectPreparation(0, 0)
      }
      const result = await run([
        'run',
        'npm:echo-method',
        '--input',
        '"declared package"',
        '--timeout',
        '120s',
        '--json',
      ])
      expect(result.exit, result.stdout + result.stderr).toBe(0)
      expect(JSON.parse(result.stdout)).toMatchObject({
        status: 'succeeded',
        outcome: 'done',
        output: 'declared package',
      })
      for (const target of ['binding:echo', 'flow:flows/caller']) {
        const invoked = await run([
          'run',
          target,
          '--input',
          '"through selected provider"',
          '--timeout',
          '120s',
          '--json',
        ])
        expect(invoked.exit, invoked.stdout + invoked.stderr).toBe(0)
        expect(JSON.parse(invoked.stdout)).toMatchObject({
          status: 'succeeded',
          output: 'through selected provider',
        })
        expect(JSON.parse(invoked.stdout).runDiagnostics.entries).toContainEqual({
          operations: target === 'flow:flows/caller' ? ['echo'] : [],
          stderr: 'dependency diagnostic\n',
          stderrBytes: 22,
          stderrTruncated: false,
        })
      }
      const cancelled = await run(
        ['run', 'npm:echo-method', '--input', '"hold"', '--timeout', '120s', '--json'],
        true,
      )
      expect(cancelled.interruptEvidence).toEqual({ sent: true })
      expect(cancelled.exit, cancelled.stderr).toBe(2)
      expect(JSON.parse(cancelled.stdout)).toMatchObject({
        status: 'failed',
        code: 'CANCELLED',
        command: { status: 'interrupted' },
      })
      const inspect = await run(['inspect', 'npm:echo-method', '--json'])
      expect(inspect.exit, inspect.stderr).toBe(0)
      expect(JSON.parse(inspect.stdout)).toMatchObject({
        target: 'npm:echo-method',
        contract: { id: contract.id },
      })
      const before = await readFile(join(project, 'jig.lock'), 'utf8')
      const originalPatch = await readFile(join(directory, 'patches/is-number.patch'), 'utf8')
      await put('packages/echo/FLOW.ts', 'throw new Error("unreviewed source must not run")')
      await put('patches/is-number.patch', 'unreviewed patch must not replace retained bytes')
      const pinned = await run([
        'run',
        'npm:echo-method',
        '--input',
        '"retained"',
        '--timeout',
        '120s',
        '--json',
      ])
      expect(pinned.exit, pinned.stdout + pinned.stderr).toBe(0)
      expect(JSON.parse(pinned.stdout)).toMatchObject({ output: 'retained' })
      expect(await readFile(join(project, 'jig.lock'), 'utf8')).toBe(before)
      await put('patches/is-number.patch', originalPatch)
      if (location === 'member') {
        await put(
          'packages/echo/FLOW.ts',
          peer.replace('output:request.params.input', 'output:"edited: " + request.params.input'),
        )
        expect(await run(['review', '--yes'])).toMatchObject({ exit: 0 })
        await expectPreparation(0, 1)
        const edited = await run(['run', 'flow:flows/caller', '--input', '"provider"', '--json'])
        expect(edited.exit, edited.stdout + edited.stderr).toBe(0)
        expect(JSON.parse(edited.stdout)).toMatchObject({ output: 'edited: provider' })
      }
      // Registry preparation and patch pinning are proved above. Author and
      // repair stale locks with local workspaces, without resolving npm again.
      const workspaceManifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
      delete workspaceManifest.patchedDependencies
      await put('package.json', workspaceManifest)
      const peerManifest = JSON.parse(
        await readFile(join(directory, 'packages/echo/package.json'), 'utf8'),
      )
      delete peerManifest.dependencies
      await put('packages/echo/package.json', peerManifest)
      if (rootApplication) {
        await put('packages/lock-repair-helper/package.json', {
          name: 'lock-repair-helper',
          version: '1.0.0',
          type: 'module',
          exports: './index.js',
        })
        await put(
          'packages/lock-repair-helper/index.js',
          'export const marker = "local dependency"',
        )
      }
      // Review retains its generated lock privately; an authored stale lock
      // must be created through Bun before changing the manifest.
      execFileSync(
        process.execPath,
        ['--no-env-file', 'install', '--lockfile-only', '--ignore-scripts', '--config=/dev/null'],
        {
          cwd: directory,
          timeout: 30_000,
          stdio: 'pipe',
        },
      )
      const manifest = JSON.parse(await readFile(join(project, 'package.json'), 'utf8'))
      const changedManifest = { ...manifest, name: 'changed-without-updating-lock' }
      if (rootApplication) {
        const authoredLock = await readFile(join(directory, 'bun.lock'), 'utf8')
        await putApp('package.json', { ...changedManifest, version: '2.0.0' })
        const metadataReview = await run(['review', '--yes'])
        expect(metadataReview.exit, metadataReview.stdout + metadataReview.stderr).toBe(0)
        expect(await readFile(join(directory, 'bun.lock'), 'utf8')).toBe(authoredLock)
        // A real root dependency change still requires an explicit lock update.
        await putApp('package.json', {
          ...changedManifest,
          version: '2.0.0',
          dependencies: { ...manifest.dependencies, 'lock-repair-helper': 'workspace:*' },
        })
      } else {
        await putApp('package.json', changedManifest)
      }
      const beforeRefusal = await readFile(join(project, 'jig.lock'), 'utf8')
      const stale = await run(['review', '--yes'])
      expect(stale.exit, stale.stdout + stale.stderr).not.toBe(0)
      expect(stale.stderr).toContain('PACKAGE_BUN_LOCK_STALE')
      expect(stale.stderr).toContain(rootApplication ? '/dependencies' : '/name')
      expect(stale.stderr).not.toContain('changed-without-updating-lock')
      const lockRoot = rootApplication ? '.' : '../..'
      const lockPath = rootApplication ? 'bun.lock' : '../../bun.lock'
      expect(stale.stderr).toContain(`Dependency lock: "${lockPath}"`)
      const repair = /\$ (bun install --lockfile-only --ignore-scripts --cwd '[^']+')/.exec(
        stale.stderr,
      )
      expect(await readFile(join(project, 'jig.lock'), 'utf8')).toBe(beforeRefusal)
      expect(repair?.[1]).toBe(`bun install --lockfile-only --ignore-scripts --cwd '${lockRoot}'`)
      if (repair?.[1] === undefined) throw new Error('Missing public lock repair command')
      execFileSync('/bin/sh', ['-c', repair[1]], {
        cwd: project,
        timeout: 30_000,
        stdio: 'pipe',
      })
      const repaired = await run(['review', '--yes'])
      expect(repaired.exit, repaired.stdout + repaired.stderr).toBe(0)
      if (location === 'root') {
        const locked = await run(['review', '--yes'])
        expect(locked.exit, locked.stdout + locked.stderr).toBe(0)
        await expectPreparation(0, 0)
      }
      const lockFile = join(directory, 'bun.lock')
      const validLock = await readFile(lockFile, 'utf8')
      const registryEntry =
        '"diagnostic-sample": ["diagnostic-sample@1.0.0", "https://secret@example.invalid/package.tgz", {}, "sha512-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=="],'
      expect(validLock).toContain('"packages": {')
      await writeFile(
        lockFile,
        validLock.replace('"packages": {', `"packages": {\n${registryEntry}`),
      )
      const refusedRegistry = await run(['review'])
      expect(refusedRegistry.exit, refusedRegistry.stdout + refusedRegistry.stderr).not.toBe(0)
      expect(refusedRegistry.stderr).toContain('PACKAGE_BUN_LOCK_REGISTRY_UNSUPPORTED')
      expect(refusedRegistry.stderr).toContain(`Location: "${lockPath}"`)
      expect(refusedRegistry.stderr).toContain(`rm -- '${lockPath}'`)
      expect(refusedRegistry.stderr).toContain(`--cwd '${lockRoot}'`)
      expect(refusedRegistry.stderr).not.toContain('secret')
      expect(refusedRegistry.stderr).not.toContain('example.invalid')
      await writeFile(lockFile, validLock)
      passed = true
    } finally {
      if (passed) {
        await rm(directory, { recursive: true, force: true })
        await rm(evidence, { recursive: true, force: true })
      } else {
        console.error(`Preserved package-provider consumer: ${directory}`)
        console.error(`Preserved package-provider review profiles: ${evidence}`)
      }
    }
  }, 240_000)
}
