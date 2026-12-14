import { describe, expect, test } from 'bun:test'
import { chmod, mkdir, mkdtemp, open, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { CheckError } from '../../src/diagnostics.js'
import {
  EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
  normalizePrivateBunExecutionArtifact,
  privateBunExecutionArtifact,
} from '../../src/internal/bun-execution-layout.js'
import { decodePrivateBunPreparedResult } from '../../src/internal/bun-native-preparation.js'
import { createPrivateBunPreparationBudget } from '../../src/internal/bun-native-preparation-budget.js'
import { inspectPrivateBunPreparationInput } from '../../src/internal/bun-package-input.js'
import {
  assemblePrivateBunExecution,
  capturePrivateBunDependencies,
  privateBunPreparationInputs,
} from '../../src/internal/bun-preparation-evidence.js'
import { capturePrivateBunPreparationOutput } from '../../src/internal/bun-preparation-output.js'
import {
  capturePrivateBunPreparedTree,
  stagePrivateBunPreparedTree,
} from '../../src/internal/bun-prepared-capture.js'
import { reviewPrivateBunPreparation } from '../../src/internal/bun-review-preparation.js'
import { publishCapturedPackage } from '../../src/internal/package-artifact-store.js'
import {
  projectError,
  scopePrivatePackagePlanningError,
} from '../../src/internal/project-session-controller.js'
import {
  type CapturedPackage,
  capturePackageDirectory,
  createCapturedPackage,
} from '../../src/package/capture.js'
import { packageDigest } from '../../src/package/digest.js'
import { comparePathBytes } from '../../src/package/paths.js'
import { DEFAULT_PROJECT_DEPENDENCY_LIMITS } from '../../src/project/limits.js'

const supportDigest = `sha256:${'1'.repeat(64)}`
const workspace = {
  target: 'flows/main',
  members: ['flows/main', 'libs/helper', 'libs/unused'],
  selected: ['flows/main', 'libs/helper'],
}
const workspaceSource = {
  'package.json': JSON.stringify({ private: true, workspaces: ['flows/*', 'libs/*'] }),
  'bun.lock': 'locked bytes',
  'flows/main/package.json': JSON.stringify({
    name: 'main',
    dependencies: { helper: 'workspace:*' },
  }),
  'flows/main/FLOW.ts': 'first Flow source',
  'libs/helper/package.json': JSON.stringify({ name: 'helper', exports: './index.ts' }),
  'libs/helper/index.ts': 'first helper source',
  'libs/unused/package.json': JSON.stringify({ name: 'unused' }),
}
async function capture(values: Record<string, string>): Promise<CapturedPackage> {
  const contents = new Map(
    Object.entries(values).map(([path, text]) => [path, new TextEncoder().encode(text)]),
  )
  const files = [...contents]
    .map(([path, bytes]) => ({ path, size: bytes.byteLength }))
    .sort((a, b) => comparePathBytes(a.path, b.path))
  const backing = {
    stream: (path: string) =>
      (async function* () {
        yield contents.get(path)!
      })(),
    async dispose() {},
  }
  return createCapturedPackage(
    'test capture',
    files,
    await packageDigest(files, (file) => backing.stream(file.path)),
    backing,
  )
}

describe('private Bun dependency evidence', () => {
  test('review reuses verified bytes and refuses lost or corrupt approved preparation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'jig-reuse-evidence-'))
    const store = join(root, 'store')
    const budget = createPrivateBunPreparationBudget(new AbortController().signal)
    try {
      await mkdir(store, { mode: 0o700 })
      const manifest = '{"dependencies":{"example":"1.0.0"}}'
      const original = await capture({ 'package.json': manifest, 'FLOW.ts': 'old code' })
      // Real archive storage with inert fixture bytes. This case does not claim
      // that the native installer generated the fixture.
      const installedFiles = {
        'bun.lock': 'retained generated lock',
        'node_modules/example/index.js': 'retained dependency',
      }
      const prepared = await capture({
        ...installedFiles,
        'FLOW.ts': 'old code',
        'package.json': manifest,
      })
      const dependencies = await capture(installedFiles)
      const previous = privateBunExecutionArtifact(
        await publishCapturedPackage(store, prepared),
        EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
        {
          inputDigest: (await privateBunPreparationInputs({ captured: original, supportDigest }))
            .digest,
          sourceDigest: original.digest,
          package: await publishCapturedPackage(store, dependencies),
        },
      )
      await prepared.dispose()
      await dependencies.dispose()
      let installs = 0
      let scans = 0
      const review = async (source: CapturedPackage, currentSupport = supportDigest) => {
        const classification = await inspectPrivateBunPreparationInput(source, false)
        if (classification.state === 'direct') throw new Error('test needs a declared dependency')
        return reviewPrivateBunPreparation({
          source,
          workspace: undefined,
          classification,
          supportDigest: currentSupport,
          previous,
          store,
          limits: {
            maxPreparedFiles: DEFAULT_PROJECT_DEPENDENCY_LIMITS.maxPreparedFiles,
            maxPreparedBytes: DEFAULT_PROJECT_DEPENDENCY_LIMITS.maxPreparedBytes,
          },
          maxPreparations: 1,
          budget,
          path: 'package.json',
          allowResolutionNetwork: () => false,
          beforePrepare() {
            installs++
          },
          async prepare() {
            throw new Error('unexpected installer entry')
          },
          async validate() {
            scans++
          },
        })
      }
      try {
        const same = await review(original)
        expect(same.execution).toBe(previous)
        await same.captured.dispose()
        expect(scans).toBe(0)
        await expect(review(original, `sha256:${'2'.repeat(64)}`)).rejects.toMatchObject({
          code: 'PACKAGE_BUN_RESOLUTION_PERMISSION_REQUIRED',
        })
      } finally {
        await original.dispose()
      }

      const edited = await capture({
        'package.json': manifest,
        'FLOW.ts': 'new code',
        'PROMPT.md': 'new prompt',
      })
      try {
        const updated = await review(edited)
        try {
          expect(updated.fresh).toBeFalse()
          expect(updated.execution.package.digest).not.toBe(previous.package.digest)
          expect(updated.execution.preparation?.package).toEqual(previous.preparation!.package)
          expect(Buffer.from(await updated.captured.read('FLOW.ts')).toString()).toBe('new code')
          expect(Buffer.from(await updated.captured.read('PROMPT.md')).toString()).toBe(
            'new prompt',
          )
          expect(Buffer.from(await updated.captured.read('bun.lock')).toString()).toBe(
            installedFiles['bun.lock'],
          )
        } finally {
          await updated.captured.dispose()
        }
        expect(scans).toBe(1)
        const hex = previous.preparation!.package.digest.slice('sha256:'.length)
        const retained = join(
          store,
          'packages',
          'v1',
          'sha256',
          hex.slice(0, 2),
          `${hex.slice(2)}.pkg`,
        )
        await rename(retained, join(root, 'retained-copy'))
        await expect(review(edited)).rejects.toMatchObject({
          code: 'PACKAGE_BUN_APPROVED_PREPARATION_DAMAGED',
        })
        await rename(join(root, 'retained-copy'), retained)
        await chmod(retained, 0o600)
        await writeFile(retained, 'corrupt')
        await chmod(retained, 0o400)
        await expect(review(edited)).rejects.toMatchObject({
          code: 'PACKAGE_BUN_APPROVED_PREPARATION_DAMAGED',
        })
        expect(installs).toBe(0)
      } finally {
        await edited.dispose()
      }
    } finally {
      budget.dispose()
      await rm(root, { recursive: true, force: true })
    }
  })
  test('source changes reuse installer identity; all native inputs and selection remain exact', async () => {
    const fingerprint = async (
      values = workspaceSource,
      selectedWorkspace = workspace,
      selectedSupport = supportDigest,
    ) =>
      privateBunPreparationInputs({
        captured: await capture(values),
        workspace: selectedWorkspace,
        supportDigest: selectedSupport,
      })
    const original = await fingerprint()
    const changed = await fingerprint({
      ...workspaceSource,
      'flows/main/FLOW.ts': 'changed',
      'libs/helper/index.ts': 'changed',
      'libs/helper/new.ts': 'added',
    })
    expect(changed.digest).toBe(original.digest)
    expect(changed.sourcePaths.has('libs/helper/new.ts')).toBeTrue()
    expect(changed.sourcePaths.has('libs/unused/package.json')).toBeFalse()
    for (const path of [
      'package.json',
      'bun.lock',
      'flows/main/package.json',
      'libs/helper/package.json',
      'libs/unused/package.json',
    ]) {
      const value =
        path === 'bun.lock'
          ? 'different lock'
          : JSON.stringify({ ...JSON.parse(workspaceSource[path]), description: 'changed' })
      expect((await fingerprint({ ...workspaceSource, [path]: value })).digest).not.toBe(
        original.digest,
      )
    }
    expect(
      (await fingerprint(workspaceSource, { ...workspace, target: 'libs/helper' })).digest,
    ).not.toBe(original.digest)
    expect(
      (await fingerprint(workspaceSource, { ...workspace, selected: ['flows/main'] })).digest,
    ).not.toBe(original.digest)
    expect(
      (await fingerprint(workspaceSource, workspace, `sha256:${'2'.repeat(64)}`)).digest,
    ).not.toBe(original.digest)
  })
  test('declared patches participate in identity and remain fresh source, not dependencies', async () => {
    const values = {
      ...workspaceSource,
      'package.json': JSON.stringify({
        private: true,
        workspaces: ['flows/*', 'libs/*'],
        patchedDependencies: { 'example@1.0.0': 'patches/example.patch' },
      }),
      'patches/example.patch': 'first patch',
    }
    const first = await privateBunPreparationInputs({
      captured: await capture(values),
      workspace,
      supportDigest,
    })
    const second = await privateBunPreparationInputs({
      captured: await capture({ ...values, 'patches/example.patch': 'second patch' }),
      workspace,
      supportDigest,
    })
    expect(first.digest).not.toBe(second.digest)
    expect(first.sourcePaths.has('patches/example.patch')).toBeTrue()
  })
  test('retains a nested workspace manifest under the selected application across reuse', async () => {
    const root = await mkdtemp(join(tmpdir(), 'jig-reuse-nested-'))
    const project = join(root, 'workspace')
    const application = 'apps/consumer'
    const nestedManifest = `${application}/flows/caller/package.json`
    const unrelatedManifest = 'apps/unrelated/package.json'
    const workspace = {
      target: application,
      selected: [application],
      members: [application, `${application}/flows/caller`, 'apps/unrelated'],
    }
    const put = async (path: string, value: string) => {
      const file = join(project, path)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, value)
    }
    const captures: CapturedPackage[] = []
    const retain = (value: CapturedPackage) => {
      captures.push(value)
      return value
    }
    try {
      await put('package.json', '{"private":true,"workspaces":["apps/*","apps/*/flows/*"]}')
      await put(`${application}/package.json`, '{"name":"consumer"}')
      await put(nestedManifest, '{"name":"caller"}')
      await put(unrelatedManifest, '{"name":"unrelated"}')
      const source = retain(await capturePackageDirectory(project))
      const inputs = await privateBunPreparationInputs({
        captured: source,
        workspace,
        supportDigest,
      })
      await put('bun.lock', 'generated lock bytes')
      const tree = await capturePrivateBunPreparedTree(project, workspace)
      await stagePrivateBunPreparedTree(project, tree)
      const work = await open(root, 'r')
      const prepared = retain(
        await capturePrivateBunPreparationOutput(work, 'production').finally(() => work.close()),
      )
      await decodePrivateBunPreparedResult(
        prepared,
        {
          type: 'prepared',
          layout: tree.layout,
          bytes: tree.bytes,
          digest: tree.digest,
          fileCount: tree.files.length,
        },
        { captured: source, workspace },
      )
      expect(prepared.files.map(({ path }) => path)).toContain(nestedManifest)
      expect(inputs.sourcePaths.has(unrelatedManifest)).toBeFalse()
      const dependencies = retain(await capturePrivateBunDependencies(prepared, inputs.sourcePaths))
      expect(dependencies.files.map(({ path }) => path)).toEqual(['bun.lock'])
      const assembled = retain(
        await assemblePrivateBunExecution({
          source,
          sourcePaths: inputs.sourcePaths,
          dependencies,
          layout: tree.layout,
        }),
      )
      expect(assembled.digest).toBe(prepared.digest)
    } finally {
      try {
        await Promise.all(captures.map((value) => value.dispose()))
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    }
  })
  test('reassembly keeps installed bytes but replaces all source, including additions and deletions', async () => {
    const original = await capture({
      'package.json': '{"dependencies":{"example":"1.0.0"}}',
      'FLOW.ts': 'old',
      'removed.ts': 'old',
      'bun.lock': 'locked bytes',
    })
    const inputs = await privateBunPreparationInputs({ captured: original, supportDigest })
    const prepared = await capture({
      'package.json': '{"dependencies":{"example":"1.0.0"}}',
      'FLOW.ts': 'old',
      'removed.ts': 'old',
      'bun.lock': 'locked bytes',
      'node_modules/example/index.js': 'installed',
    })
    const dependencies = await capturePrivateBunDependencies(prepared, inputs.sourcePaths)
    expect(dependencies.files.map(({ path }) => path)).toEqual(['node_modules/example/index.js'])
    const fresh = await capture({
      'package.json': '{"dependencies":{"example":"1.0.0"}}',
      'FLOW.ts': 'new',
      'added.ts': 'new',
      'bun.lock': 'locked bytes',
    })
    const next = await privateBunPreparationInputs({ captured: fresh, supportDigest })
    expect(next.digest).toBe(inputs.digest)
    const assembled = await assemblePrivateBunExecution({
      source: fresh,
      sourcePaths: next.sourcePaths,
      dependencies,
      layout: EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
    })
    expect(assembled.digest).not.toBe(prepared.digest)
    expect(assembled.files.some(({ path }) => path === 'removed.ts')).toBeFalse()
    expect(new TextDecoder().decode(await assembled.read('FLOW.ts'))).toBe('new')
    expect(new TextDecoder().decode(await assembled.read('node_modules/example/index.js'))).toBe(
      'installed',
    )
  })
  test('an approved generated lock survives unchanged unlocked inputs without becoming authored', async () => {
    const source = await capture({
      'package.json': '{"dependencies":{"example":"1.0.0"}}',
      'FLOW.ts': 'old',
    })
    const inputs = await privateBunPreparationInputs({ captured: source, supportDigest })
    const prepared = await capture({
      'package.json': '{"dependencies":{"example":"1.0.0"}}',
      'FLOW.ts': 'old',
      'bun.lock': 'resolved lock',
      'node_modules/example/index.js': 'installed',
    })
    const dependencies = await capturePrivateBunDependencies(prepared, inputs.sourcePaths)
    const assembled = await assemblePrivateBunExecution({
      source,
      sourcePaths: inputs.sourcePaths,
      dependencies,
      layout: EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
    })
    expect(assembled.digest).toBe(prepared.digest)
    expect(
      (
        await privateBunPreparationInputs({
          captured: await capture({
            'package.json': '{"dependencies":{"example":"1.0.0"}}',
            'FLOW.ts': 'old',
            'bun.lock': 'resolved lock',
          }),
          supportDigest,
        })
      ).digest,
    ).not.toBe(inputs.digest)
  })
  test('refuses authored bytes in dependencies and fresh source collisions with installed paths', async () => {
    const source = await capture({
      'package.json': '{}',
      'FLOW.ts': 'new',
      node_modules: 'file collision',
    })
    const inputs = await privateBunPreparationInputs({ captured: source, supportDigest })
    await expect(
      capturePrivateBunDependencies(await capture({ 'FLOW.ts': 'stale' }), new Set()),
    ).rejects.toMatchObject({ code: 'PACKAGE_BUN_PROTOCOL' })
    await expect(
      assemblePrivateBunExecution({
        source,
        sourcePaths: inputs.sourcePaths,
        dependencies: await capture({ 'node_modules/example/index.js': 'installed' }),
        layout: EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
      }),
    ).rejects.toMatchObject({ code: 'PACKAGE_BUN_SOURCE_UNSUPPORTED' })
  })
  test('reassembly enforces the current dependency limits even for already retained bytes', async () => {
    const source = await capture({ 'package.json': '{}', 'FLOW.ts': 'export {}' })
    const dependencies = await capture({ 'node_modules/example/index.js': 'installed' })
    const input = {
      source,
      sourcePaths: new Set(source.files.map((file) => file.path)),
      dependencies,
      layout: EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
    }
    try {
      for (const [dimension, dependencyLimits] of [
        ['files', { maxPreparedFiles: 2, maxPreparedBytes: 1024 }],
        ['bytes', { maxPreparedFiles: 3, maxPreparedBytes: 1 }],
      ] as const) {
        const failure = await assemblePrivateBunExecution({
          ...input,
          dependencyLimits,
        }).then(
          async (assembled) => {
            await assembled.dispose()
            throw new Error('reassembly unexpectedly accepted output over its selected limit')
          },
          (error: unknown) => error,
        )
        expect(failure).toBeInstanceOf(CheckError)
        if (!(failure instanceof CheckError)) throw failure
        expect(failure).toMatchObject({
          kind: 'invalid',
          code: 'PACKAGE_BUN_OUTPUT_LIMIT',
          path: 'package.json',
          preparationLimit: {
            dimension,
            maximum: dimension === 'files' ? 2 : 1,
          },
        })
        const preparationLimit = failure.preparationLimit
        if (preparationLimit === undefined) throw new Error('output limit facts are missing')
        expect(preparationLimit.observed).toBeGreaterThan(preparationLimit.maximum)
        if (dimension === 'files') expect(preparationLimit.observed).toBe(3)
        // Reuse must preserve the same public candidate refusal as fresh
        // preparation, including the package location and bounded limit facts.
        const projected = projectError(
          scopePrivatePackagePlanningError(failure, 'flows/demo'),
          'plan',
        ).toJSON()
        expect(projected).toEqual({
          code: 'INVALID_CANDIDATE',
          message: 'project candidate is invalid',
          diagnostic: {
            code: 'PACKAGE_BUN_OUTPUT_LIMIT',
            path: 'flows/demo/package.json',
            preparationLimit: failure.preparationLimit,
          },
        })
      }
      const assembled = await assemblePrivateBunExecution({
        ...input,
        dependencyLimits: { maxPreparedFiles: 3, maxPreparedBytes: 1024 },
      })
      try {
        expect(assembled.files).toHaveLength(3)
        expect(
          new TextDecoder().decode(await assembled.read('node_modules/example/index.js')),
        ).toBe('installed')
      } finally {
        await assembled.dispose()
      }
    } finally {
      await Promise.all([source.dispose(), dependencies.dispose()])
    }
  })
  test('evidence is immutable and rejects the superseded whole-source fingerprint', () => {
    const artifact = { kind: 'flow-package/0', digest: supportDigest }
    const value = {
      package: artifact,
      layout: EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
      preparation: { inputDigest: supportDigest, sourceDigest: supportDigest, package: artifact },
    }
    const result = normalizePrivateBunExecutionArtifact(value)
    expect(Object.isFrozen(result.preparation)).toBeTrue()
    expect(() =>
      normalizePrivateBunExecutionArtifact({
        package: artifact,
        layout: EMPTY_PRIVATE_BUN_EXECUTION_LAYOUT,
        preparationInputDigest: supportDigest,
      }),
    ).toThrow()
    expect(() =>
      normalizePrivateBunExecutionArtifact({
        ...value,
        preparation: { ...value.preparation, inputDigest: 'wrong' },
      }),
    ).toThrow()
  })
})
