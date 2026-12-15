# Repository automation

## Purpose

Owns CI, host-conformance, package publication, and public-site workflows.

## Ownership

- FLOW specifications, SDKs, conformance, and independent authoring release from `jiggy/flow`.
- This repository freezes released FLOW inputs for Jig qualification. It never publishes FLOW packages.
- Pages builds and deploys Jig directly. No deployment dispatch repository is required.


- `workflows/` owns automation triggers, permissions, jobs, and retained
  artifacts.
- Checked-in justfiles and scripts own reusable build and test logic.
- `workflows/ci.yml` prepares the newest upstream FLOW authoring skill before
  freezing the Jig candidate. The npm qualification gate verifies its presence.
- `workflows/release-rehearsal.yml` tests source versioning, canonical builds, npm publication, retries and installation against a disposable Verdaccio registry.
  PR execution has repository read permission and no production credentials.
- `workflows/native-agent-preflight.yml` diagnoses an explicitly reviewed same-repository PR merge through protected native tests.
  Main-workflow tooling verifies the open PR, exact merge, canonical CI producer and current attempt before acquiring candidate archives.
  The protected job repeats selection after approval and verifies acquisition before exposing the API key.
  Require an independent maintainer approval for the current PR head and no outstanding change requests.

  Provisioning, dependencies, builds, probes and test harnesses execute only from `github.workflow_sha`.
  Never check out PR source in the protected job. Recheck approval immediately before the credential-bearing step.
  Candidate archives enter only through the existing bounded Agent credential channel.

  Both clients reuse the qualification test files. No diagnostic result creates a release qualification receipt.
  Branch updates, changed merge revisions and producer retries require a new selection.
- `npm-publish.yml` also accepts manual authentication diagnostics through its existing protected npm environment.
  Package-specific OIDC exchange retains only acceptance and HTTP status. It publishes nothing and establishes no provenance.

- `workflows/release-version.yml` maintains one generated release PR from
  pending Changesets. `scripts/release/` owns package coverage and version
  generation. `RELEASING.md` owns contributor and repository setup instructions.

## Local Contracts

- Pin third-party actions by full commit.
- Run `sh scripts/ci/install-just.sh` after Node setup for jobs that use Just.
  Protected jobs must use the trusted checkout. Version generation invokes the
  release CLI directly. The protected publisher consumes existing archives.
- Install CI's pinned npm in a fresh runner-temporary prefix and add its binaries
  to `GITHUB_PATH`. Verify the version before exposing that path.
  Do not replace the npm installation performing the install.
- Grant each job only the authority it needs. Build jobs must not inherit
  publication or Git-write authority.
- The separate Native Agent API Qualification workflow automatically selects
  eligible generated release sources after successful Linux Host Conformance on `main`.
  A read-only scope job validates the exact triggering source's complete release metadata before protected jobs start.
  Each native checkout directly enforces successful same-repository main pushes or explicit manual main dispatch.
  Scope runs its validator from the trusted workflow revision and reads the triggering commit only as inert Git data.
  Native tests check out the guarded source SHA directly. Both checkouts disable persisted credentials.

  Pending changesets, feature sources and stale plans omit live calls and create no qualification receipts.
  Explicit manual dispatch on `main` retains diagnostics for nonrelease main revisions using that revision's successful push-run host artifacts.
  Selection grants no publication readiness.
  Both native clients must qualify against the exact canonical candidate for every release.

  The workflow qualifies Codex and Claude Code from `@latest`. Without additional protected configuration,
  Codex uses OpenRouter's free Responses routing and Claude uses Mistral BYOK. OpenRouter limits
  free requests, and non-Anthropic Claude Code gateway compatibility is
  not guaranteed.

  An operator may explicitly opt into first-party API qualification with a
  protected provider key **and** model pair for Codex (OpenAI Responses) or
  Claude (Anthropic Messages). A partial pair refuses execution. These are
  potentially billed API calls and never inferred from an unrelated secret.
  A qualifying native client sees only its selected credential and fixed
  endpoint. No substitution changes the two-client requirement or
  counts unsupported provider responses as passing evidence.

  Codex failure diagnostics retain only the closed native category and an
  optional native-reported HTTP error status. Statuses are integers from 400
  through 599. These reports do not prove a provider cause or authorize retries.
  Native failures still block publication and require fresh complete qualification.

  Codex stops its test file after the first failure to avoid repeating the failed initial provider turn.
  Successful qualification requires both Codex cases and both clients.

  After a failed Codex test command, that same protected step performs one
  fixed-input probe of the existing free Responses route. The probe has a
  30-second deadline and a 64 KiB response bound. An outer command deadline
  reserves two further seconds for forced process exit. It retains only HTTP status,
  an allowlisted numeric provider error code and a closed terminal observation.
  It sends no retry and cannot change the original failure or qualify execution.
  Raw response bodies, headers, messages and identifiers remain private.

  Its 32-token cap and `store:false` request differ from native uncapped work.
  A completed probe establishes neither native compatibility nor native success.

  Keep the OpenRouter key only in the dedicated test step of the protected
  `native-agent-api` environment. Never expose it to PRs or artifact builds.
  Configure Mistral BYOK to never use shared capacity for that provider so
  exhausted BYOK quota fails instead of using billable OpenRouter capacity.
- Build, test, publish, and tag the exact triggering source and retained
  candidate bytes. Never rebuild a release during publication.
- Linux Host Conformance's optional `workflow_dispatch` input
  `include_startup_profile` runs a bounded startup diagnostic inside the
  installed-evidence host shard, against the exact frozen archives. It is
  explicitly non-gating for the `affected-linux` check. The host's final
  archive-identity and zero-residue assertions remain mandatory. Retain only its
  bounded mode-0600 profile artifacts for seven days. It performs no model calls
  and does not establish a performance claim. Its 60-minute shard allows the
  30-minute profile command budget to finish before mandatory cleanup.
- CI freezes one canonical eight-package npm bundle and checked Python
  distributions before installed qualification. Source, Linux, hosted Mac and
  native Agent consumers use the same npm bytes. Jobs executing source tests
  build their platform's source workspace separately. Protected publishers
  download the exact original CI artifact by immutable artifact ID. They never
  rebuild a release.

  The PR canonical producer uses `ubuntu-slim`. All other events use
  `ubuntu-24.04` with the same archive builder and tool versions.

  Source testing requests its runner after the Python build. Tool installation
  can overlap canonical npm production. A bounded step verifies the original
  candidate before running any source and package gates.
- Installed Python consumer checks use explicit GitHub runner labels from the
  source catalog. PRs and main pushes that require Mac qualification run
  Python 3.14 on the first macOS 15 worker. CI runs the standalone profile on
  other sources, including scheduled and manual runs.
- CI reports quick development/release checks and site builds independently of
  the longer source suite. Quick checks validate release coverage against the
  tested PR merge's verified first parent, previous main revision, or manual
  source parent. Scheduled quick checks validate the exact checked source's
  release state. The PR merge must match the workflow source and event head.
  Its first parent may advance beyond the event's recorded base only through
  verified ancestry. Missing or unrelated transition baselines fail.

  A generated release must reproduce the version plan from that exact base.
  Scheduled checks replay eligible versioned snapshots from the base recorded
  in their release plan. A branch name or bot identity grants no exemption.

  One npm job downloads the canonical bundle once and qualifies FLOW, HTTP
  Agent, ACP and Jig in separate consumers. Keep one report per profile in a
  single evidence artifact. The canonical build retains the archives.
  Pending changesets distinguish development bytes from versioned candidates.
  Check immutable registry bytes for each versioned candidate and repeat the
  full group preflight at publication.

  Preserve `test` as a fail-closed aggregate of every CI job and its observed
  full inventory. Each job must finish successfully with nonempty proof and
  complete profiles. Main and manual release runs require complete Linux and
  Apple Silicon coverage.

  The `test` evidence collector uses the lightweight `ubuntu-slim` runner.
  Each producing job still supplies evidence for its required runtime profile.

  PR CI permits failed-job retries within the original run. Resolve the latest
  execution of every job and retain only its immutable successful artifact.
  Verify the exact merge source, workflow digest, runtime profile and complete
  observed inventory. Require unchanged input artifact IDs and digests. Later
  failures or rebuilt inputs invalidate earlier success. Record accepted job IDs
  and attempts in a merge-only receipt.

  Every executed main or manual qualification remains fresh and complete for the current attempt.
  Retain required job results before rejecting failures or cancellations, even
  after evidence download fails. Optional current-attempt runner observations
  explain allocation failures without granting execution or cleanup evidence.
- npm publication covers HTTP Agent, ACP Agent and Jig, in that dependency
  order, after same-revision CI, host and native gates. FLOW releases from its
  own repository. First publication requires each package's npm setup.

  Installed qualification installs its required tooling without rebuilding
  source packages. Generated implementation comes from the frozen archives.
  Jig's CI receipt records standalone display and packed CLI smokes plus
  ordinary local and global npm checks, without provisioning a containment host.
  Actual native Runs, operational and hostile baselines execute once in Linux's
  installed-evidence shard and remain required for host publication.
- Protected publication loads only `scripts/release/` from `github.workflow_sha`, with persisted checkout credentials disabled.
  Candidate archives remain inert data from their authorized immutable artifact.
  The production command selects no rehearsal mode and fixes npm's public registry and provenance.
- Before any npm mutation, inspect every archive, exact registry version and
  channel tag in the selected release group. Existing versions require byte
  identity even if a newer tag exists. Absent older versions are superseded
  without publication, tags, or releases. Recheck registry state before each
  ordered mutation.
- Publish Agent/Jig npm candidates only after all required gates succeed for the
  exact source revision. These gates are CI, complete Linux Host Conformance,
  complete hosted Apple Silicon Mac conformance, and Native Agent API
  Qualification. The canonical candidate must also contain eligible generated
  release metadata bound to that source. Preflight every selected host archive
  before mutation.
- Release generation runs only for main pushes or manual dispatch on main.
  Serialize updates without cancelling an active run. Skip superseded source
  revisions and leave no-change runs without a new PR.
  The version action creates Git changes only. It never publishes packages.

  Install dependencies, plan versions, and execute Changesets only on the
  generation runner with repository read permission. Retain only prepared JSON
  data in an immutable artifact bound to the source, run, and attempt.

  Use a fresh writer runner without installed dependencies or transferred code.
  Download the exact artifact ID. Validate its source and permitted changes
  before restoring its inert workspace lock or minting an App token.
  The pinned version action applies validated data through the standard-library
  helper. It never invokes the local Changesets CLI.

  Retry writer failures by rerunning all jobs or manually dispatching on current
  main. Each attempt must generate its own prepared artifact.

  Report release setup in the writer's job summary using only credential-presence
  flags. Reject incomplete App configuration before token creation.
  Keep authentication guidance in the setup summary. Failure summaries preserve
  the failed outcome and direct maintainers to the exact error and recovery.
  Do not infer authentication problems from a generic step failure.
  Setup diagnostics request no administration authority.

  Scope an optional release App token to this repository with only contents
  and pull-request write permissions. Keep credentials absent from PR checks.
  Without the App, summarize the Actions PR setting and required maintainer
  handoff. Link the generated PR and name its workflow-approval button.
  Optional App-based auto-merge obeys existing checks and review rules.
  Never use the built-in token to merge a release and suppress main-push CI.
- CI runs its complete fixed source, site, Python and npm profiles. Source
  targets run serially in one workspace after shared builds and archive
  freezing, with separate complete reports for each stage. Bun runs the
  portable and protocol files with four isolated workers on the Ubuntu CI
  runner. A failed stage stops later work. Installed smoke checks use the
  canonical candidate profiles. The required FLOW profile owns the installed SDK smoke for those archives.
- Host workflows always report `affected-linux` and `affected-macos` for PRs. A
  small verified-Git scope check can omit native jobs for independent site,
  non-specification documentation or Python changes. The shared Reporting
  descriptor, source, build, workflow, specifications, mixed and uncertain
  changes run complete hosts.

  Linux main runs and all manual runs remain complete.
  Verified nonrelease Mac main sources omit native jobs.
  Eligible releases and uncertain source or release metadata require complete hosts.
  An omission records its source and reason and creates no qualification receipt.
  Final gates reconstruct scope and reject any missing, failed or cancelled
  required job.
  Use the [CI selection measurements](../.agents/coordination/inbox/ci-selection-measurements.md) before proposing a new exclusion.

  Keep these checks and `test` in merge policy. There are no test-name selection
  modes, temporary benchmark predicates or
  compact witnesses. Apple Silicon is the supported Mac architecture.

- Model and web/TUI display packages enter dependency ownership, source and host
  test inventories, and frozen standalone artifact gates. Their
  JavaScript/assets are bundled into Jig. Protected publisher package selection
  remains unchanged.
- Jig GitHub release notes link the matching tagged source archive and build
  instructions. Npm remains the runnable distribution.
- CI separately freezes the experimental Python reporting wheel/sdist and checks
  them against the same SDK wheel on the interpreter/OS matrix. These artifacts
  are qualification inputs, not added publication candidates. Host
  installed-update checks also receive the frozen reporting npm archive.
- After npm convergence and source tagging, create missing
  package-specific GitHub prereleases. Include exact registry version links,
  install commands, and docs. Preserve existing release notes on retries. Never
  present source archives as the installable package.
- Keep FLOW and Jig site publication independent.
- `workflows/ci-performance.yml` reports the previous complete UTC day at
  03:17 UTC on main. It collects run histories one UTC hour at a time, newest
  first. If the shared API read budget runs out, it reports only the complete
  trailing hours it collected.
  The report identifies the actual interval and discloses that it was shortened.

  It uses repository and Actions read permission without builds, native
  allocation or publication.
  The report tracks median and P90 time to green for full-qualification PRs.
  Retain its JSON metadata and Markdown observations for fourteen days.
  Collection preserves the qualification API reserve and requires complete
  coverage for the reported interval.
  Manual dispatch requires the entire selected window of one, three or seven
  complete days.
  Reports establish no qualification, flake rate or automatic scheduling changes.
- `workflows/sync-skill-references.yml` processes same-repository PR documents under `pull_request` with read permission and no secrets.
  It runs tooling from the PR base and treats PR files as inert input.
  New or changed generation tooling requires local synchronization until reviewed.
  Forks use ordinary read-only CI checks.

  `workflows/write-skill-references.yml` runs from the default branch after a successful producer completes.
  It verifies the producer's repository, workflow, event, PR, source, and attempt against current GitHub metadata.
  It downloads one immutable artifact and verifies its digest before validating the generated data.
  Closed, retargeted, stale, fork, and default-branch sources cannot receive writes.

  Missing PR associations and newer associated heads omit obsolete writer events without obtaining write authority.
  The writer reports that no changes were written. Required Quick checks still reject stale committed references.

  The writer never checks out PR code or installs dependencies.
  Its cancellation group includes the producer workflow and repository identities, so foreign producers cannot cancel eligible writes.

  It creates a repository-scoped App token with only contents write permission after validation.
  It commits only regular files under generated reference directories, using an exact expected-head lease.
  Reuse `RELEASE_APP_ID` and `RELEASE_APP_PRIVATE_KEY` from release automation.
  App commits trigger genuine PR checks. Never substitute manually dispatched qualification or a built-in-token push.

  Current references require no App configuration.
  Missing App configuration leaves stale branches unchanged and explains `just sync-skills`, commit, and push in the workflow summary.
  Rerun the generation workflow after configuration changes. Every producer attempt requires freshly generated data.
  Automatic writes begin after the trusted writer reaches the default branch.
- Ordinary CI checks committed reference freshness through `just check-skills` in the required Quick job.
  This check never writes generated content.
- `workflows/workbench-visual-review.yml` retains production browser PNGs, a source-bound manifest, and mounted acceptance/build/capture logs for web and application PR changes.
  It uses read-only authority and authenticated inert observations across desktop/narrow layouts and three appearances.
  Partial captures remain available after failure. These human review artifacts establish no native qualification or approved-design similarity.
- The CI site job checks documentation metadata, local links, source anchors,
  changed technical paragraphs, and the rendered Jig site before recording success.
  PR style checks use the base SHA. Push checks use the previous SHA.
  Manual and scheduled checks use the checked revision's parent. Missing baselines fail.

## Orchestration diagnostics

- Dispatch `ci-orchestration-probe.yml` on main to observe real queued-sibling cancellation.
  Its controller has Actions write access only to dispatch and cancel its diagnostic child.

  The child deliberately fails its Ubuntu monitor after thirty seconds.
  Reserve the `jig-ci-probe-never-allocate` self-hosted label without assigning it to a runner.
  Unexpected assignment fails the probe. The child runs no repository code and receives no credentials.

  The controller requires observed queueing and cancellation within sixty seconds of monitor completion.
  The observation allowance is three minutes. Cleanup requests cancellation of unfinished children.
  Failure summaries name the observation phase and link only verified diagnostic children.
  Cleanup reports request acknowledgement separately from settlement and refuses unverified child identities.
  A cleanup conflict succeeds only after a fresh observation confirms that the exact child completed.

  GitHub controls allocation and cancellation settlement. Probe results grant no host or release qualification.
  The child is expected to appear red. The controller owns the diagnostic verdict.

## Work Guidance

- Put substantial shell or TypeScript logic in `scripts/` and call it here.
- Follow the [repository CI waiting rule](../AGENTS.md) when checking remote results.
- Preserve zero-residue checks around provisioned Jig host tests. Mac snapshots
  retain explicit lowercase `jig-` paths and automatic `/Volumes/Jig-` volume
  names, plus native helpers including the trusted Codex preference observer.
  These are observations, not process, mount or filesystem cleanup authority.
- PR Linux preparation determines scope and validates the source command plan
  on `ubuntu-slim`. The native jobs request separately provisioned hosts before
  the canonical build finishes. Each PR worker acquires the exact CI bundle
  before provisioning and has a separate 35-minute acquisition allowance.
  Other events acquire and retain the original bundle in preparation.

  Every shard rechecks archive hashes and verifies zero residue. The
  `affected-linux` gate independently acquires the original CI bundle for
  PRs and verifies matching frozen bytes across every current-attempt shard.
  The gate revalidates scope and retains observed and qualification receipts.
  A skipped, cancelled or failed required shard prevents a pass.
- Linux's `examples` shard runs every original example through installation,
  public review and its authored default invocation. It uses unchanged candidate
  packages, a digest-pinned genuine Codex client and a local HTTPS model peer.
  Provision the peer CA through the disposable host's ordinary certificate trust
  before review. Keep TLS keys and consumer trees outside retained artifacts.

  The shard runs the genuine Codex rehearsal inside delegated cgroup authority for its source lifecycle checks.
  Its installed CLI retains ordinary acquisition through the sanitized public-command environment.
  It checks initial response, installed follow-up, interruption and settlement.
  Controlled 429 responses, malformed streams, connection loss and genuine process loss retain native cleanup assertions.
  These cases use no provider credentials.

  The shard's 90-minute ceiling covers all authored Run budgets plus bounded
  setup, review and settlement. Ordinary source coverage and limits remain
  unchanged. Whole files follow the measured scheduling policy. The aggregate
  and release readiness require this shard's complete
  current-attempt evidence. Each example must run completely.
- Linux package-lifecycle runs preparation, retained progress, Markdown and public
  workspace-dependency proof in whole physical suite files.
  The shared catalog assigns each file once across the three source shards. No
  test-name filter or skipped case supplies passing evidence. Installed-evidence
  runs complete packed CLI composition, operational and hostile baselines on a
  separate proof host, plus standalone display consumers against the frozen
  archives. Supply an absolute `FLOW_NODE` for the model/browser consumers'
  independent Node checks. Pass the runner's absolute Node and npm executables
  to the packed smoke test.

  Only that packed smoke command receives `JIG_PACKAGE_SMOKE_DIAGNOSTIC_DIRECTORY`.
  Select the canonical same-user, mode-0700 `linux-command-evidence` directory.
  Its existing seven-day artifact retains bounded mapped-files profiles and closed failure metadata.
  Raw command files remain beside the failed private consumer.
  Diagnostics cannot change outcomes, deadlines, inventories, archive identity, or residue requirements.

  The hostile memory probe receives `JIG_CI_LINUX_EVIDENCE_DIRECTORY` through its acquisition-host command.
  Its closed `installed-memory-diagnostic.json` stays inside the existing command evidence directory and seven-day upload.
  Rejections retain the validation stage. Outcome categories and counters require validated exhaustion, fencing, release, and terminal integrity.
  Raw terminal payloads, private fixtures, and admission databases stay outside hosted artifacts.
  These diagnostics grant no qualification and preserve every acceptance check.

  The acquisition host uses a fixed path that excludes runner tool-cache
  binaries. The trusted npm installation step uses the selected Node directory
  for its interpreter. Contained package execution keeps its ordinary policy.
- Native Agent API Qualification consumes the exact host archives from the
  successful `Linux host conformance` run, then tests one native client per
  disposable rootless host. It records resolved client versions and keeps API
  credentials out of setup, build, and archive steps. Its Codex case also
  exercises immediate follow-up interruption through an ordinary temporary
  consumer of the frozen Jig, ACP, Agent method and FLOW SDK archives.
  Pass all four archive paths through delegation and verify their installed
  versions. Historical registry pins cannot qualify current candidate changes.
- Linux's ordinary source and example shards and Mac source-test shards build the linked
  workspace packages used by their source tests. Generated `dist` output is
  runner-local and is not created by a filtered dependency install. Linux's
  installed-evidence shard retains tooling and filtered dependencies but builds
  no source packages: all six installed obligations consume the frozen archives.
  Host provision, archive rechecks, residue assertions and complete evidence
  remain mandatory. Frozen archives remain the inputs to installed gates.
- Failed operational-baseline command transcripts are retained for seven days.
  Upload only the explicit transcript files, not consumer trees, admission
  databases, credentials, or retained native state.
- Install the declared public FLOW SDK before host fixtures that exercise
  SDK-authored Flows. Source tests resolve its public distribution.
- Host conformance includes Agent method and contract-authoring source changes.
  Consume the built SDK, HTTP Agent, ACP Agent, reporting, display model/web/TUI
  and Jig archives from the canonical producer. Pass
  `AGENT_METHOD_PACKAGE_ARCHIVE` and `AGENT_ACP_PACKAGE_ARCHIVE` to lifecycle
  tests and the Jig/SDK archives to installed Markdown tests across the
  provisioned host boundary. Verify the same archive hashes afterward. Jig's
  packer supplies the complete private authoring closure. Agent source rebuilds
  use ordinary declared dependencies.

  Frozen archives are test inputs, never embedded dependencies.

- `workflows/macos-hosted-candidates.yml` qualifies Apple Silicon using a generated, bounded whole-file shard matrix.
  Releases, manual runs, and nightly diagnostics independently test both majors.
  Every required major retains complete host-dependent, portable, installed-consumer, and cleanup coverage.

  Intel execution support is retired.

  Scope freezes a source-bound plan before requesting Macs. Measured durations choose useful shards within the checked-in capacity limit.
  Each selected worker runs the complete native enforcement and Codex preference-boundary baseline, then its sequential assigned files. The installed owner also runs genuine offline-client checks.

  The PR planner targets 800 seconds of estimated test work per shard and can
  assign up to five useful workers. The first shard runs on macOS 15 and
  supplies the installed Python proof. The other shards run on macOS 26.
  Each shard requests one required runner directly from the frozen plan.
  Strict runs permit three concurrent workers.
  Worker count and runner labels remain separate from test membership.

  Every generated worker must pass. The independent required collector
  validates original execution steps, complete reports and cleanup.
  The required `affected-macos` job requests its runner after preparation,
  alongside the workers.

  Different observed patch builds may contribute coverage within one required major.
  This union establishes the ARM behavior contract, rather than independently certifying each observed build.

  A short `ubuntu-slim` job determines PR scope and freezes the plan. PR runner requests
  start when the plan is available, independently of the canonical CI build.
  The selected workers and the gate acquire and verify the original CI
  artifacts. The gate checks that every worker used the same canonical bytes
  and plan. Omitted scope skips artifact acquisition and worker requests.

  The selected macOS 15 worker acquires exact Python artifacts from the
  canonical CI run after its native tests.
  The Mac gate verifies both installed formats and every native shard. The CI
  aggregate verifies its scheduled Python profiles and Quick checks.
  Strict Mac runs plan on `ubuntu-24.04` and wait for Quick checks before
  acquiring inputs and requesting workers. Those workers download the
  prepared artifact by immutable ID.

  Source-only containment checks can run while the canonical bundle builds.
  Workers verify canonical provenance before the whole-file and installed
  checks, then compare archive hashes afterward.
  Complete reports, confirmed cleanup, and unchanged input identity remain mandatory.

  Every worker has a 25-minute execution ceiling. Optional startup profiling retains its separate manual allowance.
  Queue time remains visible separately.

  The PR collector allows 40 minutes for assignment, then gives each assigned
  worker its 25-minute execution allowance and two minutes for evidence
  settlement. The gate has a 70-minute job backstop.

  Standard hosted capacity is best effort and supplies no queue guarantee.

  The collector validates every shard for every required major. It records original execution IDs, attempts, timestamps, and immutable artifact identities.
  Within one original PR workflow run, failed-job retries may retain verified successful shard receipts for unchanged inputs and plan.
  The latest actual execution wins.

  A later failed, active, unknown, or incomplete execution cannot inherit earlier success.
  Retained receipts never resume a Jig Run or reuse an installation, owner, or mutable fixture.
  Main and release qualification remain fresh and complete for their current attempt.
  Expired or rebuilt inputs require fresh complete qualification.

  The gate reconciles scope and preparation, validates the collector's complete
  observed evidence, and publishes the qualification from the same runner.
  It can download completed shard reports while other PR workers run.
  Its observed execution check remains mandatory. Optional bounded GitHub
  diagnostics report assignment failures separately from executed work.
  Native test and cleanup failures remain distinct from allocation failures.
  No spare-worker pool, exact-build matching or external scheduler participates.

  CI creates fresh scheduled canonical inputs nightly. Scheduled Mac diagnostics select those exact-source scheduled inputs.
  Scheduled receipts cannot replace main-push release evidence. Manual startup profiling remains optional and non-gating.

- Successful main CI, hosted Mac and native Agent completions trigger a
  read-only readiness check. Linux already triggers native qualification.
  Ignore failed or skipped completions, PRs and foreign repositories before
  allocating a publisher runner. Duplicate and out-of-order events converge.

  Manual reconciliation accepts a full main-push source revision. Require
  current-attempt CI, all Linux shards, both Apple Silicon majors, macOS Python
  and both native clients. Verify the same canonical candidate throughout.
  Verify native lineage through the Linux receipt. The native workflow SHA
  identifies the workflow code and can differ from the tested revision.

  Readiness summaries show the source, verified candidate versions and links to
  current qualification attempts. Failed qualification or invalid evidence fails
  reconciliation. Expected asynchronous waiting publishes nothing and remains
  distinct from blocked qualification. Manual reconciliation fails until ready.
  Version generation links to the publisher even when no changesets remain.
  Completed publication summarizes each package's actual registry result.

  Native recovery summaries retain the job outcome and selected model without
  copying credentials, raw transcripts or private responses. A closed limit
  diagnostic does not establish its underlying cause. Preserve complete reruns,
  mandatory settlement, archive identity and cleanup checks.

  Missing, expired, stale, failed or cancelled evidence cannot authorize
  release. Full reruns regenerate every required current-attempt proof. Partial
  reruns cannot inherit old shards or rebuilt candidates. PR CI's merge-only
  retry receipt does not alter these host/publication rules.

  Publication revalidates readiness after approvals and queueing and before registry
  mutations. Waiting for host
  qualification holds no runner or registry mutation lock.

  Host snapshots contain five artifacts.
  They include the canonical candidates, Linux receipt, Apple Silicon receipt, and two native client receipts.
  All four workflow runs remain required.
  Test the collector's actual snapshot against the protected publisher's admission guard before registry access.

  The protected publisher searches native supersession from the live authorized
  native run's validated creation time inclusively. Newer IDs created in the
  same second remain visible. Keep current-attempt checks and bounded
  pagination: unrelated older history cannot block publication, and incomplete
  current history cannot authorize it. Readiness separately preserves
  same-source native reruns and manual runs created before protected approval or
  acquisition.

The workbench visual workflow builds the exact PR-base renderer in an isolated worktree and captures it with the same fixtures as the current renderer. The retained HTML pairs identify both source revisions.

## Verification

- Quick development checks mount production web assets in Chromium against an authenticated inert producer.
  Install Playwright's headless Chromium shell and its system dependencies for
  this job.
  They verify application material, host inspection, responsive navigation, focus and evidence delivery.
  These checks establish browser behavior, not native execution or visual parity with an approved mockup.
- After any automation change, validate the called script locally where
  possible. Inspect the complete workflow permission and artifact flow.
- `just test-tooling` runs the host coverage checks to catch omitted host-only
  cases and incomplete Mac shard assignment before host qualification.
- `node --test scripts/release/*.test.mjs` exercises the shared publisher through genuine npm commands and Verdaccio.
  Cover exact retries, partial publication, conflicting bytes, transport loss, delayed visibility and refused authentication.
  Pure metadata tests cover live qualification comparisons without claiming GitHub execution evidence.

## Child DOX Index

- None.

The shared portable-skill check in quick-checks uses a reviewed commit of `jiggy/skills`. Local reference generation and freshness checks remain authoritative here. The optional main-only `notify-skills.yml` calls the catalog notifier without checking out source or granting a repository token. A missing `SKILLS_DISPATCH_TOKEN` leaves hourly central reconciliation available.
