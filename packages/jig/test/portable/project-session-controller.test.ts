import { Database } from 'bun:sqlite'
import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ProjectAdministrationError } from '../../src/administration/project.js'
import { RootAdministrationError } from '../../src/administration/root.js'
import { renderFailure } from '../../src/cli.js'
import { CheckError } from '../../src/diagnostics.js'
import { PrivateBunManifestError } from '../../src/internal/bun-native-lock-policy.js'
import { openPrivateInstalledBunHost } from '../../src/internal/installed-bun-host.js'
import {
  closedTestErrorCauses,
  openPrivateProjectSession,
  projectError,
  scopePrivatePackagePlanningError,
} from '../../src/internal/project-session-controller.js'
import { PrivateBunWorkspaceError } from '../../src/internal/workspace-source-roots.js'
import { parseInvocationContract } from '../../src/invocation-contract.js'
import { scopePackageDiagnostic } from '../../src/project/flow-source.js'
import { SchemaDiagnostic } from '../../src/schema/index.js'
import { installedBunLocation } from '../fixtures/installed-bun-location.js'

const missingPlan = `sha256:${'0'.repeat(64)}`
const installedHost = await openPrivateInstalledBunHost(installedBunLocation, {})
setDefaultTimeout(30_000)
describe('private finite project session', () => {
  test('retains a closed cleanup cause behind an unconfirmed native fence', () => {
    const nativeOutputCauses = [
      ['Bun preparation exchange and cleanup failed', 'PACKAGE_BUN_EXCHANGE_CLEANUP'],
      ['Bun preparation and cleanup did not both complete', 'PACKAGE_BUN_OWNER_CLEANUP'],
      ['native preparation collection is unavailable', 'PACKAGE_BUN_COLLECTION_UNAVAILABLE'],
      [
        'native preparation capture and collector retirement failed',
        'PACKAGE_BUN_COLLECTOR_RETIREMENT',
      ],
      ['native preparation collection and cleanup failed', 'PACKAGE_BUN_NATIVE_CLEANUP'],
      ['native preparation bytes lack successful cleanup', 'PACKAGE_BUN_OUTPUT_UNCONFIRMED'],
      ['native preparation refusal and retirement failed', 'PACKAGE_BUN_REFUSAL_RETIREMENT'],
      ['Bun preparation capture and retirement failed', 'PACKAGE_BUN_CAPTURE_RETIREMENT'],
      ['native output collection is unavailable', 'NATIVE_OUTPUT_COLLECTION_UNAVAILABLE'],
      ['native output was lost during cleanup', 'NATIVE_OUTPUT_LOST_DURING_CLEANUP'],
      ['native output was not captured', 'NATIVE_OUTPUT_NOT_CAPTURED'],
      ['output capture deadline exceeded', 'OUTPUT_CAPTURE_DEADLINE'],
      ['output exceeds its finite file profile', 'OUTPUT_FILE_PROFILE'],
      ['native output cleanup failed', 'NATIVE_OUTPUT_CLEANUP_FAILED'],
    ] as const
    for (const [message, code] of [
      ['macOS storage recovery is unconfirmed', 'MACOS_STORAGE_RECOVERY_UNCONFIRMED'],
      ['macOS guardian job is still present', 'MACOS_GUARDIAN_JOB_PRESENT'],
      ['macOS storage recovery guardian job is still present', 'MACOS_RECOVERY_JOB_PRESENT'],
      ['macOS volume backing identity changed', 'MACOS_VOLUME_BACKING_CHANGED'],
      ['macOS volume info failed', 'MACOS_VOLUME_INFO'],
      ['macOS volume detach failed', 'MACOS_VOLUME_DETACH'],
      ['macOS guardian contains unexpected state', 'MACOS_GUARDIAN_UNEXPECTED_STATE'],
      ['macOS recovery slot contains unexpected state', 'MACOS_RECOVERY_UNEXPECTED_STATE'],
      ...nativeOutputCauses,
    ] as const) {
      const failure = Object.assign(new Error('private owner path'), {
        name: 'PrivateMacosFenceUnconfirmedError',
        cause: new Error(message, { cause: new Error('synthetic bearer secret') }),
      })
      expect(closedTestErrorCauses(failure)).toEqual([
        'PrivateMacosFenceUnconfirmedError',
        `Error:${code}`,
        'Error',
      ])
    }
    const unreadable = Object.defineProperty(new Error(), 'message', {
      get() {
        throw new Error('private message getter')
      },
    })
    expect(closedTestErrorCauses(unreadable)).toEqual(['Error'])
    expect(closedTestErrorCauses(new Error('macOS volume info failed private token'))).toEqual([
      'Error',
    ])
    for (const [message] of nativeOutputCauses) {
      for (const nearMatch of [
        `${message} synthetic bearer secret`,
        `private capture path ${message}`,
      ]) {
        expect(closedTestErrorCauses(new Error(nearMatch))).toEqual(['Error'])
      }
    }
    const captureFailure = new AggregateError(
      [
        new Error('native output was lost during cleanup', {
          cause: new Error('synthetic bearer secret /private/capture'),
        }),
      ],
      'native output cleanup failed',
      { cause: new Error('synthetic bearer secret /private/owner') },
    )
    const captureCauses = closedTestErrorCauses(captureFailure)
    expect(captureCauses).toEqual([
      'AggregateError:NATIVE_OUTPUT_CLEANUP_FAILED',
      'Error:NATIVE_OUTPUT_LOST_DURING_CLEANUP',
      'Error',
      'Error',
    ])
    expect(JSON.stringify(captureCauses)).not.toContain('synthetic bearer secret')
    expect(JSON.stringify(captureCauses)).not.toContain('/private/')
    const preparationFailure = new AggregateError(
      [
        new AggregateError(
          [
            new Error('native preparation collection is unavailable'),
            new Error('synthetic bearer secret /private/prepared'),
          ],
          'native preparation collection and cleanup failed',
        ),
      ],
      'Bun preparation exchange and cleanup failed',
    )
    const preparationCauses = closedTestErrorCauses(preparationFailure)
    expect(preparationCauses).toEqual([
      'AggregateError:PACKAGE_BUN_EXCHANGE_CLEANUP',
      'AggregateError:PACKAGE_BUN_NATIVE_CLEANUP',
      'Error:PACKAGE_BUN_COLLECTION_UNAVAILABLE',
      'Error',
    ])
    expect(JSON.stringify(preparationCauses)).not.toMatch(/synthetic bearer secret|\/private\//)
    expect(projectError(preparationFailure, 'plan').code).toBe('INTERNAL')
    const nativeFailure = Object.assign(new Error('private owner path'), {
      name: 'PrivateMacosFenceUnconfirmedError',
      cause: new AggregateError(
        [
          new Error('macOS guardian job is still present'),
          Object.assign(new Error('synthetic bearer secret'), { code: 'EPERM' }),
        ],
        'private recovery directory',
      ),
    })
    expect(closedTestErrorCauses(nativeFailure)).toEqual([
      'PrivateMacosFenceUnconfirmedError',
      'AggregateError',
      'Error:MACOS_GUARDIAN_JOB_PRESENT',
      'Error:EPERM',
    ])
  })
  test('manifest diagnostics distinguish already-scoped workspace paths from standalone packages', () => {
    const standalone = new PrivateBunManifestError('SOURCE', '/dependencies/x')
    expect(scopePrivatePackagePlanningError(standalone, 'flows/demo')).toMatchObject({
      path: 'flows/demo/package.json',
      pointer: '/dependencies/x',
    })
    const root = standalone.atProjectPath('package.json')
    expect(scopePrivatePackagePlanningError(root, 'flows/demo')).toBe(root)
    expect(projectError(root, 'plan').diagnostic?.path).toBe('package.json')
  })
  test('ancestor manifest locations never open arbitrary diagnostic paths', () => {
    for (const path of ['../package.json', '../../libs/tool/package.json']) {
      expect(
        projectError(
          new PrivateBunManifestError('SOURCE', '/dependencies/x').atProjectPath(path),
          'plan',
        ).diagnostic?.path,
      ).toBe(path)
    }
    for (const path of [
      '../private-token',
      '/private/package.json',
      '../.jig/package.json',
      '../libs/.jig/package.json',
      '../libs/../../package.json',
      '../'.repeat(33) + 'package.json',
    ]) {
      expect(
        projectError(
          new PrivateBunManifestError('SOURCE', '/dependencies/x').atProjectPath(path),
          'plan',
        ).diagnostic,
      ).toBeUndefined()
    }
    expect(
      projectError(
        new CheckError('invalid', 'PROJECT_DEFAULT_MISSING', 'private detail', '../package.json'),
        'plan',
      ).diagnostic,
    ).toBeUndefined()
  })
  test('workspace source diagnostics preserve their project-relative directory and file locations', () => {
    const kinds = [
      ['invalid', 'PACKAGE_BUN_WORKSPACE_MOUNT'],
      ['invalid', 'PACKAGE_BUN_WORKSPACE_SOURCE_MISSING'],
      ['invalid', 'PACKAGE_BUN_WORKSPACE_SOURCE_SYMLINK'],
      ['invalid', 'PACKAGE_BUN_WORKSPACE_SOURCE_INVALID'],
      ['unavailable', 'PACKAGE_BUN_WORKSPACE_SOURCE_ACCESS'],
      ['unavailable', 'PACKAGE_BUN_WORKSPACE_SOURCE_UNAVAILABLE'],
      ['invalid', 'PACKAGE_BUN_SOURCE_ROOT_INVALID'],
      ['invalid', 'PACKAGE_BUN_SOURCE_ROOT_MISSING'],
      ['unavailable', 'PACKAGE_BUN_SOURCE_ROOT_UNREADABLE'],
      ['unavailable', 'PACKAGE_BUN_SOURCE_ROOT_UNAVAILABLE'],
      ['invalid', 'PACKAGE_BUN_WORKSPACE_CHANGED'],
    ] as const
    for (const [kind, code] of kinds) {
      for (const path of [
        '.',
        '..',
        '../..',
        '../../packages/helper',
        '../../packages/helper/index.js',
        'package.json',
        'bun.lock',
        '--source-root',
      ]) {
        const failure = new PrivateBunWorkspaceError(kind, code, 'private source-open detail', path)
        expect(scopePrivatePackagePlanningError(failure, 'flows/demo')).toBe(failure)
        expect(projectError(failure, 'plan').toJSON()).toEqual({
          code: kind === 'invalid' ? 'INVALID_CANDIDATE' : 'UNAVAILABLE',
          message: kind === 'invalid' ? 'project candidate is invalid' : 'plan is unavailable',
          diagnostic: { code, path },
        })
      }
    }
  })
  test('workspace source diagnostics reject unsafe locations and unrelated ancestor codes', () => {
    for (const path of [
      '/private/workspace/helper',
      '../.jig/private',
      '../packages/.jig/private',
      '../packages/../../helper',
      '../packages/./helper',
      '../packages//helper',
      '../packages/helper\n',
      '../',
      Array.from({ length: 33 }, () => '..').join('/'),
      '../'.repeat(33) + 'helper',
      '../' + 'a/'.repeat(63) + 'helper',
      '../' + 'a'.repeat(1022),
    ]) {
      const failure = new PrivateBunWorkspaceError(
        'invalid',
        'PACKAGE_BUN_WORKSPACE_MOUNT',
        'private source-open detail',
        path,
      )
      expect(projectError(failure, 'plan').diagnostic).toBeUndefined()
    }
    for (const code of [
      'PACKAGE_BUN_WORKSPACE_INVALID',
      'PACKAGE_BUN_WORKSPACE_OTHER',
      'PROJECT_DEFAULT_MISSING',
    ]) {
      expect(
        projectError(
          new CheckError('invalid', code, 'private detail', '../packages/helper'),
          'plan',
        ).diagnostic,
      ).toBeUndefined()
    }
    expect(
      projectError(
        new CheckError(
          'unavailable',
          'PACKAGE_BUN_SOURCE_ROOT_OTHER',
          'private detail',
          'packages/helper',
        ),
        'plan',
      ).diagnostic,
    ).toBeUndefined()
  })
  test('stale workspace locks retain project-relative manifest and repair locations', () => {
    for (const root of ['.', '../..']) {
      const atRoot = (path: string) => (root === '.' ? path : `${root}/${path}`)
      const failure = scopePrivatePackagePlanningError(
        new CheckError(
          'invalid',
          'PACKAGE_BUN_LOCK_STALE',
          'private installer detail',
          'packages/library/package.json',
          '/version',
        ),
        'flows/demo',
        undefined,
        root,
      )
      expect(scopePrivatePackagePlanningError(failure, 'flows/demo')).toBe(failure)
      expect(projectError(failure, 'plan').diagnostic).toEqual({
        code: 'PACKAGE_BUN_LOCK_STALE',
        path: atRoot('packages/library/package.json'),
        pointer: '/version',
        lockPath: atRoot('bun.lock'),
      })
    }
  })
  test('root dependency preparation preserves known unavailable diagnostics without a worker path', () => {
    const preparation = new CheckError(
      'unavailable',
      'PACKAGE_BUN_PREPARATION_FAILED',
      'private worker token /private/preparation',
    )
    expect(preparation.path).toBeUndefined()
    expect(projectError(preparation, 'plan').diagnostic).toBeUndefined()
    for (const workspaceRoot of [undefined, '.', '../..']) {
      const scoped = scopePrivatePackagePlanningError(preparation, '.', undefined, workspaceRoot)
      const projected = projectError(scoped, 'plan').toJSON()
      expect(projected).toEqual({
        code: 'UNAVAILABLE',
        message: 'plan is unavailable',
        diagnostic: { code: 'PACKAGE_BUN_PREPARATION_FAILED', path: 'package.json' },
      })
      expect(JSON.stringify(projected)).not.toMatch(/private worker token|\/private\//)
    }
    expect(preparation.path).toBeUndefined()
    expect(preparation.message).toBe('private worker token /private/preparation')
    for (const [code, path] of [
      ['PACKAGE_BUN_RESOLUTION_FAILED', 'package.json'],
      ['PACKAGE_BUN_SOURCE_UNSUPPORTED', 'bun.lock'],
    ] as const) {
      const failure = new CheckError('unavailable', code, 'private worker detail', path)
      expect(
        projectError(scopePrivatePackagePlanningError(failure, '.'), 'plan').diagnostic,
      ).toEqual({ code, path })
    }
    const protocol = new CheckError('unavailable', 'PACKAGE_BUN_PROTOCOL', 'private protocol')
    const unrelated = new Error('private unrelated failure')
    expect(scopePrivatePackagePlanningError(protocol, '.')).toBe(protocol)
    expect(projectError(protocol, 'plan').diagnostic).toBeUndefined()
    expect(scopePrivatePackagePlanningError(unrelated, '.')).toBe(unrelated)
  })
  test('dependency lock display metadata rejects unrelated, protected and unbounded paths', () => {
    const diagnostic = {
      code: 'PACKAGE_BUN_LOCK_STALE',
      path: '../../package.json',
      lockPath: '../../bun.lock',
    }
    const failure = new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', diagnostic)
    expect(Object.isFrozen(failure.diagnostic)).toBe(true)
    for (const lockPath of [
      '../token',
      '/private/bun.lock',
      '../.jig/bun.lock',
      '../libs/../../bun.lock',
      '../'.repeat(33) + 'bun.lock',
    ]) {
      expect(
        () =>
          new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', {
            ...diagnostic,
            lockPath,
          }),
      ).toThrow()
    }
    expect(
      () =>
        new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', {
          ...diagnostic,
          code: 'PROJECT_DEFAULT_MISSING',
          path: 'package.json',
        }),
    ).toThrow('project diagnostic lock path is invalid')
    const accessor = { ...diagnostic }
    Object.defineProperty(accessor, 'lockPath', { enumerable: true, get: () => '../../bun.lock' })
    expect(() => new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', accessor)).toThrow(
      'project diagnostic is invalid',
    )
  })
  test('dependency preparation limit facts survive scoping without worker text', () => {
    for (const dimension of ['bytes', 'files', 'preparations'] as const) {
      for (const origin of [undefined, 'default', 'project', 'environment'] as const) {
        const maximum = dimension === 'bytes' ? 32 * 1024 * 1024 : dimension === 'files' ? 4096 : 16
        const code =
          dimension === 'preparations'
            ? 'PACKAGE_BUN_PROJECT_COUNT_LIMIT'
            : 'PACKAGE_BUN_OUTPUT_LIMIT'
        const preparationLimit = {
          dimension,
          observed: maximum + 1,
          maximum,
          ...(origin === undefined ? {} : { origin }),
        }
        const original = new CheckError(
          'invalid',
          code,
          'private worker token /private/preparation',
          'package.json',
          undefined,
          undefined,
          undefined,
          preparationLimit,
        )
        const scoped = scopePrivatePackagePlanningError(original, 'flows/demo')
        const projected = projectError(scoped, 'plan').toJSON()
        expect(projected).toEqual({
          code: 'INVALID_CANDIDATE',
          message: 'project candidate is invalid',
          diagnostic: {
            code,
            path: 'flows/demo/package.json',
            preparationLimit,
          },
        })
        expect(Object.isFrozen(projected.diagnostic)).toBeTrue()
        expect(Object.isFrozen(projected.diagnostic!.preparationLimit)).toBeTrue()
        expect(JSON.stringify(projected)).not.toMatch(/private worker token|\/private\//)
        preparationLimit.observed += 1
        expect(projected.diagnostic!.preparationLimit!.observed).toBe(maximum + 1)
      }
    }
  })
  test('dependency preparation diagnostics reject unbounded or untrusted detail fields', () => {
    const preparationLimit = { dimension: 'bytes' as const, observed: 33554433, maximum: 33554432 }
    for (const detail of [
      null,
      [],
      { ...preparationLimit, dimension: 'private-worker-message' },
      { ...preparationLimit, observed: Infinity },
      { ...preparationLimit, observed: Number.MAX_SAFE_INTEGER + 1 },
      { ...preparationLimit, observed: preparationLimit.maximum },
      { ...preparationLimit, maximum: 0 },
      { ...preparationLimit, maximum: 0.5 },
      { ...preparationLimit, origin: '/private/operator-token' },
      { ...preparationLimit, workerMessage: 'synthetic bearer secret' },
      { ...preparationLimit, [Symbol('private-field')]: 'synthetic bearer secret' },
    ]) {
      expect(
        () =>
          new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', {
            code: 'PACKAGE_BUN_OUTPUT_LIMIT',
            path: 'package.json',
            preparationLimit: detail as never,
          }),
      ).toThrow()
    }
    let accessorReads = 0
    const accessor = Object.defineProperty({ ...preparationLimit }, 'observed', {
      enumerable: true,
      get() {
        accessorReads += 1
        throw new Error('synthetic bearer secret')
      },
    })
    let proxyReads = 0
    const proxy = new Proxy(preparationLimit, {
      getOwnPropertyDescriptor() {
        proxyReads += 1
        throw new Error('synthetic bearer secret')
      },
      ownKeys() {
        proxyReads += 1
        throw new Error('synthetic bearer secret')
      },
    })
    for (const detail of [accessor, proxy]) {
      expect(
        () =>
          new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', {
            code: 'PACKAGE_BUN_OUTPUT_LIMIT',
            path: 'package.json',
            preparationLimit: detail,
          }),
      ).toThrow()
    }
    expect(accessorReads).toBe(0)
    expect(proxyReads).toBe(0)
    expect(
      () =>
        new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', {
          code: 'PACKAGE_BUN_PROTOCOL',
          path: 'package.json',
          preparationLimit,
        }),
    ).toThrow('project diagnostic preparation limit is invalid')
  })
  test('preparation count diagnostics reject mismatched codes, dimensions and evaluation profiles', () => {
    const preparationLimit = { dimension: 'preparations' as const, observed: 17, maximum: 16 }
    for (const code of ['PACKAGE_BUN_OUTPUT_LIMIT', 'PACKAGE_BUN_PROTOCOL']) {
      expect(
        () =>
          new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', {
            code,
            path: 'flows/overflow',
            preparationLimit,
          }),
      ).toThrow('project diagnostic preparation limit is invalid')
    }
    for (const detail of [
      { ...preparationLimit, dimension: 'bytes' },
      { ...preparationLimit, dimension: 'files' },
      { ...preparationLimit, profile: 'evaluation' },
      { ...preparationLimit, profile: 'evaluation', origin: 'default' },
      { ...preparationLimit, observed: Number.POSITIVE_INFINITY },
      { ...preparationLimit, observed: 16 },
      { ...preparationLimit, maximum: 0 },
      { ...preparationLimit, origin: '/private/operator-token' },
      { ...preparationLimit, workerMessage: 'synthetic bearer secret' },
    ]) {
      expect(
        () =>
          new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', {
            code: 'PACKAGE_BUN_PROJECT_COUNT_LIMIT',
            path: 'flows/overflow',
            preparationLimit: detail as never,
          }),
      ).toThrow()
    }
    for (const dimension of ['files', 'bytes'] as const) {
      const diagnostic = {
        code: 'PACKAGE_BUN_OUTPUT_LIMIT',
        path: 'recipes/evaluate',
        preparationLimit: {
          dimension,
          observed: 129,
          maximum: 128,
          origin: 'default' as const,
          profile: 'evaluation' as const,
        },
      }
      expect(
        new ProjectAdministrationError('INVALID_CANDIDATE', 'invalid', diagnostic).diagnostic,
      ).toEqual(diagnostic)
    }
  })
  test('preserves compiled schema failures at authored package locations', () => {
    let unsupported: unknown
    try {
      parseInvocationContract(
        Buffer.from(
          JSON.stringify({
            $schema: 'https://flow.jig.md/schemas/invocation-contract-0.schema.json',
            input: {
              type: 'object',
              properties: { id: { type: 'string', pattern: '^[a-z]+$' } },
              additionalProperties: false,
            },
          }),
        ),
      )
    } catch (error) {
      unsupported = error
    }
    expect(unsupported).toBeInstanceOf(SchemaDiagnostic)
    for (const [packagePath, path] of [
      ['.', 'FLOW.contract.json'],
      ['methods/probe', 'methods/probe/FLOW.contract.json'],
      ['../../packages/probe', '../../packages/probe/FLOW.contract.json'],
      ['npm:@example/probe', 'npm:@example/probe/FLOW.contract.json'],
    ] as const) {
      const failure = projectError(scopePackageDiagnostic(unsupported, packagePath), 'plan')
      expect(failure.toJSON()).toEqual({
        code: 'INVALID_CANDIDATE',
        message: 'project candidate is invalid',
        diagnostic: {
          code: 'SCHEMA_KEYWORD_UNSUPPORTED',
          path,
          pointer: '/input/properties/id/pattern',
        },
      })
      expect(JSON.stringify(failure)).not.toContain('^[a-z]+$')
    }
    for (const packagePath of [
      '/private/capture',
      '../.jig',
      '../../packages/.jig',
      '../'.repeat(33) + 'probe',
      '../packages/../../probe',
      '../probe\n',
    ]) {
      const failure = projectError(scopePackageDiagnostic(unsupported, packagePath), 'plan')
      expect(failure.toJSON()).toEqual({
        code: 'INVALID_CANDIDATE',
        message: 'project candidate is invalid',
      })
    }
    for (const [code, path] of [
      ['SCHEMA_KEYWORD_UNSUPPORTED', '.'],
      ['SCHEMA_KEYWORD_UNSUPPORTED', '..'],
      ['SCHEMA_PRIVATE', '../packages/probe/FLOW.contract.json'],
    ] as const) {
      expect(
        projectError(new CheckError('invalid', code, 'private detail', path), 'plan').diagnostic,
      ).toBeUndefined()
    }
  })
  test('preserves missing default diagnostics without exposing source error text', () => {
    const failure = projectError(
      new CheckError(
        'invalid',
        'PROJECT_DEFAULT_MISSING',
        'private source detail',
        'jig.ts',
        '/defaultProviders',
      ),
      'plan',
    )
    expect(failure.code).toBe('INVALID_CANDIDATE')
    expect(failure.diagnostic).toEqual({
      code: 'PROJECT_DEFAULT_MISSING',
      path: 'jig.ts',
      pointer: '/defaultProviders',
    })
    expect(JSON.stringify(failure)).not.toContain('private source detail')
  })
  test('preserves closed type facts while discarding private error messages', () => {
    const failure = projectError(
      new CheckError(
        'invalid',
        'PROJECT_BINDING_SETTINGS_INVALID',
        'private-token',
        'bindings/reviewer.ts',
        '/settings/count',
        { expected: ['integer'], received: 'string' },
      ),
      'plan',
    )
    expect(failure.diagnostic?.typeMismatch).toEqual({ expected: ['integer'], received: 'string' })
    expect(JSON.stringify(failure)).not.toContain('private-token')
    const unsafe = projectError(
      new CheckError(
        'invalid',
        'PROJECT_BINDING_SETTINGS_INVALID',
        'private-token',
        'bindings/reviewer.ts',
        '/settings/count',
        { expected: ['private-token'], received: 'string' },
      ),
      'plan',
    )
    expect(unsafe.diagnostic).toBeUndefined()
  })
  test('revokes every escaped authority and releases the owner exactly once', async () => {
    const root = await mkdtemp(join(tmpdir(), 'jig-project-session-'))
    try {
      const session = await openPrivateProjectSession({ directory: root, host: installedHost })
      const administration = session.rootAdministration
      const closing = session.close()
      expect(session.close()).toBe(closing)
      await closing

      await expect(session.plan({ lockMode: 'update' })).rejects.toMatchObject({
        code: 'PROJECT_CLOSED',
      })
      await expect(session.apply({ planDigest: missingPlan })).rejects.toMatchObject({
        code: 'PROJECT_CLOSED',
      })
      await expect(
        administration.startRun({
          submissionId: 'after-close',
          target: { kind: 'flow', path: 'flows/worker' },
          input: null,
        }),
      ).rejects.toMatchObject({ code: 'PROJECT_CLOSED' })
      await expect(administration.runStatus({ runId: missingPlan })).rejects.toMatchObject({
        code: 'PROJECT_CLOSED',
      })

      const descriptors = process.platform === 'darwin' ? '/dev/fd' : '/proc/self/fd'
      const before = (await readdir(descriptors)).length
      for (let attempt = 0; attempt < 3; attempt++) {
        const reopened = await openPrivateProjectSession({ directory: root, host: installedHost })
        await reopened.close()
      }
      expect((await readdir(descriptors)).length).toBe(before)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  test('preserves an accepted apply error while close waits', async () => {
    const root = await mkdtemp(join(tmpdir(), 'jig-project-session-'))
    const evidence: unknown[] = []
    try {
      const session = await openPrivateProjectSession({
        directory: root,
        host: installedHost,
        onOperationFailure(value) {
          evidence.push(value)
          throw new Error('private diagnostic detail')
        },
      })
      await expect(session.plan(null as never)).rejects.toBeInstanceOf(ProjectAdministrationError)
      const applying = session.apply({ planDigest: missingPlan })
      const closing = session.close()

      await expect(applying).rejects.toMatchObject({ code: 'PLAN_NOT_FOUND' })
      await closing
      expect(evidence).toEqual([
        { operation: 'plan', causes: ['ProjectAdministrationError:INVALID_REQUEST'] },
        { operation: 'apply', causes: ['CheckError:ADMISSION_PLAN_MISSING'] },
      ])
      expect(JSON.stringify(evidence)).not.toContain('private diagnostic detail')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  for (const method of ['startRun', 'runStatus'] as const) {
    test(`${method} identity loss revokes the complete session`, async () => {
      const root = await mkdtemp(join(tmpdir(), 'jig-project-session-'))
      const moved = `${root}-moved`
      let session: Awaited<ReturnType<typeof openPrivateProjectSession>> | undefined
      try {
        session = await openPrivateProjectSession({ directory: root, host: installedHost })
        const administration = session.rootAdministration
        await rename(root, moved)
        await mkdir(root)

        const operation =
          method === 'startRun'
            ? administration.startRun({
                submissionId: 'identity-loss',
                target: { kind: 'flow', path: 'flows/worker' },
                input: null,
              })
            : administration.runStatus({ runId: missingPlan })
        await expect(operation).rejects.toMatchObject({ code: 'PROJECT_CLOSED' })
        await expect(session.plan({ lockMode: 'update' })).rejects.toMatchObject({
          code: 'PROJECT_CLOSED',
        })
        await expect(session.close()).rejects.toMatchObject({ code: 'UNAVAILABLE' })
        await expect(administration.runStatus({ runId: missingPlan })).rejects.toMatchObject({
          code: 'PROJECT_CLOSED',
        })
      } finally {
        await session?.close().catch(() => undefined)
        await rm(root, { recursive: true, force: true })
        await rm(moved, { recursive: true, force: true })
      }
    })
  }
  test('maps acquisition failures to closed sanitized values', async () => {
    const root = join(tmpdir(), `jig-missing-${randomUUID()}`)
    const evidence: unknown[] = []
    const failure = await openPrivateProjectSession({
      directory: root,
      host: installedHost,
      onAcquisitionFailure(value) {
        evidence.push(value)
        throw new Error('diagnostic observer failed')
      },
    }).then(
      () => undefined,
      (error) => error,
    )
    expect(failure).toBeInstanceOf(ProjectAdministrationError)
    expect(failure).toMatchObject({
      code: 'PROJECT_NOT_FOUND',
      message: 'project directory is unavailable',
    })
    expect(JSON.stringify(failure)).not.toContain(root)
    expect(evidence).toHaveLength(1)
    expect(evidence[0]).toMatchObject({ phase: 'owner', causes: expect.any(Array) })
    expect(JSON.stringify(evidence)).not.toContain(root)
    expect(JSON.stringify(evidence)).not.toContain('diagnostic observer failed')
    const pendingFence = projectError(
      new RootAdministrationError('CLEANUP_UNRESOLVED', 'private fence detail'),
      'acquire',
    )
    expect(pendingFence.code).toBe('CLEANUP_UNRESOLVED')
    expect(projectError(new RootAdministrationError('PROJECT_BUSY', 'lease'), 'acquire').code).toBe(
      'PROJECT_BUSY',
    )
    expect(JSON.stringify(pendingFence)).not.toContain('private fence detail')
    const rendered: string[] = []
    expect(renderFailure(pendingFence, { writeError: (value) => rendered.push(value) })).toBe(2)
    expect(rendered.join('')).toContain('CLEANUP_UNRESOLVED')
    expect(rendered.join('')).toContain('Preserve .jig and the original recovery record')
    expect(rendered.join('')).not.toContain('private fence detail')
  })
  test('unreadable retained candidates fail distinctly without resetting state', async () => {
    const root = await mkdtemp(join(tmpdir(), 'jig-project-state-'))
    try {
      const session = await openPrivateProjectSession({ directory: root, host: installedHost })
      await session.close()
      const path = join(root, '.jig', 'jig.sqlite3')
      const database = new Database(path)
      try {
        database
          .query(
            'INSERT INTO candidates(revision, candidate_digest, candidate_bytes, lock_bytes) VALUES (1, ?1, ?2, ?3)',
          )
          .run(missingPlan, Buffer.from('{}'), Buffer.from('{}'))
        database.exec('UPDATE candidate_head SET revision = 1 WHERE singleton = 1')
      } finally {
        database.close()
      }
      const retained = await readFile(path)
      await expect(
        openPrivateProjectSession({ directory: root, host: installedHost }),
      ).rejects.toMatchObject({
        code: 'PROJECT_STATE_INVALID',
        message: 'retained project state is incompatible with this Jig build or damaged',
      })
      expect(await readFile(path)).toEqual(retained)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  test('separates unreadable state from unsafe filesystem ownership', () => {
    for (const code of [
      'ADMISSION_STATE_CORRUPT',
      'ADMISSION_SCHEMA_VERSION',
      'COORDINATOR_SCHEMA_VERSION',
    ]) {
      const failure = projectError(
        new CheckError('invalid', code, '/private/state detail'),
        'acquire',
      )
      expect(failure.code).toBe('PROJECT_STATE_INVALID')
      expect(JSON.stringify(failure)).not.toContain('/private')
    }
    for (const code of ['ADMISSION_STATE_PERMISSIONS', 'ADMISSION_STATE_CHANGED', 'PROJECT_ROOT']) {
      expect(projectError(new CheckError('invalid', code, 'private detail'), 'acquire').code).toBe(
        'PROJECT_UNSAFE',
      )
    }
  })
  test('accepts only bounded project-relative invalid-candidate diagnostics', () => {
    const diagnostic = Object.freeze({
      code: 'METADATA_DELIMITER',
      path: 'flows/bad/FLOW.md',
      pointer: '',
    })
    const failure = new ProjectAdministrationError(
      'INVALID_CANDIDATE',
      'project candidate is invalid',
      diagnostic,
    )
    expect(failure.diagnostic).toEqual(diagnostic)
    expect(Object.isFrozen(failure.diagnostic)).toBeTrue()
    expect(failure.toJSON()).toEqual({
      code: 'INVALID_CANDIDATE',
      message: 'project candidate is invalid',
      diagnostic,
    })

    expect(
      () =>
        new ProjectAdministrationError('INVALID_CANDIDATE', 'project candidate is invalid', {
          ...diagnostic,
          path: '.jig/private',
        }),
    ).toThrow('project diagnostic path is invalid')
    expect(
      () => new ProjectAdministrationError('PROJECT_BUSY', 'project is busy', diagnostic),
    ).toThrow('project diagnostic requires INVALID_CANDIDATE or UNAVAILABLE')
    expect(
      () =>
        new ProjectAdministrationError('INVALID_CANDIDATE', 'project candidate is invalid', {
          ...diagnostic,
          code: 'not-stable',
        }),
    ).toThrow('project diagnostic code is invalid')
    expect(
      () =>
        new ProjectAdministrationError('INVALID_CANDIDATE', 'project candidate is invalid', {
          ...diagnostic,
          pointer: '/bad~2pointer',
        }),
    ).toThrow('project diagnostic pointer is invalid')
    const accessor = Object.create(null) as Record<string, unknown>
    Object.defineProperties(accessor, {
      code: { enumerable: true, get: () => 'METADATA_DELIMITER' },
      path: { enumerable: true, value: 'flows/bad/FLOW.md' },
    })
    expect(
      () =>
        new ProjectAdministrationError(
          'INVALID_CANDIDATE',
          'project candidate is invalid',
          accessor as never,
        ),
    ).toThrow('project diagnostic is invalid')
    expect(
      () =>
        new ProjectAdministrationError(
          'INVALID_CANDIDATE',
          'project candidate is invalid',
          new Proxy(diagnostic, {}) as never,
        ),
    ).toThrow('project diagnostic is invalid')
  })
  test('admits only source diagnostic code families and closes private state codes', () => {
    for (const code of [
      'CHANNEL_FIELD',
      'CHANNEL_LIMIT',
      'CHANNEL_REFERENCE',
      'CONTRACT_FIELD',
      'CONTRACT_LIMIT',
      'CONTRACT_REFERENCE',
      'PROJECT_AGENT_OVERRIDE_UNUSED',
      'PROJECT_AGENT_SELECTION_REQUIRED',
    ]) {
      const failure = new CheckError(
        'invalid',
        code,
        'private diagnostic text',
        'flows/bad/FLOW.contract.json',
      )
      expect(projectError(failure, 'plan').toJSON()).toEqual({
        code: 'INVALID_CANDIDATE',
        message: 'project candidate is invalid',
        diagnostic: { code, path: 'flows/bad/FLOW.contract.json' },
      })
    }
    const preference = projectError(
      new CheckError(
        'invalid',
        'PROJECT_AGENT_PREFERENCE_INVALID',
        'invalid-private-preference',
        'bindings/model.ts',
        '/slots/native',
      ),
      'plan',
    ).toJSON()
    expect(preference).toMatchObject({
      code: 'INVALID_CANDIDATE',
      diagnostic: {
        code: 'PROJECT_AGENT_PREFERENCE_INVALID',
        path: 'bindings/model.ts',
        pointer: '/slots/native',
      },
    })
    expect(preference.message).toContain('Set JIG_AGENT_PREFERENCE to codex or claude')
    expect(JSON.stringify(preference)).not.toContain('invalid-private-preference')
    expect(
      projectError(
        new CheckError('invalid', 'CHANNEL_PRIVATE', 'private detail', 'flows/bad/FLOW.md'),
        'plan',
      ).code,
    ).toBe('INTERNAL')
    expect(
      projectError(
        new CheckError('invalid', 'PROJECT_AGENT_OVERRIDE_PRIVATE', 'private detail', 'jig.ts'),
        'plan',
      ).code,
    ).toBe('INTERNAL')
    const privateFailure = new CheckError(
      'invalid',
      'ADMISSION_STATE_CORRUPT',
      'private admission detail',
      'flows/apparently-public',
    )
    expect(projectError(privateFailure, 'plan').toJSON()).toEqual({
      code: 'INTERNAL',
      message: 'plan failed',
    })

    const protectedFailure = new CheckError(
      'invalid',
      'METADATA_DELIMITER',
      'protected detail',
      '.jig/activation.sqlite',
    )
    expect(projectError(protectedFailure, 'plan').toJSON()).toEqual({
      code: 'INVALID_CANDIDATE',
      message: 'project candidate is invalid',
    })

    const sourceFailure = new CheckError(
      'invalid',
      'METADATA_DELIMITER',
      'project-controlled text which must not cross the boundary',
      'flows/bad/FLOW.md',
    )
    expect(projectError(sourceFailure, 'plan').toJSON()).toEqual({
      code: 'INVALID_CANDIDATE',
      message: 'project candidate is invalid',
      diagnostic: {
        code: 'METADATA_DELIMITER',
        path: 'flows/bad/FLOW.md',
      },
    })

    const slotFailure = new CheckError(
      'invalid',
      'PROJECT_BINDING_SLOT_MISSING',
      'project-controlled slot detail',
      'bindings/router.ts',
      '/slots/work',
    )
    expect(projectError(slotFailure, 'plan').toJSON()).toEqual({
      code: 'INVALID_CANDIDATE',
      message: 'project candidate is invalid',
      diagnostic: {
        code: 'PROJECT_BINDING_SLOT_MISSING',
        path: 'bindings/router.ts',
        pointer: '/slots/work',
      },
    })

    const unavailable = new CheckError(
      'unavailable',
      'PACKAGE_BUN_SOURCE_UNSUPPORTED',
      'project-controlled text which must not cross the boundary',
      'flows/dependent/bun.lock',
    )
    expect(projectError(unavailable, 'plan').toJSON()).toEqual({
      code: 'UNAVAILABLE',
      message: 'plan is unavailable',
      diagnostic: {
        code: 'PACKAGE_BUN_SOURCE_UNSUPPORTED',
        path: 'flows/dependent/bun.lock',
      },
    })

    const privateUnavailable = new CheckError(
      'unavailable',
      'PACKAGE_BUN_PROTOCOL',
      'private protocol detail',
      '.jig/private',
    )
    expect(projectError(privateUnavailable, 'plan').toJSON()).toEqual({
      code: 'UNAVAILABLE',
      message: 'plan is unavailable',
    })
  })
  test('projects child composition refusals with their caller slot and no private message', () => {
    for (const code of [
      'PROJECT_CHILD_BOUND_ATTACHMENTS_UNSUPPORTED',
      'PROJECT_CHILD_ATTACHMENT_MAPPING_INVALID',
    ]) {
      const failure = new CheckError(
        'invalid',
        code,
        'private child detail /private/host SYNTHETIC_TICKET',
        'bindings/parent.ts',
        '/slots/child',
      )
      expect(projectError(failure, 'plan').toJSON()).toEqual({
        code: 'INVALID_CANDIDATE',
        message: 'project candidate is invalid',
        diagnostic: { code, path: 'bindings/parent.ts', pointer: '/slots/child' },
      })
    }
    expect(
      projectError(
        new CheckError('invalid', 'PROJECT_CHILD_PRIVATE', 'private detail', 'bindings/parent.ts'),
        'plan',
      ).toJSON(),
    ).toEqual({ code: 'INTERNAL', message: 'plan failed' })
    expect(
      projectError(
        new CheckError(
          'invalid',
          'PROJECT_CHILD_ATTACHMENT_MAPPING_INVALID',
          'private detail',
          '.jig/private',
        ),
        'plan',
      ).toJSON(),
    ).toEqual({ code: 'INVALID_CANDIDATE', message: 'project candidate is invalid' })
  })
  test('scopes known preparation and Agent failures without projecting private protocol details', () => {
    const missingClient = new CheckError(
      'unavailable',
      'PROJECT_ACP_CODEX_EXECUTABLE',
      'secret /private/provider',
      'npm:@jigging/agent-acp/FLOW.ts',
      '/slots/native',
    )
    expect(
      projectError(
        scopePrivatePackagePlanningError(
          missingClient,
          'npm:@jigging/agent-acp',
          'bindings/agent.ts',
        ),
        'plan',
      ).diagnostic,
    ).toEqual({
      code: 'PROJECT_ACP_CODEX_EXECUTABLE',
      path: 'bindings/agent.ts',
      pointer: '/slots/native',
    })
    expect(scopePrivatePackagePlanningError(missingClient, 'npm:@jigging/agent-acp')).toBe(
      missingClient,
    )
    const failure = new CheckError(
      'unavailable',
      'PACKAGE_BUN_SOURCE_UNSUPPORTED',
      'private worker detail',
      'bun.lock',
    )
    expect(scopePrivatePackagePlanningError(failure, 'flows/dependent')).toMatchObject({
      kind: 'unavailable',
      code: 'PACKAGE_BUN_SOURCE_UNSUPPORTED',
      path: 'flows/dependent/bun.lock',
    })
    const tooLarge = scopePrivatePackagePlanningError(
      new CheckError(
        'invalid',
        'PACKAGE_BUN_OUTPUT_LIMIT',
        'private preparation detail',
        'package.json',
      ),
      'flows/dependent',
    )
    expect(projectError(tooLarge, 'plan').diagnostic).toEqual({
      code: 'PACKAGE_BUN_OUTPUT_LIMIT',
      path: 'flows/dependent/package.json',
    })

    const preparation = new CheckError(
      'unavailable',
      'PACKAGE_BUN_PREPARATION_FAILED',
      'private worker detail',
    )
    const scoped = scopePrivatePackagePlanningError(preparation, 'flows/dependent')
    expect(projectError(scoped, 'plan').diagnostic).toEqual({
      code: 'PACKAGE_BUN_PREPARATION_FAILED',
      path: 'flows/dependent/package.json',
    })
    for (const code of [
      'PACKAGE_BUN_RESOLUTION_PERMISSION_REQUIRED',
      'PACKAGE_BUN_RESOLUTION_FAILED',
      'PACKAGE_BUN_RESOLVED_SOURCE_UNSUPPORTED',
    ]) {
      const resolution = scopePrivatePackagePlanningError(
        new CheckError('unavailable', code, 'private resolution detail', 'package.json'),
        'flows/dependent',
      )
      expect(projectError(resolution, 'plan').diagnostic).toEqual({
        code,
        path: 'flows/dependent/package.json',
      })
    }
    const stale = scopePrivatePackagePlanningError(
      new CheckError('invalid', 'PACKAGE_BUN_LOCK_STALE', 'private installer detail', 'bun.lock'),
      'flows/dependent',
    )
    expect(projectError(stale, 'plan').diagnostic).toEqual({
      code: 'PACKAGE_BUN_LOCK_STALE',
      path: 'flows/dependent/bun.lock',
      lockPath: 'flows/dependent/bun.lock',
    })
    const registry = scopePrivatePackagePlanningError(
      new CheckError(
        'unavailable',
        'PACKAGE_BUN_LOCK_REGISTRY_UNSUPPORTED',
        'private registry detail',
        'bun.lock',
      ),
      'flows/dependent',
      undefined,
      '../..',
    )
    const rescoped = scopePrivatePackagePlanningError(registry, 'flows/dependent')
    expect(projectError(rescoped, 'plan').diagnostic).toEqual({
      code: 'PACKAGE_BUN_LOCK_REGISTRY_UNSUPPORTED',
      path: '../../bun.lock',
      lockPath: '../../bun.lock',
    })
    const unsupportedFormat = projectError(
      scopePrivatePackagePlanningError(
        new CheckError(
          'unavailable',
          'PACKAGE_BUN_LOCK_VERSION_UNSUPPORTED',
          'private detail',
          'bun.lock',
        ),
        'flows/dependent',
      ),
      'plan',
    )
    expect(unsupportedFormat.code).toBe('UNAVAILABLE')
    expect(unsupportedFormat.diagnostic).toEqual({
      code: 'PACKAGE_BUN_LOCK_VERSION_UNSUPPORTED',
      path: 'flows/dependent/bun.lock',
    })
    const privateFailure = new CheckError('unavailable', 'PACKAGE_BUN_PROTOCOL', 'private detail')
    expect(scopePrivatePackagePlanningError(privateFailure, 'flows/dependent')).toBe(privateFailure)
    expect(
      projectError(
        new CheckError(
          'unavailable',
          'PROJECT_ACP_UNAVAILABLE',
          'private configuration',
          'flows/drafter/FLOW.md',
        ),
        'plan',
      ).diagnostic,
    ).toEqual({
      code: 'PROJECT_ACP_UNAVAILABLE',
      path: 'flows/drafter/FLOW.md',
    })
  })
})
