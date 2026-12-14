import { invalid } from '../diagnostics.js'
import type { PrivateFileLocation } from '../internal/descriptor-files.js'
import {
  type PackageArtifactRef,
  publishCapturedPackage,
} from '../internal/package-artifact-store.js'
import {
  type CapturedFile,
  type CapturedPackageBacking,
  createCapturedPackage,
} from '../package/capture.js'
import { packageDigest } from '../package/digest.js'
import { comparePathBytes } from '../package/paths.js'
import { type CapturedAuthorClosure, isCapturedAuthorClosure } from './author-module.js'

export interface RetainedAuthorClosure {
  readonly kind: 'author-closure/1'
  readonly closureDigest: string
  readonly package: PackageArtifactRef
}

/** Retain every byte of one authentic author closure in protected Package/0 storage. */
export async function retainAuthorClosure(
  storeRoot: PrivateFileLocation,
  closure: CapturedAuthorClosure,
  grants: ReadonlyMap<string, Uint8Array>,
): Promise<RetainedAuthorClosure> {
  const captured = await captureAuthorSource(closure, grants)
  try {
    return Object.freeze({
      kind: 'author-closure/1' as const,
      closureDigest: closure.closureDigest,
      package: await publishCapturedPackage(storeRoot, captured),
    })
  } finally {
    await captured.dispose()
  }
}

/** Recreate the same source-only artifact without evaluating or publishing it. */
export async function captureAuthorSource(
  closure: CapturedAuthorClosure,
  grants: ReadonlyMap<string, Uint8Array>,
) {
  if (!isCapturedAuthorClosure(closure)) {
    throw new TypeError('author closure was not produced by the capture boundary')
  }
  const bytes = new Map(grants)
  for (const { projectPath } of closure.modules) {
    // Imported JSON grants and the grant catalog must describe the same capture.
    const source = closure.read(projectPath)
    const grant = bytes.get(projectPath)
    if (grant !== undefined && !Buffer.from(grant).equals(source))
      invalid(
        'PROJECT_SOURCE_CHANGED',
        'An imported grant changed during declaration capture.',
        projectPath,
      )
    bytes.set(projectPath, source)
  }
  const files = Object.freeze(
    [...bytes.keys()]
      .sort(comparePathBytes)
      .map((path) => Object.freeze({ path, size: bytes.get(path)!.byteLength })),
  )
  let disposed = false
  const backing: CapturedPackageBacking = {
    async *stream(path: string, maximumBytes?: number): AsyncIterable<Uint8Array> {
      if (disposed) throw new Error('author-closure backing has been disposed')
      const value = bytes.get(path)
      if (value === undefined) throw new Error(`unknown author-closure module ${path}`)
      const end =
        maximumBytes === undefined ? value.byteLength : Math.min(value.byteLength, maximumBytes)
      yield value.slice(0, end)
    },
    async dispose(): Promise<void> {
      if (disposed) return
      disposed = true
      for (const value of bytes.values()) value.fill(0)
      bytes.clear()
    },
  }
  try {
    const digest = await packageDigest(files, (file: CapturedFile) => backing.stream(file.path))
    return createCapturedPackage('captured author closure', files, digest, backing)
  } catch (error) {
    await backing.dispose()
    throw error
  }
}
