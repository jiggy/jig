import { createHash } from 'node:crypto'
import { asciiJsonString } from '../cli-usage.js'
import type { CapturedPackage } from '../package/capture.js'
import type { PrivateActivationCandidateArtifactV5 } from './activation-admission.js'
import type { PrivateActivationReviewPlan } from './activation-admission-store.js'
import type { PrivateFileLocation } from './descriptor-files.js'
import {
  captureStoredPackage,
  normalizePackageArtifactRef,
  type PackageArtifactRef,
} from './package-artifact-store.js'

const MAX_FILE_BYTES = 64 * 1024
const MAX_CHANGED_FILES = 80
const MAX_DETAIL_BYTES = 64 * 1024
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/** Project retained authored bytes only. Prepared dependencies are policy evidence. */
export async function renderPrivateReviewSourceDiff(
  store: PrivateFileLocation,
  review: Pick<PrivateActivationReviewPlan, 'baseCandidate' | 'candidate'>,
  signal: AbortSignal,
) {
  const before = sources(review.baseCandidate)
  const after = sources(review.candidate)
  const preview: string[] = []
  const details: string[] = []
  let detailBytes = 0
  let changed = 0
  let omittedPackages = false
  for (const prefix of new Set([...after.keys(), ...before.keys()])) {
    signal.throwIfAborted()
    const oldRef = before.get(prefix)
    const newRef = after.get(prefix)
    if (oldRef?.digest === newRef?.digest) continue
    if (changed >= MAX_CHANGED_FILES || detailBytes >= MAX_DETAIL_BYTES) {
      omittedPackages = true
      break
    }
    let old: CapturedPackage | undefined
    let next: CapturedPackage | undefined
    try {
      if (oldRef !== undefined) old = await captureStoredPackage(store, oldRef)
      if (newRef !== undefined) next = await captureStoredPackage(store, newRef)
      const oldFiles = new Map(old?.files.map(({ path, size }) => [path, size]))
      const newFiles = new Map(next?.files.map(({ path, size }) => [path, size]))
      for (const path of [...new Set([...newFiles.keys(), ...oldFiles.keys()])].sort()) {
        signal.throwIfAborted()
        if (changed >= MAX_CHANGED_FILES || detailBytes >= MAX_DETAIL_BYTES) {
          omittedPackages = true
          break
        }
        const oldSize = oldFiles.get(path)
        const newSize = newFiles.get(path)
        const file = prefix.startsWith('\0')
          ? `${prefix.slice(1)} / ${path}`
          : prefix === ''
            ? path
            : `${prefix}/${path}`
        const name = asciiJsonString(file.length > 200 ? `${file.slice(0, 199)}…` : file)
        const exactName = asciiJsonString(file)
        const left = await textFile(old, path, oldSize)
        const right = await textFile(next, path, newSize)
        if (oldSize === newSize && left !== undefined && left === right) continue
        const title = oldSize === undefined ? '+' : newSize === undefined ? '-' : '~'
        if (left === undefined || right === undefined) {
          const a = await fileIdentity(old, path, oldSize, signal)
          const b = await fileIdentity(next, path, newSize, signal)
          if (a === b) continue
          const detail = `${title} ${exactName}\n  ${a} -> ${b}\n`
          if (changed < 6) preview.push(`${title} ${name} (see details for file identity)\n`)
          addDetail(detail)
        } else {
          const lines = changedLines(left, right)
          if (changed < 6) preview.push(`${title} ${name}\n${linePreview(lines)}`)
          const detail = `${title} ${exactName}\n${lineDetails(lines, oldSize === undefined ? undefined : left, newSize === undefined ? undefined : right)}`
          addDetail(detail)
        }
        changed++
      }
    } finally {
      try {
        await next?.dispose()
      } finally {
        await old?.dispose()
      }
    }
  }
  if (preview.length === 0) return { text: '', details: '' }
  if (changed > preview.length || omittedPackages)
    preview.push('  Additional changed files are omitted from this preview.\n')
  if (omittedPackages)
    details.push('  Source diff limit reached. See the reviewed package identities below.\n')
  const wrap = (lines: string[]) => `Authored source changes\n${lines.join('')}\n`
  return { text: wrap(preview), details: wrap(details) }

  function addDetail(detail: string): void {
    if (detailBytes + detail.length <= MAX_DETAIL_BYTES) {
      details.push(detail)
      detailBytes += detail.length
    } else {
      omittedPackages = true
      detailBytes = MAX_DETAIL_BYTES
    }
  }
}

function sources(
  artifact: PrivateActivationCandidateArtifactV5 | null,
): Map<string, PackageArtifactRef> {
  if (artifact === null) return new Map()
  return new Map([
    ['', artifact.candidate.declarationArtifact.package],
    ...Object.entries(artifact.lock.packages).map(
      ([path, { digest }]) =>
        [path, normalizePackageArtifactRef({ kind: 'flow-package/0', digest })] as const,
    ),
    ...Object.entries(artifact.candidate.dependencySources ?? {}).map(
      ([path, ref]) =>
        [
          path === '.' ? '\0Project dependency source' : `\0Dependency source for ${path}`,
          ref,
        ] as const,
    ),
  ])
}

async function textFile(
  source: CapturedPackage | undefined,
  path: string,
  size: number | undefined,
) {
  if (size === undefined) return ''
  if (size > MAX_FILE_BYTES) return undefined
  const bytes = await source!.read(path, MAX_FILE_BYTES)
  try {
    const text = decoder.decode(bytes)
    return text.includes('\0') ? undefined : text
  } catch {
    return undefined
  }
}

async function fileIdentity(
  source: CapturedPackage | undefined,
  path: string,
  size: number | undefined,
  signal: AbortSignal,
) {
  if (size === undefined) return 'absent'
  const hash = createHash('sha256')
  for await (const chunk of source!.stream(path)) {
    signal.throwIfAborted()
    hash.update(chunk)
  }
  return `${size} bytes, sha256:${hash.digest('hex')}`
}

function changedLines(before: string, after: string) {
  const a = before.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const b = after.match(/[^\n]*\n|[^\n]+$/g) ?? []
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  return { start, removed: a.slice(start, endA), added: b.slice(start, endB) }
}

function linePreview(lines: ReturnType<typeof changedLines>) {
  const { start, removed, added } = lines
  const render = (rows: string[], sign: string) =>
    rows
      .slice(0, 3)
      .map(
        (row, i) =>
          `  ${sign}${start + i + 1} ${asciiJsonString(row.slice(0, 120))}${row.length > 120 ? ' …' : ''}\n`,
      )
      .join('')
  return (
    render(removed, '-') +
    render(added, '+') +
    (removed.length > 3 || added.length > 3
      ? '  Additional lines are omitted from this preview.\n'
      : '')
  )
}

function lineDetails(
  { start, removed, added }: ReturnType<typeof changedLines>,
  before: string | undefined,
  after: string | undefined,
) {
  const render = (rows: string[], sign: string) =>
    rows
      .slice(0, 24)
      .map(
        (row, i) =>
          `  ${sign}${start + i + 1} ${asciiJsonString(row.slice(0, 240))}${row.length > 240 ? ' …' : ''}\n`,
      )
      .join('')
  const clipped = [removed, added].some(
    (lines) => lines.length > 24 || lines.some((line) => line.length > 240),
  )
  const identity = (text: string | undefined) =>
    text === undefined ? 'absent' : `sha256:${createHash('sha256').update(text).digest('hex')}`
  const evidence = clipped
    ? `  Source excerpt. Exact file digests ${identity(before)} -> ${identity(after)}\n`
    : ''
  return render(removed, '-') + render(added, '+') + evidence
}
