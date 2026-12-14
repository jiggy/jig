import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import {
  createPrivateActivationPlanV2,
  decodePrivateActivationCandidateV5,
  decodePrivateActivationPlanV2,
  encodePrivateActivationCandidateV5,
  encodePrivateActivationPlanV2,
  privateActivationCandidateDigestV5,
  privateActivationCandidateEffectMemoryBytes,
  privateActivationCandidateFlowDepth,
  privateActivationPlanDigestV2,
} from '../../src/internal/activation-admission.js'
import {
  EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
  type PrivateBunExecutionLayout,
  privateBunExecutionArtifact,
} from '../../src/internal/bun-execution-layout.js'
import { privateDomainDigest } from '../../src/internal/identity.js'
import {
  PROJECT_EVALUATION_CONTRACT_DIGEST,
  PROJECT_EVALUATION_CONTRACT_ID,
  PROJECT_EVALUATION_CONTRACT_VERSION,
} from '../../src/internal/private-project-evaluation.js'
import {
  decodePrivateProjectLocalLock,
  privateProjectLocalLockDigest,
} from '../../src/internal/project-local-lock.js'
import { canonicalJson, type JsonValue } from '../../src/json.js'
import type { ProjectSlotTarget } from '../../src/project/attachment-routes.js'
import { resolveInvocationSlots } from '../../src/project/invocation-slots.js'

const encoder = new TextEncoder()
function candidateFixture(paths: readonly string[] = ['flows/run'], extraInertPackages = 0) {
  const orderedPaths = [...paths].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
  const packages: Record<string, JsonValue> = Object.fromEntries(
    orderedPaths.map((path) => [
      path,
      {
        digest: digest(`package:${path}`),
        directRun: true,
        uses: {},
      },
    ]),
  )
  const pathTail = ['x'.repeat(220), 'y'.repeat(240), 'z'.repeat(240), 'w'.repeat(240)]
  for (let index = 0; index < extraInertPackages; index += 1) {
    const path = `flows/${String(index).padStart(5, '0')}-${pathTail.join('/')}`
    packages[path] = {
      digest: digest(`package:${path}`),
      directRun: false,
      uses: {},
    }
  }
  const lockBytes = withLf(
    canonicalJson({
      packages,
      bindings: {},
    }),
  )
  const lock = decodePrivateProjectLocalLock(lockBytes)
  const captureDigest = digest('capture')
  const planningObservationDigest = digest('planning-observation')
  const observedSemanticDigest = digest('observed-semantics')
  const targets = orderedPaths.map((path) => ({
    request: activationRequest({
      target: { kind: 'flow', path },
      mode: 'run',
      packagePath: path,
      package: { kind: 'flow-package/0', digest: digest(`package:${path}`) },
      entrypoint: { path: 'FLOW.py', suffix: 'py' },
      settings: {},
      attachments: {},
    }),
    disposition: {
      state: 'unavailable',
      code: 'RUNTIME_UNAVAILABLE',
      evidenceDigests: [digest(`runtime-evidence:${path}`)],
    },
  }))
  const activationMeaningDigest = privateDomainDigest('JIG-Private-Activation-Meaning/1', {
    observedSemanticDigest,
    targets,
  } as unknown as JsonValue)
  return decodePrivateActivationCandidateV5({
    candidate: withLf(
      canonicalJson({
        kind: 'private-activation-candidate/5',
        projectRoot: { device: '64768', inode: '123456' },
        captureDigest,
        observedSemanticDigest,
        activationMeaningDigest,
        resolutionInputDigest: privateDomainDigest('JIG-Package-Project-Resolution-Input/1', {
          captureDigest,
          planningObservationDigest,
        }),
        planningObservationDigest,
        mechanismDigest: digest('mechanism'),
        source: {},
        usedAgentPreference: false,
        flowFingerprints: Object.fromEntries(
          Object.keys(lock.packages).map((path) => [path, digest(path)]),
        ),
        lockDigest: privateProjectLocalLockDigest(lock),
        declarationArtifact: {
          kind: 'author-closure/1',
          closureDigest: digest('declaration-closure'),
          package: { kind: 'flow-package/0', digest: digest('declarations') },
        },
        targets,
      }),
    ),
    lock: lockBytes,
  })
}
function readyCandidateFixture(
  executionPackage: string,
  executionLayout: PrivateBunExecutionLayout = EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
  preparationInputDigest?: string,
) {
  const unavailable = candidateFixture()
  const encoded = encodePrivateActivationCandidateV5(unavailable)
  const candidate = json(encoded.candidate)
  candidate.targets[0].disposition = {
    state: 'ready',
    recipeDigest: digest('ready-recipe'),
    observationDigest: digest('ready-observation'),
    execution: privateBunExecutionArtifact(
      { kind: 'flow-package/0', digest: digest(executionPackage) },
      executionLayout,
      preparationInputDigest === undefined
        ? undefined
        : {
            inputDigest: preparationInputDigest,
            sourceDigest: digest('source-capture'),
            package: { kind: 'flow-package/0', digest: digest(executionPackage) },
          },
    ),
  }
  candidate.activationMeaningDigest = activationMeaningDigest(
    candidate.observedSemanticDigest,
    candidate.targets,
  )
  return decodePrivateActivationCandidateV5({
    candidate: withLf(canonicalJson(candidate)),
    lock: encoded.lock,
  })
}
function slottedCandidateFixture(
  slots: Readonly<Record<string, ProjectSlotTarget>>,
  outer = false,
) {
  const packages = {
    'flows/bug': {
      digest: digest('package:flows/bug'),
      directRun: true,
      uses: {},
    },
    'flows/question': {
      digest: digest('package:flows/question'),
      directRun: true,
      uses: {},
    },
    'flows/router': {
      digest: digest('package:flows/router'),
      directRun: !outer,
      uses: outer
        ? {
            evaluate: {
              id: PROJECT_EVALUATION_CONTRACT_ID,
              version: PROJECT_EVALUATION_CONTRACT_VERSION,
              digest: PROJECT_EVALUATION_CONTRACT_DIGEST,
            },
          }
        : {},
    },
    'flows/wrapper': {
      digest: digest('package:flows/wrapper'),
      directRun: outer,
      uses: {},
    },
  }
  const lockBytes = withLf(
    canonicalJson({
      packages,
      bindings: {
        router: {
          packagePath: 'flows/router',
          settings: { style: 'brief' },
          slots,
        },
        ...(outer
          ? {
              wrapper: {
                packagePath: 'flows/wrapper',
                settings: {},
                slots: { router: { kind: 'binding', id: 'router' } },
              },
            }
          : {}),
      },
    }),
  )
  const lock = decodePrivateProjectLocalLock(lockBytes)
  const target = (path: keyof typeof packages) => ({
    request: activationRequest({
      target: { kind: 'flow', path },
      mode: 'run',
      packagePath: path,
      package: { kind: 'flow-package/0', digest: packages[path].digest },
      entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
      settings: {},
      attachments: {},
    }),
    disposition: {
      state: 'unavailable',
      code: 'RUNTIME_UNAVAILABLE',
      evidenceDigests: [digest(`runtime-evidence:${path}`)],
    },
  })
  const targets = [
    {
      request: activationRequest({
        target: { kind: 'binding', id: 'router' },
        mode: 'run',
        packagePath: 'flows/router',
        package: { kind: 'flow-package/0', digest: packages['flows/router'].digest },
        entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
        settings: { style: 'brief' },
        slots: resolveInvocationSlots(packages['flows/router'].uses, slots),
        attachments: {},
      }),
      disposition: {
        state: 'unavailable',
        code: 'RUNTIME_UNAVAILABLE',
        evidenceDigests: [digest('runtime-evidence:binding:router')],
      },
    },
    ...(outer
      ? [
          {
            request: activationRequest({
              target: { kind: 'binding', id: 'wrapper' },
              mode: 'run',
              packagePath: 'flows/wrapper',
              package: { kind: 'flow-package/0', digest: packages['flows/wrapper'].digest },
              entrypoint: { path: 'FLOW.ts', suffix: 'ts' },
              settings: {},
              slots: {
                router: { kind: 'flow', target: { kind: 'binding', id: 'router' } },
              },
              attachments: {},
            }),
            disposition: {
              state: 'unavailable',
              code: 'RUNTIME_UNAVAILABLE',
              evidenceDigests: [digest('runtime-evidence:binding:wrapper')],
            },
          },
        ]
      : []),
    target('flows/bug'),
    target('flows/question'),
    ...(outer ? [target('flows/wrapper')] : [target('flows/router')]),
  ]
  const captureDigest = digest('slotted-capture')
  const planningObservationDigest = digest('slotted-planning')
  const observedSemanticDigest = digest('slotted-semantics')
  return decodePrivateActivationCandidateV5({
    candidate: withLf(
      canonicalJson({
        kind: 'private-activation-candidate/5',
        projectRoot: { device: '64768', inode: '123456' },
        captureDigest,
        observedSemanticDigest,
        activationMeaningDigest: activationMeaningDigest(observedSemanticDigest, targets),
        resolutionInputDigest: privateDomainDigest('JIG-Package-Project-Resolution-Input/1', {
          captureDigest,
          planningObservationDigest,
        }),
        planningObservationDigest,
        mechanismDigest: digest('mechanism'),
        source: {},
        usedAgentPreference: false,
        flowFingerprints: Object.fromEntries(
          Object.keys(lock.packages).map((path) => [path, digest(path)]),
        ),
        lockDigest: privateProjectLocalLockDigest(lock),
        declarationArtifact: {
          kind: 'author-closure/1',
          closureDigest: digest('slotted-declaration-closure'),
          package: { kind: 'flow-package/0', digest: digest('slotted-declarations') },
        },
        targets,
      }),
    ),
    lock: lockBytes,
  })
}
function activationMeaningDigest(observedSemanticDigest: string, targets: unknown): string {
  return privateDomainDigest('JIG-Private-Activation-Meaning/1', {
    observedSemanticDigest,
    targets,
  } as unknown as JsonValue)
}
function expectInvalidCandidate(
  valid: { candidate: Uint8Array; lock: Uint8Array },
  candidate: unknown,
  message: string,
): void {
  expect(() =>
    decodePrivateActivationCandidateV5({
      candidate: withLf(canonicalJson(candidate as JsonValue)),
      lock: valid.lock,
    }),
  ).toThrow(message)
}
function candidateObjectWithRequest(
  inert: ReturnType<typeof candidateFixture>,
  request: unknown,
): unknown {
  return {
    candidate: {
      ...inert.candidate,
      targets: [{ ...inert.candidate.targets[0]!, request }],
    },
    lock: inert.lock,
  }
}
function expectInvalidPlan(plan: unknown, message: string): void {
  expect(() => decodePrivateActivationPlanV2(withLf(canonicalJson(plan as JsonValue)))).toThrow(
    message,
  )
}
function activationRequest(value: Record<string, unknown>): Record<string, unknown> {
  const request = { kind: 'activation-request/4', slots: {}, ...value }
  return {
    ...request,
    digest: privateDomainDigest('JIG-Activation-Request/4', request as unknown as JsonValue),
  }
}
function requestDigest(value: Record<string, unknown>): string {
  const { digest: _digest, ...content } = value
  return privateDomainDigest('JIG-Activation-Request/4', content as unknown as JsonValue)
}
function withLf(body: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(body.byteLength + 1)
  bytes.set(body)
  bytes[body.byteLength] = 0x0a
  return bytes
}
function json(bytes: Uint8Array): any {
  return JSON.parse(new TextDecoder().decode(bytes))
}
function digest(label: string): string {
  return `sha256:${createHash('sha256').update(label).digest('hex')}`
}

describe('private Candidate/5', () => {
  test('dispatch depth uses authenticated candidate routes and rejects fabricated candidates', () => {
    const artifact = slottedCandidateFixture({ work: { kind: 'flow', path: 'flows/bug' } })
    const parent = artifact.candidate.targets.find(
      ({ request }) => request.target.kind === 'binding',
    )!
    expect(privateActivationCandidateFlowDepth(artifact, parent.request.target)).toBe(2)
    expect(privateActivationCandidateFlowDepth(artifact, { kind: 'flow', path: 'flows/bug' })).toBe(
      1,
    )
    expect(privateActivationCandidateFlowDepth(artifact, parent.request.target)).toBe(2)
    expect(() =>
      privateActivationCandidateFlowDepth({ ...artifact }, parent.request.target),
    ).toThrow('strictly decoded')
    expect(() =>
      privateActivationCandidateFlowDepth(artifact, { kind: 'binding', id: 'absent' }),
    ).toThrow('missing admitted')
  })
  test('branch effect memory includes every reachable reviewed alternative without widening unrelated targets', () => {
    const artifact = slottedCandidateFixture(
      {
        work: { kind: 'flow', path: 'flows/bug' },
        evaluate: {
          kind: 'grant',
          policy: {
            kind: 'evaluation',
            recipe: 'evaluation/parser',
            attachments: { candidate: 'supplied-read', deliverables: 'operation-create' },
          },
        },
      },
      true,
    )
    for (const id of ['router', 'wrapper']) {
      expect(privateActivationCandidateEffectMemoryBytes(artifact, { kind: 'binding', id })).toBe(
        512 * 1024 * 1024,
      )
      expect(privateActivationCandidateEffectMemoryBytes(artifact, { kind: 'binding', id })).toBe(
        512 * 1024 * 1024,
      )
    }
    expect(
      privateActivationCandidateEffectMemoryBytes(artifact, { kind: 'flow', path: 'flows/bug' }),
    ).toBe(256 * 1024 * 1024)
    expect(() =>
      privateActivationCandidateEffectMemoryBytes(
        { ...artifact },
        { kind: 'binding', id: 'router' },
      ),
    ).toThrow('strictly decoded')
    expect(() =>
      privateActivationCandidateEffectMemoryBytes(artifact, { kind: 'binding', id: 'absent' }),
    ).toThrow('missing admitted')
  })
  test('separates observed semantics from canonical final activation meaning', () => {
    const artifact = candidateFixture()
    const encoded = encodePrivateActivationCandidateV5(artifact)

    expect(decodePrivateActivationCandidateV5(encoded)).toEqual(artifact)
    expect(privateActivationCandidateDigestV5(artifact)).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(artifact.candidate.kind).toBe('private-activation-candidate/5')
    expect(artifact.candidate.observedSemanticDigest).toBe(digest('observed-semantics'))
    expect(artifact.candidate.activationMeaningDigest).toBe(
      privateDomainDigest('JIG-Private-Activation-Meaning/1', {
        observedSemanticDigest: artifact.candidate.observedSemanticDigest,
        targets: artifact.candidate.targets,
      } as unknown as JsonValue),
    )
    expect(Object.isFrozen(artifact.candidate)).toBeTrue()
    expect(Object.isFrozen(artifact.candidate.targets)).toBeTrue()
  })
  test('pins one valid execution Package/0 in every ready target', () => {
    const first = readyCandidateFixture('prepared:first')
    const second = readyCandidateFixture('prepared:second')
    const encoded = encodePrivateActivationCandidateV5(first)
    const decoded = decodePrivateActivationCandidateV5(encoded)

    expect(decoded.candidate.targets[0]!.disposition).toEqual({
      state: 'ready',
      recipeDigest: digest('ready-recipe'),
      observationDigest: digest('ready-observation'),
      execution: privateBunExecutionArtifact({
        kind: 'flow-package/0',
        digest: digest('prepared:first'),
      }),
    })
    expect(privateActivationCandidateDigestV5(decoded)).toBe(
      privateActivationCandidateDigestV5(first),
    )
    expect(second.candidate.observedSemanticDigest).toBe(first.candidate.observedSemanticDigest)
    expect(second.candidate.activationMeaningDigest).not.toBe(
      first.candidate.activationMeaningDigest,
    )
    expect(privateActivationCandidateDigestV5(second)).not.toBe(
      privateActivationCandidateDigestV5(first),
    )

    const missing = json(encoded.candidate)
    delete missing.targets[0].disposition.execution
    missing.activationMeaningDigest = activationMeaningDigest(
      missing.observedSemanticDigest,
      missing.targets,
    )
    expectInvalidCandidate(encoded, missing, 'must contain exactly')

    const malformed = json(encoded.candidate)
    malformed.targets[0].disposition.execution.package.digest = 'not-a-digest'
    malformed.activationMeaningDigest = activationMeaningDigest(
      malformed.observedSemanticDigest,
      malformed.targets,
    )
    expectInvalidCandidate(encoded, malformed, 'Package/0 artifact digest')
  })
  test('retains bounded preparation evidence in the admitted execution identity', () => {
    const first = readyCandidateFixture('prepared', undefined, digest('workspace-input'))
    const reopened = decodePrivateActivationCandidateV5(encodePrivateActivationCandidateV5(first))
    expect(reopened.candidate.targets[0]!.disposition).toMatchObject({
      execution: {
        preparation: {
          inputDigest: digest('workspace-input'),
          sourceDigest: digest('source-capture'),
          package: { kind: 'flow-package/0', digest: digest('prepared') },
        },
      },
    })
    const second = readyCandidateFixture('prepared', undefined, digest('changed-input'))
    expect(first.candidate.activationMeaningDigest).not.toBe(
      second.candidate.activationMeaningDigest,
    )
    expect(() => readyCandidateFixture('prepared', undefined, 'untrusted-value')).toThrow()
  })
  test('retains workspace layout and distinguishes layout-only admission changes', () => {
    const layout = {
      flowRoot: 'flows/work',
      members: ['flows/work', 'libs/shared'],
      aliases: [{ path: 'node_modules/shared', target: 'libs/shared' }],
    }
    const first = readyCandidateFixture('same-files', layout)
    const second = readyCandidateFixture('same-files', {
      ...layout,
      aliases: [{ path: 'flows/work/node_modules/shared', target: 'libs/shared' }],
    })
    const reopened = decodePrivateActivationCandidateV5(encodePrivateActivationCandidateV5(first))
    expect(reopened.candidate.targets[0]!.disposition).toMatchObject({ execution: { layout } })
    expect(first.candidate.activationMeaningDigest).not.toBe(
      second.candidate.activationMeaningDigest,
    )
    const encoded = encodePrivateActivationCandidateV5(first)
    const missing = json(encoded.candidate)
    delete missing.targets[0].disposition.execution.layout
    missing.activationMeaningDigest = activationMeaningDigest(
      missing.observedSemanticDigest,
      missing.targets,
    )
    expectInvalidCandidate(encoded, missing, 'private Bun execution layout')
  })
  test('makes the exact Binding slot map part of request and Candidate identity', () => {
    const bug = slottedCandidateFixture({ work: { kind: 'flow', path: 'flows/bug' } })
    const question = slottedCandidateFixture({ work: { kind: 'flow', path: 'flows/question' } })
    const bugRequest = bug.candidate.targets.find(
      ({ request }) => request.target.kind === 'binding',
    )!.request
    const questionRequest = question.candidate.targets.find(
      ({ request }) => request.target.kind === 'binding',
    )!.request

    expect(bugRequest.slots).toEqual({
      work: { kind: 'flow', target: { kind: 'flow', path: 'flows/bug' } },
    })
    expect(Object.isFrozen(bugRequest.slots)).toBeTrue()
    expect(questionRequest.digest).not.toBe(bugRequest.digest)
    expect(question.candidate.activationMeaningDigest).not.toBe(
      bug.candidate.activationMeaningDigest,
    )
    expect(privateActivationCandidateDigestV5(question)).not.toBe(
      privateActivationCandidateDigestV5(bug),
    )

    const encoded = encodePrivateActivationCandidateV5(bug)
    const mismatched = json(encoded.candidate)
    const binding = mismatched.targets.find(({ request }: any) => request.target.kind === 'binding')
    binding.request.slots = {
      work: { kind: 'flow', target: { kind: 'flow', path: 'flows/question' } },
    }
    binding.request.digest = requestDigest(binding.request)
    mismatched.activationMeaningDigest = activationMeaningDigest(
      mismatched.observedSemanticDigest,
      mismatched.targets,
    )
    expectInvalidCandidate(
      encoded,
      mismatched,
      'activation request invocation routes do not match its lock projection',
    )

    const direct = json(encoded.candidate)
    const directTarget = direct.targets.find(
      ({ request }: any) =>
        request.target.kind === 'flow' && request.packagePath === 'flows/router',
    )
    directTarget.request.slots = {
      work: { kind: 'flow', target: { kind: 'flow', path: 'flows/bug' } },
    }
    directTarget.request.digest = requestDigest(directTarget.request)
    direct.activationMeaningDigest = activationMeaningDigest(
      direct.observedSemanticDigest,
      direct.targets,
    )
    expectInvalidCandidate(
      encoded,
      direct,
      'activation request invocation routes do not match its lock projection',
    )
  })
  test('checks complete child maps against retained caller and child interfaces in Candidate and Plan decoding', () => {
    const original = encodePrivateActivationCandidateV5(
      slottedCandidateFixture({ work: { kind: 'flow', path: 'flows/bug' } }),
    )
    const candidate = json(original.candidate)
    const lock = json(original.lock)
    const caller = candidate.targets.find(
      ({ request }: any) => request.target.kind === 'binding',
    ).request
    const child = candidate.targets.find(
      ({ request }: any) => request.packagePath === 'flows/bug',
    ).request
    caller.attachments = { source: 'read', deliverables: 'read-write' }
    for (const { request } of candidate.targets)
      if (request.packagePath === caller.packagePath) request.attachments = caller.attachments
    child.attachments = { source: 'read', deliverables: 'read-write' }
    const mapping = {
      source: { from: 'source' },
      deliverables: { create: true },
    }
    caller.slots.work.attachments = mapping
    lock.bindings.router.slots.work = {
      kind: 'route',
      target: caller.slots.work.target,
      attachments: mapping,
    }
    const encode = (value: any, lockValue: any) => {
      for (const { request } of value.targets) request.digest = requestDigest(request)
      const lockBytes = withLf(canonicalJson(lockValue))
      value.lockDigest = privateProjectLocalLockDigest(decodePrivateProjectLocalLock(lockBytes))
      value.activationMeaningDigest = activationMeaningDigest(
        value.observedSemanticDigest,
        value.targets,
      )
      return { candidate: withLf(canonicalJson(value)), lock: lockBytes }
    }
    const valid = decodePrivateActivationCandidateV5(encode(candidate, lock))
    const plan = createPrivateActivationPlanV2({
      candidate: valid,
      candidateRevision: 1,
      baseGeneration: null,
      lockMode: 'update',
      observedLock: { state: 'absent' },
      operation: 'admission',
    })
    expect(decodePrivateActivationPlanV2(encodePrivateActivationPlanV2(plan))).toEqual(plan)

    const malformed: readonly [string, (caller: any, child: any, mapping: any) => void][] = [
      [
        'read attachment route',
        (_caller, _child, map) => {
          map.source.from = 'missing'
        },
      ],
      [
        'supplied attachment route',
        (_caller, _child, map) => {
          map.deliverables = { supplied: 'read' }
        },
      ],
      [
        'read attachment route',
        (_caller, _child, map) => {
          map.source.from = 'deliverables'
        },
      ],
      [
        'created attachment route',
        (_caller, _child, map) => {
          map.source = { create: true }
        },
      ],
      [
        'created attachment route requires a declared',
        (_caller, selected) => {
          selected.attachments.source = 'read-write'
          selected.attachments.deliverables = 'read'
        },
      ],
      [
        'created attachment route',
        (_caller, selected) => {
          selected.attachments.deliverables = 'read'
        },
      ],
      [
        'every declared child port',
        (_caller, selected) => {
          selected.attachments.extra = 'read'
        },
      ],
      [
        'every declared child port',
        (_caller, selected) => {
          delete selected.attachments.source
        },
      ],
    ]
    for (const [message, change] of malformed) {
      const changed = structuredClone(candidate)
      const changedLock = structuredClone(lock)
      const changedCaller = changed.targets.find(
        ({ request }: any) => request.target.kind === 'binding',
      ).request
      const changedChild = changed.targets.find(
        ({ request }: any) => request.packagePath === 'flows/bug',
      ).request
      change(changedCaller, changedChild, changedCaller.slots.work.attachments)
      changedLock.bindings.router.slots.work.attachments = changedCaller.slots.work.attachments
      const encoded = encode(changed, changedLock)
      // The lock is intentionally inert: package interfaces belong to retained targets.
      expect(decodePrivateProjectLocalLock(encoded.lock).bindings.router).toBeDefined()
      expect(() => decodePrivateActivationCandidateV5(encoded)).toThrow(message)
      const changedPlan = json(encodePrivateActivationPlanV2(plan))
      changedPlan.activationMeaningDigest = changed.activationMeaningDigest
      changedPlan.proposed = {
        lock: changedLock,
        lockDigest: changed.lockDigest,
        targets: changed.targets,
      }
      expectInvalidPlan(changedPlan, message)
    }

    const unmapped = structuredClone(candidate)
    const unmappedLock = structuredClone(lock)
    const unmappedCaller = unmapped.targets.find(
      ({ request }: any) => request.target.kind === 'binding',
    ).request
    delete unmappedCaller.slots.work.attachments
    unmappedLock.bindings.router.slots.work = unmappedCaller.slots.work.target
    expect(() => decodePrivateActivationCandidateV5(encode(unmapped, unmappedLock))).toThrow(
      'attachment-bearing child requires a complete static attachment map',
    )

    const inconsistent = structuredClone(candidate)
    inconsistent.targets.find(
      ({ request }: any) =>
        request.target.kind === 'flow' && request.packagePath === 'flows/router',
    ).request.attachments = {}
    expect(() => decodePrivateActivationCandidateV5(encode(inconsistent, lock))).toThrow(
      'activation targets disagree on their package attachment interface',
    )
  })
  test('rejects an invalid kind and every uncommitted final meaning', () => {
    const valid = encodePrivateActivationCandidateV5(candidateFixture())
    const candidate = json(valid.candidate)

    expectInvalidCandidate(
      valid,
      {
        ...candidate,
        kind: 'invalid-candidate-kind',
      },
      'candidate/5 kind',
    )
    const { observedSemanticDigest, ...withoutObserved } = candidate
    expectInvalidCandidate(
      valid,
      {
        ...withoutObserved,
        semanticDigest: observedSemanticDigest,
      },
      'must contain exactly',
    )
    expectInvalidCandidate(
      valid,
      {
        ...candidate,
        activationMeaningDigest: digest('invented-meaning'),
      },
      'activation meaning digest',
    )
    expectInvalidCandidate(
      valid,
      {
        ...candidate,
        targets: [
          {
            ...candidate.targets[0],
            disposition: {
              state: 'ready',
              recipeDigest: digest('new-recipe'),
              observationDigest: digest('planning-observation'),
              execution: privateBunExecutionArtifact(candidate.targets[0].request.package),
            },
          },
        ],
      },
      'activation meaning digest',
    )
    expect(() =>
      decodePrivateActivationCandidateV5({
        ...valid,
        candidate: encoder.encode(JSON.stringify(candidate, null, 2) + '\n'),
      }),
    ).toThrow('not in canonical')
  })
  test('uses locale-independent ordinal target ordering', () => {
    const artifact = candidateFixture(['flows/ä', 'flows/z'])
    expect(artifact.candidate.targets.map(({ request }) => request.packagePath)).toEqual([
      'flows/z',
      'flows/ä',
    ])

    const encoded = encodePrivateActivationCandidateV5(artifact)
    const alternate = json(encoded.candidate)
    alternate.targets.reverse()
    expect(() =>
      decodePrivateActivationCandidateV5({
        candidate: withLf(canonicalJson(alternate)),
        lock: encoded.lock,
      }),
    ).toThrow('not in canonical')
  })
  test('never traverses unbranded nested request values during object encoding', () => {
    const inert = candidateFixture()

    let requestTraps = 0
    const requestProxy = new Proxy(
      {},
      {
        ownKeys() {
          requestTraps += 1
          return []
        },
      },
    )
    const withRequestProxy = candidateObjectWithRequest(inert, requestProxy)
    expect(() => encodePrivateActivationCandidateV5(withRequestProxy)).toThrow(
      'candidate/5 was not built or strictly decoded',
    )
    expect(() => privateActivationCandidateDigestV5(withRequestProxy)).toThrow(
      'candidate/5 was not built or strictly decoded',
    )
    expect(requestTraps).toBe(0)

    let settingsGetterCalls = 0
    const requestWithSettingsGetter = { ...inert.candidate.targets[0]!.request } as any
    Object.defineProperty(requestWithSettingsGetter, 'settings', {
      enumerable: true,
      get() {
        settingsGetterCalls += 1
        return {}
      },
    })
    expect(() =>
      encodePrivateActivationCandidateV5(
        candidateObjectWithRequest(inert, requestWithSettingsGetter),
      ),
    ).toThrow('candidate/5 was not built or strictly decoded')
    expect(settingsGetterCalls).toBe(0)

    let packageTraps = 0
    const requestWithPackageProxy = {
      ...inert.candidate.targets[0]!.request,
      package: new Proxy(
        {},
        {
          ownKeys() {
            packageTraps += 1
            return []
          },
        },
      ),
    }
    expect(() =>
      encodePrivateActivationCandidateV5(
        candidateObjectWithRequest(inert, requestWithPackageProxy),
      ),
    ).toThrow('candidate/5 was not built or strictly decoded')
    expect(packageTraps).toBe(0)
  })
})
describe('private Plan/2', () => {
  test('derives one canonical proposal and Candidate/5 duplicated identities', () => {
    const candidate = candidateFixture()
    const plan = createPrivateActivationPlanV2({
      candidate,
      candidateRevision: 7,
      baseGeneration: digest('base-generation'),
      lockMode: 'locked',
      observedLock: { state: 'present', lock: candidate.lock },
      operation: 'admission',
    })
    const bytes = encodePrivateActivationPlanV2(plan)

    expect(decodePrivateActivationPlanV2(bytes)).toEqual(plan)
    expect(plan).toMatchObject({
      kind: 'private-activation-plan/2',
      candidateRevision: 7,
      candidateDigest: privateActivationCandidateDigestV5(candidate),
      captureDigest: candidate.candidate.captureDigest,
      resolutionInputDigest: candidate.candidate.resolutionInputDigest,
      planningObservationDigest: candidate.candidate.planningObservationDigest,
      observedSemanticDigest: candidate.candidate.observedSemanticDigest,
      activationMeaningDigest: candidate.candidate.activationMeaningDigest,
      operation: 'admission',
      proposed: {
        lockDigest: candidate.candidate.lockDigest,
        lock: candidate.lock,
        targets: candidate.candidate.targets,
      },
    })
    expect(plan.observedLock).toEqual({
      state: 'present',
      digest: privateProjectLocalLockDigest(candidate.lock),
      lock: candidate.lock,
    })
    expect(privateActivationPlanDigestV2(plan)).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(new TextDecoder().decode(bytes).endsWith('\n')).toBeTrue()
    expect(Object.isFrozen(plan)).toBeTrue()
    expect(Object.isFrozen(plan.proposed)).toBeTrue()
    expect(Object.isFrozen(plan.proposed.targets)).toBeTrue()
  })
  test('keeps lock repair closed and retains exact absent/present observations', () => {
    const candidate = candidateFixture()
    const repair = createPrivateActivationPlanV2({
      candidate,
      candidateRevision: 1,
      baseGeneration: digest('active-generation'),
      lockMode: 'update',
      observedLock: { state: 'absent' },
      operation: 'lock-repair',
    })
    expect(repair.observedLock).toEqual({ state: 'absent' })
    expect(repair.operation).toBe('lock-repair')

    expect(() =>
      createPrivateActivationPlanV2({
        candidate,
        candidateRevision: 1,
        baseGeneration: digest('active-generation'),
        lockMode: 'locked',
        observedLock: { state: 'present', lock: candidate.lock },
        operation: 'lock-repair',
      }),
    ).toThrow('lock repair requires update')
    expect(() =>
      createPrivateActivationPlanV2({
        candidate,
        candidateRevision: 1,
        baseGeneration: null,
        lockMode: 'update',
        observedLock: { state: 'absent' },
        operation: 'lock-repair',
      }),
    ).toThrow('active base generation')
    expect(() =>
      createPrivateActivationPlanV2({
        candidate,
        candidateRevision: 1,
        baseGeneration: digest('active-generation'),
        lockMode: 'update',
        observedLock: { state: 'present', lock: candidate.lock },
        operation: 'lock-repair',
      }),
    ).toThrow('absent or drifted visible lock')
    expect(() =>
      createPrivateActivationPlanV2({
        candidate,
        candidateRevision: 1,
        baseGeneration: null,
        lockMode: 'locked',
        observedLock: { state: 'absent' },
        operation: 'admission',
      }),
    ).toThrow('exact proposed lock observation')
  })
  test('reopens an exact slotted request through Candidate and Plan bytes', () => {
    const candidate = slottedCandidateFixture({
      question: { kind: 'flow', path: 'flows/question' },
      bug: { kind: 'flow', path: 'flows/bug' },
    })
    const reopenedCandidate = decodePrivateActivationCandidateV5(
      encodePrivateActivationCandidateV5(candidate),
    )
    const plan = createPrivateActivationPlanV2({
      candidate: reopenedCandidate,
      candidateRevision: 3,
      baseGeneration: null,
      lockMode: 'update',
      observedLock: { state: 'absent' },
      operation: 'admission',
    })
    const reopenedPlan = decodePrivateActivationPlanV2(encodePrivateActivationPlanV2(plan))
    const request = reopenedPlan.proposed.targets.find(
      ({ request }) => request.target.kind === 'binding',
    )!.request

    expect(request.slots).toEqual({
      bug: { kind: 'flow', target: { kind: 'flow', path: 'flows/bug' } },
      question: { kind: 'flow', target: { kind: 'flow', path: 'flows/question' } },
    })
    expect(Object.isFrozen(request.slots)).toBeTrue()
    expect(reopenedPlan.proposed.lock.bindings.router!.slots).toEqual({
      bug: { kind: 'flow', path: 'flows/bug' },
      question: { kind: 'flow', path: 'flows/question' },
    })
  })
  test('rejects mismatched embedded evidence and alternate encodings', () => {
    const candidate = candidateFixture()
    const plan = createPrivateActivationPlanV2({
      candidate,
      candidateRevision: 3,
      baseGeneration: null,
      lockMode: 'update',
      observedLock: { state: 'present', lock: candidate.lock },
      operation: 'admission',
    })
    const bytes = encodePrivateActivationPlanV2(plan)
    const value = json(bytes)

    expectInvalidPlan(
      {
        ...value,
        proposed: { ...value.proposed, lockDigest: digest('different-lock') },
      },
      'proposed lock digest',
    )
    expectInvalidPlan(
      {
        ...value,
        observedLock: { ...value.observedLock, digest: digest('different-observation') },
      },
      'observed lock digest',
    )
    expectInvalidPlan(
      {
        ...value,
        activationMeaningDigest: digest('different-meaning'),
      },
      'meaning digest',
    )
    expectInvalidPlan(
      {
        ...value,
        resolutionInputDigest: digest('different-resolution-input'),
      },
      'resolution input',
    )
    expectInvalidPlan(
      {
        ...value,
        operation: 'inspect',
      },
      'operation must be',
    )
    expect(() => decodePrivateActivationPlanV2(bytes.subarray(0, bytes.length - 1))).toThrow(
      'not in canonical',
    )
    expect(() =>
      decodePrivateActivationPlanV2(encoder.encode(JSON.stringify(value, null, 2) + '\n')),
    ).toThrow('not in canonical')
    expect(() => decodePrivateActivationPlanV2(Buffer.from(bytes))).toThrow('ordinary Uint8Array')

    let getterCalls = 0
    const accessor = Object.defineProperty(
      {
        candidate,
        candidateRevision: 3,
        baseGeneration: null,
        lockMode: 'update',
        operation: 'admission',
      },
      'observedLock',
      {
        enumerable: true,
        get() {
          getterCalls += 1
          return { state: 'absent' }
        },
      },
    )
    expect(() => createPrivateActivationPlanV2(accessor as any)).toThrow(
      'observedLock must be an enumerable data property',
    )
    expect(getterCalls).toBe(0)

    const nestedAccessor = json(bytes)
    let nestedGetterCalls = 0
    Object.defineProperty(nestedAccessor.proposed.lock.packages['flows/run'], 'digest', {
      enumerable: true,
      get() {
        nestedGetterCalls += 1
        return digest('run-package')
      },
    })
    expect(() => encodePrivateActivationPlanV2(nestedAccessor)).toThrow(
      'plan/2 was not built or strictly decoded',
    )
    expect(nestedGetterCalls).toBe(0)

    const nestedProxy = json(bytes)
    let nestedProxyTraps = 0
    nestedProxy.proposed.lock.packages = new Proxy(
      {},
      {
        ownKeys() {
          nestedProxyTraps += 1
          return []
        },
      },
    )
    expect(() => encodePrivateActivationPlanV2(nestedProxy)).toThrow(
      'plan/2 was not built or strictly decoded',
    )
    expect(nestedProxyTraps).toBe(0)

    for (const field of ['request', 'settings', 'package'] as const) {
      const nested = json(bytes)
      let traps = 0
      const trap = new Proxy(
        {},
        {
          ownKeys() {
            traps += 1
            return []
          },
        },
      )
      if (field === 'request') {
        nested.proposed.targets[0].request = trap
      } else {
        nested.proposed.targets[0].request[field] = trap
      }
      expect(() => encodePrivateActivationPlanV2(nested)).toThrow(
        'plan/2 was not built or strictly decoded',
      )
      expect(() => privateActivationPlanDigestV2(nested)).toThrow(
        'plan/2 was not built or strictly decoded',
      )
      expect(traps).toBe(0)
    }
  })
  test(
    'rejects an aggregate Plan that exceeds JSON/0 although each lock fits',
    () => {
      const candidate = candidateFixture(['flows/run'], 8_000)
      expect(() =>
        createPrivateActivationPlanV2({
          candidate,
          candidateRevision: 1,
          baseGeneration: null,
          lockMode: 'locked',
          observedLock: { state: 'present', lock: candidate.lock },
          operation: 'admission',
        }),
      ).toThrow('maximum encoded bytes exceeded')
    },
    process.platform === 'darwin' ? 90_000 : 30_000,
  )
})
