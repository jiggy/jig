import { execFileSync } from 'node:child_process'
import { appendFile, mkdir, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  digest,
  githubContext,
  parseOptions,
  readMetadata,
  requireRevision,
} from './candidate-provenance.mjs'
import {
  acquireCandidate,
  acquisitionExpectation,
  downloadArtifactDirectory,
  githubClient,
  paginated,
  validateWorkflowRun,
  verifyArtifactMetadata,
} from './candidate-transfer.mjs'
import { readGitHubApiJson, retryGitHubRead } from './github-read.mjs'
import { allRunJobs, latestJob } from './merge-attempts.mjs'
import {
  ciPythonProfiles,
  MAC_PYTHON_PROFILE,
  pythonInstalledJob,
  pythonInstalledProfiles,
} from './python-ci-profiles.mjs'

const WORKFLOW = '.github/workflows/ci.yml'
const MERGE_DOWNLOAD_CONCURRENCY = 4
const mergeGitHubClient = (repository) =>
  githubClient(repository, { readApiJson: readGitHubApiJson, readArchive: retryGitHubRead })
const SOURCE_TARGETS = [
  'source-portable',
  'source-protocol',
  'source-applications',
  'source-python',
]

// This is the closed merge-CI job inventory, not a test selector. Workflow tests
// reconcile every matrix row with it. Publication uses the original strict path.
export const MERGE_JOBS = Object.freeze([
  {
    name: 'Quick development checks',
    stem: 'quick',
    targets: ['quick-checks'],
    inputs: [],
    os: 'Linux',
  },
  { name: 'Build public sites', stem: 'sites', targets: ['sites'], inputs: [], os: 'Linux' },
  {
    name: 'Build Python reporting artifacts',
    stem: 'python-build',
    targets: ['python-build'],
    inputs: [],
    os: 'Linux',
  },
  {
    name: 'Source and package tests',
    stem: 'source',
    targets: SOURCE_TARGETS,
    inputs: ['canonical', 'python', 'python-reporting'],
    os: 'Linux',
  },
  ...pythonInstalledProfiles.map((profile) => {
    const [os, python] = profile.split('/python-')
    return {
      name: pythonInstalledJob(profile),
      stem: 'python-' + os + '-' + python,
      targets: ['python-installed'],
      inputs: ['python', 'python-reporting'],
      profile,
      os: os.startsWith('windows') ? 'Windows' : os.startsWith('macos') ? 'macOS' : 'Linux',
    }
  }),
  {
    name: 'Qualify npm candidates',
    stem: 'npm',
    targets: ['npm-candidate'],
    profiles: ['flow', 'agent', 'acp', 'jig'],
    inputs: ['canonical'],
    os: 'Linux',
  },
])

const INPUTS = Object.freeze({
  canonical: { producer: 'candidate-build', prefix: 'candidates' },
  python: { producer: 'Build Python reporting artifacts', prefix: 'python-candidate' },
  'python-reporting': {
    producer: 'Build Python reporting artifacts',
    prefix: 'python-reporting-candidate',
  },
})
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Hash committed workflow bytes. Checkout conversions such as Windows
// CRLF must not produce a different workflow identity for the same tested source.
export function workflowSourceDigest(source, repository = process.cwd()) {
  requireRevision(source)
  return digest(
    execFileSync('git', ['-C', repository, 'cat-file', 'blob', source + ':' + WORKFLOW], {
      timeout: 10_000,
      maxBuffer: 1024 * 1024,
    }),
  )
}

function matchesTarget(spec, row) {
  if (!spec.targets.includes(row.id)) return false
  if (spec.profile) return same(row.profiles, [spec.profile])
  if (spec.profiles)
    return (
      Array.isArray(row.profiles) &&
      row.profiles.length === 1 &&
      spec.profiles.includes(row.profiles[0])
    )
  return true
}

export function mergeJobSpec(name) {
  const spec = MERGE_JOBS.find((item) => item.name === name)
  if (!spec) throw new Error('Unknown merge job: ' + name)
  return spec
}

// The image build is retained as an observation of the completed job. The
// accepted family/architecture comes from its fixed runs-on label, not a caller.
export function validateMergeRuntime(spec, runtime) {
  const profiles = {
    Linux: { architecture: 'X64', image: 'ubuntu24' },
    Windows: { architecture: 'X64', image: 'win22' },
    macOS: { architecture: 'ARM64', image: 'macos15' },
  }
  const expected = profiles[spec.os]
  if (
    !expected ||
    runtime?.os !== spec.os ||
    runtime.architecture !== expected.architecture ||
    runtime.image !== expected.image ||
    typeof runtime.imageVersion !== 'string' ||
    !/^\d+(?:\.\d+){1,3}$/.test(runtime.imageVersion) ||
    !/^v24\.\d+\.\d+$/.test(runtime.node ?? '')
  )
    throw new Error('Merge runtime does not match its declared runner profile')
}

export async function mergeContext({
  env = process.env,
  client = mergeGitHubClient(env.GITHUB_REPOSITORY),
  source = env.GITHUB_SHA,
} = {}) {
  requireRevision(source)
  if (env.GITHUB_EVENT_NAME !== 'pull_request') throw new Error('Merge retry evidence is PR-only')
  const context = await githubContext({ env, sourceRevision: source })
  if (context.workflowPath !== WORKFLOW) throw new Error('Merge retries require the CI workflow')
  const expected = await acquisitionExpectation(source, env)
  const run = await client.api('repos/' + context.repository + '/actions/runs/' + context.runId)
  validateWorkflowRun(run, expected)
  if (run.id !== context.runId || run.run_attempt !== context.runAttempt)
    throw new Error('Merge workflow attempt changed')
  const jobs = await allRunJobs(client, context.repository, run)
  const artifacts = await paginated(
    client,
    'repos/' + context.repository + '/actions/runs/' + run.id + '/artifacts',
    'artifacts',
  )
  return { source, context, run, jobs, artifacts, expected }
}

export function inputArtifact(snapshot, kind) {
  const spec = INPUTS[kind]
  if (!spec) throw new Error('Unknown merge input')
  const job = latestJob(snapshot.jobs, snapshot.run, spec.producer)
  const name = spec.prefix + '-' + snapshot.source + '-r' + snapshot.run.id + '-a' + job.run_attempt
  const matches = snapshot.artifacts.filter((artifact) => artifact.name === name)
  if (matches.length !== 1) throw new Error('Missing or ambiguous immutable merge input: ' + kind)
  const artifact = verifyArtifactMetadata(matches[0], {
    name,
    runId: snapshot.run.id,
    headSha: snapshot.run.head_sha,
  })
  return {
    kind,
    artifactId: artifact.id,
    artifactDigest: artifact.digest,
    name,
    producerJobId: job.id,
    producerAttempt: job.run_attempt,
  }
}

async function unchanged(snapshot, client) {
  const current = await client.api(
    'repos/' + snapshot.context.repository + '/actions/runs/' + snapshot.run.id,
  )
  validateWorkflowRun(current, snapshot.expected)
  if (current.run_attempt !== snapshot.run.run_attempt)
    throw new Error('Merge workflow changed during verification')
  const jobs = await allRunJobs(client, snapshot.context.repository, current)
  for (const job of snapshot.jobs) {
    const latest = latestJob(snapshot.jobs, snapshot.run, job.name, { completed: false })
    if (job.id !== latest.id) continue
    const now = latestJob(jobs, current, job.name, { completed: false })
    if (now.id !== job.id || (job.conclusion === 'success' && now.conclusion !== 'success'))
      throw new Error('Merge job changed during verification')
  }
}

export async function acquireMergeInput({
  kind,
  destination,
  inputsPath,
  producerTimeoutSeconds = 0,
  env = process.env,
  client = mergeGitHubClient(env.GITHUB_REPOSITORY),
  extract,
}) {
  if (!INPUTS[kind]) throw new Error('Unknown merge input')
  if (kind !== 'canonical' && producerTimeoutSeconds !== 0)
    throw new Error('Producer waiting is available for the canonical merge input')
  let snapshot = await mergeContext({ env, client })
  const canonical =
    kind === 'canonical'
      ? await acquireCandidate({
          destination,
          sourceRevision: snapshot.source,
          producerRunId: snapshot.run.id,
          expected: snapshot.expected,
          client,
          timeoutSeconds: producerTimeoutSeconds ? 300 : 0,
          producerTimeoutSeconds,
          extract,
        })
      : null
  if (canonical) snapshot = await mergeContext({ env, client })
  const binding = inputArtifact(snapshot, kind)
  if (canonical) {
    if (
      canonical.artifactId !== binding.artifactId ||
      canonical.artifactDigest !== binding.artifactDigest ||
      canonical.runAttempt !== binding.producerAttempt
    )
      throw new Error('Canonical merge input changed after acquisition')
  } else {
    const artifact = snapshot.artifacts.find((item) => item.id === binding.artifactId)
    await downloadArtifactDirectory(client, artifact, destination, { extract })
  }
  let inputs = []
  try {
    inputs = await readMetadata(inputsPath)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (!Array.isArray(inputs) || inputs.some((input) => input.kind === kind))
    throw new Error('Repeated or malformed merge input binding')
  await unchanged(snapshot, client)
  await writeFile(inputsPath, JSON.stringify([...inputs, binding], null, 2) + '\n')
  return binding
}

async function evidenceFiles(path) {
  const { lstat } = await import('node:fs/promises')
  const stat = await lstat(path)
  if (stat.isSymbolicLink()) throw new Error('Merge evidence cannot contain links')
  if (stat.isFile()) return [path]
  if (!stat.isDirectory()) throw new Error('Invalid merge evidence path')
  const files = []
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json'))
      throw new Error('Unexpected merge evidence entry')
    files.push(join(path, entry.name))
  }
  if (!files.length) throw new Error('Empty merge evidence')
  return files.sort()
}

export async function recordMergeEvidence({
  name,
  path,
  inputsPath,
  env = process.env,
  client = mergeGitHubClient(env.GITHUB_REPOSITORY),
}) {
  const spec = mergeJobSpec(name)
  const snapshot = await mergeContext({ env, client })
  const job = latestJob(snapshot.jobs, snapshot.run, name, { completed: false })
  if (job.run_attempt !== snapshot.context.runAttempt || job.status !== 'in_progress')
    throw new Error('Receipt must be written by its current live job')
  const inputs = inputsPath ? await readMetadata(inputsPath) : []
  const expectedInputs = spec.inputs.map((kind) => inputArtifact(snapshot, kind))
  if (!same(inputs, expectedInputs))
    throw new Error('Merge job consumed different immutable inputs')
  const workflowDigest = workflowSourceDigest(snapshot.source)
  const runtime = {
    os: env.RUNNER_OS,
    architecture: env.RUNNER_ARCH,
    image: env.ImageOS,
    imageVersion: env.ImageVersion,
    node: process.version,
  }
  validateMergeRuntime(spec, runtime)
  for (const file of await evidenceFiles(path)) {
    const report = await readMetadata(file)
    if (
      report.schemaVersion !== 1 ||
      report.source !== snapshot.source ||
      !Array.isArray(report.results)
    )
      throw new Error('Invalid merge execution report')
    if (report.results.some((row) => !matchesTarget(spec, row)))
      throw new Error('Merge execution target/profile mismatch')
    await writeFile(
      file,
      JSON.stringify(
        {
          ...report,
          mergeRetry: {
            schemaVersion: 1,
            source: snapshot.source,
            repository: snapshot.context.repository,
            workflowDigest,
            runId: snapshot.run.id,
            jobId: job.id,
            name,
            attempt: job.run_attempt,
            runtime,
            inputs,
          },
        },
        null,
        2,
      ) + '\n',
    )
  }
}

export function verifyMergeReport(report, { snapshot, spec, job, workflowDigest }) {
  const receipt = report.mergeRetry
  const identity = {
    schemaVersion: report.schemaVersion === 1,
    source: report.source === snapshot.source,
    results: Array.isArray(report.results),
    receiptSchemaVersion: receipt?.schemaVersion === 1,
    receiptSource: receipt?.source === snapshot.source,
    repository: receipt?.repository === snapshot.context.repository,
    workflowDigest: receipt?.workflowDigest === workflowDigest,
    runId: receipt?.runId === snapshot.run.id,
    jobId: receipt?.jobId === job.id,
    name: receipt?.name === spec.name,
    attempt: receipt?.attempt === job.run_attempt,
  }
  const mismatches = Object.keys(identity).filter((field) => !identity[field])
  if (mismatches.length)
    throw new Error(
      'Merge report identity mismatch for ' + spec.name + ': ' + mismatches.join(', '),
    )
  validateMergeRuntime(spec, receipt.runtime)
  const inputs = spec.inputs.map((kind) => inputArtifact(snapshot, kind))
  if (!same(receipt.inputs, inputs))
    throw new Error('Merge report used a replaced or different input artifact')
  if (
    !report.results.length ||
    report.results.some((row) => row.status !== 'success' || !matchesTarget(spec, row))
  )
    throw new Error('Merge report target/profile mismatch')
}

export async function acquireMergeEvidence({
  directory,
  output,
  env = process.env,
  client = mergeGitHubClient(env.GITHUB_REPOSITORY),
  extract,
}) {
  const snapshot = await mergeContext({ env, client })
  const profiles = await ciPythonProfiles({ env })
  const nativeMac = !profiles.includes(MAC_PYTHON_PROFILE)
  if (nativeMac && snapshot.jobs.some(({ name }) => name === pythonInstalledJob(MAC_PYTHON_PROFILE)))
    throw new Error('The native Mac Python profile has a duplicate CI execution')
  const specs = MERGE_JOBS.filter((spec) => !nativeMac || spec.profile !== MAC_PYTHON_PROFILE)
  // Even jobs without a test report must have completed successfully.
  latestJob(snapshot.jobs, snapshot.run, 'candidate-build')
  inputArtifact(snapshot, 'canonical')
  inputArtifact(snapshot, 'python')
  inputArtifact(snapshot, 'python-reporting')
  const workflowDigest = workflowSourceDigest(snapshot.source)
  await mkdir(directory)
  const collectJob = async (spec) => {
    const job = latestJob(snapshot.jobs, snapshot.run, spec.name)
    const name = 'ci-evidence-' + spec.stem + '-' + snapshot.source + '-a' + job.run_attempt
    const matches = snapshot.artifacts.filter((artifact) => artifact.name === name)
    if (matches.length !== 1) throw new Error('Missing or ambiguous merge evidence: ' + spec.name)
    const artifact = verifyArtifactMetadata(matches[0], {
      name,
      runId: snapshot.run.id,
      headSha: snapshot.run.head_sha,
    })
    const target = join(directory, spec.stem)
    await downloadArtifactDirectory(client, artifact, target, { extract })
    const targets = []
    for (const file of await evidenceFiles(target)) {
      const report = await readMetadata(file)
      verifyMergeReport(report, { snapshot, spec, job, workflowDigest })
      targets.push(...report.results.map((row) => (spec.profiles ? row.profiles[0] : row.id)))
    }
    if (!same(targets.sort(), [...(spec.profiles ?? spec.targets)].sort()))
      throw new Error('Incomplete or repeated merge job target inventory')
    return {
      name: spec.name,
      jobId: job.id,
      attempt: job.run_attempt,
      artifactId: artifact.id,
      artifactDigest: artifact.digest,
    }
  }
  const retained = []
  for (let index = 0; index < specs.length; index += MERGE_DOWNLOAD_CONCURRENCY) {
    const batch = specs.slice(index, index + MERGE_DOWNLOAD_CONCURRENCY)
    const reports = await Promise.allSettled(batch.map(collectJob))
    for (const report of reports) {
      if (report.status === 'rejected') throw report.reason
      retained.push(report.value)
    }
  }
  await unchanged(snapshot, client)
  const jobResults = { 'candidate-build': { result: 'success' } }
  for (const spec of specs) {
    const id = spec.stem === 'source' ? 'source-tests' : spec.targets[0]
    jobResults[id] = { result: 'success' }
  }
  const receipt = {
    schemaVersion: 1,
    mergeOnly: true,
    source: snapshot.source,
    runId: snapshot.run.id,
    attempt: snapshot.run.run_attempt,
    workflowDigest,
    jobs: retained,
    jobResults,
  }
  await writeFile(output, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' })
  if (env.GITHUB_STEP_SUMMARY) {
    const earlier = retained.filter((job) => job.attempt < receipt.attempt).length
    const repository = snapshot.context.repository
    const summary = [
      '## Verified PR CI executions',
      '',
      `Tested merge source: \`${receipt.source}\`. Current workflow attempt: **${receipt.attempt}**.`,
      '',
      `Accepted ${retained.length} successful job executions: **${retained.length - earlier} current-attempt** and **${earlier} retained from earlier attempts**.`,
      '',
      '| Job | Execution attempt | Job ID | Evidence artifact ID |',
      '| --- | ---: | --- | --- |',
      ...retained.map(
        (job) =>
          `| ${job.name} | ${job.attempt} | [${job.jobId}](https://github.com/${repository}/actions/runs/${receipt.runId}/job/${job.jobId}) | [${job.artifactId}](https://github.com/${repository}/actions/runs/${receipt.runId}/artifacts/${job.artifactId}) |`,
      ),
      '',
      'All selected reports passed source, workflow, runtime, target inventory and immutable-input verification.',
      'The required aggregate separately validates the complete observed physical suite inventories.',
      'This merge-only receipt supplies PR CI evidence. Host and publication qualification require fresh execution.',
      '',
    ].join('\n')
    try {
      await appendFile(env.GITHUB_STEP_SUMMARY, summary)
    } catch {
      console.error(
        'PR CI execution summary unavailable; the verified merge receipt remains retained.',
      )
    }
  }
  return receipt
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { positional, options } = parseOptions(process.argv.slice(2))
    if (
      positional[0] === 'input' &&
      positional.length === 2 &&
      options.destination &&
      options.inputs
    ) {
      const wait = options['producer-timeout-seconds'] ?? '0'
      if (!/^\d+$/.test(wait)) throw new Error('--producer-timeout-seconds requires an integer')
      await acquireMergeInput({
        kind: positional[1],
        destination: resolve(options.destination),
        inputsPath: resolve(options.inputs),
        producerTimeoutSeconds: Number(wait),
      })
    } else if (
      positional[0] === 'record' &&
      positional.length === 1 &&
      options.job &&
      options.evidence
    )
      await recordMergeEvidence({
        name: options.job,
        path: resolve(options.evidence),
        inputsPath: options.inputs && resolve(options.inputs),
      })
    else if (
      positional[0] === 'collect' &&
      positional.length === 1 &&
      options.directory &&
      options.output
    )
      await acquireMergeEvidence({
        directory: resolve(options.directory),
        output: resolve(options.output),
      })
    else
      throw new Error(
        'Use input KIND --destination DIR --inputs FILE [--producer-timeout-seconds N], record --job NAME --evidence PATH [--inputs FILE], or collect --directory DIR --output FILE',
      )
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
