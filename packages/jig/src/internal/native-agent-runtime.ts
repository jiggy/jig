import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { dirname, isAbsolute, join, normalize } from 'node:path'

import {
  type PrivateAcpAgentProvider,
  type PrivateAcpReadOnlyMount,
  verifyPrivateAcpAgentFileDigests,
} from './acp-agent-provider.js'
import { markExpectedAcpRefusal, PrivateAcpSetupError } from './acp-setup-diagnostics.js'
import { privateInstallationFileDigest } from './installation-verification.js'
import { inspectPrivateMacosAgentRuntime } from './macos-agent-runtime.js'
import { privateNativeAgentSupportResolver } from './native-agent-executable.js'

interface Elf {
  readonly interpreter?: string
  readonly needed: readonly string[]
  readonly search: readonly string[]
  readonly runpath: boolean
  readonly wrapper?: { readonly executable: string; readonly path: string }
}

export interface PrivateNativeAgentRuntimeInspection {
  readonly pathPrefix: string
  readonly mounts: readonly PrivateAcpReadOnlyMount[]
  readonly verifyProvider: (provider: PrivateAcpAgentProvider) => void
  readonly revalidateResolution: () => Promise<void>
}

export type PrivateNativeAgentRuntimeInspector = typeof inspectPrivateNativeAgentRuntime

/** Share static installation evidence within one operation. Each provider still verifies its bytes. */
export function privateNativeAgentRuntimeInspector(): PrivateNativeAgentRuntimeInspector {
  const inspected = new Map<string, Promise<PrivateNativeAgentRuntimeInspection>>()
  return async (executable, project) => {
    const key = JSON.stringify([executable, project])
    const previous = inspected.get(key)
    if (previous !== undefined) {
      const evidence = await previous
      await evidence.revalidateResolution()
      return evidence
    }
    const pending = inspectPrivateNativeAgentRuntime(executable, project)
    inspected.set(key, pending)
    try {
      return await pending
    } catch (error) {
      // Only verified evidence can suppress another installation inspection.
      inspected.delete(key)
      throw error
    }
  }
}

/** Read installation metadata as data. Never run ldd, a shell, or the selected client.
 * Inspection is provisional until verifyProvider checks it under operator policy.
 */
export async function inspectPrivateNativeAgentRuntime(
  executable: string,
  projectDirectory: string = process.cwd(),
): Promise<PrivateNativeAgentRuntimeInspection> {
  if (process.platform === 'darwin')
    return inspectPrivateMacosAgentRuntime(executable, projectDirectory)
  const outsideProject = await privateNativeAgentSupportResolver(projectDirectory)
  const mounts = new Map<string, PrivateAcpReadOnlyMount>()
  const inspected = new Set<string>()
  const digests = new Map<string, string>()
  const resolved = new Map<string, { source: string; mode: number }>()
  const candidates = new Map<string, boolean>()
  let pathPrefix = ''
  async function visit(
    destination: string,
    inherited: readonly string[] = [],
    loaded: Map<string, string> = new Map(),
    executableFile = false,
  ): Promise<void> {
    requirePath(destination)
    if (mounts.size >= 128) throw new Error('native Agent runtime is too large')
    const source =
      destination === executable ? await realpath(destination) : await outsideProject(destination)
    if (source === undefined) throw new Error('native Agent runtime enters the project')
    const information = await lstat(source)
    if (
      !information.isFile() ||
      (information.mode & 0o6000) !== 0 ||
      (executableFile && (information.mode & 0o111) === 0)
    ) {
      throw new Error('native Agent runtime file is invalid')
    }
    const previous = resolved.get(destination)
    if (
      previous !== undefined &&
      (source !== previous.source || information.mode !== previous.mode)
    )
      throw new Error('native Agent runtime resolution changed')
    resolved.set(destination, { source, mode: information.mode })
    mounts.set(destination, Object.freeze({ source, destination, role: 'support' }))
    if (inspected.has(source)) return
    inspected.add(source)
    digests.set(source, await privateInstallationFileDigest(source))
    const elf = await readPrivateNativeAgentElfMetadata(source)
    if (elf === undefined) {
      throw new Error('native Agent runtime is not a qualified executable')
    }
    const search = elf.search.map((path) => {
      const expanded = path.replace(/\$\{ORIGIN\}|\$ORIGIN/g, dirname(destination))
      requirePath(expanded)
      if (expanded.includes('$')) throw new Error('unsupported native Agent library search')
      return expanded
    })
    const inheritedSearch = elf.runpath ? inherited : [...search, ...inherited]
    const directories = [...search, ...inherited]
    if (elf.interpreter !== undefined) {
      await visit(elf.interpreter, [], new Map(), true)
      directories.push(dirname(elf.interpreter), dirname(mounts.get(elf.interpreter)!.source))
    }
    // Linux x86-64 ABI defaults. Package RUNPATH/RPATH remains first.
    directories.push(
      '/lib/x86_64-linux-gnu',
      '/usr/lib/x86_64-linux-gnu',
      '/lib64',
      '/usr/lib64',
      '/lib',
      '/usr/lib',
    )
    const dependencies: string[] = []
    // Resolve direct requirements before walking their dependencies. The loader
    // reuses an already selected library name instead of searching for it again.
    for (const name of elf.needed) {
      if (loaded.has(name)) continue
      if (name.includes('/')) {
        requirePath(name)
        loaded.set(name, name)
        dependencies.push(name)
        continue
      }
      let found: string | undefined
      for (const directory of directories) {
        const candidate = join(directory, name)
        const present = await libraryPresent(candidate)
        const previous = candidates.get(candidate)
        if (previous !== undefined && previous !== present)
          throw new Error('native Agent library resolution changed')
        candidates.set(candidate, present)
        if (present) {
          found = candidate
          break
        }
      }
      if (found === undefined)
        throw markExpectedAcpRefusal(new PrivateAcpSetupError('installation'))
      loaded.set(name, found)
      dependencies.push(found)
    }
    for (const dependency of dependencies) await visit(dependency, inheritedSearch, loaded)
    if (elf.wrapper !== undefined) {
      if (destination !== executable) throw new Error('nested native Agent wrapper is unsupported')
      pathPrefix = elf.wrapper.path
      await visit(elf.wrapper.executable, [], new Map(), true)
    }
  }
  await visit(executable, [], new Map(), true)
  mounts.delete(executable)
  return Object.freeze({
    pathPrefix,
    mounts: Object.freeze([...mounts.values()]),
    // Provider construction verifies every selected file under operator policy.
    // Comparing that evidence with the pre-inspection identities closes the whole
    // inspection interval; another full-file pass inside visit would duplicate it.
    verifyProvider: (provider: PrivateAcpAgentProvider) =>
      verifyPrivateAcpAgentFileDigests(provider, digests),
    async revalidateResolution() {
      const resolveSupport = await privateNativeAgentSupportResolver(projectDirectory)
      for (const [destination, { source, mode }] of resolved) {
        const current =
          destination === executable
            ? await realpath(destination)
            : await resolveSupport(destination)
        if (current !== source || (await lstat(source)).mode !== mode)
          throw new Error('native Agent runtime resolution changed')
      }
      for (const [candidate, present] of candidates)
        if ((await libraryPresent(candidate)) !== present)
          throw new Error('native Agent library resolution changed')
    },
  })
}

async function libraryPresent(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return false
    throw error
  }
}

export async function readPrivateNativeAgentElfMetadata(path: string): Promise<Elf | undefined> {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const information = await file.stat()
    if (!information.isFile()) throw new Error('native Agent runtime is not a regular file')
    const size = information.size
    async function read(offset: number, length: number): Promise<Buffer> {
      if (
        !Number.isSafeInteger(offset) ||
        !Number.isSafeInteger(length) ||
        offset < 0 ||
        length < 0 ||
        length > 1024 * 1024 ||
        offset + length > size
      ) {
        throw new Error('invalid native Agent ELF bounds')
      }
      const bytes = Buffer.alloc(length)
      let used = 0
      while (used < length) {
        const result = await file.read(bytes, used, length - used, offset + used)
        if (result.bytesRead === 0) throw new Error('native Agent ELF ended early')
        used += result.bytesRead
      }
      return bytes
    }
    const magic = await read(0, Math.min(4, size))
    if (magic.subarray(0, 2).toString() === '#!') throw new PrivateAcpSetupError('wrapper')
    if (!magic.equals(Buffer.from([127, 69, 76, 70]))) return undefined
    const header = await read(0, 64)
    if (
      header[4] !== 2 ||
      header[5] !== 1 ||
      header[6] !== 1 ||
      header.readUInt16LE(18) !== 62 ||
      header.readUInt16LE(54) !== 56
    ) {
      throw new Error('native Agent requires Linux x86-64 ELF')
    }
    if (
      ![2, 3].includes(header.readUInt16LE(16)) ||
      header.readUInt32LE(20) !== 1 ||
      header.readUInt16LE(56) > 128
    ) {
      throw new Error('invalid native Agent ELF header')
    }
    const table = await read(Number(header.readBigUInt64LE(32)), header.readUInt16LE(56) * 56)
    const segments = []
    for (let offset = 0; offset < table.length; offset += 56) {
      segments.push({
        type: table.readUInt32LE(offset),
        offset: Number(table.readBigUInt64LE(offset + 8)),
        address: Number(table.readBigUInt64LE(offset + 16)),
        size: Number(table.readBigUInt64LE(offset + 32)),
      })
    }
    const interpreter = segments.find((part) => part.type === 3)
    const dynamic = segments.find((part) => part.type === 2)
    const values = new Map<number, number[]>()
    if (dynamic !== undefined) {
      const bytes = await read(dynamic.offset, dynamic.size)
      if (bytes.length % 16 !== 0 || bytes.length > 64 * 1024)
        throw new Error('invalid native Agent dynamic table')
      let ended = false
      for (let offset = 0; offset < bytes.length; offset += 16) {
        const tag = Number(bytes.readBigUInt64LE(offset))
        if (tag === 0) {
          ended = true
          break
        }
        values.set(tag, [...(values.get(tag) ?? []), Number(bytes.readBigUInt64LE(offset + 8))])
      }
      if (!ended) throw new Error('unterminated native Agent dynamic table')
      for (const tag of [5, 10, 15, 29]) {
        if ((values.get(tag)?.length ?? 0) > 1)
          throw new Error('ambiguous native Agent dynamic table')
      }
    }
    const address = values.get(5)?.[0]
    const stringSize = values.get(10)?.[0]
    let strings: Buffer = Buffer.alloc(0)
    if (address !== undefined && stringSize !== undefined) {
      const segment = segments.find(
        (part) =>
          part.type === 1 &&
          address >= part.address &&
          address + stringSize <= part.address + part.size,
      )
      if (segment === undefined) throw new Error('invalid native Agent string table')
      strings = await read(segment.offset + address - segment.address, stringSize)
    }
    const needed = (values.get(1) ?? []).map((offset) => stringAt(strings, offset))
    const search = (values.get(29) ?? values.get(15) ?? []).flatMap((offset) =>
      stringAt(strings, offset, true) === '' ? [] : stringAt(strings, offset).split(':'),
    )
    // makeBinaryWrapper intentionally embeds its declarative invocation for
    // inspection. Accept only the no-argument, PATH-prefix form needed here;
    // never evaluate this text or infer dependencies from arbitrary strings.
    let wrapper: Elf['wrapper']
    if (size <= 1024 * 1024) {
      const bytes = await read(0, size)
      const marker = bytes.indexOf(Buffer.from("makeCWrapper '"))
      if (marker !== -1) {
        const end = bytes.indexOf(Buffer.from('\n\n'), marker)
        const declaration = bytes.subarray(marker, end).toString('utf8')
        const match =
          /^makeCWrapper '([^'\n]+)' \\\n {4}--inherit-argv0 \\\n {4}--prefix 'PATH' ':' '([^'\n]+)'$/.exec(
            declaration,
          )
        const wrapped = match?.[1]
        const prefix = match?.[2]
        if (wrapped === undefined || prefix === undefined) throw new PrivateAcpSetupError('wrapper')
        requirePath(wrapped)
        for (const directory of prefix.split(':')) requirePath(directory)
        wrapper = { executable: wrapped, path: prefix }
      }
    }
    return {
      ...(interpreter === undefined
        ? {}
        : { interpreter: stringAt(await read(interpreter.offset, interpreter.size), 0) }),
      needed,
      search,
      runpath: values.has(29),
      ...(wrapper === undefined ? {} : { wrapper }),
    }
  } finally {
    await file.close()
  }
}

function stringAt(bytes: Buffer, offset: number, allowEmpty = false): string {
  const end = bytes.indexOf(0, offset)
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset >= bytes.length ||
    end < offset ||
    end - offset > 4096
  )
    throw new Error('invalid native Agent ELF string')
  const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(offset, end))
  if (!value && !allowEmpty) throw new Error('empty native Agent ELF string')
  return value
}

function requirePath(path: string): void {
  if (!isAbsolute(path) || path.includes('\0') || normalize(path) !== path || path === '/') {
    throw new Error('native Agent runtime path is invalid')
  }
}
