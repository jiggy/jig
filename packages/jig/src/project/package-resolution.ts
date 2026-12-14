import { types as utilTypes } from 'node:util'
import {
  PRIVATE_ACTIVATION_TARGET_LIMIT,
  type PrivateActivationPlanningDisposition,
  type PrivateActivationPlanningObservation,
  type PrivateActivationRecipeObservation,
  type PrivateActivationUnavailableCode,
  privateActivationTargetKey,
  requirePrivateActivationPlanningObservation,
} from '../internal/activation-planning.js'
import { type BoundAttachments, normalizeBoundAttachments } from '../internal/bound-attachments.js'
import { privateDomainDigest } from '../internal/identity.js'
import {
  normalizePackageArtifactRef,
  type PackageArtifactRef,
} from '../internal/package-artifact-store.js'
import type { PrivateRuntimeReadinessCause } from '../internal/resource-qualification-evidence.js'
import { canonicalJson, decodeJson1, type JsonObject, type JsonValue } from '../json.js'
import type { PackageEntrypoint } from '../package/inspect.js'
import {
  type InvocationSlots,
  normalizeInvocationSlots,
  resolveInvocationSlots,
} from './invocation-slots.js'
import {
  type PackageProjectValue,
  type RunTargetIdentity,
  requirePackageProjectValue,
} from './package-project.js'
import { normalizeProjectPath } from './paths.js'
import {
  type PrivateRetainedPackageProject,
  requirePrivateRetainedPackageProject,
} from './retained-project.js'

const DIGEST = /^sha256:[0-9a-f]{64}$/
const authenticRetainedObservations = new WeakSet<object>()
const authenticActivationRequests = new WeakSet<object>()

export interface PrivateActivationRequest {
  readonly kind: 'activation-request/4'
  readonly digest: string
  readonly target: RunTargetIdentity
  readonly mode: 'run'
  readonly packagePath: string
  readonly package: PackageArtifactRef
  readonly entrypoint: PackageEntrypoint
  readonly settings: JsonObject
  readonly slots: InvocationSlots
  readonly attachments: Readonly<Record<string, 'read' | 'read-write'>>
  readonly artifactResults?: readonly string[]
  readonly boundAttachments?: BoundAttachments
}

export type PrivateResolutionUnavailableCode = PrivateActivationUnavailableCode

export type PrivateResolutionObservedDisposition =
  | {
      readonly state: 'planned'
      readonly observation: PrivateActivationRecipeObservation
    }
  | {
      readonly state: 'unavailable'
      readonly code: PrivateResolutionUnavailableCode
      readonly causes?: readonly PrivateRuntimeReadinessCause[]
      readonly evidenceDigests: readonly string[]
    }

export interface PrivateResolvedTargetObservation {
  readonly request: PrivateActivationRequest
  readonly disposition: PrivateResolutionObservedDisposition
}

/**
 * Deterministic resolution observation. Even when tied to an authentic
 * retained aggregate, its digest-only activation observations are not
 * executable recipes and this value cannot be admitted.
 */
export interface PrivatePackageResolutionObservation {
  readonly kind: 'package-project-resolution-observation/1'
  readonly admissible: false
  readonly captureDigest: string
  readonly semanticDigest: string
  readonly resolutionInputDigest: string
  readonly planningObservationDigest: string
  readonly mechanismDigest: string
  readonly targets: readonly PrivateResolvedTargetObservation[]
}

const activationRequests = new WeakMap<PackageProjectValue, readonly PrivateActivationRequest[]>()

/** Build the exact requests which trusted runtime planning must answer. */
export function buildPrivateActivationRequests(
  project: PackageProjectValue,
): readonly PrivateActivationRequest[] {
  const linked = requirePackageProjectValue(project)
  const existing = activationRequests.get(linked)
  if (existing !== undefined) return existing
  const flowByPath = new Map(linked.flows.map((flow) => [flow.provenance.projectPath, flow]))
  const requests: PrivateActivationRequest[] = []

  for (const flow of linked.flows) {
    if (!flow.directRun) continue
    if (flow.mode !== 'run' || flow.entrypoint === undefined) {
      throw new Error('direct Run invariant violated')
    }
    requests.push(
      createRequest({
        target: Object.freeze({ kind: 'flow' as const, path: flow.provenance.projectPath }),
        mode: flow.mode,
        packagePath: flow.provenance.projectPath,
        package: flow.package,
        entrypoint: flow.entrypoint,
        settings: emptyRecord(),
        slots: resolveInvocationSlots(flow.uses, flow.slots ?? {}),
        attachments: normalizeRequestAttachments(flow.invocation.attachments ?? {}),
        ...(flow.invocation.artifactResults === undefined
          ? {}
          : { artifactResults: flow.invocation.artifactResults }),
      }),
    )
  }

  for (const binding of linked.bindings) {
    const flow = flowByPath.get(binding.packagePath)
    if (flow === undefined || flow.entrypoint === undefined) {
      throw new Error(`Binding ${binding.id} has no linked exact implementation`)
    }
    requests.push(
      createRequest({
        target: Object.freeze({ kind: 'binding' as const, id: binding.id }),
        mode: flow.mode,
        packagePath: binding.packagePath,
        package: flow.package,
        entrypoint: flow.entrypoint,
        settings: binding.settings,
        slots: resolveInvocationSlots(flow.uses, binding.slots),
        ...(binding.boundAttachments === undefined
          ? {}
          : { boundAttachments: binding.boundAttachments }),
        attachments: normalizeRequestAttachments(flow.invocation.attachments ?? {}),
        ...(flow.invocation.artifactResults === undefined
          ? {}
          : { artifactResults: flow.invocation.artifactResults }),
      }),
    )
  }

  if (requests.length > PRIVATE_ACTIVATION_TARGET_LIMIT) {
    throw new TypeError(`activation requests exceed ${PRIVATE_ACTIVATION_TARGET_LIMIT} targets`)
  }

  requests.sort((left, right) => compareTargets(left.target, right.target))
  const frozen = Object.freeze(requests)
  activationRequests.set(linked, frozen)
  return frozen
}

/** Reject structurally similar requests which did not come from the retained linker boundary. */
export function requirePrivateActivationRequest(value: unknown): PrivateActivationRequest {
  if (value === null || typeof value !== 'object' || !authenticActivationRequests.has(value)) {
    throw new TypeError('activation request was not produced from a linked package project')
  }
  return value as PrivateActivationRequest
}

/**
 * Rebuild an authenticated request from a protected persisted snapshot. The
 * caller remains responsible for proving that storage provenance; this
 * function proves only the closed request shape and its self-identity.
 */
export function restorePrivateActivationRequest(value: unknown): PrivateActivationRequest {
  const root = exactObject(
    value,
    [
      'kind',
      'digest',
      'target',
      'mode',
      'packagePath',
      'package',
      'entrypoint',
      'settings',
      'slots',
      'attachments',
      ...(value !== null && typeof value === 'object' && Object.hasOwn(value, 'artifactResults')
        ? ['artifactResults']
        : []),
      ...(value !== null && typeof value === 'object' && Object.hasOwn(value, 'boundAttachments')
        ? ['boundAttachments']
        : []),
    ],
    'activation request',
  )
  if (root.kind !== 'activation-request/4') {
    throw new TypeError('activation request kind must be activation-request/4')
  }
  const targetValue = exactRecord(root.target, 'activation target')
  let target: RunTargetIdentity
  if (targetValue.kind === 'flow') {
    target = Object.freeze({
      kind: 'flow' as const,
      path: normalizeProjectPath(
        exactObject(targetValue, ['kind', 'path'], 'Flow activation target').path,
        'Flow activation target',
      ),
    })
  } else if (targetValue.kind === 'binding') {
    target = Object.freeze({
      kind: 'binding' as const,
      id: requireLocalName(
        exactObject(targetValue, ['kind', 'id'], 'Binding activation target').id,
        'Binding activation target',
      ),
    })
  } else {
    throw new TypeError('activation target kind must be flow or binding')
  }
  if (root.mode !== 'run') throw new TypeError('activation request mode must be run')
  const packagePath = normalizeProjectPath(root.packagePath, 'activation package path')
  const entrypointValue = exactObject(
    root.entrypoint,
    root.entrypoint !== null &&
      typeof root.entrypoint === 'object' &&
      Object.hasOwn(root.entrypoint, 'selector')
      ? ['path', 'suffix', 'selector']
      : ['path', 'suffix'],
    'activation entrypoint',
  )
  if (
    typeof entrypointValue.path !== 'string' ||
    typeof entrypointValue.suffix !== 'string' ||
    !/^FLOW\.[a-z0-9]{1,16}$/.test(entrypointValue.path) ||
    entrypointValue.path !== `FLOW.${entrypointValue.suffix}`
  ) {
    throw new TypeError('activation entrypoint must be one canonical FLOW.<suffix>')
  }
  if (
    entrypointValue.selector !== undefined &&
    (typeof entrypointValue.selector !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/.test(entrypointValue.selector))
  ) {
    throw new TypeError('activation entrypoint selector is invalid')
  }
  const request = createRequest({
    target,
    mode: root.mode,
    packagePath,
    package: normalizePackageArtifactRef(root.package),
    entrypoint: Object.freeze({
      path: entrypointValue.path,
      suffix: entrypointValue.suffix,
      ...(entrypointValue.selector === undefined ? {} : { selector: entrypointValue.selector }),
    }),
    settings: snapshotJsonObject(root.settings, 'activation settings'),
    slots: normalizeInvocationSlots(snapshotJsonObject(root.slots, 'activation slots')),
    attachments: normalizeRequestAttachments(root.attachments),
    ...(Object.hasOwn(root, 'artifactResults')
      ? { artifactResults: normalizeRequestArtifactResults(root.artifactResults) }
      : {}),
    ...(root.boundAttachments === undefined
      ? {}
      : { boundAttachments: normalizeBoundAttachments(root.boundAttachments) }),
  })
  if (root.digest !== request.digest) {
    throw new TypeError('activation request digest does not match its canonical content')
  }
  return request
}

/**
 * Pure testable reducer over authentic invocation-local meaning. Its output is
 * deliberately not authenticated because capture provenance is caller data.
 */
export function resolveLinkedPackageProjectObservation(
  project: PackageProjectValue,
  captureDigest: string,
  planning: PrivateActivationPlanningObservation,
): PrivatePackageResolutionObservation {
  const linked = requirePackageProjectValue(project)
  const snapshot = requirePrivateActivationPlanningObservation(planning)
  requireDigest(captureDigest, 'capture')

  const requests = buildPrivateActivationRequests(linked)
  if (requests.length !== snapshot.entries.length) {
    throw new TypeError('activation planning observation does not cover the exact target set')
  }
  const plannedByTarget = new Map(
    snapshot.entries.map((entry) => [privateActivationTargetKey(entry.target), entry]),
  )
  const intrinsic = new Map<string, PrivateResolvedTargetObservation>()
  for (const request of requests) {
    const key = privateActivationTargetKey(request.target)
    const planned = plannedByTarget.get(key)
    if (planned === undefined || planned.requestDigest !== request.digest) {
      throw new TypeError(`activation planning observation does not match target ${key}`)
    }
    intrinsic.set(
      key,
      Object.freeze({
        request,
        disposition: copyDisposition(planned.disposition),
      }),
    )
  }

  const targets = requests.map((request) => {
    const target = intrinsic.get(privateActivationTargetKey(request.target))
    if (target === undefined) throw new Error('resolved target invariant violated')
    return target
  })
  const semanticValue = Object.freeze({
    kind: 'package-project-observed-semantics/1' as const,
    project: semanticProject(linked),
    targets: targets.map((target) => semanticTarget(target)),
  })
  const resolutionInputDigest = privateDomainDigest('JIG-Package-Project-Resolution-Input/1', {
    captureDigest,
    planningObservationDigest: snapshot.digest,
  })
  return Object.freeze({
    kind: 'package-project-resolution-observation/1' as const,
    admissible: false as const,
    captureDigest,
    semanticDigest: privateDomainDigest('JIG-Package-Project-Observed-Semantics/1', semanticValue),
    resolutionInputDigest,
    planningObservationDigest: snapshot.digest,
    mechanismDigest: snapshot.mechanismDigest,
    targets: Object.freeze(targets),
  })
}

/** The only path which authenticates capture provenance for an observation. */
export function resolveRetainedPackageProjectObservation(
  project: PrivateRetainedPackageProject,
  planning: PrivateActivationPlanningObservation,
): PrivatePackageResolutionObservation {
  const retained = requirePrivateRetainedPackageProject(project)
  const result = resolveLinkedPackageProjectObservation(
    retained.linked,
    retained.captureDigest,
    planning,
  )
  authenticRetainedObservations.add(result)
  return result
}

export function requirePrivateRetainedResolutionObservation(
  value: unknown,
): PrivatePackageResolutionObservation {
  if (value === null || typeof value !== 'object' || !authenticRetainedObservations.has(value)) {
    throw new TypeError('resolution observation was not tied to the retained aggregate boundary')
  }
  return value as PrivatePackageResolutionObservation
}

function createRequest(
  input: Omit<PrivateActivationRequest, 'kind' | 'digest'>,
): PrivateActivationRequest {
  if (input.boundAttachments !== undefined) {
    if (
      input.target.kind !== 'binding' ||
      Object.keys(input.boundAttachments).length === 0 ||
      Object.keys(input.boundAttachments).some((name) => input.attachments[name] !== 'read')
    )
      throw new TypeError('retained attachments require declared read attachments on a Binding')
  }
  const valueWithoutDigest = Object.freeze({
    kind: 'activation-request/4' as const,
    target: input.target,
    mode: input.mode,
    packagePath: input.packagePath,
    package: input.package,
    entrypoint: input.entrypoint,
    settings: input.settings,
    slots: input.slots,
    attachments: input.attachments,
    ...(input.artifactResults === undefined
      ? {}
      : {
          artifactResults: normalizeRequestArtifactResults(
            input.artifactResults,
            input.attachments,
          ),
        }),
    ...(input.boundAttachments === undefined ? {} : { boundAttachments: input.boundAttachments }),
  })
  const request = Object.freeze({
    ...valueWithoutDigest,
    digest: privateDomainDigest(
      'JIG-Activation-Request/4',
      valueWithoutDigest as unknown as JsonValue,
    ),
  })
  authenticActivationRequests.add(request)
  return request
}

function copyDisposition(
  disposition: PrivateActivationPlanningDisposition,
): PrivateResolutionObservedDisposition {
  if (disposition.state === 'planned') {
    return Object.freeze({ state: 'planned' as const, observation: disposition.observation })
  }
  return Object.freeze({
    state: 'unavailable' as const,
    code: disposition.code,
    ...(disposition.causes === undefined ? {} : { causes: disposition.causes }),
    evidenceDigests: disposition.evidenceDigests,
  })
}

function semanticProject(project: PackageProjectValue): JsonValue {
  return {
    ...(project.entrypoint === undefined ? {} : { entrypoint: project.entrypoint }),
    flows: project.flows.map((flow) => ({
      path: flow.provenance.projectPath,
      package: flow.package,
      mode: flow.mode,
      entrypoint: flow.entrypoint ?? null,
      directRun: flow.directRun,
      uses: flow.uses,
      ...(flow.slots === undefined ? {} : { slots: flow.slots }),
    })),
    bindings: project.bindings.map((binding) => ({
      kind: binding.kind,
      id: binding.id,
      packagePath: binding.packagePath,
      settings: binding.settings,
      slots: binding.slots,
      ...(binding.boundAttachments === undefined
        ? {}
        : { boundAttachments: binding.boundAttachments }),
    })),
  } as unknown as JsonValue
}

function semanticTarget(target: PrivateResolvedTargetObservation): JsonValue {
  return {
    target: target.request.target,
    requestDigest: target.request.digest,
    disposition: semanticDisposition(target.disposition),
  }
}

function semanticDisposition(disposition: PrivateResolutionObservedDisposition): JsonValue {
  return disposition.state === 'planned'
    ? { state: 'planned', observationDigest: disposition.observation.digest }
    : {
        state: 'unavailable',
        code: disposition.code,
        ...(disposition.causes === undefined ? {} : { causes: disposition.causes }),
        evidenceDigests: disposition.evidenceDigests,
      }
}

function emptyRecord<T extends object>(): T {
  return Object.freeze(Object.create(null)) as T
}

function compareTargets(left: RunTargetIdentity, right: RunTargetIdentity): number {
  const a = privateActivationTargetKey(left)
  const b = privateActivationTargetKey(right)
  return a < b ? -1 : a > b ? 1 : 0
}

function requireDigest(value: unknown, label: string): string {
  if (typeof value !== 'string' || !DIGEST.test(value)) {
    throw new TypeError(
      `${label} digest must be sha256: followed by 64 lowercase hexadecimal digits`,
    )
  }
  return value
}

function exactRecord(value: unknown, label: string): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    utilTypes.isProxy(value)
  ) {
    throw new TypeError(`${label} must be an object`)
  }
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError(`${label} must be an ordinary object`)
  }
  const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string') throw new TypeError(`${label} must not contain symbol keys`)
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (descriptor === undefined || !('value' in descriptor) || !descriptor.enumerable) {
      throw new TypeError(`${label}.${key} must be an enumerable data property`)
    }
    result[key] = descriptor.value
  }
  return result
}

function exactObject(
  value: unknown,
  keys: readonly string[],
  label: string,
): Record<string, unknown> {
  const record = exactRecord(value, label)
  const actual = Object.keys(record).sort()
  const expected = [...keys].sort()
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new TypeError(`${label} must contain exactly ${expected.join(', ')}`)
  }
  return record
}

function requireLocalName(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    value.length > 64 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*(?![\s\S])/.test(value)
  ) {
    throw new TypeError(`${label} must be a LocalName`)
  }
  return value
}

function normalizeRequestAttachments(value: unknown): PrivateActivationRequest['attachments'] {
  const input = snapshotJsonObject(value, 'activation attachments')
  if (
    Object.keys(input).length > 8 ||
    Object.values(input).filter((access) => access === 'read-write').length > 1
  )
    throw new TypeError('unsupported root attachment profile')
  const output: Record<string, 'read' | 'read-write'> = Object.create(null)
  for (const name of Object.keys(input).sort()) {
    requireLocalName(name, 'attachment name')
    const access = input[name]
    if (access !== 'read' && access !== 'read-write')
      throw new TypeError('invalid attachment access')
    output[name] = access
  }
  return Object.freeze(output)
}

function normalizeRequestArtifactResults(
  value: unknown,
  attachments: PrivateActivationRequest['attachments'] = {},
): readonly string[] {
  const snapshot = captureJsonValue(value, 'activation artifact results', new WeakSet<object>())
  if (!Array.isArray(snapshot) || snapshot.length > 256)
    throw new TypeError('activation artifact results must be an array of at most 256 names')
  const names = snapshot.map((name) => requireLocalName(name, 'artifact result name'))
  if (new Set(names).size !== names.length)
    throw new TypeError('activation artifact results must contain unique names')
  if (names.some((name) => attachments[name] === 'read-write'))
    throw new TypeError('artifact result collides with a writable attachment')
  return Object.freeze(names)
}

function snapshotJsonObject(value: unknown, label: string): JsonObject {
  const bytes = canonicalJson(captureJsonValue(value, label, new WeakSet<object>()) as JsonValue)
  const snapshot = freezeJson(decodeJson1(bytes))
  if (snapshot === null || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new TypeError(`${label} must be an object`)
  }
  return snapshot as JsonObject
}

function captureJsonValue(value: unknown, label: string, active: WeakSet<object>): JsonValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  ) {
    return value as JsonValue
  }
  if (typeof value !== 'object' || utilTypes.isProxy(value)) {
    throw new TypeError(`${label} must contain only non-proxied JSON values`)
  }
  if (active.has(value)) throw new TypeError(`${label} must not contain cycles`)
  active.add(value)
  try {
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) {
        throw new TypeError(`${label} arrays must be ordinary arrays`)
      }
      const keys = Reflect.ownKeys(value)
      if (
        keys.length !== value.length + 1 ||
        keys.some(
          (key) =>
            typeof key !== 'string' || (key !== 'length' && !/^(?:0|[1-9][0-9]*)$/.test(key)),
        )
      ) {
        throw new TypeError(`${label} arrays must be dense without extra properties`)
      }
      const output: JsonValue[] = []
      for (let index = 0; index < value.length; index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
        if (descriptor === undefined || !('value' in descriptor) || !descriptor.enumerable) {
          throw new TypeError(`${label}[${index}] must be an enumerable data property`)
        }
        output.push(captureJsonValue(descriptor.value, `${label}[${index}]`, active))
      }
      return output
    }
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError(`${label} objects must be ordinary objects`)
    }
    const output: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string') throw new TypeError(`${label} must not contain symbol keys`)
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (descriptor === undefined || !('value' in descriptor) || !descriptor.enumerable) {
        throw new TypeError(`${label}.${key} must be an enumerable data property`)
      }
      output[key] = captureJsonValue(descriptor.value, `${label}.${key}`, active)
    }
    return output
  } finally {
    active.delete(value)
  }
}

function freezeJson(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return Object.freeze(value.map((item) => freezeJson(item)))
  if (value !== null && typeof value === 'object') {
    const source = value as Readonly<Record<string, JsonValue>>
    const output: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>
    for (const key of Object.keys(source)) output[key] = freezeJson(source[key]!)
    return Object.freeze(output)
  }
  return value
}
