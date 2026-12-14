import assert from 'node:assert/strict'
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkInvalidRunTarget, finishOperationalBaseline } from './operational-baseline-checks.js'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageRoot = join(repositoryRoot, 'packages', 'jig')
const systemctl = await fixedSystemctl()
const temporary = await mkdtemp(join(tmpdir(), 'jig-operational-baseline-'))
const runtimeTemporary = join(temporary, 'runtime-tmp')

const failures: unknown[] = []
let commandSequence = 0
try {
  await mkdir(runtimeTemporary)
  await eventuallyNoJigResidue()

  const artifacts = join(temporary, 'artifacts')
  const consumer = join(temporary, 'consumer')
  await mkdir(artifacts)
  await mkdir(consumer)

  const archive = await selectPackageArchive(artifacts)

  await writeFile(
    join(consumer, 'package.json'),
    JSON.stringify({
      private: true,
      dependencies: {
        '@jigging/jig': `file:${archive}`,
      },
    }),
  )
  await run(
    [
      'bun',
      'install',
      '--ignore-scripts',
      '--no-progress',
      '--cache-dir',
      join(temporary, 'cache'),
      '--backend',
      'copyfile',
    ],
    consumer,
    [0],
    60_000,
  )

  const jig = join(consumer, 'node_modules', '.bin', 'jig')
  // Parser checks precede acquisition and the expensive contained workload.
  checkInvalidRunTarget(await run([jig, 'run', 'hello'], consumer, [1], 60_000))
  const malformedInput = await run(
    [jig, 'run', 'flow:flows/hello', '--input', '{'],
    consumer,
    [1],
    60_000,
  )
  assert.equal(malformedInput.stdout, '')
  assert.match(malformedInput.stderr, /^Error: Run input is invalid\n/)
  assert.match(malformedInput.stderr, /--input must be valid JSON/)
  assert.match(malformedInput.stderr, /quote inline JSON or use --input @file\.json/)
  assert.match(malformedInput.stderr, /No Flow was started/)
  assert.match(malformedInput.stderr, /Diagnostic code: JIG_RUN_INPUT_INVALID/)
  const project = join(consumer, 'hello-project')
  const initialized = await run([jig, 'init', '--bare', project], consumer)
  assert.match(initialized.stdout, /^Created Jig project /)
  assert.match(initialized.stdout, /Open README\.md in the project directory/)
  assert.equal(initialized.stderr, '')

  await writeMalformedFlow(project)
  const malformed = await run([jig, 'review', project, '--yes'], consumer, [1], 120_000)
  assert.equal(malformed.stdout, '')
  assert.match(malformed.stderr, /^Review could not finish\n/)
  assert.match(malformed.stderr, /Location: "flows\/malformed\/FLOW\.meta\.json"\n/)
  assert.match(malformed.stderr, /Next step\n\s+a metadata field has an unsupported shape/)
  assert.match(malformed.stderr, /Diagnostic code: METADATA_FIELD\n {2}Category: INVALID_CANDIDATE/)
  // A public flow.jig.md help URL is not a protected .jig filesystem path.
  assert.doesNotMatch(malformed.stderr, /(?:^|[\s"/])\.jig(?:[/\s"]|$)|coordinator|sqlite|\/tmp\//i)
  await assert.rejects(stat(join(project, 'jig.lock')), { code: 'ENOENT' })
  await rm(join(project, 'flows', 'malformed'), { recursive: true })

  await writeHelloFlow(project)
  await writeFriendlyBinding(project)
  await writeLockedDependencyFlow(project)
  await writeMissingDependencyFlow(project)

  const approved = await run([jig, 'review', project, '--yes'], consumer, [0], 120_000)
  assert.match(approved.stdout, /^Review changes before approval\n/)
  assert.match(approved.stdout, /\nProject ready\n/)
  assert.match(approved.stdout, /The exact reviewed revision is approved/)
  assert.match(approved.stdout, /No Flow was started/)
  assert.equal(approved.stderr, '')
  assert.doesNotMatch(
    approved.stdout,
    /planDigest|lockDigest|recipeDigest|observationDigest|coordinator|cgroup|bubblewrap/i,
  )

  const lock = JSON.parse(await readFile(join(project, 'jig.lock'), 'utf8')) as unknown
  assert.deepEqual(Object.keys(requireRecord(lock)).sort(), ['bindings', 'packages'])
  assert.deepEqual(requireRecord(requireRecord(lock).bindings).friendly, {
    packagePath: 'flows/hello',
    settings: { prefix: 'Welcome' },
    slots: {},
  })
  for (const value of Object.values(requireRecord(requireRecord(lock).packages))) {
    const digest = requireRecord(value).digest
    assert.equal(typeof digest, 'string')
    assert.match(digest, /^sha256:[0-9a-f]{64}$/)
    assert.match(approved.stdout, new RegExp(digest))
  }

  const lockedPackage = requireRecord(
    requireRecord(requireRecord(lock).packages)['flows/locked-dependency'],
  )
  assert.equal(typeof lockedPackage.digest, 'string')
  assert.match(lockedPackage.digest as string, /^sha256:[0-9a-f]{64}$/)
  const preparationGuard = join(
    project,
    '.jig',
    'private-preparation-owners',
    `prep-${(lockedPackage.digest as string).slice('sha256:'.length, 'sha256:'.length + 48)}`,
  )
  await mkdir(preparationGuard, { mode: 0o700 })
  const unchangedFailures: unknown[] = []
  try {
    const unchanged = await run([jig, 'review', project, '--yes'], consumer, [0], 120_000)
    assert.match(unchanged.stdout, /^Project ready\n/)
    assert.match(unchanged.stdout, /The exact reviewed revision is approved/)
    assert.match(unchanged.stdout, /No Flow was started/)
    assert.match(unchanged.stdout, /Start the application or choose a ready target:/)
    assert.match(unchanged.stdout, /^ {2}\$ jig run$/m)
    assert.match(unchanged.stdout, /^ {2}\$ jig run --help$/m)
    assert.doesNotMatch(
      unchanged.stdout,
      /Review changes before approval|planDigest|lockDigest|recipeDigest|observationDigest|coordinator|cgroup|bubblewrap/i,
    )
    assert.equal(unchanged.stderr, '')
    assert.equal(unchanged.exitCode, 0)
  } catch (error) {
    unchangedFailures.push(error)
  }
  try {
    await rm(preparationGuard, { recursive: true, force: true })
  } catch (error) {
    unchangedFailures.push(error)
  }
  if (unchangedFailures.length > 0)
    throw new AggregateError(
      unchangedFailures,
      'unchanged review or preparation-guard removal failed',
    )

  const schemaInvalid = await run(
    [jig, 'run', 'flow:flows/hello', '--input', JSON.stringify({ name: 42 })],
    project,
    [1],
    120_000,
  )
  assert.match(schemaInvalid.stderr, /The input or channel request was rejected as invalid\./)
  assert.match(schemaInvalid.stderr, /Reported constraint: Expected string; received integer\./)
  assert.doesNotMatch(
    schemaInvalid.stderr,
    /Input does not match the approved target input schema|Value: "\/name"/,
  )
  assert.match(
    schemaInvalid.stderr,
    /Next step: Inspect the approved target's input schema and channel declarations:\n {2}\n {4}\$ jig inspect 'flow:flows\/hello'/,
  )
  assert.match(schemaInvalid.stderr, /Check --input against that schema/)
  assert.match(schemaInvalid.stderr, /connect required output channels with --receive NAME/)
  assert.match(schemaInvalid.stderr, /Inspect the result and any effects before starting new work/)
  assert.match(schemaInvalid.stderr, /Jig runs the last approved revision/)
  assert.match(schemaInvalid.stderr, /approve those edits first:\n {2}\n {4}\$ jig review/)
  assert.match(schemaInvalid.stderr, /Diagnostic code: JIG_RUN_INPUT_INVALID/)
  const rejectedTerminal = requireRecord(JSON.parse(schemaInvalid.stdout))
  assert.equal(rejectedTerminal.status, 'failed')
  assert.equal(rejectedTerminal.code, 'INVALID_INPUT')
  assert.deepEqual(requireRecord(rejectedTerminal.details).typeMismatch, {
    expected: ['string'],
    received: 'integer',
  })

  const databaseBeforeInspect = await readFile(join(project, '.jig/jig.sqlite3'))
  const inspected = requireRecord(
    JSON.parse((await run([jig, 'inspect', 'flow:flows/hello'], project)).stdout),
  )
  assert.equal(inspected.state, 'environment-matches')
  assert.equal(inspected.target, 'flow:flows/hello')
  assert.equal(
    requireRecord(
      requireRecord(inspected.contract, 'inspect.contract').input,
      'inspect.contract.input',
    ).type,
    'object',
  )
  // A different installed supervisor path changes the reviewed environment.
  // Inspect must catch that without opening a project session or attempting a Run.
  const relocated = join(consumer, 'node_modules', '@jigging', 'jig-relocated')
  await cp(await realpath(join(consumer, 'node_modules', '@jigging', 'jig')), relocated, {
    recursive: true,
  })
  const staleInspection = requireRecord(
    JSON.parse(
      (await run([join(relocated, 'bin', 'jig'), 'inspect', 'flow:flows/hello'], project)).stdout,
    ),
  )
  assert.equal(staleInspection.state, 'review-required')
  assert.equal(staleInspection.revision, inspected.revision)
  assert.equal(staleInspection.target, inspected.target)
  const unchecked = requireRecord(
    JSON.parse(
      (
        await run(
          [
            'env',
            `JIG_BWRAP_PATH=${join(temporary, 'missing-bwrap')}`,
            jig,
            'inspect',
            'flow:flows/hello',
          ],
          project,
        )
      ).stdout,
    ),
  )
  assert.equal(unchecked.state, 'unchecked')
  assert.equal(unchecked.revision, inspected.revision)
  assert.deepEqual(await readFile(join(project, '.jig/jig.sqlite3')), databaseBeforeInspect)

  const unsupportedDependency = await run(
    [jig, 'run', 'flow:flows/missing-dependency'],
    project,
    [1],
    120_000,
  )
  // Startup diagnostics are streamed on stderr independently of the terminal
  // JSON result. This fixture fails before its FLOW handler can start.
  assert.match(
    unsupportedDependency.stderr,
    /Cannot find package 'jig-alpha-deliberately-missing' from '\/package\/FLOW\.ts'/,
  )
  assert.ok(Buffer.byteLength(unsupportedDependency.stderr) <= 64 * 1024)
  assert.ok(!unsupportedDependency.stderr.includes('\u001b'))
  assert.doesNotMatch(unsupportedDependency.stderr, /\.jig|\/proc\/|\/home\/|\/tmp\//)
  const dependencyTerminal = requireRecord(JSON.parse(unsupportedDependency.stdout))
  assert.equal(dependencyTerminal.status, 'failed')
  assert.equal(dependencyTerminal.code, 'CHANNEL_LOST')

  const dependencyRun = await run(
    [jig, 'run', 'flow:flows/locked-dependency', '--input', JSON.stringify('ada')],
    project,
    [0],
    45_000,
  )
  assert.equal(dependencyRun.stderr, '')
  const dependencyResult = requireRecord(JSON.parse(dependencyRun.stdout))
  assert.equal(dependencyResult.status, 'succeeded')
  assert.equal(dependencyResult.outcome, 'done')
  assert.deepEqual(dependencyResult.output, { capitalized: 'Ada' })
  await assert.rejects(stat(join(project, 'flows', 'locked-dependency', 'node_modules')), {
    code: 'ENOENT',
  })
  await assert.rejects(stat(join(project, 'flows', 'locked-dependency', 'postinstall-ran')), {
    code: 'ENOENT',
  })

  await exerciseWorkspace(jig, consumer, archive)

  // Exercise the public permission boundary from the installed archive, not
  // an example-specific installer or a private session option.
  const resolvingProject = join(consumer, 'resolving-project')
  await run([jig, 'init', '--bare', resolvingProject], consumer)
  await writeLockedDependencyFlow(resolvingProject)
  const resolvingFlow = join(resolvingProject, 'flows', 'locked-dependency')
  const authoredLock = await readFile(join(resolvingFlow, 'bun.lock'), 'utf8')
  await rm(join(resolvingFlow, 'bun.lock'))
  const missingPermission = await run(
    [jig, 'review', resolvingProject, '--yes'],
    consumer,
    [2],
    120_000,
  )
  assert.match(missingPermission.stderr, /PACKAGE_BUN_RESOLUTION_PERMISSION_REQUIRED/)
  assert.doesNotMatch(missingPermission.stderr, /Preparing dependencies for/)
  await assert.rejects(stat(join(resolvingProject, 'jig.lock')), { code: 'ENOENT' })

  const unapprovedResolution = await run(
    [jig, 'review', resolvingProject, '--allow-resolution-network'],
    consumer,
    [2],
    120_000,
  )
  assert.match(
    unapprovedResolution.stderr,
    /Permission covers all packages in this review\. It grants no execution approval or Run network access\./,
  )
  assert.match(unapprovedResolution.stderr, /public, private-network, or loopback services/)
  assert.match(unapprovedResolution.stderr, /Preparing dependencies for "flows\/locked-dependency"/)
  assert.match(unapprovedResolution.stderr, /JIG_APPROVAL_REQUIRED/)
  await assert.rejects(stat(join(resolvingProject, 'jig.lock')), { code: 'ENOENT' })
  const grantNotRetained = await run(
    [jig, 'review', resolvingProject, '--yes'],
    consumer,
    [2],
    120_000,
  )
  assert.match(grantNotRetained.stderr, /PACKAGE_BUN_RESOLUTION_PERMISSION_REQUIRED/)
  assert.doesNotMatch(grantNotRetained.stderr, /Preparing dependencies for/)

  const resolved = await run(
    [jig, 'review', resolvingProject, '--allow-resolution-network', '--yes'],
    consumer,
    [0],
    120_000,
  )
  assert.match(resolved.stderr, /Warning: Dependency network access allowed/)
  assert.match(resolved.stderr, /Preparing dependencies for "flows\/locked-dependency"/)
  await assert.rejects(stat(join(resolvingFlow, 'bun.lock')), { code: 'ENOENT' })
  await assert.rejects(stat(join(resolvingFlow, 'node_modules')), { code: 'ENOENT' })
  await assert.rejects(stat(join(resolvingFlow, 'postinstall-ran')), { code: 'ENOENT' })
  let admittedLock = await readFile(join(resolvingProject, 'jig.lock'), 'utf8')
  const reused = await run([jig, 'review', resolvingProject, '--yes'], consumer, [0], 120_000)
  assert.equal(reused.stderr, '')
  assert.match(reused.stdout, /^Project ready\n/)
  const resolvedRun = await run(
    [jig, 'run', 'flow:flows/locked-dependency', '--input', JSON.stringify('ada')],
    resolvingProject,
    [0],
    45_000,
  )
  assert.deepEqual(requireRecord(JSON.parse(resolvedRun.stdout)).output, { capitalized: 'Ada' })

  const entry = join(resolvingFlow, 'FLOW.ts')
  await writeFile(
    entry,
    (await readFile(entry, 'utf8')).replace(
      'capitalized: capitalize(request.params.input)',
      'capitalized: capitalize(request.params.input), revised: true',
    ),
  )
  const sourceEdit = await run([jig, 'review', resolvingProject, '--yes'], consumer, [0], 120_000)
  assert.equal(sourceEdit.stderr, '')
  assert.doesNotMatch(sourceEdit.stdout, /Warning: Dependency network access allowed/)
  const sourceRun = await run(
    [jig, 'run', 'flow:flows/locked-dependency', '--input', JSON.stringify('ada')],
    resolvingProject,
    [0],
    45_000,
  )
  assert.deepEqual(requireRecord(JSON.parse(sourceRun.stdout)).output, {
    capitalized: 'Ada',
    revised: true,
  })
  admittedLock = await readFile(join(resolvingProject, 'jig.lock'), 'utf8')

  // Changing installer inputs cannot borrow the previous resolution permission.
  const manifestPath = join(resolvingFlow, 'package.json')
  const changedManifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  changedManifest.dependencies.lodash = '4.17.20'
  await writeFile(manifestPath, JSON.stringify(changedManifest))
  const changed = await run([jig, 'review', resolvingProject, '--yes'], consumer, [2], 120_000)
  assert.match(changed.stderr, /PACKAGE_BUN_RESOLUTION_PERMISSION_REQUIRED/)
  assert.equal(await readFile(join(resolvingProject, 'jig.lock'), 'utf8'), admittedLock)

  // Permission is not permission to repair an existing stale authored lock.
  await writeFile(join(resolvingFlow, 'bun.lock'), authoredLock)
  const stale = await run(
    [jig, 'review', resolvingProject, '--allow-resolution-network', '--yes'],
    consumer,
    [1],
    120_000,
  )
  assert.match(stale.stderr, /PACKAGE_BUN_LOCK_STALE/)
  assert.doesNotMatch(stale.stderr, /Preparing dependencies for/)
  assert.equal(await readFile(join(resolvingFlow, 'bun.lock'), 'utf8'), authoredLock)
  assert.equal(await readFile(join(resolvingProject, 'jig.lock'), 'utf8'), admittedLock)

  const executed = await run(
    [jig, 'run', 'flow:flows/hello', '--input', JSON.stringify({ name: 'Ada' })],
    project,
    [0],
    120_000,
  )
  assert.equal(executed.stderr, '')
  const terminal = requireRecord(JSON.parse(executed.stdout))
  assert.equal(terminal.status, 'succeeded')
  assert.equal(terminal.outcome, 'done')
  assert.deepEqual(terminal.output, {
    greeting: 'Hello, Ada!',
    received: { name: 'Ada' },
  })
  assert.deepEqual(terminal.diagnostics, {
    stderr: '',
    stderrBytes: 0,
    stderrTruncated: false,
  })
  assert.doesNotMatch(executed.stdout, /sha256:|runId|coordinator|cgroup|bubblewrap|\/tmp\//i)

  const deadline = await run(
    [
      jig,
      'run',
      'flow:flows/hello',
      '--input',
      JSON.stringify({ name: 'Deadline' }),
      '--timeout',
      '1ms',
    ],
    project,
    [1],
    120_000,
  )
  assert.match(deadline.stderr, /Diagnostic code: DEADLINE_EXCEEDED/)
  const deadlineTerminal = requireRecord(JSON.parse(deadline.stdout))
  assert.equal(deadlineTerminal.status, 'failed')
  assert.equal(deadlineTerminal.code, 'DEADLINE_EXCEEDED')

  const bound = await run(
    [jig, 'run', 'binding:friendly', '--input', JSON.stringify({ name: 'Ada' })],
    project,
    [0],
    120_000,
  )
  assert.equal(bound.stderr, '')
  const boundTerminal = requireRecord(JSON.parse(bound.stdout))
  assert.equal(boundTerminal.status, 'succeeded')
  assert.equal(boundTerminal.outcome, 'done')
  assert.deepEqual(boundTerminal.output, {
    greeting: 'Welcome, Ada!',
    received: { name: 'Ada' },
  })
} catch (error) {
  failures.push(error)
}

await finishOperationalBaseline({
  failures,
  temporary,
  checkResidue: () => eventuallyNoJigResidue(),
  removeFixture: () => rm(temporary, { recursive: true, force: true }),
})

process.stdout.write('Operational Baseline/1 passed\n')

async function selectPackageArchive(artifacts: string): Promise<string> {
  const supplied = process.env.JIG_PACKAGE_ARCHIVE
  if (supplied !== undefined) {
    if (!isAbsolute(supplied) || supplied.includes('\0') || !supplied.endsWith('.tgz')) {
      throw new Error('JIG_PACKAGE_ARCHIVE must name one absolute .tgz file')
    }
    const canonical = await realpath(supplied)
    if (canonical !== supplied || !(await stat(canonical)).isFile()) {
      throw new Error('JIG_PACKAGE_ARCHIVE must name one canonical regular file')
    }
    return canonical
  }

  // Build and pack the release candidate exactly once. Packing is explicitly
  // script-free so it cannot trigger a second build through `prepack`.
  await run(['just', 'build'], packageRoot, [0], 120_000)
  await run(['bun', 'scripts/pack.ts', '--destination', artifacts], packageRoot, [0], 60_000)
  const archives = (await readdir(artifacts)).filter((name) => name.endsWith('.tgz'))
  assert.equal(archives.length, 1, 'packing must produce exactly one Jig archive')
  return join(artifacts, archives[0]!)
}

async function writeHelloFlow(project: string): Promise<void> {
  const flow = join(project, 'flows', 'hello')
  await mkdir(flow)
  await writeFile(
    join(flow, 'FLOW.meta.json'),
    JSON.stringify({ name: 'hello', description: 'Return a greeting for the supplied name.' }),
  )
  await writeFile(join(flow, 'README.md'), 'A dependency-closed finite FLOW Run/0 example.\n')
  await writeFile(
    join(flow, 'FLOW.contract.json'),
    JSON.stringify({
      $schema: 'https://flow.jig.md/schemas/invocation-contract-0.schema.json',
      input: {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name'],
        additionalProperties: false,
      },
      result: {
        type: 'object',
        properties: {
          outcome: { const: 'done' },
          output: {
            type: 'object',
            properties: {
              greeting: { type: 'string' },
              received: {
                type: 'object',
                properties: { name: { type: 'string' } },
                required: ['name'],
                additionalProperties: false,
              },
            },
            required: ['greeting', 'received'],
            additionalProperties: false,
          },
        },
        required: ['outcome', 'output'],
        additionalProperties: false,
      },
    }),
  )
  await writeFile(
    join(flow, 'settings.schema.json'),
    JSON.stringify({
      $schema: 'https://flow.jig.md/schemas/schema-0.json',
      type: 'object',
      properties: { prefix: { type: 'string' } },
      additionalProperties: false,
    }),
  )

  await writeFile(
    join(flow, 'FLOW.ts'),
    [
      'import { createInterface } from "node:readline";',
      '',
      'const lines = createInterface({ input: process.stdin });',
      'for await (const line of lines) {',
      '  const request = JSON.parse(line);',
      '  if (request.jsonrpc !== "2.0" || request.method !== "flow/run") {',
      '    throw new Error("expected one FLOW Run/0 request");',
      '  }',
      '  const received = request.params.input;',
      '  const prefix = request.params.settings.prefix ?? "Hello";',
      '  const response = {',
      '    jsonrpc: "2.0",',
      '    id: request.id,',
      '    result: {',
      '      outcome: "done",',
      '      output: { greeting: `${prefix}, ${received.name}!`, received },',
      '    },',
      '  };',
      '  process.stdout.write(`${JSON.stringify(response)}\\n`);',
      '  lines.close();',
      '  break;',
      '}',
      '',
    ].join('\n'),
  )
}

async function exerciseWorkspace(jig: string, consumer: string, archive: string): Promise<void> {
  const workspace = join(consumer, 'local-workspace')
  const project = join(workspace, 'app')
  await mkdir(workspace)
  await run([jig, 'init', '--bare', project], consumer)
  await writeHelloFlow(project)
  await mkdir(join(workspace, 'libraries', 'greeting'), { recursive: true })
  await writeFile(
    join(workspace, 'package.json'),
    JSON.stringify({ private: true, workspaces: ['app/flows/*', 'libraries/*'] }),
  )
  await writeFile(
    join(workspace, 'libraries/greeting/package.json'),
    JSON.stringify({
      name: 'local-greeting',
      version: '0.1.0',
      type: 'module',
      exports: './index.js',
      dependencies: { 'is-number': '7.0.0' },
    }),
  )
  const library = join(workspace, 'libraries/greeting/index.js')
  await writeFile(
    library,
    'import isNumber from "is-number"; export const prefix = isNumber(3) ? "Local" : "Incorrect";\n',
  )
  await writeFile(
    join(project, 'flows/hello/package.json'),
    JSON.stringify({
      name: 'workspace-hello',
      type: 'module',
      dependencies: { 'local-greeting': 'workspace:*' },
    }),
  )
  const method = join(project, 'flows/hello/FLOW.ts')
  const source = await readFile(method, 'utf8')
  await writeFile(
    method,
    'import { prefix as localPrefix } from "local-greeting";\n' +
      source.replace('?? "Hello"', '?? localPrefix'),
  )
  const missing = await run(
    [jig, 'run', 'flow:flows/hello', '--input', '{"name":"Ada"}'],
    project,
    [2],
    120_000,
  )
  assert.equal(missing.stdout, '')
  assert.match(missing.stderr, /No Flow was started/)
  assert.match(missing.stderr, /complete jig review/i)
  assert.match(missing.stderr, /Diagnostic code: ADMISSION_MISSING/)
  // Reproduce the consumer's archived CLI devDependency refusal. Identify
  // the ancestor manifest, not the selected Flow's package.json; do not
  // reveal the rejected archive's host location.
  const rootManifest = join(workspace, 'package.json')
  const originalManifest = await readFile(rootManifest, 'utf8')
  await writeFile(
    rootManifest,
    JSON.stringify({
      ...JSON.parse(originalManifest),
      devDependencies: { '@jigging/jig': `file:${archive}` },
    }),
  )
  const refused = await run([jig, 'review', '--yes'], project, [1], 120_000)
  assert.equal(refused.stdout, '')
  assert.match(refused.stderr, /Location: "\.\.\/package\.json"/)
  assert.match(refused.stderr, /Value: "\/devDependencies\/@jigging~1jig"/)
  assert.match(refused.stderr, /Diagnostic code: PACKAGE_BUN_MANIFEST_SOURCE/)
  assert.match(
    refused.stderr,
    /use a default npm registry version or a declared workspace: dependency/,
  )
  assert.equal(refused.stderr.includes(archive), false)
  assert.doesNotMatch(refused.stderr, /file:|\.tgz/)
  await writeFile(rootManifest, originalManifest)
  await run(
    ['bun', '--no-env-file', '--config=/dev/null', 'install', '--ignore-scripts'],
    workspace,
  )
  const approved = await run([jig, 'review', '--yes'], project, [0], 120_000)
  assert.match(approved.stdout, /Project ready/)
  const before = requireRecord(JSON.parse(await readFile(join(project, 'jig.lock'), 'utf8')))
  await writeFile(library, 'export const prefix = "Updated";\n')
  const original = await run(
    [jig, 'run', 'flow:flows/hello', '--input', '{"name":"Ada"}'],
    project,
    [0],
    120_000,
  )
  assert.equal(
    requireRecord(requireRecord(JSON.parse(original.stdout)).output).greeting,
    'Local, Ada!',
  )
  const revised = await run([jig, 'review', '--yes'], project, [0], 120_000)
  assert.match(
    revised.stdout,
    /Run targets \(execution and file authority\): 0 added, 1 changed, 0 removed/,
  )
  assert.match(revised.stdout, /Changed: "flow:flows\/hello"/)
  const after = requireRecord(JSON.parse(await readFile(join(project, 'jig.lock'), 'utf8')))
  assert.deepEqual(
    before.packages,
    after.packages,
    'local dependency updates do not change the authored Flow digest',
  )
  const updated = await run(
    [jig, 'run', 'flow:flows/hello', '--input', '{"name":"Ada"}'],
    project,
    [0],
    120_000,
  )
  assert.equal(
    requireRecord(requireRecord(JSON.parse(updated.stdout)).output).greeting,
    'Updated, Ada!',
  )
  await run([jig, 'review', '--yes'], project, [0], 120_000)
}

async function writeMalformedFlow(project: string): Promise<void> {
  const flow = join(project, 'flows', 'malformed')
  await mkdir(flow)
  await writeFile(
    join(flow, 'FLOW.meta.json'),
    JSON.stringify({
      name: 'malformed',
      description: 'Exercise one bounded author diagnostic.',
      license: 1,
    }),
  )
  await writeFile(join(flow, 'FLOW.ts'), 'export {};\n')
}

async function writeFriendlyBinding(project: string): Promise<void> {
  await writeFile(
    join(project, 'bindings', 'friendly.ts'),
    [
      'import { defineBinding } from "@jigging/jig";',
      '',
      'export default defineBinding({',
      '  package: "./flows/hello",',
      '  settings: { prefix: "Welcome" },',
      '});',
      '',
    ].join('\n'),
  )
}

async function writeMissingDependencyFlow(project: string): Promise<void> {
  const flow = join(project, 'flows', 'missing-dependency')
  await mkdir(flow)
  await writeFile(
    join(flow, 'FLOW.meta.json'),
    JSON.stringify({
      name: 'missing-dependency',
      description: 'Prove that unsupported dependencies fail without installation.',
    }),
  )
  await writeFile(join(flow, 'FLOW.ts'), 'import "jig-alpha-deliberately-missing";\n')
}

async function writeLockedDependencyFlow(project: string): Promise<void> {
  const flow = join(project, 'flows', 'locked-dependency')
  await mkdir(flow)
  await writeFile(
    join(flow, 'FLOW.meta.json'),
    JSON.stringify({
      name: 'locked-dependency',
      description: 'Run one ordinary locked Bun production dependency.',
    }),
  )
  await writeFile(
    join(flow, 'package.json'),
    `${JSON.stringify(
      {
        name: 'jig-locked-dependency-baseline',
        private: true,
        scripts: { postinstall: 'touch postinstall-ran' },
        dependencies: { lodash: '4.17.21' },
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(flow, 'bun.lock'),
    `{
  "lockfileVersion": 1,
  "configVersion": 1,
  "workspaces": {
    "": {
      "name": "jig-locked-dependency-baseline",
      "dependencies": { "lodash": "4.17.21" },
    },
  },
  "packages": {
    "lodash": ["lodash@4.17.21", "", {}, "sha512-v2kDEe57lecTulaDIuNTPy3Ry4gLGJ6Z1O3vE1krgXZNrsQ+LFTGHVxVjcXPs17LhbZVGedAJv8XZ1tvj5FvSg=="],
  },
}\n`,
  )
  await writeFile(
    join(flow, 'FLOW.ts'),
    [
      'import capitalize from "lodash/capitalize.js";',
      'import { createInterface } from "node:readline";',
      '',
      'const lines = createInterface({ input: process.stdin });',
      'for await (const line of lines) {',
      '  const request = JSON.parse(line);',
      '  process.stdout.write(`${JSON.stringify({',
      '    jsonrpc: "2.0",',
      '    id: request.id,',
      '    result: { outcome: "done", output: { capitalized: capitalize(request.params.input) } },',
      '  })}\\n`);',
      '  lines.close();',
      '  break;',
      '}',
      '',
    ].join('\n'),
  )
}

async function run(
  command: readonly string[],
  cwd: string,
  acceptedExitCodes: readonly number[] = [0],
  timeoutMs = 60_000,
): Promise<{ readonly stdout: string; readonly stderr: string; readonly exitCode: number }> {
  const child = Bun.spawn([...command], {
    cwd,
    env: { ...process.env, TMPDIR: runtimeTemporary },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const timeout = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]).finally(() => clearTimeout(timeout))
  await writeFile(
    join(temporary, `command-${String(++commandSequence).padStart(4, '0')}.json`),
    JSON.stringify({ command, cwd, exitCode, stdout, stderr }),
    { flag: 'wx', mode: 0o600 },
  )
  if (!acceptedExitCodes.includes(exitCode)) {
    throw new Error(`${command.map(shellWord).join(' ')} exited ${exitCode}\n${stdout}${stderr}`)
  }
  return { stdout, stderr, exitCode }
}

function shellWord(value: string): string {
  return /^[A-Za-z0-9_./:=@+-]+$/.test(value) ? value : JSON.stringify(value)
}

function requireRecord(value: unknown, label = 'baseline response'): Record<string, unknown> {
  assert.ok(
    typeof value === 'object' && value !== null && !Array.isArray(value),
    `${label} must be an object`,
  )
  return value as Record<string, unknown>
}

async function eventuallyNoJigResidue(timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let residue: readonly string[] = []
  do {
    residue = await jigResidue()
    if (residue.length === 0) return
    await Bun.sleep(50)
  } while (Date.now() < deadline)
  assert.fail(`Jig execution residue remained:\n${residue.join('\n')}`)
}

async function jigResidue(): Promise<readonly string[]> {
  const units = await run(
    [systemctl, '--user', 'list-units', '--all', '--plain', '--no-legend', 'jig-*'],
    '/',
    [0],
    5_000,
  )
  const residue = units.stdout
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => `unit:${line.trim()}`)

  const directories = ['/sys/fs/cgroup']
  while (directories.length > 0) {
    const directory = directories.pop()!
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const path = join(directory, entry.name)
      directories.push(path)
      if (/^jig-[0-9a-f]{24}\.scope$/.test(entry.name) || entry.name.startsWith('jig-run-')) {
        residue.push(`cgroup:${path}`)
      }
    }
  }

  for (const root of [tmpdir(), runtimeTemporary]) {
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (
        entry.name.startsWith('jig-rootless-control-') ||
        entry.name.startsWith('jig-rootless-owner-') ||
        entry.name.startsWith('jig-rootless-devices-')
      ) {
        residue.push(`temporary:${join(root, entry.name)}`)
      }
    }
  }
  return residue.sort()
}

async function fixedSystemctl(): Promise<string> {
  for (const candidate of ['/usr/bin/systemctl', '/bin/systemctl'] as const) {
    try {
      const canonical = await realpath(candidate)
      const information = await stat(canonical)
      if (
        isAbsolute(canonical) &&
        information.isFile() &&
        (information.mode & 0o111) !== 0 &&
        (information.mode & 0o6000) === 0
      ) {
        return canonical
      }
    } catch {
      // The acceptance gate shares the product's closed candidate set.
    }
  }
  throw new Error('the fixed user service manager control is unavailable')
}
