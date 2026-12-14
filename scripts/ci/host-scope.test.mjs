import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { checkHostJobs, hostScope, independentHostInput } from './host-scope.mjs'
import {
  ciPythonProfiles,
  MAC_PYTHON_PROFILE,
  pythonInstalledProfiles,
} from './python-ci-profiles.mjs'

function mergeFixture(t, paths, change = () => {}) {
  const root = mkdtempSync(join(tmpdir(), 'jig-host-scope-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const git = (...args) =>
    execFileSync('git', ['-C', root, '-c', 'commit.gpgsign=false', ...args], {
      encoding: 'utf8',
    }).trim()
  git('init', '--quiet')
  git('config', 'user.name', 'fixture')
  git('config', 'user.email', 'fixture@example.invalid')
  writeFileSync(join(root, 'seed'), 'base')
  git('add', '.')
  git('commit', '--quiet', '-m', 'base')
  const base = git('rev-parse', 'HEAD'),
    branch = git('branch', '--show-current')
  git('checkout', '--quiet', '-b', 'proposal')
  for (const path of paths) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), 'changed')
  }
  change(root)
  git('add', '.')
  git('commit', '--quiet', '-m', 'proposal')
  const head = git('rev-parse', 'HEAD')
  git('checkout', '--quiet', branch)
  git('merge', '--quiet', '--no-ff', 'proposal', '-m', 'tested merge')
  const source = git('rev-parse', 'HEAD')
  return {
    repository: root,
    env: { GITHUB_EVENT_NAME: 'pull_request', GITHUB_SHA: source },
    event: { pull_request: { base: { sha: base }, head: { sha: head } } },
  }
}

test('the required macOS Python profile moves only when the PR requires native qualification', async (t) => {
  const independent = mergeFixture(t, ['packages/jiggy-reporting/tests/new.py'])
  const full = mergeFixture(t, ['packages/jig/src/change.ts'])
  assert.deepEqual(await ciPythonProfiles(independent), pythonInstalledProfiles)
  assert.deepEqual(
    await ciPythonProfiles(full),
    pythonInstalledProfiles.filter((profile) => profile !== MAC_PYTHON_PROFILE),
  )
  for (const event of ['push', 'workflow_dispatch', 'schedule']) {
    assert.deepEqual(
      await ciPythonProfiles({ ...full, env: { ...full.env, GITHUB_EVENT_NAME: event } }),
      pythonInstalledProfiles,
    )
  }
})

test('verified independent PR inputs avoid native jobs while source, mixed and unknown changes stay full', async (t) => {
  for (const [required, changeClass, paths] of [
    [false, 'site', ['site/jig/public/new.svg']],
    [false, 'documentation', ['docs/jig/guide/new.md']],
    [false, 'python', ['packages/jiggy-reporting/tests/new.py']],
    [false, 'documentation', ['.agents/doctrine/jig.md']],
    [false, 'independent-mixed', ['site/content.css', 'docs/jig/guide/new.md']],
    [
      true,
      'display-packages',
      [
        'packages/display-web/src/change.ts',
        'packages/display-tui/test/change.test.ts',
        '.changeset/improve-display.md',
      ],
    ],
    [true, 'full', ['packages/jig/src/change.ts']],
    [true, 'full', ['scripts/ci/change.mjs']],
    [true, 'full', ['new-owner/data.json']],
    [true, 'full', ['site/jig/public/new.svg', 'packages/jig/src/change.ts']],
    [true, 'full', ['docs/jig/spec/new.md']],
    [true, 'full', ['packages/jiggy-flow/tests/new.py']],
    [true, 'full', ['packages/jiggy-reporting/src/jiggy/reporting/reporting.json']],
  ]) {
    const fixture = mergeFixture(t, paths)
    for (const scope of ['linux', 'macos']) {
      const report = await hostScope({ ...fixture, scope })
      assert.equal(report.source, fixture.env.GITHUB_SHA)
      assert.equal(report.base, fixture.event.pull_request.base.sha)
      assert.equal(report.head, fixture.event.pull_request.head.sha)
      assert.equal(report.changeClass, changeClass)
      assert.equal(report.changedFiles, paths.length)
      assert.equal(report.required, required)
    }
  }
})

test('a move from an unknown input and nonregular independent paths require complete hosts', async (t) => {
  const moved = mergeFixture(t, ['docs/guide.md'], (root) => {
    renameSync(join(root, 'seed'), join(root, 'docs/renamed.md'))
  })
  const movedReport = await hostScope(moved)
  assert.equal(movedReport.required, true)
  assert.equal(movedReport.changedFiles, 3)
  const linked = mergeFixture(t, ['docs/guide.md'], (root) => {
    symlinkSync('../seed', join(root, 'docs/linked.md'))
  })
  assert.equal((await hostScope(linked)).required, true)
})

test('unverified main, manual, unavailable and forged PR comparisons cannot omit host jobs', async (t) => {
  const f = mergeFixture(t, ['site/jig/public/new.svg'])
  for (const eventName of ['push', 'workflow_dispatch', 'merge_group'])
    assert.equal(
      (await hostScope({ ...f, env: { ...f.env, GITHUB_EVENT_NAME: eventName } })).required,
      true,
    )
  assert.equal((await hostScope({ ...f, event: {} })).required, true)
  assert.equal(
    (
      await hostScope({
        ...f,
        event: {
          pull_request: {
            base: { sha: f.event.pull_request.head.sha },
            head: f.event.pull_request.head,
          },
        },
      })
    ).required,
    true,
  )
  await assert.rejects(
    () => hostScope({ ...f, env: { ...f.env, GITHUB_SHA: 'a'.repeat(40) } }),
    /checkout changed/,
  )
})

test('always-present host gates require successful scope and exactly complete or omitted role sets', () => {
  for (const scope of ['linux', 'macos']) {
    const jobs = scope === 'linux' ? ['host-suite', 'qualification'] : ['qualification']
    for (const event of ['pull_request', 'push', 'workflow_dispatch']) {
      for (const required of [true, false]) {
        const report = { required }
        const statuses = {
          prepare: 'success',
          ...Object.fromEntries(jobs.map((job) => [job, required ? 'success' : 'skipped'])),
        }
        assert.equal(checkHostJobs(scope, report, statuses, event), report)
        for (const job of jobs) {
          for (const state of [
            'failure',
            'cancelled',
            statuses[job] === 'success' ? 'skipped' : 'success',
          ])
            assert.throws(() => checkHostJobs(scope, report, { ...statuses, [job]: state }, event))
          const missing = { ...statuses }
          delete missing[job]
          assert.throws(() => checkHostJobs(scope, report, missing, event))
        }
        for (const outcome of ['failure', 'cancelled', 'skipped']) {
          assert.throws(() =>
            checkHostJobs(scope, report, { ...statuses, prepare: outcome }, event),
          )
        }
      }
    }
  }
  assert.equal(independentHostInput('docs/flow/spec/run.md'), false)
})
