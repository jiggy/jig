import { describe, expect, test } from 'bun:test'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { settleTestCommand } from '../fixtures/bounded-command.js'
import {
  foundationEnvironment,
  foundationResidue,
  qualifyFoundationHost,
  requireFoundationOptIn,
} from '../fixtures/host-foundation/materialize.js'
import { installedBunLocation } from '../fixtures/installed-bun-location.js'

requireFoundationOptIn()
const qualification = await qualifyFoundationHost()

async function fixture(run: (root: string, command: Command) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'jig-native-review-setup-'))
  let passed = false
  let sequence = 0
  const command: Command = async (args, preference) => {
    const child = Bun.spawn([join(installedBunLocation.releaseRoot, 'bin/jig'), ...args], {
      cwd: root,
      env: {
        ...foundationEnvironment(),
        CLAUDE_PATH: join(root, 'absent-claude'),
        CODEX_PATH: join(root, 'absent-codex'),
        ...(preference === undefined ? {} : { JIG_AGENT_PREFERENCE: preference }),
      },
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    })
    return settleTestCommand(child, {
      evidence: join(root, `command-${++sequence}`),
      timeoutMs: 120_000,
    })
  }
  // The residue observer also uses bounded real commands.
  const observe = async (args: string[], cwd: string, timeoutMs = 120_000) => {
    const result = await settleTestCommand(
      Bun.spawn(args, { cwd, env: foundationEnvironment(), stdout: 'pipe', stderr: 'pipe' }),
      { evidence: join(root, `observer-${++sequence}`), timeoutMs },
    )
    expect(result.code, result.stderr).toBe(0)
    return result
  }
  try {
    const before = await foundationResidue(qualification, observe, root)
    await run(root, command)
    expect(await foundationResidue(qualification, observe, root)).toEqual(before)
    passed = true
  } finally {
    if (passed) await rm(root, { recursive: true, force: true })
    else console.error(`Native review setup evidence retained at ${root}`)
  }
}
type Command = (
  args: string[],
  preference?: string,
) => Promise<{ code: number; stdout: string; stderr: string }>

async function put(root: string, path: string, value: unknown) {
  await mkdir(dirname(join(root, path)), { recursive: true })
  await writeFile(join(root, path), typeof value === 'string' ? value : JSON.stringify(value))
}
async function codeProject(root: string) {
  await put(
    root,
    'jig.ts',
    `import {defineJig, discover} from '@jigging/jig';
export default defineJig({flows: discover('flows'), bindings: discover('bindings')});`,
  )
  await mkdir(join(root, 'bindings'))
  await put(root, 'flows/code/FLOW.meta.json', { name: 'code' })
  await put(
    root,
    'flows/code/FLOW.ts',
    `import { createInterface } from 'node:readline';
for await (const line of createInterface({ input: process.stdin })) {
  const request = JSON.parse(line);
  console.log(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { outcome: 'done', output: 'independent' } }));
  break;
}`,
  )
}
async function addUnavailableAgent(root: string, pinNative = false) {
  await cp(
    join(installedBunLocation.releaseRoot, 'libexec/contracts/finite-acp'),
    join(root, 'flows/agent/contracts/finite-acp'),
    { recursive: true },
  )
  await put(root, 'flows/agent/FLOW.meta.json', {
    name: 'agent',
    uses: {
      pinned: { contract: './contracts/finite-acp/contract.json' },
      native: { contract: './contracts/finite-acp/contract.json' },
    },
  })
  await put(root, 'flows/agent/FLOW.ts', 'throw new Error("Review must not launch an Agent")')
  await put(
    root,
    'bindings/model.ts',
    `import {defineBinding} from '@jigging/jig';
export default defineBinding({package: 'flows/agent', slots: {native: {kind: 'acp'${pinNative ? ", client: 'codex'" : ''}}, pinned: {kind: 'acp', client: 'claude'}}});`,
  )
}

describe.serial('installed review setup with actual configuration evaluation', () => {
  test('interactive review requests authority separately and never launches an unavailable target', async () => {
    await fixture(async (root, command) => {
      await codeProject(root)
      const initial = await command(['review', '--yes'])
      expect(initial.code, initial.stderr).toBe(0)
      await addUnavailableAgent(root, true)
      const result = await settleTestCommand(
        Bun.spawn(
          [
            process.env.PYTHON ?? 'python3',
            join(import.meta.dir, '../fixtures/installed-interactive-run.py'),
            join(installedBunLocation.releaseRoot, 'bin/jig'),
            'unavailable',
          ],
          {
            cwd: root,
            env: {
              ...foundationEnvironment(),
              CLAUDE_PATH: join(root, 'absent-claude'),
              CODEX_PATH: join(root, 'absent-codex'),
            },
            stdin: 'ignore',
            stdout: 'pipe',
            stderr: 'pipe',
          },
        ),
        { evidence: join(root, 'interactive'), timeoutMs: 180_000 },
      )
      expect(result.code, result.stderr).toBe(0)
      expect(result.stdout).toContain(
        'Installed unavailable target and separate authority decisions',
      )
    })
  }, 240_000)

  test('code-only and fully pinned reviews ignore valid and invalid preferences', async () => {
    await fixture(async (root, command) => {
      await codeProject(root)
      for (const pinned of [false, true]) {
        if (pinned) await addUnavailableAgent(root, true)
        const valid = await command(['review', '--yes', '--allow-authority-changes'], 'claude')
        expect(valid.code, valid.stderr).toBe(0)
        const readiness = pinned ? '1 ready, 1 unavailable' : '1 ready, 0 unavailable'
        expect(valid.stdout).toContain(`Targets after approval: ${readiness}.`)
        expect(valid.stdout).toContain(pinned ? 'Review recorded' : 'Project ready')
        expect(valid.stdout).toContain('No Flow was started.')
        expect(valid.stderr).not.toContain('ACP runtimes selected')
        expect(valid.stderr + valid.stdout).not.toContain('JIG_AGENT_PREFERENCE')
        const approval = await readFile(join(root, 'jig.lock'))
        const lock = JSON.parse(approval.toString())
        expect(lock.agentOverride).toBeUndefined()
        if (pinned) {
          expect(lock.bindings.model.slots.native.policy.client).toBe('codex')
          expect(lock.bindings.model.slots.pinned.policy.client).toBe('claude')
        }

        const invalid = await command(['review', '--yes'], 'invalid-private-preference')
        expect(invalid.code, invalid.stderr).toBe(0)
        expect(invalid.stdout).toStartWith(
          pinned ? `Approved targets: ${readiness}.` : 'Project ready',
        )
        if (pinned) expect(invalid.stdout).toContain('Approval unchanged')
        expect(invalid.stdout).toContain('No Flow was started.')
        expect(invalid.stderr).not.toContain('ACP runtimes selected')
        expect(invalid.stderr + invalid.stdout).not.toContain('JIG_AGENT_PREFERENCE')
        expect(await readFile(join(root, 'jig.lock'))).toEqual(approval)
      }
    })
  }, 600_000)

  test('partial reviewed availability is exact and requires normal noninteractive approval', async () => {
    await fixture(async (root, command) => {
      await codeProject(root)
      const initial = await command(['review', '--yes'])
      expect(initial.code, initial.stderr).toBe(0)
      const initialLock = await readFile(join(root, 'jig.lock'))
      await addUnavailableAgent(root)
      const source = await readFile(join(root, 'bindings/model.ts'))
      const missingChoice = await command(['review', '--yes', '--allow-authority-changes'])
      expect(missingChoice.code).toBeGreaterThan(0)
      expect(missingChoice.stderr).toContain('PROJECT_AGENT_SELECTION_REQUIRED')
      for (const [args, diagnostic] of [
        [['review'], 'JIG_APPROVAL_REQUIRED'],
        [['review', '--details', '--yes'], 'JIG_AUTHORITY_APPROVAL_REQUIRED'],
      ] as const) {
        const result = await command([...args], 'codex')
        expect(result.code, result.stderr).toBe(2)
        expect(result.stderr).toContain(diagnostic)
        expect(result.stderr).toContain('Agent setup for unavailable targets')
        expect(result.stdout).toContain('1 ready, 1 unavailable')
        expect(result.stdout).toContain('PROJECT_ACP_CODEX_EXECUTABLE')
        expect(result.stdout).toContain('PROJECT_ACP_CLAUDE_EXECUTABLE')
        expect(await readFile(join(root, 'jig.lock'))).toEqual(initialLock)
      }
      const accepted = await command(['review', '--yes', '--allow-authority-changes'], 'codex')
      expect(accepted.code, accepted.stderr).toBe(0)
      expect(accepted.stderr).toContain('from JIG_AGENT_PREFERENCE')
      const approval = await readFile(join(root, 'jig.lock'))
      expect(approval).not.toEqual(initialLock)
      expect(JSON.parse(approval.toString()).agentOverride).toBe('codex')
      const unchanged = await command(['review', '--yes'], 'codex')
      expect(unchanged.code, unchanged.stderr).toBe(0)
      expect(unchanged.stdout).toContain('1 ready, 1 unavailable')
      expect(unchanged.stderr).toContain('from JIG_AGENT_PREFERENCE')
      expect(await readFile(join(root, 'jig.lock'))).toEqual(approval)

      const malformedPreference = 'invalid-private-preference'
      for (const preference of ['', malformedPreference]) {
        const invalid = await command(['review', '--yes', '--allow-authority-changes'], preference)
        expect(invalid.code).toBe(1)
        expect(invalid.stderr).toContain('PROJECT_AGENT_PREFERENCE_INVALID')
        expect(invalid.stderr).toContain('bindings/model.ts')
        expect(invalid.stderr).toContain('Set JIG_AGENT_PREFERENCE to codex or claude')
        expect(invalid.stderr).toContain('Unset it to clear the preference')
        expect(invalid.stderr).toContain('--agent codex or --agent claude')
        expect(invalid.stderr + invalid.stdout).not.toContain(malformedPreference)
        expect(await readFile(join(root, 'jig.lock'))).toEqual(approval)
      }

      const blocked = await command(['run', 'binding:model', '--json'])
      expect(blocked.code, blocked.stderr).toBeGreaterThan(0)
      expect(blocked.stderr).toContain('RUN_TARGET_UNAVAILABLE')
      const ready = await command(['run', 'flow:./flows/code', '--json'])
      expect(ready.code, ready.stderr).toBe(0)
      expect(JSON.parse(ready.stdout)).toMatchObject({ status: 'succeeded', output: 'independent' })

      const oneReview = await command(
        ['review', '--agent', 'claude', '--yes', '--allow-authority-changes'],
        'codex',
      )
      expect(oneReview.code, oneReview.stderr).toBe(0)
      expect(JSON.parse(await readFile(join(root, 'jig.lock'), 'utf8')).agentOverride).toBe(
        'claude',
      )
      const explicitWithInvalidPreference = await command(
        ['review', '--agent', 'claude', '--yes'],
        malformedPreference,
      )
      expect(explicitWithInvalidPreference.code, explicitWithInvalidPreference.stderr).toBe(0)
      expect(explicitWithInvalidPreference.stdout).toContain('Approval unchanged')
      const restored = await command(['review', '--yes', '--allow-authority-changes'], 'codex')
      expect(restored.code, restored.stderr).toBe(0)
      expect(JSON.parse(await readFile(join(root, 'jig.lock'), 'utf8')).agentOverride).toBe('codex')
      const cleared = await command(['review', '--yes', '--allow-authority-changes'])
      expect(cleared.code).toBeGreaterThan(0)
      expect(cleared.stderr).toContain('PROJECT_AGENT_SELECTION_REQUIRED')
      expect(JSON.parse(await readFile(join(root, 'jig.lock'), 'utf8')).agentOverride).toBe('codex')
      expect(await readFile(join(root, 'bindings/model.ts'))).toEqual(source)
    })
  }, 600_000)

  test('feature-only unavailable default records real admission and permits unchanged review without claiming readiness', async () => {
    await fixture(async (root, command) => {
      const id = 'https://example.org/contracts/review-setup'
      const contract = {
        $schema: 'https://flow.jig.md/schemas/invocation-contract-0.schema.json',
        id,
        version: '1.0.0',
        features: { conversation: 'Serial follow-up requests.' },
        input: { type: 'string' },
        result: { type: 'string' },
      }
      await put(
        root,
        'jig.ts',
        `import {defineJig} from '@jigging/jig';
export default defineJig({
  flows: ['flows/consumer', 'flows/provider'],
  defaultProviders: {${JSON.stringify(id)}: 'flow:flows/provider'},
  entrypoint: 'flow:flows/consumer',
});`,
      )
      await put(root, 'flows/provider/FLOW.meta.json', { name: 'provider', supports: [] })
      await put(root, 'flows/provider/FLOW.contract.json', contract)
      await put(root, 'flows/provider/FLOW.ts', 'throw new Error("Review must not run provider")')
      await put(root, 'flows/consumer/FLOW.meta.json', {
        name: 'consumer',
        uses: { review: { contract: './contracts/review.json', requires: ['conversation'] } },
      })
      await put(root, 'flows/consumer/contracts/review.json', contract)
      await put(root, 'flows/consumer/FLOW.ts', 'throw new Error("Review must not run consumer")')
      const source = await readFile(join(root, 'jig.ts'))
      let approvedLock: Buffer | undefined
      for (let review = 0; review < 2; review++) {
        const result = await command(['review', '--yes', '--allow-authority-changes'])
        expect(result.code, result.stderr).toBe(0)
        expect(result.stderr).not.toContain('Review could not finish')
        expect(result.stdout).toContain(review === 0 ? 'Review recorded' : 'Approval unchanged')
        expect(result.stdout).toContain('$ jig inspect')
        expect(result.stdout).not.toContain('Project ready')
        expect(result.stdout).not.toContain('$ jig run\n')
        expect(await readFile(join(root, 'jig.ts'))).toEqual(source)
        const lock = await readFile(join(root, 'jig.lock'))
        if (review === 0) approvedLock = lock
        else {
          expect(lock).toEqual(approvedLock)
          expect(result.stdout).toBe(
            'Approved targets: 1 ready, 1 unavailable.\nApproval unchanged\n\n  The approved default target is unavailable. Inspect its retained cause, or choose a ready target explicitly.\n  No Flow was started.\n\n  $ jig inspect\n',
          )
        }
      }
      const inspected = await command(['inspect'])
      expect(inspected.code, inspected.stderr).toBe(0)
      expect(inspected.stdout).toContain('unavailable')
      expect(await readFile(join(root, 'jig.lock'), 'utf8')).not.toBe('')
    })
  }, 360_000)
})
