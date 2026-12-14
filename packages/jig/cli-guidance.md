# Jig command presentation and inspection

Apply these rules when the [package reading map](AGENTS.md) selects this domain.
The package entrypoint retains shared requirements and child ownership.

## Find a module or task

All selected domain requirements still apply.

| Work | Required details |
| --- | --- |
| Application client or machine request framing | [Installed-host client](#installed-host-client) |
| Discovery, completion, or caller creation | [CLI discovery](#src-cli-discovery) |
| Grammar, acquisition, or review readiness | [Command grammar and review](#command-grammar-and-review) |
| Inspect current or approved targets | [Current and approved inspection](#current-and-approved-inspection) |
| Select installation verification | [Installation verification](#installation-verification) |
| Change presentation, progress, or reporting | [Shared presentation](#shared-presentation) |
| Verify observable output | [Verification](#verification), [acceptance checks](#acceptance-checks) |

## Local Contracts

- Review checks static Jig requirements before host acquisition or source evaluation.
  Version mismatches identify the required and running versions with exact installation commands.
  Repository rebuild advice requires identifying the executable’s own Jig source installation.
  An application directory, repository name or ambient flag cannot select contributor recovery.
  Observational commands and admitted Run continuation retain their existing behavior.

### Installed-host client

- `src/client.ts` and pure `src/attempt-contract.ts` own the separate
  installed-host application client.
  Private `src/attempt-request-identity.ts` shares canonical request hashing with the store without importing host machinery.
  Importing the client starts no process and grants no authority.
  It uses the installed machine boundary, never embedded native internals or private-state reads.

  `Jig.run` selects one approved target and approval from an inventory.
  It uses the executable shipped with the client or an explicit absolute path.
  Reuse one-shot prepare, submit, join and result read.
  Keep the owner observation through retained-output loss.
  Recovery tickets belong in explicit recovery access, outside serialized
  results and errors. Durable callers persist the complete preparation before submit.

  `src/cli-attempt-io.ts` bounds machine requests without consuming the owning submit connection.

  The local `attempt export --run RUN_ID --out DIR` form uses the independent
  publisher and skips execution host acquisition. Print the local recovery
  command after a settled successful Run's delivery failure.
  Request completion differs from client closure. Duplicate observers never inherit cancellation ownership.
  Keep execution, retained-byte availability, export and retirement facts distinct in machine and human output.

  Serialize each request once and validate the exact transmitted JSON snapshot.
  The request byte limit includes its terminating LF.
  Bind prepared replies and acceptance receipts to that snapshot before exposing acceptance.
  Validate lifecycle consistency and retained-output digests, not only reply field shapes.
  Export replies retain the selected source and destination. Final artifact availability repeats its receipt exactly.

  Result replies include bounded checkpoint inventory and detail for the requested scope, defaulting to root.
  Checkpoint export alone accepts a scope selector and echoes it in the receipt.
  Correlate both replies with the exact transmitted selector, including caller mutation and serialization behavior.
  Root packet fallback never selects a child scope implicitly.
  Ordinary Runs reserve artifact storage only for declared writable ports, forwarded
  results, or reachable checkpoint grants. A packet of result data needs the ordinary
  result reservation.

  Observational machine commands may reacquire a read-only snapshot only after
  typed `ADMISSION_STATE_BUSY` and completed disposal. Use one existing command
  allowance and preserve caller cancellation, without renewing either deadline.
  Corruption, unrelated I/O and aggregate cleanup failures remain fatal.
  Never apply this waiting policy to prepare, submit, cancel, reconcile or export.

  Explicit `reconcile` uses the original authenticated ticket to acquire one
  trusted exclusive project session. It may recover older durable Runs but
  never prepares, submits, relaunches or retries their effects. An active
  owner remains exclusive. Missing confirmed cleanup is a refusal. Do not
  call reconciliation from observational lookup or cancellation implicitly.
  The shared response validator rejects accepted reconciliation replies without confirmed cleanup.

### src cli-discovery

- `src/cli-discovery.ts` owns invocation guidance and shell completion.
  Completion and the interactive target chooser read approval only, without
  environment probes or source evaluation. Approved project entrypoint selection
  precedes acquisition. Run still performs all ordinary authority checks.
  `jig new` writes ordinary Flow source without overwriting, evaluating,
  installing, or approving it. Optional `--use slot=source` snapshots selected
  offline contract closures and writes portable slot references.

  It does not infer providers, grants, library dependencies or workflow logic.
  Stage complete source outside ordinary Flow discovery before non-replacing
  publication.

- `jig add-use` declares one collaborator slot in an exact code Flow sidecar.
  A bare slot name declares an uncontracted slot. An explicit source requires a named agreement.
  `--optional` requires a source. The command refuses a bare slot with this flag before editing files.

  It takes no evaluator or execution host. Its success output sends the author
  to the caller, the target configuration, and ordinary check and review.

- `src/cli-call-types.ts` owns declarations emitted by `jig types`.
  Reuse exact member capture, the inspected invocation and `uses` contracts, and the validated package settings schema.
  Infer the selected slot for payload diagnostics and preserve the slot and input pairing in union requests.
  Keep the SDK's root `RunResult` and child `CallResult` artifact fields distinct.
  Emit only public SDK types, and keep review and the runtime responsible for validation.
  Flow-local declarations take no evaluator and use the caller's contracts.

  Project Binding declarations reuse the contained evaluator, working-tree linker, and the same captured schemas.
  They project canonical package selections and declared slots without copying active targets or Binding settings values.

- `src/cli-call-evidence.ts` captures call observations for `--record-calls` and Explorer comparison.
  Reuse live attribution and retain only closed route and result fields.
  Finalize the recorder once. Packet publication needs evidence before writing.
  For a packetless result, check cleanup and interruption before assessing coverage.

  Explorer uses the same evidence. Only `--record-calls` exposes it in terminal results or packets.
  If the combined terminal frame exceeds JSON limits, report the omission through `JIG_REPORT_LIMIT` on stderr.
  Preserve the valid ordinary result and its exit status, including when no omission field fits.

  With packet delivery, emit only the acknowledged evidence.
  A host protocol marker excludes artifact release without filtering authored slot names.
  `inspect --result --calls` checks the saved record without loading the project.

- `src/cli-saved-call-comparison.ts` shares the Explorer observation grouping
  and stays within both captured packets. Compare the recorded JSON input digest
  and normalized submitted attachment manifest. Display only their relation and
  leave it unknown when either record is absent or malformed.
  Keep unmatched observations explicit, the plain excerpt bounded, and live
  session identities out of the saved record.

  Browser comparison reuses the recorded inspector lifetime and shared grouping.
  Bound complete displayed rows after comparison and reserve room for nonmatching paths first.
  Preserve capture coverage and disclose omitted paths separately. The two captures
  supply no browser file references or raw report.

### Command grammar and review

- Child composition refusals identify the caller slot and preserve a closed diagnostic.
  Checkpoint guidance distinguishes settled-child Flow retrieval from application recovery through the original retained ticket.

- Command help and syntax errors do not acquire execution authority. Review
  leads with complete changed policy. `--details` includes unchanged policy. Run
  stdout is readable on terminals. Redirection or `--json` selects exact
  JSON/NDJSON. Elapsed status uses terminal stderr only.

  An unreviewed ordinary Run reports `ADMISSION_MISSING`, not a changed approval.
  A supplied approval pin keeps its separate stale-selection checks.
  Never imply earlier consent when no revision was approved.

  Ordinary interactive Run checks its retained source and execution inputs.
  First use or a mismatch invokes the same planner as standalone review.
  Present the retained source diff, affected targets and changed grants on stderr.
  Details expand the same proposal. Consent for fresh resolution and changed
  grants stays separate from approval. An interrupted or declined review cannot launch.

  Show the fresh resolution scope once, through the interactive prompt or the
  standalone warning. Keep escaped package progress, including the project
  dependency manifest, in plain and animated review output.

  Pin the resulting admission through ordinary invocation selection and submission.
  Redirected, JSON and inherited-pin paths retain their existing approval rules.

  Cancellation requested and cleanup confirmed are separate facts. Acquisition
  reports Jig runtime verification, operator resource configuration, and
  project-state recovery separately. Capturing configuration does not verify a
  native client. Only targets selecting an ACP grant trigger that verification.

  CLI and SDK planning both retain one generation with per-target qualification.
  Expected setup refusals affect the selected slots and their exact dependents.
  Report all observed failures, with bounded setup detail and visible omissions.
  Show target and default availability before ordinary approval.
  Keep arbitrary integrity, I/O, cancellation and cleanup faults fatal.

  Inspection discloses retained availability separately from environment freshness.
  Chooser selects ready routes only.

  Show an explicit reasoning effort during review. The client confirms it
  during execution before prompt forwarding. Label a client chosen through
  `JIG_AGENT_PREFERENCE`, and explain how to clear it.
  Consult the preference only for selected unpinned ACP slots without `--agent`.
  Diagnose invalid values at the affected slot and offer a supported value, clearing, or a one-review choice.
  Never infer a future preference from the lock.

  Show a short cause, captured location and copyable recovery commands.
  Keep source provenance, full installation rules and manual policy edits under
  `--details`. Build alternative commands from parsed review arguments and preserve
  project quoting and explicit permissions.

  Style the setup heading red and the missing prerequisite amber. Use ordinary
  command syntax colours and secondary location and code text.
  Colour-free output retains every fact and command.

  Installing a client requires renewed review before an unavailable retained
  route can run. Review also separates source capture, per-package dependency
  capture, preparation/reuse and review retention, with stage-local timing.
  Prepared workspace artifact reuse stays within the approving Jig project.
  Configuration-evaluator memory, process and wall-clock refusals retain their
  distinct verified codes, including a host-observed deadline during envelope
  preparation. Generic limits do not imply host pressure. Arbitrary launch codes
  cannot establish a deadline.

  Repeatable review `--source-root DIRECTORY` selects additional mounted Bun workspace dependency roots for this invocation.
  Resolve operands from the invocation directory, independently of the selected project directory.
  Reject malformed or excessive operands before host acquisition. Preserve safely quoted operands in review retry commands.
  Pass selections only to workspace capture, including npm Flow dependency capture.

  Never persist host paths, accept source-authored root grants, or extend Run filesystem access.
  The project root already has source authority. Project Flow directories retain their existing capture boundary.

  Mount, missing-source, link and access diagnostics retain closed causes and bounded project-relative locations.
  Ancestor workspace paths are display locations. They never grant filesystem access.
  Recommend explicit dependency-root selection only for mount refusals. Other causes keep their own correction.

  Each additional root must contain an actual declared workspace member. Mounted files and mounts inside package source remain unsupported.

### Project exploration

- Keep global Run state separate from retained request acknowledgments.
  A request lookup never dispatches work. Missing request history remains unknown.
  An unconfirmed Close keeps new browser launches fenced until the session is closed.
  Retain command uncertainty independently of later refused requests. It must remain
  visible globally, block new launches, and prevent a successful Close result.

- `src/cli-explore.ts` owns `jig explore [target]`, the finite explorer command
  and its bounded launch-intent session. `cli-project-projection.ts` reads the
  exact approved catalogue, selected input contract and configured composition.
  Browsing acquires no coordinator, evaluates no source and writes no project
  state. A reviewed entrypoint selects its target only. Browser JSON replaces
  input defaults and never interprets authored file paths.

- `src/cli-explorer-web.ts` owns the authenticated local project-control
  transport. Its capability is separate from every Run inspector capability.
  The browser submits only request identity, opaque approval revision, opaque
  target identity and bounded JSON input. The host resolves and rechecks the
  exact approved selector. Missing local input files and required channels are
  explicit launch blockers. Browser text never supplies argv, local paths,
  grants, review consent or process identities.

- `src/cli-explore-launch.ts` launches a fresh ordinary installed `jig run`
  command for each accepted intent, with a private captured input file and the
  existing approval pin. It preserves native admission, schema validation,
  deadlines, file delivery and independent recovery. No delivery owner is
  reused after retirement. The ordinary Run receives no explorer control
  capability. Its private handoff reports only its viewer URL and confirmed
  settlement. Never parse human stderr to establish either fact.

  Explorer settlement carries the whole retained tree from the ordinary call recorder when it fits the existing 5 KiB call allowance.
  Its parent references remain exact. When it does not fit, omit the tree and
  disclose the lost observations and placeable paths.
  Explorer launch does not request a saved call packet.

  The child starts in a separate process group and session, with inherited
  terminal output and a referenced process handle. The explorer receives
  terminal signals and interrupts the exact owned active command. It joins
  the child before exiting. Detachment does not authorize background work.

- Keep one child command at a time. A later explicit Run first closes and
  joins the previous settled inspector. Request identities remain bound to
  their exact canonical bytes for the session. Repeated submissions cannot
  create another Run, including after settlement.

  Retain at most 128 request
  identities without evicting them. Unknown command settlement stops new
  launches. Browser disconnection never starts or retries work.

- Close explorer and terminal interruption stop the owned active command
  through its ordinary interruption path and join bounded cleanup. The Run
  viewer's existing Close inspection remains presentation-only. Closing an
  already settled viewer does not cancel work. An inherited presentation
  deadline remains authoritative. The explorer supplies no idle timeout.
  Capabilities bypass model journals, diagnostics and persisted input.

### Retained application views

- `src/cli-explore-files.ts` owns flat browser file selection, input identity and private write-once staging for the ordinary attachment capture.
  Only the current approval's unbound read attachments accept supplied files.
- `src/cli-display-archive.ts` owns explicit final-bundle selection and the `views` commands.
  The command adapts the protected archive into bounded presentation without acquiring execution authority.
  Read [retained application views](../../docs/jig/spec/display-archive.md) before changing this boundary.

  Only a verified final-delivery receipt can publish a selected final edition.
  A checkpoint, familiar filename or last live snapshot cannot substitute for final material.
  Preserve the original publication promise, inherited deadline and receipt recovery identity through cleanup.
  Treat stored views as application projections with unknown currency, never as the application's database.

  Context includes removed target heads, and receipt lookup requires its original generation.
  Apply exact scope and payload limits before loading views or evidence.
  Reject a changing archive capture instead of combining inconsistent snapshots.
  Browser inspection owns no publish, remove, reset or execution action.
  External interruption must retain the command's interrupted exit status.

### Current and approved inspection

- `jig check` uses the whole working-tree topology capture and linker.
  `src/cli-check.ts` compares its shared topology fields with the inert approved reader's projection when `--diff` is selected.
  Keep JSON to changed selector, slot, settings, and entrypoint records. Keep resource kinds distinct from grant identity.
  Plain output shows bounded context for Binding splits through the shared check and review projection.
  Check and diff acquire no execution session and use read-only installation verification.

Coding agents need connected behavioral context when changing workflow routes.
Evaluate relationship features through these tasks:

- Redirect a conditional handoff while preserving other routes.
- Require validation before every relevant effect, including alternate entrypoints.
- Change one configured use without altering other users of shared implementation.

Execute acceptance checks through ordinary public interfaces. Record covered routes, remaining unknowns, and map construction and maintenance costs.
Source retrieval, reference integrity, and graph rendering checks establish only their respective properties.


- `src/cli-flow-context.ts` renders current or approved configured topology as literal Markdown.
  It preserves exact Binding identities, caller slots, selected resources, and configured settings.
  Mermaid uses readable identities that remain stable across inventory order and focused views.
  Name collisions receive exact distinguishing suffixes without changing selector labels.

  `--all` selects every configured target and connection without an entrypoint focus.
  It requires `--flow` and excludes an explicit target. Current and approved bases keep their existing semantics.
  Markdown bounds never truncate the complete JSON inventory.

  `--package` scopes the existing configuration records to uses of one Flow package and their direct callers.
  Every configured use remains distinct. The short Markdown report shows differing settings and exact caller slots.

  An explicit focus retains upstream caller paths and their direct slot targets.
  Other uses of the focus package and their downstream closures remain visible.
  Markdown leads with the selected target's handoffs, exact caller slots, and shared uses.
  Application views lead with the declared entrypoint's handoffs.

  Caller peers are not recursively expanded. Boundary notices count omitted incoming and outgoing connections.
  The focus is distinct from the declared entrypoint. Shared package identity does not imply a call or equivalent behavior.

  Binding package identity remains visible with empty settings. Rendered directional controls are visible code points.
  Relative Flow selectors are canonical before current or approved lookup.
  Working-tree records remain unreviewed even for an empty target inventory.

  Working-tree capture uses the shared contained evaluator and linker without admission or project-state writes.
  `--approved` selects retained authorized configuration without evaluating visible source.
  Installed npm dependencies remain required and their manifest/lock agreement stays unchecked.
  Graph and inline-value bounds disclose unavailable or omitted presentation.
  Topology supplies configured routes. Source behavior has a separate view.

  In Markdown topology, link each visible Binding once beside its selector in the prose or implementation list.
  Use the exact declaration path from the working capture.

  Contained evaluator failures use closed cause-specific guidance and disclose the retained topology option.

- `src/cli-flow-behavior.ts` renders conditional source routes as literal Markdown.
  Human working-tree `--flow` inspection opens the behavior view for a declared entrypoint or explicit scope.
  Lead with captured peers of the focused target and their differing selections, including peers outside its analyzed routes.

  With no entrypoint or explicit scope, `src/cli-flow-context.ts` renders a compact navigation index from the captured topology.
  `src/cli-flow-orientation.ts` groups the index by implementation and puts configured callers first.
  Put shared caller slots and the independent Run on the exact selected target's row beside its outgoing slots.
  Link the captured Binding declarations.
  The installed inspection selects the index before loading the source analyzer.

  `--find TEXT` searches the same captured routes by slot, destination selector, package path, or Flow description.
  Ignore differences among whitespace, hyphens, and underscores when searching configured names and paths.
  Keep literal matches first within each section and reserve result capacity for them.
  On a miss, suggest retrying with one word from the request.

  Show matched handoffs, shared destination uses, and the caller's source links.
  Present quoted slot matches as text locations and keep behavior in focused inspection.
  This lookup opens no behavior analyzer and does not change the topology records.
  With `--approved`, search the read-only approved topology and retained package descriptions.
  Label the retained basis, omit working-source links, and keep focused commands on that basis.

  The comparison renders changed source evidence from `--snapshot` and a fresh capture.
  It leads with source-linked changes on paths with uniquely corresponding captured checks.
  Unmatched-path summaries can retain call order from current source paths.

  `--all` expands both sides with their ordered facts and source references.
  `src/internal/flow-inspection-scope.ts` provides target selection for both views.

  The application view links the complete configured inventory to one chart per Flow.
  Its opening handoffs and the focused target's callers use the same configured orientation as topology.
  Focused Binding inspection groups the captured declaration and independent Run with the callers.
  It compares the selected settings and slots with other uses.

  Link peer Binding declarations. For shared local Flows, identify the settings schema or its absence and show how settings reach the Flow separately from input.
  When settings need a new schema, name its exact package path. Show the same information once for each shared package in incoming caller decisions.
  Link incoming slots to captured caller Binding declarations.
  Explain how to select distinct configuration when several slots use the same focused Binding.

  Link local Flow entry files from the same capture as the configured targets.
  Show the entry source with focused targets, their displayed incoming callers and alternative slot targets, and once per Flow in an application map.
  Place the exact Run selector beside the focused and incoming caller entry files.
  Identify Binding-only packages using the whole capture. Include a direct selector even when it falls outside the focused scope.

  Pair supported direct setting checks with the selected value and declaration.
  Compare the same authored check across uses when captured setting values differ.
  Distinguish a setting edit in the selected Binding from editing the shared check.
  Show each use's own first handoff or exit. Leave unrepresented continuations unresolved.

  Present a peer's value as an alternative at the check only when the other settings and slot targets match.
  Require resolved opposite branches with represented continuations in both uses.

  Each configured use retains its own analyzed routes, coverage, and caller continuations.
  Flow and target links use selectors. Call links use captured source identity.
  Link each retained child path to the continuation of its own caller.

  Working-tree package inspection adds source locations to the same configured caller slots.
  A bare positional package path with `--flow` selects the same scope as `--package`.
  In current inspection, use the exact captured Binding declaration path to open its target.
  Match Flow files against the current or retained package inventory within one inspection.
  A Flow file opens its sole configured target or falls back to package scope.
  Selector misses point to complete topology on the selected basis.

  Package Markdown gives each configured use a focused command using the same approval basis.
  A captured package that lacks a direct target points the reader to package inspection.

  Focused and package reports can show authored call references beyond the analyzed routes.
  Put the focused report's authored handoffs and the earlier exits that bypass them before route details.
  Link authored result checks to the handoff and their local result definitions.

  Focused source and configured-use expansions lead with caller decisions from the selected implementation.
  Place focused caller decisions beside the configured caller and slot summary.
  Group authored sites by configured caller slot.
  Put the slot declaration and Binding wiring beside calls that share a selection.
  In focused views, identify each destination's implementation, available declaration, and bounded configured child slots once in that caller's decision section.
  In application maps, link each represented destination to its own configured-use section and available declaration.

  On a focused callee, show decisions for slots that select that exact target beside the caller's configured incoming slots.
  Give the count and up to three source links for sites beyond the detailed view.
  Show differing literals, the branches selecting a literal field value, and possible later overrides.
  Pair both displayed choices of an authored slot predicate at its source site.
  Keep polarity beside a single displayed alternative.

  Beside each incoming slot, show the other configured uses of its caller's code and their selection for the same slot.
  Group those uses by exact selected target and link the selected Binding declaration alongside the implementation source.
  Keep those uses separate from callers of the focused callee and disclose omissions.

  Show the local helper's request location beside the call that selects a configured slot.
  Show authored request metadata and the child input location under separate labels.
  Show the authored request and the argument positions proven to supply its fields.
  Keep the shared helper beside its first slot group and link to its request from each affected site.
  Continue collecting caller decisions from captured source beyond the route analysis limit.

  Keep conditional argument fields, lexical guards, and related configured uses with that decision.
  The opening view relates a captured import outside the Flow package to its matching slots.
  Keep computed slot expressions distinct from exact selected targets.
  Supported literal lookups can show their authored rows, source assignments, and preceding returns.

  Before the route chart, link incoming call results to the configured caller's checks and next step.
  List each next local Flow's captured direct entry once, alongside any selected Bindings of that Flow.
  Apply the same projection to outgoing calls with distinct displayed results.
  Label the returning Flow and the acting caller. Put child conditions in their own column.
  Call-case links lead to the full caller-local expansion.

  Show an earlier forwarded return beside a subsequent call when modeled paths establish both the call and its bypass.
  Pair paths through the same earlier call site in the focused Binding. Link the later site and any independent entry to its selected Flow.

  When a callee is focused, probe conditional continuations for its represented caller sites within the existing allowance.
  Preserve the distinction between a source return and a contract possibility in the incoming table.
  Show an earlier forwarded return beside the focused call it bypasses when captured paths establish both cases.
  Keep earlier outcome hypotheses conditional and tied to the configured caller.

  Put both result contracts beside the continuation and link their captured local files.
  For a displayed child outcome absent from the caller's declarations, name `outcomes` and the applicable `result` schema check.
  List the focused scope's direct Flow targets near its opening.
  Label exact standalone Binding selectors that also receive calls.

  Beside the direct Flow selector, show its captured required input fields and modeled return cases without unresolved checks or assumed calls.
  For each incoming path, show a known next child result alongside the caller's return when the same path reaches that return without another handoff.

  Follow retained nested call evaluations into intermediate returns and the outer caller's next action.
  Identify direct forwarding through result identity and preserve the intermediate outcome otherwise.
  Lead with shared caller decision sites and list the configured paths that reach each displayed case.
  State identical path evidence once above the rows that share it.
  Keep the configured call site and inherited assumptions on each hop.
  Disclose projection limits without joining unrelated case variants.

  Around a coverage gap, put a repeated handoff beside its loop header, control statements, and nearby exit.
  Pair each displayed condition or handler with its transfer.
  Put result checks through local definitions beside the repeated call they follow.
  Put a trailing exit check beside the alternative that completes the iteration.
  Link an identifiable bound declaration and keep iteration counts unresolved.

  Lead with route consequences and attach the conditions that select them.
  Show the source of the final progress request beside the reported count.
  Put direct invocation and represented callers beside the selected Flow's first write attempts.
  Keep write locations, earlier conditions, and later actions tied to the same path.
  Give each represented entry a row before adding distinct write cases for the same entry.
  List entries together when their write evidence agrees.

  Compare authored calls through the same slot together.
  Show common helper metadata and related Flow uses once within the configured caller's view.

  Identify a common validation site when direct and caller entries reach the same modeled write.
  Keep independently callable inputs distinct from the selected target of each slot.
  Show declared input paths beside write evidence without claiming an input case used every declared field.
  Keep the writer's result contract beside its represented exits.
  If analysis stops before any write, keep the declared writer boundary beside its authored write locations.

  Name the passing and rejecting branches of a direct validation guard.
  Show source locations and whether the displayed routes resolve each predicate.
  Include later conditions when earlier conditions leave outgoing edges indistinguishable.
  Give main routes their own analysis budget and disclose omissions and opaque regions.
  Join chart paths only when all their remaining projected steps and checks agree.


- `inspect` compares the last local approval with current local execution
  identities, including selected children. Report mismatches as review required
  and unverifiable comparisons as unchecked. It does not evaluate source,
  acquire execution authority, resolve dependencies, contact providers, recover
  or write state. Credential reads stay private. Matching identities do not
  establish source freshness, launch readiness or remote availability. Approved
  effective ACP policy and optional retained `agentOverride` identify
  review-argument origin without live-source inference or a later review
  default.

  Schema type diagnostics retain only closed expected/received JSON types, not
  rejected values. Human Run output leads with host facts before arbitrary
  results.

### Installation verification

- `run`, `review`, and `inspect` expose `--verification cached|strict|fast`.
  Precedence is argument, then `JIG_VERIFICATION`, then cached. Validate with
  each command grammar before acquisition, and preserve the choice on
  reexecution. This is captured operator policy, never project-controlled. Keep
  help, the configuration reference, security statement and execution policy
  aligned. Describe the weaker freshness guarantee of fast mode explicitly.

  Cache only installed support, never approval, retained package or invocation
  authority.

## Work Guidance

### Shared presentation

- Before any public CLI output change, read and apply
  [the CLI experience contract](../../docs/jig/spec/cli-experience.md).
  `src/cli-presentation.ts` and `src/cli-progress.ts` own shared human
  presentation. `src/cli-reporting.ts` owns scoped Flow activity state and
  untrusted attributed notices within that presenter. Stopping and terminal host
  states fence repaint callbacks. Accepted complete notices retain order. The
  automatic profile uses one separate command-only broker allocation, preserving
  ordinary application channel quotas.

  Launcher failures follow the same structure. Never introduce a separate raw
  diagnostic style or route machine output through styling. Shell completion
  must work with macOS's system Bash 3.2 without installing another shell.

  Authenticated Linux startup refusals are explained once by their outer owner.
  Sandbox guidance names absolute `JIG_BWRAP_PATH` selection when ordinary host
  locations do not contain Bubblewrap, without guessing which prerequisite failed.
  Collect replies with portable array/read operations. Major terminal sections
  need visible boundaries. Secondary metadata uses gray while consent, policy
  values, and recovery actions remain prominent.

  Suggested actions use standalone `$ jig ...` commands. Help and host command
  references omit Markdown backticks. Command names, flags, placeholders and
  argument literals use distinct syntax accents. Preserve quoting and never wrap
  commands. Application data bypasses recognition. Before any confirmation or
  answer prompt, pause progress and await its queued output, then check
  cancellation.

  The question and answer share one line without intervening stages or notices.
  Readiness status words carry green/amber emphasis without claiming execution.
  Noninteractive auto inline uses a compact
  root-summary/actual-branches/current-activity projection with attention first
  and visible overflow. Plain selects root landing or first retained root
  summary once and prints a changed summary at settlement, preserving
  ended/incomplete context rather than replaying every view. In auto/plain,
  activity phase changes append separate attributed indented lines. Only host
  waiting owns a transient line.

  Clear events silently retire their slots. Printed phases remain history, and
  application notices own job outcomes. Complete notices have one
  Flow-attributed first line and indented continuation lines. Escape every
  payload line without recognizing it as host prose. Effective TUI owns one
  alternate screen after trusted root execution admission, keeping initial
  input/review/runtime refusals in ordinary output, retaining typed
  host/Flow/diagnostic entries inside bounded Activity. Fixed shell, responsive
  meaningful context, dense aligned collection rows and expanded evidence serve
  progressive disclosure.

  Newest-first Activity with expandable setup, actual collapsible Execution and
  contextual keys also serve it. These features use no terminal author
  callbacks. Attention remains attributed and reachable from every view.
  Diagnostic reports have a separate literal panel. Unknown severity stays
  unknown. Freeze execution elapsed at settlement.

  Select the root landing or first root view only when the operator has not
  navigated. Never project settled host facts as current work. Authored detail
  prose wraps at complete grapheme/word boundaries. File preview wrapping keeps
  its existing literal path. Style each pane independently so list focus or
  headings cannot color unrelated detail text. Charge composed SGR to the same
  encoded frame ceiling.

  Restore the original screen and commit complete retained essential causes
  before final stdout. No ordinary notice or repeated view-summary spill while
  that workspace is open. Explicit notice severity is Flow-reported importance,
  never host outcome or guaranteed delivery. A heading must never have less
  emphasis than its subordinate details. Expanded unavailable-client labels use
  bold amber above normal-contrast setup instructions. The compact names-only
  unavailable summary remains secondary.

  Unchanged source, prepared-file and dependency-layout reassurance belongs only
  in `--details`. Keep the changed fact, environment uncertainty and approval
  consequence visible in compact reviews. Omit repeated ACP selections only
  after proving unchanged runtime identity under identical recipient routes.
  Unknown comparisons remain visible, and details always show selections. An
  explicit review client operand retains its authored/effective selection
  summary even for same-client or unchanged review. Dim executable paths and
  unchanged context.

  Omit review categories with no changes from the ordinary summary.
  Changed-record labels and their identifiers use bold amber: they identify work
  requiring attention, not secondary metadata. `src/cli-value-presentation.ts`
  uses the existing YAML serializer for human values in reviews, inspection, Run
  results, and structured channel messages. Do not rebuild a custom
  type-labelled tree. Preserve exact types, safe quoted keys, controls and
  block-string whitespace through syntax highlighting and `JIG_THEME` palettes.
  Never style or reserialize machine records.

  Review uses contextual field diffs. Identity-only target changes need a
  concrete explanation of the changed execution environment or prepared files,
  unchanged policy, and approval consequence. Do not show identical
  previous/proposed blocks or an unexplained "retained identity" label.
  `--details` adds unchanged context to the same sectioned diff, never a YAML
  dump of change bookkeeping or current/proposed snapshots. Ignore object
  insertion order when comparing review records. Preserve array order.
  `cli-run-presentation.ts`

  owns human Run results and channel streaming. Join text fragments exactly,
  label channel switches and endings, escape controls, and preserve separate
  execution, application, delivery, and cleanup outcomes. Count invocation paths
  whose diagnostics were already shown live. Do not replay them or create a
  result section for the count alone. Preserve path-specific unseen suffixes and
  truncation. Machine records retain the full bounded capture.

  A generic failure without diagnostics must state the missing evidence. Do not
  imply that the Flow never started or repeat an identical raw error block.
  Generic human failure summaries must retain specific terminal failure
  messages. Hiding the structured result's message must never discard its cause.
  Quote and escape reported text as data, and do not infer missing evidence from
  empty stderr when the terminal already carries a specific explanation. Schema
  authoring failures identify the required root dialect when known and route
  unsupported keywords, references and limits to FLOW Schema/0.

  Unsupported-keyword diagnostics name the keyword from the validated JSON pointer, with ordinary terminal escaping.
  Preserve the contract location and invalid-candidate classification across dependency-backed Bindings.

  Project session close failures retain separate operation and close classifications
  in one `JIG_CLEANUP_FAILED` diagnostic. Use approved categories or `UNCLASSIFIED`.
  Classify from trusted error types and allowlisted data properties, never exception text.
  Preserve cleanup uncertainty and withhold operation retry instructions until settlement.
  The [troubleshooting guide](../../docs/jig/reference/troubleshooting.md#unconfirmed-cleanup) owns
  recovery with an original ticket and escalation without one.
  A completed command operation does not establish a successful execution terminal.

  Never display rejected schema values or compiler exception text. Render
  host-only REVIEW_REQUIRED with `jig review` as the next action. Flow-supplied
  error details cannot establish that execution never started. Emphasize host
  failure/uncertainty in summary status lines and end failed Runs with the cause
  and next action after evidence. Omit packet provenance manifests from human
  results. Retain full machine and packet records.

  A confirmed written packet permits compact success output. Show small
  application answers. Alongside large nested evidence, retain at most eight
  complete top-level scalar fields within 2048 JSON characters. Do not assign
  meaning to field names. Identify that brief view and point to `result.json`
  for full output and checkpoint evidence, and show the nonzero delivered file
  count. Omit null checkpoints from human results.

  Uncertain delivery keeps evidence visible. INVALID_INPUT alone does not prove
  a root input-schema or channel fault. Direct operators to inspect approved
  input and channel declarations, check --input and connect required outputs
  with --receive.

  Closed type facts remain reported constraints, not proof of
  root-schema provenance. Never classify from message text or expose private
  diagnostic paths. Do not infer source freshness, no effects, or safe retries.
  Emit the dependency network notice
  once per review before preparation, retaining package progress.

## Verification

Run presentation retains one admitted observation accumulator and one bounded
stderr writer. `src/cli-display-projection.ts` adapts accepted host facts into
readonly snapshots from `@jigging/display-model`. `src/cli-recorded-role.ts`
assigns reserved recorded roles only at the host adapter. Publisher/call
correspondence, opaque display identities, transcript receipt accounting and
immutable captured evidence access stay private to Jig.

`src/cli-composition.ts` projects complete selected-root routes from the Run-pinned reacquired candidate.
Shared display limits produce explicit unavailability instead of partial routes.
Flow labels use bounded final path segments. Binding labels retain authored names.
Labels never join observations. Private target and slot identities become command-local HMAC display IDs.

Export no settings, policies, private paths or artifact references.
Recorded packets cannot acquire admitted composition from their claims.
The optional observation callback cannot change admission, execution, recovery or settlement.

Selected input captures retain identities and provenance separate from delivered outputs.
Full-byte suppliers require the exact capture generation and declared retained availability.
Unavailable previews do not imply missing retained download bytes.

Saved packet inventories advertise downloads only for manifest-verified retained bytes, including non-text files without previews.
Interactive capture lists keep their first 64 files. Saved collections disclose omitted rows and route readers to the complete verified manifest.
Closing the model fences pending preview and download completions.
Authored names never choose host status or roles.

`@jigging/display-web` owns browser rendering, client generations, navigation
and fixed self-contained assets. `src/cli-web.ts` retains loopback HTTP, bearer
capabilities, CSP, transport bounds and presentation lifetime. Read the current
`docs/jig/spec/web-display.md` before changing this boundary. Prepare without
advertising before admission, join trusted-dispatch activation and keep
capability publication outside journals/diagnostics. Machine precedence decides
before listener preparation. Import fixed asset bytes through the package's
declared asset export and bundle them into installed CLI identity.

Web must not initialize native TUI support or read checkout-relative assets.
Browser fetches keep memory-only authorization, exact authority/origin checks
and inert text. Failed projection retains its independent reserve. Stale bodies
disable references while current causes and Close remain available.

After a known terminal and confirmed project closure, every display mode retires
delivery authority under one finite completion end, preserving the presentation
minimum. Dashboards transfer receipt-selected complete bytes and previews first. Plain/JSON retires
directly. Close local captures before command success or indefinite inspection.
Unknown execution or failed project closure retains original source-exit
recovery. Local closure uses only the existing presentation end.

Preserve the first finalization promise, its deadline and failure, known
execution/delivery and the primary error. Installed lifecycle suites must exercise
actual delivery and interruption. Pure policy checks do not qualify authenticated
retirement or native cleanup. Initiate forced native connection cancellation before
discarding response queues and join it after disposing subscriptions and
buffers. Blocked-stream expiry retains admission until abort/cancel
acknowledgement. Closing inspection releases preview waiters.

Full-file downloads resolve exact captured identities and generations through authenticated transport.

Forwarded outputs retain verified publisher, attachment and relative-path bindings separately from their packet paths.
Document cover and download roles participate in the same scoped reference discovery.
They remain independent of clipped previews and mutable destinations.
Input media comes only from exact original captured members.
Its detached map releases original input capabilities before source capture closes.
Late bytes cannot restore a closed capture.

`@jigging/display-tui` owns private viewer state, key/escape decoding,
responsive panes, inline rendering and bounded terminal frames. Jig imports its
public `prepareTui`/`createTui`/`createInlineDisplay` surface.
`src/cli-tui-input.ts` and `src/cli-progress.ts` retain real input, signals,
screen restoration, the single output writer, command constraints and
phase-aware interruption decisions. Core and Tree-sitter remain required exact
external runtime dependencies. Only eligible TUI preparation loads native
support before execution. Automatic selection falls back on unavailable support.

Explicit TUI maps it to `JIG_TUI_UNAVAILABLE`. Frames and escaped attention
representations remain charged to existing byte ceilings. Package DTOs never
carry the admitted host model or execution powers.

`--display` is operator-only. Auto selects TUI only with suitable terminal
input, stdout and stderr. Ordinary fallback borrows no input. Effective TUI owns
and restores raw/flowing stdin. Inspection has no local idle or absolute expiry.
q, keyboard Ctrl-D and settled keyboard Ctrl-C request exit confirmation with
Stay selected.

Contextual Escape returns within the TUI and stays at the top level.
Input/output loss and external interruption still close and restore it. Explicit
inherited presentation constraints remain a minimum across enclosing owners,
with a 45-second closing reserve for finite command timers. Only eligible
effective `tui` or `web` omits the default file/delegation command envelope.
Machine modes and setup/cleanup owners retain their bounds. Run timeouts and
explicit enforcement timers stay unchanged.

Trusted root admission starts screen entry and the CLI joins it before
settlement. Early host stages, call observations and diagnostics remain visible.
Post-settlement inspection owns no execution/channel lifetime.

Select immutable delivery capture before publication. Preview suppliers
receive only artifact identity and capture generation, never mutable
destinations or arbitrary paths. Navigation is renderer-local and cannot
mutate host observations. `image-preview-policy.ts` owns bounded raster
preview data.

The bundled image worker and pinned renderer/font bytes participate in
installed support identity. A disposable process owns image decoding. Its
separate watchdog limits each image to five seconds. An open stdin pipe
controls its lifetime.

Pipe loss kills the decoder. Cancellation kills and joins it before reuse. The
private command carries earlier preview cutoffs to the decoder timer.
Image-content limits do not bound total Bun RSS.

Saved-image preparation has a ten-second aggregate limit.

Text and saved-file access remain usable. Auto/plain commit complete essential
causes outside redraw. Entered TUI restores the screen, then commits retained
causes in awaited bounded batches before final stdout, without replaying view
summaries. Output disconnection retains the Run's existing cancellation owner.

Renderer/model navigation, hierarchy, preview fencing and maximum-view checks
belong to their package suites. See their owning `AGENTS.md` files. Jig's
`test/portable/dashboard.test.ts`, `test/portable/cli-tui-input.test.ts`,
`test/portable/workspace-progress.test.ts`,
`test/portable/cli-display-observations.test.ts`,
`test/portable/cli-web*.test.ts` and installed tests retain host admission,
attribution, receipt, transport, lifetime, terminal restoration, JSON and
immutable-capture proof. Frozen standalone package consumers and frozen
installed Jig runs are distinct gates.

Never use source mocks or private replacement evidence.
Design approval qualifies neither installed behavior nor newcomer usability.
`test/portable/cli-review-agent-setup.test.ts` and
`test/portable/project-resource-qualification.test.ts` check bounded read-only
setup facts, shared recipients, preserved policy, honest captured locations and
authoritative refusal despite report omission.

Installed CLI checks cover partial approval, independent ready execution, and
noninteractive Agent selection with a revocable preference. Linking and lock
tests cover unpinned selection, mixed pins, and exact identity.
Ordinary authority, generation and cleanup checks remain independent. `inspect --result` bypasses project/environment acquisition
and reads only the selected descriptor-confined packet. Its fixed views label
all evidence recorded, never reconstruct live views or authority, and preserve
exact decoded JSON. Qualify partial file capture, framing/byte/path limits, link
refusal, interruption, buffer release and output failure independently of
recorded execution status.

Both source and installed record writers await bounded output completion.
An unwritable output descriptor cannot produce a successful inspection exit.

### Acceptance checks

- CLI acceptance:
  `bun test packages/jig/test/portable/cli.test.ts packages/jig/test/portable/cli-presentation.test.ts packages/jig/test/portable/cli-run-presentation.test.ts packages/jig/test/portable/cli-value-presentation.test.ts packages/jig/test/portable/cli-output.test.ts packages/jig/test/portable/project-plan-review.test.ts`.
  Check rendered success, failure, waits, cancellation, uncertain cleanup,
  plain/redirected output, narrow widths, and light/dark terminal palettes.
  Preserve byte-exact machine records and complete changed review policy.

- Test diagnostic usefulness as well as redaction, and human-facing output
  alongside its machine-readable contract.
