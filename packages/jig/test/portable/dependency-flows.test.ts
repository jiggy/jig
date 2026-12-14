import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { CheckError } from '../../src/diagnostics.js'
import { normalizePrivateBunExecutionLayout } from '../../src/internal/bun-execution-layout.js'
import { captureDependencyFlows, packageRootResolver } from '../../src/internal/dependency-flows.js'
import { projectError } from '../../src/internal/project-session-controller.js'
import {
  type CapturedPackage,
  capturePackageDirectory,
  createCapturedPackage,
} from '../../src/package/capture.js'
import { defineBinding, defineJig, parseRunTargetSelector } from '../../src/project/author.js'
import { openPrivateProjectRoot } from '../../src/project/root.js'

const id = 'https://example.org/contracts/echo'
/** Authored source and captured preparation topology; not installer or native host evidence. */
async function fixture(rootApplication = false) {
  const directory = await mkdtemp(join(tmpdir(), 'jig-dependency-flows-'))
  const put = async (path: string, value: unknown) => {
    await mkdir(dirname(join(directory, path)), { recursive: true })
    await writeFile(
      join(directory, path),
      typeof value === 'string' ? value : JSON.stringify(value),
    )
  }
  await put('package.json', {
    private: true,
    workspaces: ['apps/*', 'packages/*'],
    ...(rootApplication ? { dependencies: { '@example/echo': 'workspace:*' } } : {}),
  })
  await put('private-note', 'unrelated root bytes must not enter dependency capture')
  await put('apps/consumer/package.json', {
    name: 'consumer',
    dependencies: { '@example/echo': 'workspace:*' },
  })
  await put('packages/echo/package.json', {
    name: '@example/echo',
    version: '1.0.0',
    files: ['FLOW.ts', 'FLOW.contract.json', 'FLOW.meta.json'],
  })
  await put('packages/echo/FLOW.ts', 'export {}' + '\n'.repeat(4096))
  await put('packages/echo/FLOW.contract.json', {
    $schema: 'https://flow.jig.md/schemas/invocation-contract-0.schema.json',
    id,
    version: '1.0.0',
  })
  const root = await openPrivateProjectRoot(
    rootApplication ? directory : join(directory, 'apps/consumer'),
  )
  let preparations = 0
  const retained: string[] = []
  const capture = (selectors = ['npm:@example/echo'], signal = new AbortController().signal) =>
    captureDependencyFlows({
      root,
      selectors,
      signal,
      // Unit seam: snapshot and topology only. This is not installer or host evidence.
      prepare: async (source, workspace) => {
        preparations++
        expect(workspace?.target).toBe(rootApplication ? '' : 'apps/consumer')
        expect(source.files.some(({ path }) => path === 'private-note')).toBeFalse()
        const bytes = new Map<string, Uint8Array>()
        for (const file of source.files) bytes.set(file.path, await source.read(file.path))
        const captured = createCapturedPackage('prepared fixture', source.files, source.digest, {
          async *stream(path, maximum) {
            yield bytes.get(path)!.subarray(0, maximum)
          },
          async dispose() {
            bytes.clear()
          },
        })
        return {
          captured,
          layout: normalizePrivateBunExecutionLayout({
            flowRoot: rootApplication ? '' : 'apps/consumer',
            members: rootApplication ? ['packages/echo'] : ['apps/consumer', 'packages/echo'],
            aliases: [{ path: 'node_modules/@example/echo', target: 'packages/echo' }],
          }),
        }
      },
      retain: async (selector, source, execution) => {
        expect(selector).toBe('npm:@example/echo')
        expect(execution.layout.flowRoot).toBe('packages/echo')
        retained.push(source.digest)
      },
    })
  return {
    root,
    directory,
    put,
    capture,
    retained,
    preparations: () => preparations,
    async dispose() {
      await root.dispose()
      await rm(directory, { recursive: true, force: true })
    },
  }
}

test('npm targets name declared packages, not registry versions, subpaths or JS exports', () => {
  expect(defineBinding({ package: 'npm:@example/echo' }).package).toBe('npm:@example/echo')
  expect(defineJig({ defaultProviders: { [id]: 'npm:@example/echo' } }).defaultProviders).toEqual({
    [id]: 'npm:@example/echo',
  })
  expect(parseRunTargetSelector('npm:echo', 'target')).toEqual({ kind: 'flow', path: 'npm:echo' })
  for (const target of [
    'npm:',
    'npm:../escape',
    'npm:echo@latest',
    'npm:echo/subpath',
    'npm:@example/echo/subpath',
    'flow:npm:echo',
  ])
    expect(() => parseRunTargetSelector(target, 'target')).toThrow()
})
for (const [suiteCaseIndex, suiteCaseValue] of [false, true].entries()) {
  test(
    'workspace dependency supplies immutable Flow bytes (root application: %s)' +
      ` (case ${suiteCaseIndex + 1})`,
    () =>
      Reflect.apply(
        async (rootApplication) => {
          const f = await fixture(rootApplication)
          try {
            await mkdir(join(f.directory, 'apps/consumer/node_modules/@example'), {
              recursive: true,
            })
            await symlink(
              '/missing/not-authority',
              join(f.directory, 'apps/consumer/node_modules/@example/echo'),
            )
            const first = await f.capture()
            try {
              const member = first.members[0]!
              expect(member.provenance.projectPath).toBe('npm:@example/echo')
              expect(member.inspected.contract?.descriptor.id).toBe(id)
              expect(member.captured.files.map((file) => file.path)).toEqual([
                'FLOW.contract.json',
                'FLOW.ts',
                'package.json',
              ])
              await f.put('packages/echo/FLOW.ts', 'export const changed = true')
              expect(new TextDecoder().decode(await member.captured.read('FLOW.ts'))).toBe(
                'export {}' + '\n'.repeat(4096),
              )
              const second = await f.capture()
              try {
                expect(second.members[0]!.captured.digest).not.toBe(member.captured.digest)
              } finally {
                await second.dispose()
              }
            } finally {
              await first.dispose()
            }
            expect(f.retained).toHaveLength(2)
          } finally {
            await f.dispose()
          }
        },
        undefined,
        Array.isArray(suiteCaseValue) ? suiteCaseValue : [suiteCaseValue],
      ),
  )
}
test('missing declarations and symlinked source fail without acquiring package authority', async () => {
  const f = await fixture()
  try {
    await expect(f.capture(['npm:unrelated'])).rejects.toMatchObject({
      code: 'PROJECT_DEPENDENCY_MISSING',
    })
    expect(f.preparations()).toBe(0)
    await rm(join(f.directory, 'packages/echo/FLOW.ts'))
    await symlink('/etc/passwd', join(f.directory, 'packages/echo/FLOW.ts'))
    await expect(f.capture()).rejects.toMatchObject({
      code: 'PACKAGE_BUN_WORKSPACE_SOURCE_SYMLINK',
      path: '../../packages/echo/FLOW.ts',
    })
    expect(f.preparations()).toBe(0)
  } finally {
    await f.dispose()
  }
})
test('dependency capture respects cancellation and rejects a library without FLOW', async () => {
  const f = await fixture()
  try {
    const reason = new Error('cancel')
    await expect(f.capture(undefined, AbortSignal.abort(reason))).rejects.toBe(reason)
    await rm(join(f.directory, 'packages/echo/FLOW.ts'))
    await expect(f.capture()).rejects.toMatchObject({ code: 'PACKAGE_ENTRYPOINT_MISSING' })
    expect(f.retained).toHaveLength(0)
  } finally {
    await f.dispose()
  }
})
test('package lookup respects consumer dependency scope and cannot select missing contents', () => {
  const captured = {
    files: [
      { path: 'node_modules/echo/package.json' },
      { path: 'apps/app/node_modules/echo/package.json' },
    ],
  } as CapturedPackage
  const prepared = { captured, layout: { flowRoot: '', members: [], aliases: [] } }
  expect(packageRootResolver(prepared, 'apps/app')('echo')).toBe('apps/app/node_modules/echo')
  const resolveFromRoot = packageRootResolver(prepared, '')
  expect(resolveFromRoot('echo')).toBe('node_modules/echo')
  expect(() => resolveFromRoot('missing')).toThrow()
})

test('ancestor workspace contract-field errors retain their authored location', async () => {
  const f = await fixture()
  try {
    await f.put('packages/echo/FLOW.contract.json', {
      $schema: 'https://flow.jig.md/schemas/invocation-contract-0.schema.json',
      unexpected: 'private rejected contract value',
    })
    const failure = await f.capture().then(
      async (source) => {
        await source.dispose()
        throw new Error('Expected dependency inspection to reject the invalid package')
      },
      (error: unknown) => projectError(error, 'plan'),
    )
    expect(failure.toJSON()).toEqual({
      code: 'INVALID_CANDIDATE',
      message: 'project candidate is invalid',
      diagnostic: {
        code: 'CONTRACT_FIELD',
        path: '../../packages/echo/FLOW.contract.json',
      },
    })
    expect(JSON.stringify(failure).includes('private rejected contract value')).toBeFalse()
    expect(f.preparations()).toBe(1)
    expect(f.retained).toHaveLength(0)
  } finally {
    await f.dispose()
  }
})

test('contract-field diagnostic locations keep protected-path and ancestor bounds', () => {
  for (const path of [
    '/private/FLOW.contract.json',
    '../.jig/FLOW.contract.json',
    '../../packages/.jig/FLOW.contract.json',
    '../'.repeat(33) + 'FLOW.contract.json',
    '../packages/../../probe/FLOW.contract.json',
    '../probe\n/FLOW.contract.json',
    '.',
    '..',
  ]) {
    const failure = projectError(
      new CheckError('invalid', 'CONTRACT_FIELD', 'private', path),
      'plan',
    )
    expect(failure.toJSON()).toEqual({
      code: 'INVALID_CANDIDATE',
      message: 'project candidate is invalid',
    })
  }
})

test('registry schema inspection reports the npm selector, never a prepared installation path', async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'jig-registry-schema-')))
  const project = join(directory, 'project')
  const preparedDirectory = join(directory, 'prepared')
  const packageRoot = 'node_modules/@example/registry'
  try {
    await mkdir(project)
    await mkdir(join(preparedDirectory, packageRoot), { recursive: true })
    const manifest = JSON.stringify({
      name: 'registry-consumer',
      private: true,
      dependencies: { '@example/registry': '1.0.0' },
    })
    await writeFile(join(project, 'package.json'), manifest)
    await writeFile(join(preparedDirectory, 'package.json'), manifest)
    await writeFile(
      join(preparedDirectory, packageRoot, 'package.json'),
      JSON.stringify({ name: '@example/registry', version: '1.0.0' }),
    )
    await writeFile(join(preparedDirectory, packageRoot, 'FLOW.ts'), 'export {}')
    await writeFile(
      join(preparedDirectory, packageRoot, 'FLOW.contract.json'),
      JSON.stringify({
        $schema: 'https://flow.jig.md/schemas/invocation-contract-0.schema.json',
        input: { type: 'string', pattern: 'private rejected pattern value' },
      }),
    )
    const root = await openPrivateProjectRoot(project)
    try {
      let retained = false
      const failure = await captureDependencyFlows({
        root,
        selectors: ['npm:@example/registry'],
        signal: new AbortController().signal,
        // Unit seam: real captured bytes and topology, without an installer or native Run.
        prepare: async (_source, workspace) => {
          expect(workspace?.selected.includes(packageRoot) ?? false).toBeFalse()
          return {
            captured: await capturePackageDirectory(preparedDirectory),
            layout: normalizePrivateBunExecutionLayout({ flowRoot: '', members: [], aliases: [] }),
          }
        },
        retain: async () => {
          retained = true
        },
      }).then(
        async (source) => {
          await source.dispose()
          throw new Error('Expected dependency inspection to reject the invalid package')
        },
        (error: unknown) => projectError(error, 'plan'),
      )
      expect(failure.toJSON()).toEqual({
        code: 'INVALID_CANDIDATE',
        message: 'project candidate is invalid',
        diagnostic: {
          code: 'SCHEMA_KEYWORD_UNSUPPORTED',
          path: 'npm:@example/registry/FLOW.contract.json',
          pointer: '/input/pattern',
        },
      })
      const diagnostic = JSON.stringify(failure)
      expect(diagnostic.includes('node_modules')).toBeFalse()
      expect(diagnostic.includes(preparedDirectory)).toBeFalse()
      expect(diagnostic.includes('private rejected pattern value')).toBeFalse()
      expect(retained).toBeFalse()
    } finally {
      await root.dispose()
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('ancestor workspace non-schema inspection failures keep their existing diagnostics', async () => {
  for (const { path, control, value, code } of [
    {
      path: 'FLOW.meta.json',
      control: { license: 'MIT' },
      value: { license: { private: 'rejected metadata value' } },
      code: 'METADATA_FIELD',
    },
    {
      path: 'FLOW.ts',
      control: '#!/usr/bin/env bun\nexport {}',
      value: '#!/bin/sh\nprivate rejected selector text',
      code: 'PACKAGE_SELECTOR',
    },
  ]) {
    const f = await fixture()
    try {
      // Prove the mutated file is selected and inspected before testing refusal.
      const controlBytes = typeof control === 'string' ? control : JSON.stringify(control)
      await f.put(`packages/echo/${path}`, controlBytes)
      const valid = await f.capture()
      try {
        expect(new TextDecoder().decode(await valid.members[0]!.captured.read(path))).toBe(
          controlBytes,
        )
      } finally {
        await valid.dispose()
      }
      expect(f.retained).toHaveLength(1)

      await f.put(`packages/echo/${path}`, value)
      const failure = await f.capture().then(
        async (source) => {
          await source.dispose()
          throw new Error('Expected dependency inspection to reject the invalid package')
        },
        (error: unknown) => projectError(error, 'plan'),
      )
      expect(failure.toJSON()).toEqual({
        code: 'INVALID_CANDIDATE',
        message: 'project candidate is invalid',
        diagnostic: { code, path },
      })
      expect(JSON.stringify(failure).includes('rejected')).toBeFalse()
      expect(f.preparations()).toBe(2)
      expect(f.retained).toHaveLength(1)
    } finally {
      await f.dispose()
    }
  }
})
