import { createHash, randomUUID } from 'node:crypto'
import { type BigIntStats, constants } from 'node:fs'
import { type FileHandle, open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { CheckError, invalid, unavailable } from '../diagnostics.js'
import {
  PACKAGE_1_HEADER_TEXT,
  PRIVATE_PACKAGE_ARTIFACT_STORE_LIMITS,
} from '../package/capacity.js'
import {
  type CapturedFile,
  type CapturedPackage,
  type CapturedPackageBacking,
  createCapturedPackage,
} from '../package/capture.js'
import { encodePackage1, PACKAGE_1_LIMITS, packageDigest } from '../package/digest.js'
import {
  assertNoPathCollisions,
  comparePathBytes,
  PACKAGE_1_MAX_PATH_BYTES,
  validateLogicalPath,
} from '../package/paths.js'
import {
  linkPrivateFile as link,
  mkdirPrivateFile,
  openPrivateFile as openFile,
  type PrivateChildLocation,
  type PrivateFileLocation,
  privateChildLocation,
  privateDirectoryEntries,
  statPrivateFile as statFile,
  unlinkPrivateFile as unlink,
} from './descriptor-files.js'
import { privateMacosAnonymousBacking } from './macos-descriptor-files.js'

const ARTIFACT_KIND = 'flow-package/0'
const DIGEST_PATTERN = /^sha256:([0-9a-f]{64})$/
const HEADER = Buffer.from(PACKAGE_1_HEADER_TEXT, 'ascii')
const COPY_CHUNK_BYTES = 1024 * 1024
// Linux O_TMPFILE is __O_TMPFILE | O_DIRECTORY; Node does not expose it.
const O_TMPFILE = 0o20000000 | constants.O_DIRECTORY

export { PRIVATE_PACKAGE_ARTIFACT_STORE_LIMITS } from '../package/capacity.js'

const snapshotReaders = new WeakMap<FileHandle, FileHandle>()

const publicationTurns = new Map<string, Promise<void>>()

declare const packageArtifactDigestBrand: unique symbol

export type PackageDigest = string & {
  readonly [packageArtifactDigestBrand]: 'Package/0'
}

/** A private durable reference to Package/0 bytes, not provenance or admission. */
export interface PackageArtifactRef {
  readonly kind: typeof ARTIFACT_KIND
  readonly digest: PackageDigest
}

/**
 * Publish one captured Package/0 value into an already-protected host store.
 * The source capture remains owned by the caller.
 */
export async function publishCapturedPackage(
  storeRoot: PrivateFileLocation,
  captured: CapturedPackage,
): Promise<PackageArtifactRef> {
  const identity = await statFile(storeRoot)
  const key = `${identity.dev}:${identity.ino}`
  const prior = publicationTurns.get(key)
  let release!: () => void
  const turn = new Promise<void>((resolveTurn) => {
    release = resolveTurn
  })
  publicationTurns.set(key, turn)
  if (prior !== undefined) await prior
  try {
    return await publishCapturedPackageExclusive(storeRoot, captured)
  } finally {
    release()
    if (publicationTurns.get(key) === turn) publicationTurns.delete(key)
  }
}

async function publishCapturedPackageExclusive(
  storeRoot: PrivateFileLocation,
  captured: CapturedPackage,
): Promise<PackageArtifactRef> {
  const digest = parsePackageDigest(captured.digest)
  const artifactBytes = privatePackageArtifactArchiveBytes(captured.files)
  if (artifactBytes > PRIVATE_PACKAGE_ARTIFACT_STORE_LIMITS.artifactBytes) {
    unavailable(
      'PACKAGE_ARTIFACT_LIMIT',
      `Package/0 artifact exceeds the fixed ${PRIVATE_PACKAGE_ARTIFACT_STORE_LIMITS.artifactBytes}-byte alpha limit`,
    )
  }
  const reference = packageArtifactRef(digest)
  // An existing object needs byte verification, but no directory creation or sync.
  try {
    await inspectStoredPackageFiles(storeRoot, reference)
    return await requireMatchingCapturedPackage(captured, reference)
  } catch (error) {
    if (!(error instanceof CheckError) || error.code !== 'PACKAGE_ARTIFACT_MISSING') throw error
  }

  const location = await openArtifactShard(storeRoot, digest, true)
  const stage = privateChildLocation(location.directory, `.stage-${process.pid}-${randomUUID()}`)
  let stageHandle: FileHandle | undefined
  let stageExists = false
  let result: PackageArtifactRef | undefined
  let failure: unknown

  try {
    const existing = await verifyExistingPackageArtifactFile(
      location.finalPath,
      digest,
      `stored Package/0 ${digest}`,
      location.ownerUid,
    )
    if (existing) {
      return await requireMatchingCapturedPackage(captured, reference)
    }

    const retainedBytes = await retainedStoreBytes(storeRoot, location.ownerUid)
    if (retainedBytes + artifactBytes > PRIVATE_PACKAGE_ARTIFACT_STORE_LIMITS.storeBytes) {
      unavailable(
        'PACKAGE_ARTIFACT_STORE_LIMIT',
        `protected Package/0 store exceeds the fixed ${PRIVATE_PACKAGE_ARTIFACT_STORE_LIMITS.storeBytes}-byte alpha limit`,
      )
    }

    stageHandle = await openFile(
      stage,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    )
    stageExists = true
    const observedDigest = await writeCapturedArchive(stageHandle, captured)
    if (observedDigest !== digest) {
      invalid(
        'PACKAGE_ARTIFACT_SOURCE_MISMATCH',
        `captured Package/0 bytes produced ${observedDigest}, not ${digest}`,
      )
    }

    await stageHandle.sync()
    await stageHandle.chmod(0o400)
    await stageHandle.sync()
    await stageHandle.close()
    stageHandle = undefined

    await readPackageArtifactFile(
      stage,
      digest,
      'staged Package/0 artifact',
      location.ownerUid,
      false,
    )

    try {
      await link(stage, location.finalPath)
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) {
        if (hasCode(error, 'EPERM') || hasCode(error, 'EOPNOTSUPP') || hasCode(error, 'EXDEV')) {
          unavailable(
            'PACKAGE_ARTIFACT_ATOMIC_PUBLISH_UNAVAILABLE',
            'the protected store does not support same-filesystem hard-link publication',
          )
        }
        throw error
      }

      await unlink(stage)
      stageExists = false
      await location.directory.sync()
      await readPackageArtifactFile(
        location.finalPath,
        digest,
        `stored Package/0 ${digest}`,
        location.ownerUid,
        false,
      )
      result = packageArtifactRef(digest)
      return result
    }

    await requireSameFile(stage, location.finalPath)
    await location.directory.sync()
    await unlink(stage)
    stageExists = false
    await location.directory.sync()
    result = packageArtifactRef(digest)
    return result
  } catch (error) {
    failure = isResourceError(error)
      ? new CheckError(
          'unavailable',
          'PACKAGE_ARTIFACT_RESOURCE_EXHAUSTED',
          `cannot publish Package/0 artifact: ${errorText(error)}`,
        )
      : error
  } finally {
    const cleanupFailures: unknown[] = []
    if (stageHandle !== undefined) {
      try {
        await stageHandle.close()
      } catch (error) {
        cleanupFailures.push(error)
      }
    }
    if (stageExists) {
      try {
        await unlink(stage)
        await location.directory.sync()
      } catch (error) {
        cleanupFailures.push(error)
      }
    }
    try {
      await location.directory.close()
    } catch (error) {
      cleanupFailures.push(error)
    }
    if (cleanupFailures.length > 0) {
      if (failure !== undefined) cleanupFailures.unshift(failure)
      // biome-ignore lint/correctness/noUnsafeFinally: Publication is not complete when owned cleanup fails.
      throw new AggregateError(cleanupFailures, 'Package/0 publication cleanup did not complete')
    }
  }
  if (failure !== undefined) throw failure
  if (result === undefined) throw new Error('Package/0 publication produced no result')
  return result
}

/** Exact canonical archive size derived without staging package bytes. */
export function privatePackageArtifactArchiveBytes(
  files: readonly { readonly path: string; readonly size: number }[],
): number {
  let bytes = HEADER.byteLength + 8
  for (const file of files) {
    validateLogicalPath(file.path)
    const pathBytes = Buffer.byteLength(file.path)
    if (pathBytes > PACKAGE_1_MAX_PATH_BYTES || !Number.isSafeInteger(file.size) || file.size < 0) {
      invalid(
        'PACKAGE_ARTIFACT_SOURCE_INVALID',
        'captured Package/0 metadata is invalid',
        file.path,
      )
    }
    bytes += 1 + 4 + pathBytes + 8 + file.size
    if (!Number.isSafeInteger(bytes)) {
      invalid('PACKAGE_ARTIFACT_SOURCE_INVALID', 'captured Package/0 archive size is invalid')
    }
  }
  return bytes
}

/** Acquire a newly verified invocation-local capture of one retained package. */
export async function captureStoredPackage(
  storeRoot: PrivateFileLocation,
  reference: PackageArtifactRef,
): Promise<CapturedPackage> {
  const parsed = await readStoredPackage(storeRoot, reference, true)
  return createCapturedPackage(parsed.label, parsed.files, parsed.digest, parsed.backing!)
}

/** Recheck complete retained bytes when the caller needs file records but no byte snapshot. */
export async function inspectStoredPackageFiles(
  storeRoot: PrivateFileLocation,
  reference: PackageArtifactRef,
): Promise<readonly CapturedFile[]> {
  return (await readStoredPackage(storeRoot, reference, false)).files
}

async function readStoredPackage(
  storeRoot: PrivateFileLocation,
  reference: PackageArtifactRef,
  copy: boolean,
) {
  const digest = parsePackageArtifactRef(reference)
  const label = `stored Package/0 ${digest}`
  let location: ArtifactShard | undefined
  let parsed: Awaited<ReturnType<typeof readPackageArtifactFile>> | undefined
  try {
    location = await openArtifactShard(storeRoot, digest, false)
    // Publication synchronizes both the artifact and its shard before it
    // returns a reference. Acquisition rechecks the exact inode and complete
    // Package/0 digest; syncing an unchanged directory here adds no evidence.
    parsed = await readPackageArtifactFile(
      location.finalPath,
      digest,
      label,
      location.ownerUid,
      copy,
    )
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      unavailable('PACKAGE_ARTIFACT_MISSING', `stored Package/0 ${digest} is missing`)
    }
    if (isResourceError(error)) {
      unavailable(
        'PACKAGE_ARTIFACT_RESOURCE_EXHAUSTED',
        `cannot acquire Package/0 artifact: ${errorText(error)}`,
      )
    }
    throw error
  } finally {
    if (location !== undefined) {
      try {
        await location.directory.close()
      } catch (error) {
        await parsed?.backing?.dispose()
        // biome-ignore lint/correctness/noUnsafeFinally: Do not expose a capture when its shard failed to close.
        throw error
      }
    }
  }
  return { ...parsed!, label, digest }
}

function packageArtifactRef(digest: PackageDigest): PackageArtifactRef {
  return Object.freeze({ kind: ARTIFACT_KIND, digest })
}

async function requireMatchingCapturedPackage(
  captured: CapturedPackage,
  reference: PackageArtifactRef,
): Promise<PackageArtifactRef> {
  const observedDigest = await digestCapturedPackage(captured)
  if (observedDigest !== reference.digest) {
    invalid(
      'PACKAGE_ARTIFACT_SOURCE_MISMATCH',
      `captured Package/0 bytes produced ${observedDigest}, not ${reference.digest}`,
    )
  }
  return reference
}

/** Normalize an untrusted value at a private PackageArtifactRef boundary. */
export function normalizePackageArtifactRef(reference: unknown): PackageArtifactRef {
  return packageArtifactRef(parsePackageArtifactRef(reference))
}

function parsePackageArtifactRef(reference: unknown): PackageDigest {
  if (typeof reference !== 'object' || reference === null || Array.isArray(reference)) {
    invalid('PACKAGE_ARTIFACT_REF', 'Package/0 artifact reference must be an object')
  }
  const prototype = Object.getPrototypeOf(reference)
  const keys = Reflect.ownKeys(reference).sort((left, right) =>
    String(left).localeCompare(String(right)),
  )
  if (prototype !== Object.prototype && prototype !== null) {
    invalid('PACKAGE_ARTIFACT_REF', 'Package/0 artifact reference must be a plain object')
  }
  if (keys.length !== 2 || keys[0] !== 'digest' || keys[1] !== 'kind') {
    invalid(
      'PACKAGE_ARTIFACT_REF',
      `Package/0 artifact reference must contain only kind=${ARTIFACT_KIND} and digest`,
    )
  }
  const kind = Object.getOwnPropertyDescriptor(reference, 'kind')
  const digest = Object.getOwnPropertyDescriptor(reference, 'digest')
  if (
    kind === undefined ||
    !('value' in kind) ||
    !kind.enumerable ||
    kind.value !== ARTIFACT_KIND ||
    digest === undefined ||
    !('value' in digest) ||
    !digest.enumerable
  ) {
    invalid(
      'PACKAGE_ARTIFACT_REF',
      `Package/0 artifact reference must contain enumerable data fields kind=${ARTIFACT_KIND} and digest`,
    )
  }
  return parsePackageDigest(digest.value)
}

function parsePackageDigest(value: unknown): PackageDigest {
  if (typeof value !== 'string' || !DIGEST_PATTERN.test(value)) {
    invalid(
      'PACKAGE_ARTIFACT_DIGEST',
      'Package/0 artifact digest must be sha256: followed by 64 lowercase hexadecimal digits',
    )
  }
  return value as PackageDigest
}

interface ArtifactShard {
  readonly directory: FileHandle
  readonly finalPath: PrivateChildLocation
  readonly ownerUid: bigint
}

async function openArtifactShard(
  storeRoot: PrivateFileLocation,
  digest: PackageDigest,
  create: boolean,
): Promise<ArtifactShard> {
  const hexadecimal = DIGEST_PATTERN.exec(digest)![1]!
  let parent = await openStoreRoot(storeRoot)
  try {
    for (const segment of ['packages', 'v1', 'sha256', hexadecimal.slice(0, 2)]) {
      const childPath = privateChildLocation(parent.handle, segment)
      if (create) {
        try {
          await mkdirPrivateFile(childPath)
        } catch (error) {
          if (!hasCode(error, 'EEXIST')) throw error
        }
      }
      const child = await openFile(
        childPath,
        constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      )
      try {
        const information = await child.stat({ bigint: true })
        requireProtectedDirectory(
          information,
          'protected Package/0 store directory',
          parent.ownerUid,
        )
        // Every publisher establishes durability before relying on this name,
        // including one which lost the concurrent mkdir race.
        if (create) await parent.handle.sync()
      } catch (error) {
        await child.close().catch(() => undefined)
        throw error
      }
      const ownerUid = parent.ownerUid
      try {
        await parent.handle.close()
      } catch (error) {
        await child.close().catch(() => undefined)
        throw error
      }
      parent = { handle: child, ownerUid }
    }
    const directory = parent.handle
    return {
      directory,
      finalPath: privateChildLocation(directory, `${hexadecimal.slice(2)}.pkg`),
      ownerUid: parent.ownerUid,
    }
  } catch (error) {
    await parent.handle.close().catch(() => undefined)
    throw error
  }
}

interface OpenStoreDirectory {
  readonly handle: FileHandle
  readonly ownerUid: bigint
}

async function openStoreRoot(storeRoot: PrivateFileLocation): Promise<OpenStoreDirectory> {
  const path = typeof storeRoot === 'string' ? resolve(storeRoot) : storeRoot
  const displayPath = typeof path === 'string' ? path : undefined
  let observed: BigIntStats
  try {
    observed = await statFile(path)
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      unavailable(
        'PACKAGE_ARTIFACT_STORE_MISSING',
        'protected Package/0 store root does not exist',
        displayPath,
      )
    }
    throw error
  }
  if (observed.isSymbolicLink()) {
    invalid(
      'PACKAGE_ARTIFACT_STORE',
      'protected Package/0 store root must not be a symlink',
      displayPath,
    )
  }
  const handle = await openFile(
    path,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  try {
    const actual = await handle.stat({ bigint: true })
    if (!sameIdentity(observed, actual)) {
      unavailable(
        'PACKAGE_ARTIFACT_STORE_CHANGED',
        'protected Package/0 store root changed while opening',
        displayPath,
      )
    }
    if (typeof process.geteuid !== 'function') {
      unavailable(
        'PACKAGE_ARTIFACT_STORE_UNAVAILABLE',
        'the Package/0 store requires a Unix effective user identity',
      )
    }
    const expectedUid = BigInt(process.geteuid())
    requireProtectedDirectory(actual, 'protected Package/0 store root', expectedUid)
    return { handle, ownerUid: expectedUid }
  } catch (error) {
    await handle.close().catch(() => undefined)
    throw error
  }
}

function requireProtectedDirectory(
  information: BigIntStats,
  description: string,
  expectedUid: bigint,
): void {
  if (!information.isDirectory())
    invalid('PACKAGE_ARTIFACT_STORE', `${description} must be a directory`)
  if (information.uid !== expectedUid) {
    invalid(
      'PACKAGE_ARTIFACT_STORE_OWNER',
      `${description} must be owned by the Jig coordinator identity`,
    )
  }
  if ((information.mode & 0o022n) !== 0n) {
    invalid(
      'PACKAGE_ARTIFACT_STORE_PERMISSIONS',
      `${description} must not be writable by group or others`,
    )
  }
}

async function verifyExistingPackageArtifactFile(
  path: PrivateFileLocation,
  expectedDigest: PackageDigest,
  sourceLabel: string,
  expectedOwnerUid: bigint,
): Promise<boolean> {
  try {
    await readPackageArtifactFile(path, expectedDigest, sourceLabel, expectedOwnerUid, false)
    return true
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return false
    throw error
  }
}

async function retainedStoreBytes(
  storeRoot: PrivateFileLocation,
  expectedOwnerUid: bigint,
): Promise<number> {
  let total = 0n
  const maximum = BigInt(PRIVATE_PACKAGE_ARTIFACT_STORE_LIMITS.storeBytes)

  async function visit(directory: FileHandle): Promise<void> {
    for await (const entry of privateDirectoryEntries(directory)) {
      const childPath = privateChildLocation(directory, entry.name)
      const information = await statFile(childPath)
      if (information.isSymbolicLink())
        invalid('PACKAGE_ARTIFACT_STORE', 'protected Package/0 store contains a symlink')
      if (information.isDirectory()) {
        requireProtectedDirectory(
          information,
          'protected Package/0 store directory',
          expectedOwnerUid,
        )
        const child = await openFile(
          childPath,
          constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
        )
        try {
          const opened = await child.stat({ bigint: true })
          requireProtectedDirectory(opened, 'protected Package/0 store directory', expectedOwnerUid)
          if (!sameIdentity(information, opened))
            unavailable(
              'PACKAGE_ARTIFACT_STORE_CHANGED',
              'protected store directory changed during enumeration',
            )
          await visit(child)
        } finally {
          await child.close()
        }
        if (total > maximum) return
        continue
      }
      if (!information.isFile() || information.uid !== expectedOwnerUid || information.nlink < 1n)
        invalid('PACKAGE_ARTIFACT_STORE', 'protected Package/0 store contains an unsafe entry')
      total += information.size
      if (total > maximum) return
    }
  }

  const root = await openStoreRoot(storeRoot)
  try {
    await visit(root.handle)
  } finally {
    await root.handle.close()
  }
  return total > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(total)
}

async function readPackageArtifactFile(
  path: PrivateFileLocation,
  expectedDigest: PackageDigest,
  sourceLabel: string,
  expectedOwnerUid: bigint,
  copy: boolean,
): Promise<{ readonly files: readonly CapturedFile[]; readonly backing?: CapturedPackageBacking }> {
  let handle: FileHandle | undefined
  let snapshot: FileHandle | undefined
  try {
    handle = await openFile(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const before = await handle.stat({ bigint: true })
    requireArtifactFile(before, sourceLabel, expectedOwnerUid)
    if (before.size > BigInt(PRIVATE_PACKAGE_ARTIFACT_STORE_LIMITS.artifactBytes)) {
      unavailable(
        'PACKAGE_ARTIFACT_LIMIT',
        `Package/0 artifact exceeds the fixed ${PRIVATE_PACKAGE_ARTIFACT_STORE_LIMITS.artifactBytes}-byte alpha limit`,
      )
    }
    if (copy) snapshot = await openAnonymousArchiveSnapshot()
    const parsed = await parsePackageArchive(handle, before, expectedDigest, snapshot)
    const after = await handle.stat({ bigint: true })
    if (!sameStableFile(before, after))
      artifactCorrupt(`${sourceLabel} changed while it was verified`)
    requireArtifactFile(after, sourceLabel, expectedOwnerUid)
    await requirePathIdentity(path, after, sourceLabel)

    const backing =
      snapshot === undefined
        ? undefined
        : await sealArchiveSnapshot(snapshot, Number(before.size), parsed.records)
    snapshot = undefined
    return { files: parsed.files, ...(backing === undefined ? {} : { backing }) }
  } catch (error) {
    if (error instanceof CheckError && error.code.startsWith('PACKAGE_ARTIFACT_')) throw error
    if (hasCode(error, 'ENOENT')) throw error
    if (isResourceError(error)) throw error
    return artifactCorrupt(
      `${sourceLabel} is not a valid retained Package/0 artifact: ${errorText(error)}`,
    )
  } finally {
    await handle?.close().catch(() => undefined)
    if (snapshot !== undefined) {
      await snapshotReaders
        .get(snapshot)
        ?.close()
        .catch(() => undefined)
      snapshotReaders.delete(snapshot)
    }
    await snapshot?.close().catch(() => undefined)
  }
}

interface ArchiveRecord extends CapturedFile {
  readonly offset: number
}

async function parsePackageArchive(
  handle: FileHandle,
  information: BigIntStats,
  expectedDigest: PackageDigest,
  snapshot: FileHandle | undefined,
): Promise<{
  readonly files: readonly CapturedFile[]
  readonly records: readonly ArchiveRecord[]
}> {
  const hash = createHash('sha256')
  const archiveSize = Number(information.size)
  let block: Uint8Array = new Uint8Array(0)
  let blockEnd = 0
  let position = 0

  async function readBlock(description: string): Promise<void> {
    block = await readExact(
      handle,
      blockEnd,
      Math.min(COPY_CHUNK_BYTES, archiveSize - blockEnd),
      description,
    )
    blockEnd += block.byteLength
    hash.update(block)
    if (snapshot === undefined) return
    try {
      await writeAll(snapshot, block)
    } catch (error) {
      if (isResourceError(error)) throw error
      unavailable(
        'PACKAGE_ARTIFACT_SNAPSHOT_IO',
        `cannot copy verified Package/0 bytes into the invocation snapshot: ${errorText(error)}`,
      )
    }
  }

  async function readField(length: number, description: string): Promise<Uint8Array> {
    if (position + length > archiveSize)
      artifactCorrupt(`stored artifact ended during ${description}`)
    const blockOffset = block.byteLength - (blockEnd - position)
    if (position + length <= blockEnd) {
      position += length
      return block.subarray(blockOffset, blockOffset + length)
    }
    const tail = block.subarray(blockOffset)
    await readBlock(description)
    position += length
    if (tail.byteLength === 0) return block.subarray(0, length)
    const bytes = new Uint8Array(length)
    bytes.set(tail)
    bytes.set(block.subarray(0, length - tail.byteLength), tail.byteLength)
    return bytes
  }

  const header = await readField(HEADER.byteLength, 'Package/0 header')
  if (!Buffer.from(header).equals(HEADER))
    artifactCorrupt('stored artifact has the wrong Package/0 header')
  const count = bigintToNumber(
    readUnsigned(await readField(8, 'Package/0 file count')),
    'file count',
  )
  if (count > PACKAGE_1_LIMITS.files)
    artifactCorrupt('stored artifact exceeds the Package/0 file limit')

  const records: ArchiveRecord[] = []
  let totalBytes = 0
  let previousPath: string | undefined
  for (let index = 0; index < count; index += 1) {
    const marker = await readField(1, 'Package/0 record marker')
    if (marker[0] !== 0x01)
      artifactCorrupt('stored artifact has an invalid Package/0 record marker')
    const pathBytes = bigintToNumber(
      readUnsigned(await readField(4, 'Package/0 path length')),
      'path length',
    )
    if (pathBytes < 1 || pathBytes > PACKAGE_1_MAX_PATH_BYTES)
      artifactCorrupt('stored artifact has an invalid Package/0 path length')
    const rawPath = await readField(pathBytes, 'Package/0 path')
    let logicalPath: string
    try {
      logicalPath = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(rawPath)
      validateLogicalPath(logicalPath)
    } catch (error) {
      artifactCorrupt(`stored artifact has an invalid Package/0 path: ${errorText(error)}`)
    }
    if (previousPath !== undefined && comparePathBytes(previousPath, logicalPath) >= 0) {
      artifactCorrupt('stored artifact paths are not in strict canonical order')
    }
    previousPath = logicalPath

    const size = bigintToNumber(
      readUnsigned(await readField(8, 'Package/0 content length')),
      'content length',
    )
    if (size > PACKAGE_1_LIMITS.fileBytes)
      artifactCorrupt(`stored artifact file ${logicalPath} exceeds the Package/0 limit`)
    totalBytes += size
    if (!Number.isSafeInteger(totalBytes) || totalBytes > PACKAGE_1_LIMITS.totalBytes) {
      artifactCorrupt('stored artifact exceeds the Package/0 total-content limit')
    }
    const offset = position
    if (position + size > archiveSize)
      artifactCorrupt(`stored artifact ended during Package/0 content ${logicalPath}`)
    while (position + size > blockEnd) await readBlock(`Package/0 content ${logicalPath}`)
    position += size
    records.push(Object.freeze({ path: logicalPath, size, offset }))
  }

  if (BigInt(position) !== information.size) artifactCorrupt('stored artifact has trailing bytes')
  try {
    assertNoPathCollisions(records.map((record) => record.path))
  } catch (error) {
    artifactCorrupt(`stored artifact paths collide: ${errorText(error)}`)
  }
  const observedDigest = `sha256:${hash.digest('hex')}`
  if (observedDigest !== expectedDigest) {
    artifactCorrupt(`stored artifact digest is ${observedDigest}, not ${expectedDigest}`)
  }
  return {
    files: Object.freeze(records.map(({ path, size }) => Object.freeze({ path, size }))),
    records: Object.freeze(records),
  }
}

function archiveBacking(
  handle: FileHandle,
  records: readonly ArchiveRecord[],
): CapturedPackageBacking {
  const byPath = new Map(records.map((record) => [record.path, record]))
  let disposed = false
  return {
    stream(path: string, maximumBytes = Number.MAX_SAFE_INTEGER): AsyncIterable<Uint8Array> {
      if (disposed)
        unavailable('PACKAGE_SNAPSHOT_CLOSED', 'package snapshot has been disposed', path)
      const record = byPath.get(path)
      if (record === undefined) invalid('PACKAGE_FILE_MISSING', `package has no ${path}`, path)
      return readRange(handle, record.offset, Math.min(record.size, maximumBytes), path)
    },
    async dispose(): Promise<void> {
      if (disposed) return
      disposed = true
      byPath.clear()
      await handle.close().catch(() => undefined)
    },
  }
}

async function openAnonymousArchiveSnapshot(): Promise<FileHandle> {
  try {
    if (process.platform === 'darwin') {
      const { writer, reader } = await privateMacosAnonymousBacking()
      snapshotReaders.set(writer, reader)
      return writer
    }
    return await open(tmpdir(), constants.O_RDWR | constants.O_EXCL | O_TMPFILE, 0o600)
  } catch (error) {
    if (isResourceError(error)) throw error
    unavailable(
      'PACKAGE_ARTIFACT_SNAPSHOT_UNAVAILABLE',
      `cannot create an anonymous Package/0 snapshot: ${errorText(error)}`,
    )
  }
}

async function sealArchiveSnapshot(
  writable: FileHandle,
  expectedSize: number,
  records: readonly ArchiveRecord[],
): Promise<CapturedPackageBacking> {
  let readonly: FileHandle | undefined
  try {
    const before = await writable.stat({ bigint: true })
    if (!before.isFile() || before.nlink !== 0n || before.size !== BigInt(expectedSize)) {
      artifactCorrupt('anonymous Package/0 snapshot has the wrong size')
    }
    await writable.chmod(0o400)
    if (process.platform === 'darwin') {
      readonly = snapshotReaders.get(writable)
      snapshotReaders.delete(writable)
      if (readonly === undefined)
        artifactCorrupt('anonymous Package/0 snapshot lost its private reader')
    } else readonly = await open(`/proc/self/fd/${writable.fd}`, constants.O_RDONLY)
    const after = await readonly.stat({ bigint: true })
    if (!sameIdentity(before, after) || after.nlink !== 0n || after.size !== BigInt(expectedSize)) {
      artifactCorrupt('anonymous Package/0 snapshot changed while sealing')
    }
    await writable.close()
    return archiveBacking(readonly, records)
  } catch (error) {
    await readonly?.close().catch(() => undefined)
    throw error
  }
}

async function* readRange(
  handle: FileHandle,
  offset: number,
  size: number,
  path: string,
): AsyncIterable<Uint8Array> {
  let read = 0
  while (read < size) {
    const length = Math.min(COPY_CHUNK_BYTES, size - read)
    const bytes = await readExact(handle, offset + read, length, `stored package member ${path}`)
    read += bytes.byteLength
    yield bytes
  }
}

async function readExact(
  handle: FileHandle,
  offset: number,
  length: number,
  description: string,
): Promise<Uint8Array> {
  const result = new Uint8Array(length)
  let read = 0
  while (read < length) {
    const { bytesRead } = await handle.read(result, read, length - read, offset + read)
    if (bytesRead === 0) artifactCorrupt(`stored artifact ended during ${description}`)
    read += bytesRead
  }
  return result
}

async function writeCapturedArchive(
  destination: FileHandle,
  captured: CapturedPackage,
): Promise<string> {
  const hash = createHash('sha256')
  const iterator = encodePackage1(captured.files, (file) => captured.stream(file.path))[
    Symbol.asyncIterator
  ]()
  let finished = false
  let failure: unknown
  try {
    while (true) {
      let item: IteratorResult<Uint8Array>
      try {
        item = await iterator.next()
      } catch (error) {
        if (error instanceof CheckError || isResourceError(error)) throw error
        invalid(
          'PACKAGE_ARTIFACT_SOURCE_INVALID',
          `captured Package/0 stream is inconsistent: ${errorText(error)}`,
        )
      }
      if (item.done) {
        finished = true
        break
      }
      hash.update(item.value)
      await writeAll(destination, item.value)
    }
  } catch (error) {
    failure = error
  }

  let iteratorFailure: unknown
  if (!finished && iterator.return !== undefined) {
    try {
      await iterator.return()
    } catch (error) {
      iteratorFailure = error
    }
  }
  if (failure !== undefined && iteratorFailure !== undefined) {
    throw new AggregateError(
      [failure, iteratorFailure],
      'Package/0 source iterator cleanup did not complete',
    )
  }
  if (failure !== undefined) throw failure
  if (iteratorFailure !== undefined) throw iteratorFailure
  return `sha256:${hash.digest('hex')}`
}

async function digestCapturedPackage(captured: CapturedPackage): Promise<string> {
  try {
    return await packageDigest(captured.files, (file) => captured.stream(file.path))
  } catch (error) {
    if (error instanceof CheckError || isResourceError(error)) throw error
    invalid(
      'PACKAGE_ARTIFACT_SOURCE_INVALID',
      `captured Package/0 stream is inconsistent: ${errorText(error)}`,
    )
  }
}

async function writeAll(handle: FileHandle, bytes: Uint8Array): Promise<void> {
  let written = 0
  while (written < bytes.byteLength) {
    const result = await handle.write(bytes, written, bytes.byteLength - written)
    if (result.bytesWritten === 0) throw new Error('Package/0 artifact write made no progress')
    written += result.bytesWritten
  }
}

async function requireSameFile(
  left: PrivateFileLocation,
  right: PrivateFileLocation,
): Promise<void> {
  const [first, second] = await Promise.all([statFile(left), statFile(right)])
  if (!sameIdentity(first, second) || !first.isFile() || !second.isFile()) {
    unavailable(
      'PACKAGE_ARTIFACT_PUBLISH_RACE',
      'published Package/0 artifact identity changed unexpectedly',
    )
  }
}

async function requirePathIdentity(
  path: PrivateFileLocation,
  opened: BigIntStats,
  label: string,
): Promise<void> {
  let observed: BigIntStats
  try {
    observed = await statFile(path)
  } catch (error) {
    artifactCorrupt(`${label} pathname disappeared while it was verified: ${errorText(error)}`)
  }
  if (!observed.isFile() || !sameIdentity(opened, observed)) {
    artifactCorrupt(`${label} pathname identity changed while it was verified`)
  }
}

function requireArtifactFile(
  information: BigIntStats,
  label: string,
  expectedOwnerUid: bigint,
): void {
  if (!information.isFile()) artifactCorrupt(`${label} is not a regular file`)
  if (information.uid !== expectedOwnerUid) artifactCorrupt(`${label} has the wrong owner`)
  if ((information.mode & 0o222n) !== 0n) artifactCorrupt(`${label} is writable`)
}

function sameIdentity(left: BigIntStats, right: BigIntStats): boolean {
  return left.dev === right.dev && left.ino === right.ino
}

function sameStableFile(left: BigIntStats, right: BigIntStats): boolean {
  return sameIdentity(left, right) && left.size === right.size && left.mtimeNs === right.mtimeNs
}

function readUnsigned(bytes: Uint8Array): bigint {
  let result = 0n
  for (const byte of bytes) result = (result << 8n) | BigInt(byte)
  return result
}

function bigintToNumber(value: bigint, description: string): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER))
    artifactCorrupt(`stored artifact ${description} is too large`)
  return Number(value)
}

function artifactCorrupt(message: string): never {
  unavailable('PACKAGE_ARTIFACT_CORRUPT', message)
}

function isResourceError(error: unknown): boolean {
  return ['EMFILE', 'ENFILE', 'ENOMEM', 'ENOSPC', 'EDQUOT'].some((code) => hasCode(error, code))
}

function hasCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { readonly code?: unknown }).code === code
  )
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
