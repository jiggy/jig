import { types } from 'node:util'
import type { JsonValue } from '../json.js'
import type { RunTargetIdentity } from '../project/package-project.js'
import type { PrivateActivationRequest } from '../project/package-resolution.js'
import { normalizeProjectPath } from '../project/paths.js'
import { isExpectedAcpSetupCode } from './acp-setup-diagnostics.js'
import { privateDomainDigest } from './identity.js'

export type PrivateRuntimeReadinessCause =
  | {
      readonly kind: 'acp'
      readonly slot: string
      readonly client: 'codex' | 'claude'
      readonly diagnostic: string
    }
  | { readonly kind: 'dependency'; readonly slot: string; readonly target: RunTargetIdentity }

export interface PrivateResourceQualificationTarget {
  readonly request: PrivateActivationRequest
  readonly disposition: {
    readonly state: string
    readonly code?: string
    readonly causes?: readonly PrivateRuntimeReadinessCause[]
    readonly evidenceDigests?: readonly string[]
  }
}

function normalizePrivateRuntimeReadinessCause(value: unknown): PrivateRuntimeReadinessCause {
  const v = record(value)
  if (
    typeof v.slot !== 'string' ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v.slot) ||
    v.slot.length > 64
  )
    throw new TypeError('invalid readiness cause slot')
  if (v.kind === 'acp') {
    exact(v, ['kind', 'slot', 'client', 'diagnostic'])
    if (
      !['codex', 'claude'].includes(v.client as string) ||
      typeof v.diagnostic !== 'string' ||
      !isExpectedAcpSetupCode(v.client as 'codex' | 'claude', v.diagnostic)
    )
      throw new TypeError('invalid readiness ACP diagnostic')
    return Object.freeze({
      kind: 'acp',
      slot: v.slot,
      client: v.client as 'codex' | 'claude',
      diagnostic: v.diagnostic,
    })
  }
  if (v.kind === 'dependency') {
    exact(v, ['kind', 'slot', 'target'])
    const target = record(v.target)
    let identity: RunTargetIdentity
    if (target.kind === 'flow') {
      exact(target, ['kind', 'path'])
      identity = Object.freeze({
        kind: 'flow',
        path: normalizeProjectPath(target.path, 'readiness target'),
      })
    } else if (target.kind === 'binding') {
      exact(target, ['kind', 'id'])
      if (
        typeof target.id !== 'string' ||
        target.id.length > 64 ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(target.id)
      )
        throw new TypeError('invalid readiness target')
      identity = Object.freeze({ kind: 'binding', id: target.id })
    } else throw new TypeError('invalid readiness target')
    return Object.freeze({ kind: 'dependency', slot: v.slot, target: identity })
  }
  throw new TypeError('invalid runtime readiness cause')
}

/** One cause per exact selected slot, in canonical slot order. */
export function normalizePrivateRuntimeReadinessCauses(
  values: readonly unknown[],
): readonly PrivateRuntimeReadinessCause[] {
  if (values.length === 0) throw new TypeError('readiness causes must name at least one slot')
  let previousSlot = ''
  return Object.freeze(
    values.map((value) => {
      const cause = normalizePrivateRuntimeReadinessCause(value)
      if (previousSlot >= cause.slot)
        throw new TypeError('readiness causes must name distinct slots in canonical order')
      previousSlot = cause.slot
      return cause
    }),
  )
}

export function privateResourceFailureEvidence(
  request: PrivateActivationRequest,
  causes: readonly PrivateRuntimeReadinessCause[],
  childFor: (target: RunTargetIdentity) => PrivateResourceQualificationTarget | undefined,
): string {
  const evidence = causes.map((cause) => {
    const route = request.slots[cause.slot]
    if (cause.kind === 'acp') {
      if (
        route?.kind !== 'native' ||
        route.native !== 'finite-acp' ||
        route.grant?.kind !== 'acp' ||
        route.grant.client !== cause.client
      )
        throw new TypeError('readiness cause does not match ACP route')
      return { cause, grant: route.grant }
    }
    const child = childFor(cause.target)
    if (
      route?.kind !== 'flow' ||
      targetKey(route.target) !== targetKey(cause.target) ||
      child === undefined ||
      targetKey(child.request.target) !== targetKey(cause.target) ||
      child.disposition.state !== 'unavailable' ||
      child.disposition.code !== 'RUNTIME_UNAVAILABLE' ||
      child.disposition.causes === undefined
    )
      throw new TypeError('readiness cause does not match unavailable dependency')
    return {
      cause,
      childRequest: child.request.digest,
      childEvidence: child.disposition.evidenceDigests,
    }
  })
  return privateDomainDigest('JIG-Resource-Qualification/1', {
    request: request.digest,
    evidence,
  } as unknown as JsonValue)
}

/** Retained data cannot make a parent ready while its exact selected child is unavailable. */
export function assertPrivateResourceQualification(
  targets: readonly PrivateResourceQualificationTarget[],
): void {
  const byTarget = new Map(targets.map((target) => [targetKey(target.request.target), target]))
  const childFor = (target: RunTargetIdentity) => byTarget.get(targetKey(target))
  for (const { request, disposition } of targets) {
    const childCauses = Object.entries(request.slots).flatMap(([slot, route]) => {
      if (route.kind !== 'flow') return []
      const child = childFor(route.target)?.disposition
      if (child?.state !== 'unavailable') return []
      if (disposition.state === 'ready' || disposition.state === 'planned')
        throw new TypeError('ready target selects an unavailable dependency')
      return child.code === 'RUNTIME_UNAVAILABLE' && child.causes !== undefined ? [slot] : []
    })
    if (disposition.state !== 'unavailable' || disposition.code !== 'RUNTIME_UNAVAILABLE') {
      if (disposition.causes !== undefined)
        throw new TypeError('only runtime refusal may retain readiness causes')
      continue
    }
    if (disposition.causes === undefined) {
      if (
        childCauses.length > 0 ||
        Object.values(request.slots).some(
          (route) => route.kind === 'native' && route.native === 'finite-acp',
        )
      )
        throw new TypeError('ACP runtime refusal requires closed readiness causes')
      continue // Other unavailable runtime profiles retain their own digest-only evidence.
    }
    const causes = normalizePrivateRuntimeReadinessCauses(disposition.causes)
    if (childCauses.some((slot) => !causes.some((cause) => cause.slot === slot)))
      throw new TypeError('runtime refusal omitted an unavailable dependency')
    const expected = privateResourceFailureEvidence(request, causes, childFor)
    if (disposition.evidenceDigests?.length !== 1 || disposition.evidenceDigests[0] !== expected)
      throw new TypeError('runtime readiness evidence does not match retained causes')
  }
}
function targetKey(target: RunTargetIdentity): string {
  return target.kind === 'flow' ? `flow\0${target.path}` : `binding\0${target.id}`
}
function record(value: unknown): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    types.isProxy(value) ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(value))
  )
    throw new TypeError('readiness cause must be an ordinary object')
  const output: Record<string, unknown> = Object.create(null)
  for (const key of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key)
    if (typeof key !== 'string' || !d?.enumerable || !('value' in d))
      throw new TypeError('invalid readiness cause field')
    output[key] = d.value
  }
  return output
}
function exact(value: Record<string, unknown>, keys: readonly string[]): void {
  if (Object.keys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key)))
    throw new TypeError('invalid readiness cause fields')
}
