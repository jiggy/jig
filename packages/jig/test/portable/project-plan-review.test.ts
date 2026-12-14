import { describe, expect, test } from 'bun:test'
import { chmod, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { createPrivateAcpAgentProvider } from '../../src/internal/acp-agent-provider.js'
import type { PrivateActivationReviewPlan } from '../../src/internal/activation-admission-store.js'
import {
  privateProjectReviewedAcpSelection,
  renderPrivateProjectPlanReview,
} from '../../src/internal/project-plan-review.js'
import {
  AGENT_RUN_CONTRACT_DIGEST,
  AGENT_RUN_CONTRACT_ID,
  AGENT_RUN_CONTRACT_VERSION,
} from '.././fixtures/agent-contract.js'

function reviewPlan(
  operation: 'admission' | 'lock-repair',
  baseGeneration: string,
): PrivateActivationReviewPlan['plan'] {
  const digest = `sha256:${'a'.repeat(64)}`
  return {
    operation,
    baseGeneration,
    lockMode: 'update',
    observedLock: { state: 'absent' },
    proposed: {
      lockDigest: digest,
      lock: { packages: {}, bindings: {} },
      targets: [],
    },
  } as unknown as PrivateActivationReviewPlan['plan']
}

describe('private project Plan review', () => {
  test('shows added, changed and removed project entrypoints in review', () => {
    const base = reviewPlan('admission', `sha256:${'b'.repeat(64)}`)
    const digest = base.proposed.lockDigest
    const lock = {
      ...base.proposed.lock,
      packages: { 'flows/run': { digest, directRun: true, uses: {} } },
    }
    const targets = [
      {
        request: {
          target: { kind: 'flow', path: 'flows/run' },
          mode: 'run',
          packagePath: 'flows/run',
          package: { digest },
          entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
          settings: {},
          slots: {},
          attachments: {},
        },
        disposition: { state: 'ready' },
      },
    ]
    for (const [before, after] of [
      [undefined, 'flow:flows/run'],
      ['flow:flows/run', 'flow:flows/run --timeout 8m'],
      ['flow:flows/run', undefined],
    ]) {
      const result = renderPrivateProjectPlanReview({
        baseCandidate: {
          lock: { ...lock, ...(before === undefined ? {} : { entrypoint: before }) },
          candidate: { targets },
        },
        plan: {
          ...base,
          proposed: {
            ...base.proposed,
            lock: { ...lock, ...(after === undefined ? {} : { entrypoint: after }) },
            targets,
          },
        },
      } as unknown as PrivateActivationReviewPlan)
      expect(result.text).toContain('Project entrypoint (jig run)')
      expect(result.text).toContain('File arguments select current job data when invoked')
      if (before) expect(result.text).toContain(before)
      if (after) {
        expect(result.text).toContain(after)
        expect(result.text).toContain('Default target "flow:flows/run" - ready')
      } else expect(result.text).not.toContain('Default target ')
    }
  })
  test('names the exact missing-feature edge and retains provider claims in details', () => {
    const base = reviewPlan('admission', `sha256:${'b'.repeat(64)}`)
    const digest = `sha256:${'a'.repeat(64)}`
    const identity = {
      id: AGENT_RUN_CONTRACT_ID,
      version: AGENT_RUN_CONTRACT_VERSION,
      digest: AGENT_RUN_CONTRACT_DIGEST,
    }
    const target = (path: string, slots: unknown, unavailable = false) => ({
      request: {
        target: { kind: 'flow', path },
        mode: 'run',
        packagePath: path,
        package: { digest },
        entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
        settings: {},
        slots,
        attachments: {},
      },
      disposition: unavailable
        ? { state: 'unavailable', code: 'FEATURE_UNAVAILABLE' }
        : { state: 'ready' },
    })
    const rendered = renderPrivateProjectPlanReview({
      baseCandidate: null,
      plan: {
        ...base,
        proposed: {
          ...base.proposed,
          lock: {
            packages: {
              'flows/caller': {
                digest,
                directRun: true,
                uses: { agent: { ...identity, requires: ['events', 'conversation'] } },
              },
              'flows/renamed-provider': { digest, directRun: true, uses: {}, supports: ['events'] },
            },
            bindings: {},
          },
          targets: [
            target(
              'flows/caller',
              {
                agent: {
                  kind: 'flow',
                  target: { kind: 'flow', path: 'flows/renamed-provider' },
                  contract: identity,
                },
              },
              true,
            ),
            target('flows/renamed-provider', {}),
          ],
        },
      },
    } as unknown as PrivateActivationReviewPlan)
    expect(rendered.text).toContain('"caller": "flow:flows/caller"')
    expect(rendered.text).toContain('"slot": "agent"')
    expect(rendered.text).toContain('"selected": "flow:flows/renamed-provider"')
    for (const detail of [
      '"caller": "flow:flows/caller"',
      '"slot": "agent"',
      '"selected": "flow:flows/renamed-provider"',
      '"missing":',
      '"conversation"',
      '"supports":',
      '"events"',
    ])
      expect(rendered.details).toContain(detail)
    expect(rendered.details).toContain('Added: "flows/renamed-provider"')
    expect(rendered.details).not.toContain('"proposed":')
  })
  test('change-first review omits unchanged policy but details retains it', () => {
    const plan = reviewPlan('admission', `sha256:${'b'.repeat(64)}`)
    const lock = {
      packages: {},
      bindings: {
        unused: {
          packagePath: 'flows/example',
          settings: { note: 'unchanged sentinel' },
          slots: {},
        },
      },
    }
    const rendered = renderPrivateProjectPlanReview({
      plan: { ...plan, proposed: { ...plan.proposed, lock } },
      baseCandidate: { lock, candidate: { targets: [] } },
    } as unknown as PrivateActivationReviewPlan)
    expect(rendered.text).toStartWith('Review changes before approval\n')
    expect(rendered.text).not.toContain('0 added, 0 changed, 0 removed')
    expect(rendered.text).not.toContain('Packages (')
    expect(rendered.text).not.toContain('unchanged sentinel')
    expect(rendered.details).toContain('unchanged sentinel')
    expect(rendered.text).toContain('jig review --details')
  })
  test('renders complete portable policy while omitting private host identities', () => {
    const digest = `sha256:${'a'.repeat(64)}`
    const plan = {
      operation: 'admission',
      baseGeneration: null,
      lockMode: 'update',
      observedLock: { state: 'absent' },
      proposed: {
        lockDigest: digest,
        lock: {
          packages: {
            'flows/review': {
              digest,
              directRun: false,
              uses: {
                agent: {
                  id: 'https://jig.md/contracts/agent-run',
                  version: '1.0.0',
                  digest: AGENT_RUN_CONTRACT_DIGEST,
                },
              },
            },
          },
          bindings: {
            review: {
              packagePath: 'flows/review',
              settings: {},
              slots: {},
            },
          },
        },
        targets: [
          {
            request: {
              target: { kind: 'binding', id: 'review' },
              mode: 'run',
              packagePath: 'flows/review',
              package: { digest },
              entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
              settings: {
                style: 'focused',
                hidden: '\u202e\u200bline\n\t\u0000é😀',
                '\u202ekey': 'value',
              },
              slots: {},
              attachments: {},
              digest: `sha256:${'b'.repeat(64)}`,
            },
            disposition: {
              state: 'ready',
              recipeDigest: 'private-recipe-sentinel',
              observationDigest: 'private-observation-sentinel',
            },
          },
        ],
      },
    } as unknown as PrivateActivationReviewPlan['plan']
    const rendered = renderPrivateProjectPlanReview({
      plan,
      baseCandidate: null,
    } as PrivateActivationReviewPlan)

    expect(rendered.mediaType).toBe('text/plain; charset=utf-8')
    expect(rendered.text).toContain('"packagePath": "flows/review"')
    expect(rendered.text).toContain('"settings":')
    expect(rendered.text).toContain('"style": "focused"')
    expect(rendered.text).toContain(
      '"hidden": "\\u202e\\u200bline\\n\\t\\u0000\\u00e9\\ud83d\\ude00"',
    )
    expect(rendered.text).toContain('"\\u202ekey": "value"')
    expect(rendered.text).not.toContain('\u202e')
    expect(rendered.text).not.toContain('\u200b')
    expect(rendered.text).not.toContain('é')
    expect(
      [...rendered.text].every((value) => {
        const code = value.codePointAt(0)!
        return code === 0x0a || (code >= 0x20 && code <= 0x7e)
      }),
    ).toBe(true)
    expect(rendered.text).toContain('"state": "ready"')
    expect(rendered.text).not.toContain('private-recipe-sentinel')
    expect(rendered.text).not.toContain('private-observation-sentinel')
    expect(rendered.text).not.toContain('recipeDigest')
    expect(rendered.text).not.toContain('observationDigest')
    expect(rendered.text).toContain('"attachments": {}')
    expect(rendered.text).toContain(`"digest": "${digest}"`)
    expect(rendered.text).toContain('"id": "https://jig.md/contracts/agent-run"')
    expect(rendered.text).not.toContain('"operation"')
    expect(rendered.text).not.toContain('lockMode')
    expect(Object.isFrozen(rendered)).toBe(true)
  })
  test('does not expose admission operation or generation state', () => {
    const admission = reviewPlan('admission', `sha256:${'b'.repeat(64)}`)
    const repair = reviewPlan('lock-repair', `sha256:${'b'.repeat(64)}`)

    const admissionText = renderPrivateProjectPlanReview({
      plan: admission,
      baseCandidate: null,
    } as PrivateActivationReviewPlan).text
    const repairText = renderPrivateProjectPlanReview({
      plan: repair,
      baseCandidate: null,
    } as PrivateActivationReviewPlan).text
    expect(admissionText).toBe(repairText)
    expect(admissionText).not.toContain('admission')
    expect(admissionText).not.toContain('lock-repair')
    expect(admissionText).not.toContain('generation')
  })
  test('shows current and proposed state with explicit additions, removals, and changes', () => {
    const digest = `sha256:${'a'.repeat(64)}`
    const plan = reviewPlan('admission', `sha256:${'b'.repeat(64)}`)
    const current = {
      lock: {
        packages: { 'flows/old': { digest, directRun: false, uses: {} } },
        bindings: { review: { packagePath: 'flows/old', settings: {}, slots: {} } },
      },
      candidate: {
        targets: [
          {
            request: {
              target: { kind: 'binding', id: 'review' },
              mode: 'run',
              packagePath: 'flows/old',
              package: { digest },
              entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
              settings: {},
              slots: {},
              attachments: {},
            },
            disposition: { state: 'ready' },
          },
        ],
      },
    }
    const proposed = {
      ...plan,
      proposed: {
        ...plan.proposed,
        lock: {
          packages: { 'flows/new': { digest, directRun: false, uses: {} } },
          bindings: { review: { packagePath: 'flows/new', settings: {}, slots: {} } },
        },
        targets: [
          {
            request: {
              target: { kind: 'binding', id: 'review' },
              mode: 'run',
              packagePath: 'flows/new',
              package: { digest },
              entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
              settings: {},
              slots: {},
              attachments: {},
            },
            disposition: { state: 'unavailable', code: 'RUNTIME_UNAVAILABLE' },
          },
        ],
      },
    }
    const text = renderPrivateProjectPlanReview({
      plan: proposed,
      baseCandidate: current,
    } as unknown as PrivateActivationReviewPlan).details

    expect(text).toContain('Added: "flows/new"')
    expect(text).toContain('Removed: "flows/old"')
    expect(text).toContain('Changed: "binding:review"')
    expect(text).toContain('-   "packagePath": "flows/old"')
    expect(text).toContain('+   "packagePath": "flows/new"')
    for (const key of ['changes', 'current', 'proposed', 'executionChanges'])
      expect(text).not.toContain(`  "${key}":`)
  })
  test('shows exact package identity changes and their affected target', () => {
    const oldDigest = `sha256:${'a'.repeat(64)}`
    const newDigest = `sha256:${'b'.repeat(64)}`
    const plan = reviewPlan('admission', newDigest)
    const target = (digest: string) => ({
      request: {
        target: { kind: 'flow' as const, path: 'flows/review' },
        mode: 'run' as const,
        packagePath: 'flows/review',
        package: { digest },
        entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
        settings: {},
        slots: {},
        attachments: {},
      },
      disposition: { state: 'ready' as const },
    })
    const current = {
      lock: {
        packages: { 'flows/review': { digest: oldDigest, directRun: true, uses: {} } },
        bindings: {},
      },
      candidate: { targets: [target(oldDigest)] },
    }
    const proposed = {
      ...plan,
      proposed: {
        ...plan.proposed,
        lock: {
          packages: { 'flows/review': { digest: newDigest, directRun: true, uses: {} } },
          bindings: {},
        },
        targets: [target(newDigest)],
      },
    }

    const text = renderPrivateProjectPlanReview({
      plan: proposed,
      baseCandidate: current,
    } as unknown as PrivateActivationReviewPlan).details
    expect(text).toContain(`-   "digest": "${oldDigest}"`)
    expect(text).toContain(`+   "digest": "${newDigest}"`)
    expect(text).toContain('Changed: "flows/review"')
    expect(text).toContain('Changed: "flow:flows/review"')
  })
  test('shows slot changes and child package identity effects without embedding child digests', () => {
    const parentDigest = `sha256:${'a'.repeat(64)}`
    const oldChildDigest = `sha256:${'b'.repeat(64)}`
    const newChildDigest = `sha256:${'c'.repeat(64)}`
    const bindingTarget = (slotPath: string) => ({
      request: {
        target: { kind: 'binding' as const, id: 'router' },
        mode: 'run' as const,
        packagePath: 'flows/router',
        package: { digest: parentDigest },
        entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
        settings: {},
        slots: { work: { kind: 'flow', target: { kind: 'flow', path: slotPath } } },
        attachments: {},
      },
      disposition: { state: 'ready' as const },
    })
    const childTarget = (
      path: string,
      digest: string,
      state: 'ready' | 'unavailable' = 'ready',
    ) => ({
      request: {
        target: { kind: 'flow' as const, path },
        mode: 'run' as const,
        packagePath: path,
        package: { digest },
        entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
        settings: {},
        slots: {},
        attachments: {},
      },
      disposition:
        state === 'ready'
          ? { state: 'ready' as const, recipeDigest: `sha256:${'1'.repeat(64)}` }
          : { state: 'unavailable' as const, code: 'RUNTIME_UNAVAILABLE' },
    })
    const candidate = (
      childDigest: string,
      slotPath: string,
      childState: 'ready' | 'unavailable' = 'ready',
    ) => ({
      lock: {
        packages: {
          'flows/bug': { digest: childDigest, directRun: true, uses: {} },
          'flows/question': { digest: oldChildDigest, directRun: true, uses: {} },
          'flows/router': { digest: parentDigest, directRun: true, uses: {} },
        },
        bindings: {
          router: {
            packagePath: 'flows/router',
            settings: {},
            slots: { work: { kind: 'flow', path: slotPath } },
          },
        },
      },
      candidate: {
        targets: [
          childTarget('flows/bug', childDigest, childState),
          childTarget('flows/question', oldChildDigest),
          bindingTarget(slotPath),
        ],
      },
    })

    const current = candidate(oldChildDigest, 'flows/bug')
    const retargeted = candidate(oldChildDigest, 'flows/question')
    const slotChangePlan = {
      ...reviewPlan('admission', `sha256:${'d'.repeat(64)}`),
      proposed: {
        lockDigest: `sha256:${'e'.repeat(64)}`,
        lock: retargeted.lock,
        targets: retargeted.candidate.targets,
      },
    }
    const slotReview = renderPrivateProjectPlanReview({
      plan: slotChangePlan,
      baseCandidate: current,
    } as unknown as PrivateActivationReviewPlan).details
    expect(slotReview).toContain('Changed: "router"')
    expect(slotReview).toContain('Changed: "binding:router"')
    expect(slotReview).toContain('-       "path": "flows/bug"')
    expect(slotReview).toContain('+       "path": "flows/question"')

    const digestChangePlan = {
      ...reviewPlan('admission', `sha256:${'f'.repeat(64)}`),
      proposed: {
        lockDigest: `sha256:${'0'.repeat(64)}`,
        lock: candidate(newChildDigest, 'flows/bug').lock,
        targets: candidate(newChildDigest, 'flows/bug').candidate.targets,
      },
    }
    const digestReview = renderPrivateProjectPlanReview({
      plan: digestChangePlan,
      baseCandidate: current,
    } as unknown as PrivateActivationReviewPlan).details
    expect(digestReview).toContain('Changed: "flows/bug"')
    expect(digestReview).not.toContain('Changed: "router"')
    expect(digestReview).toContain('Changed: "binding:router"')
    expect(digestReview).toContain('Changed: "flow:flows/bug"')
    const binding = digestReview.split('Unchanged: "router"\n')[1]!.split('\n\n')[0]!
    expect(parseYaml(binding)).toEqual({
      packagePath: 'flows/router',
      settings: {},
      slots: { work: { kind: 'flow', path: 'flows/bug' } },
    })
    expect(binding).not.toContain(newChildDigest)

    const unavailable = candidate(oldChildDigest, 'flows/bug', 'unavailable')
    const availabilityPlan = {
      ...reviewPlan('admission', `sha256:${'2'.repeat(64)}`),
      proposed: {
        lockDigest: `sha256:${'3'.repeat(64)}`,
        lock: unavailable.lock,
        targets: unavailable.candidate.targets,
      },
    }
    const availabilityReview = renderPrivateProjectPlanReview({
      plan: availabilityPlan,
      baseCandidate: current,
    } as unknown as PrivateActivationReviewPlan).details
    expect(availabilityReview).toContain('Changed: "binding:router"')
    expect(availabilityReview).toContain('Changed: "flow:flows/bug"')
  })
  test('shows exact child attachment maps and marks map or selected child changes as target changes', () => {
    const parentDigest = `sha256:${'a'.repeat(64)}`
    const oldChildDigest = `sha256:${'b'.repeat(64)}`
    const newChildDigest = `sha256:${'c'.repeat(64)}`
    const candidate = (source: string, childDigest = oldChildDigest) => {
      const target = { kind: 'flow' as const, path: 'flows/copy' }
      const attachments = { source: { from: source }, files: { create: true } }
      const filePorts = { source: 'read', files: 'read-write' }
      const lock = {
        packages: {
          'flows/copy': { digest: childDigest, directRun: true, uses: {} },
          'flows/root': { digest: parentDigest, directRun: true, uses: { child: {} } },
        },
        bindings: {
          root: {
            packagePath: 'flows/root',
            settings: {},
            slots: { child: { target, attachments } },
          },
        },
      }
      const request = (packagePath: string, digest: string) => ({
        mode: 'run',
        packagePath,
        package: { digest },
        entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
        settings: {},
        attachments: filePorts,
      })
      return {
        lock,
        candidate: {
          targets: [
            {
              request: {
                ...request('flows/root', parentDigest),
                target: { kind: 'binding', id: 'root' },
                slots: { child: { kind: 'flow', target, attachments } },
              },
              disposition: { state: 'ready' },
            },
            {
              request: { ...request('flows/copy', childDigest), target, slots: {} },
              disposition: { state: 'ready' },
            },
          ],
        },
      }
    }
    const base = reviewPlan('admission', `sha256:${'d'.repeat(64)}`)
    const render = (
      current: ReturnType<typeof candidate> | null,
      proposed: ReturnType<typeof candidate>,
    ) =>
      renderPrivateProjectPlanReview({
        baseCandidate: current,
        plan: {
          ...base,
          proposed: { ...base.proposed, lock: proposed.lock, targets: proposed.candidate.targets },
        },
      } as unknown as PrivateActivationReviewPlan)
    const current = candidate('source')
    const initial = render(null, current)
    for (const field of ['"from": "source"', '"create": true']) {
      expect(initial.text).toContain(field)
      expect(initial.details).toContain(field)
    }
    expect(initial.text).toContain('Child file access requires reviewed attachment maps')
    const moved = render(current, candidate('reference'))
    expect(moved.text).toContain('Changed: "root"')
    expect(moved.text).toContain('Changed: "binding:root"')
    expect(moved.details).toMatch(/^- +"from": "source"$/m)
    expect(moved.details).toMatch(/^\+ +"from": "reference"$/m)
    const childChanged = render(current, candidate('source', newChildDigest))
    expect(childChanged.details).toContain('Changed: "flow:flows/copy"')
    expect(childChanged.details).toContain('Changed: "binding:root"')
    expect(childChanged.details).not.toContain('Changed: "root"')
  })
  test("marks a parent affected by its selected Binding's settings and availability", () => {
    const digest = `sha256:${'a'.repeat(64)}`
    const candidate = (style: string, ready: boolean) => {
      const bindings = {
        router: {
          packagePath: 'flows/router',
          settings: {},
          slots: { review: { kind: 'binding', id: 'reviewer' } },
        },
        reviewer: { packagePath: 'flows/reviewer', settings: { style }, slots: {} },
      }
      return {
        lock: {
          packages: {
            'flows/router': { digest, directRun: true, uses: {} },
            'flows/reviewer': { digest, directRun: false, uses: {} },
          },
          bindings,
        },
        candidate: {
          targets: Object.entries(bindings).map(([id, binding]) => ({
            request: {
              target: { kind: 'binding', id },
              mode: 'run',
              packagePath: binding.packagePath,
              package: { digest },
              entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
              settings: binding.settings,
              slots: Object.fromEntries(
                Object.entries(binding.slots).map(([name, target]) => [
                  name,
                  { kind: 'flow', target },
                ]),
              ),
              attachments: {},
            },
            disposition:
              id === 'reviewer' && !ready
                ? { state: 'unavailable', code: 'RUNTIME_UNAVAILABLE' }
                : { state: 'ready' },
          })),
        },
      }
    }
    const current = candidate('brief', true)
    for (const proposed of [candidate('critical', true), candidate('brief', false)]) {
      const plan = {
        ...reviewPlan('admission', digest),
        proposed: { lock: proposed.lock, targets: proposed.candidate.targets },
      }
      const review = renderPrivateProjectPlanReview({
        plan,
        baseCandidate: current,
      } as unknown as PrivateActivationReviewPlan).details
      expect(review).toContain('Changed: "binding:reviewer"')
      expect(review).toContain('Changed: "binding:router"')
      const binding = review.split('Unchanged: "router"\n')[1]!.split('\n\n')[0]!
      expect(parseYaml(binding).slots.review).toEqual({
        kind: 'binding',
        id: 'reviewer',
      })
    }
  })
  test('public diffs omit unchanged fields and preserve nested changes, arrays and empty values', () => {
    const before = {
      packagePath: 'flows/test',
      settings: { keep: 'unchanged sentinel', nested: { count: 1 }, values: [1, 2], empty: {} },
      slots: {},
    }
    const after = {
      ...before,
      settings: { keep: 'unchanged sentinel', nested: { count: 2 }, values: [2, 1], empty: [] },
    }
    const plan = reviewPlan('admission', 'unused')
    const review = renderPrivateProjectPlanReview({
      plan: {
        ...plan,
        proposed: { ...plan.proposed, lock: { packages: {}, bindings: { test: after } } },
      },
      baseCandidate: {
        lock: { packages: {}, bindings: { test: before } },
        candidate: { targets: [] },
      },
    } as unknown as PrivateActivationReviewPlan)
    expect(review.text).toContain('    "settings":')
    expect(review.text).toContain('-       "count": 1')
    expect(review.text).toContain('+       "count": 2')
    expect(review.text).toContain('-     "empty": {}')
    expect(review.text).toContain('+     "empty": []')
    expect(review.text).toContain('-       - 1')
    expect(review.text).toContain('+       - 2')
    expect(review.text).not.toContain('unchanged sentinel')
    expect(review.text).not.toContain('Previously:')
    expect(review.details).toContain('unchanged sentinel')
    const diff = review.details
      .split('  - removed / previous; + added / proposed\n')[1]!
      .split('\n\n')[0]!
    for (const [excluded, expected] of [
      ['+', before],
      ['-', after],
    ] as const) {
      const yaml = diff
        .split('\n')
        .filter((line) => !line.startsWith(excluded))
        .map((line) => line.slice(2))
        .join('\n')
      expect(parseYaml(yaml)).toEqual(expected)
    }
  })
  test('identical public target fields explain retained identity changes and ignore object key order', () => {
    const target = {
      request: {
        target: { kind: 'flow', path: 'flows/test' },
        mode: 'run',
        packagePath: 'flows/test',
        entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
        settings: {},
        slots: {},
        attachments: {},
      },
      disposition: {
        state: 'ready',
        recipeDigest: 'private-before',
        execution: {
          package: { kind: 'flow-package/0', digest: `sha256:${'a'.repeat(64)}` },
          layout: { flowRoot: 'flows/test', members: ['flows/test'], aliases: [] },
        },
      },
    }
    const plan = reviewPlan('admission', 'unused')
    const lock = {
      packages: { 'flows/test': { digest: `sha256:${'a'.repeat(64)}`, directRun: true, uses: {} } },
      bindings: {},
    }
    const render = (next: unknown) =>
      renderPrivateProjectPlanReview({
        plan: { ...plan, proposed: { ...plan.proposed, lock, targets: [next] } },
        baseCandidate: { lock, candidate: { targets: [target] } },
      } as unknown as PrivateActivationReviewPlan)
    const changed = render({
      ...target,
      disposition: { ...target.disposition, recipeDigest: 'private-after' },
    })
    expect(changed.text).toContain(
      'Execution environment changed: Jig installation, Agent configuration, or sandbox support.',
    )
    expect(changed.text).not.toContain('"attachments"')
    expect(changed.text).not.toContain('private-after')
    expect(changed.text).not.toContain(
      'Flow source, prepared dependencies, settings and permissions are unchanged.',
    )
    expect(changed.text).toContain('cannot identify which component changed')
    expect(changed.text).toContain('Approval authorizes this target to run')
    expect(changed.details).toContain('Execution environment changed:')
    const evidence = render({
      ...target,
      disposition: {
        ...target.disposition,
        execution: {
          ...target.disposition.execution,
          preparation: {
            inputDigest: `sha256:${'b'.repeat(64)}`,
            sourceDigest: target.disposition.execution.package.digest,
            package: target.disposition.execution.package,
          },
        },
      },
    })
    expect(evidence.details).toContain(
      'records dependency inputs and installed bytes for future preparation reuse',
    )
    expect(evidence.text).not.toContain('Prepared files and dependency layout are unchanged.')
    expect(evidence.text).toContain('Dependency preparation evidence changed')
    const reordered = render({
      disposition: target.disposition,
      request: Object.fromEntries(Object.entries(target.request).reverse()),
    })
    expect(reordered.text).not.toContain('Changed:')
    expect(reordered.details).not.toContain('Changed:')
    expect(reordered.details).toContain('Unchanged: "flow:flows/test"')
  })
  test('fails before allocating a review larger than its public envelope', () => {
    const plan = reviewPlan('admission', `sha256:${'b'.repeat(64)}`)
    expect(() =>
      renderPrivateProjectPlanReview(
        { plan, baseCandidate: null } as PrivateActivationReviewPlan,
        64,
      ),
    ).toThrow(
      expect.objectContaining({
        code: 'UNAVAILABLE',
        message: 'project plan review exceeds the supported display size',
      }),
    )
  })
  test('ACP slot selection display includes authProfile when configured and omits it otherwise', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'jig-review-acp-selection-')))
    try {
      const adapterPath = join(root, 'adapter.js')
      const executablePath = join(root, 'codex')
      await writeFile(adapterPath, 'adapter\n')
      await writeFile(executablePath, 'codex\n')
      await chmod(executablePath, 0o700)
      const withProfile = await createPrivateAcpAgentProvider({
        client: 'openai-codex',
        authProfile: 'work-codex',
        model: 'gpt-5',
        credentialMode: 'chatgpt',
        adapterPath,
        sandboxAdapterPath: '/agent/adapter.js',
        executablePath,
        sandboxExecutablePath: '/agent/client',
        environment: {},
        reasoningEffort: { configId: 'reasoning_effort', value: 'low' },
        secrets: ['token-secret-work'],
      })
      const withoutProfile = await createPrivateAcpAgentProvider({
        client: 'openai-codex',
        model: 'o3-mini',
        credentialMode: 'api',
        adapterPath,
        sandboxAdapterPath: '/agent/adapter.js',
        executablePath,
        sandboxExecutablePath: '/agent/client',
        environment: {},
        secrets: ['api-key-secret-value'],
      })
      expect(
        privateProjectReviewedAcpSelection(
          { client: 'codex', authProfile: 'work-codex', reasoningEffort: 'low' },
          withProfile,
        ),
      ).toEqual({
        client: 'codex',
        authProfile: 'work-codex',
        model: 'gpt-5',
        reasoningEffort: 'low',
        authentication: 'chatgpt',
        executable: executablePath,
      })
      expect(privateProjectReviewedAcpSelection({ client: 'codex' }, withoutProfile)).toEqual({
        client: 'codex',
        model: 'o3-mini',
        authentication: 'api',
        executable: executablePath,
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
