# Jig documentation

## Purpose

Owns Jig's current host documentation and its non-normative catalogue of
use-case and orchestration hypotheses.

## Ownership

- `documentation.md` routes readers through Run → Call → Add an Agent → Compose.
  Each docs area has a focused sidebar. Persistent utilities serve people and Agents.
- `start/` owns the connected greeting and application-client tutorials.
  It centralizes installation and supported-host prerequisites.
- `build/` owns practical composition, Agent, file, effect, conversation, and result-inspection tasks.
- `understand/` explains responsibility boundaries and workflow choices.
- `reference/` owns configuration, generated limits, troubleshooting, terminology, and exact-contract discovery.
- `examples/` owns complete application walkthroughs and their acquisition instructions.
- `research/` isolates hypotheses from current supported behavior.
- `for-agents.md` owns the project `AGENTS.md` signpost, authoring-skill installation, and machine-readable entry paths.

- `spec/cli-experience.md` owns the mandatory experience contract for all public
  CLI output.

- `spec/` owns current Jig host requirements and machine companions.
- `contracts/` owns explanatory pages served at invocation identity URLs. They
  route readers to specifications, canonical JSON downloads, and usage. They do
  not define interfaces or act as provider endpoints.
- `pricing.md` owns the independent public pricing landing page. It highlights
  free personal use and evaluation, qualifying small businesses under $1M
  revenue, and company prices under a collapsible.
- `documentation.md`, `start/`, `build/`, `understand/`, `reference/`, and
  `examples/` teach implemented behavior and recommended practice,
  with installation prerequisites centralized in `start/index.md`. Describe
  current behavior, not comparisons with superseded alpha releases.
  Its platform guidance records native Apple Silicon macOS 15+ admission and
  requires complete macOS 15/26 candidate qualification before release.
- `build/agents.md` owns API and native setup, operator selection, resource
  configuration, review checks, and current adapter
  limits. Setup instructions belong here. Other guides link to the relevant
  setup section. Review readiness and installed-client session qualification
  remain distinct. Neither proves model execution. Exact native selection limits
  belong in `spec/finite-acp.md`.
- `build/conversations.md` owns the complete two-turn tutorial, expected
  results, and contextual troubleshooting links. Show all required source before review and
  execution.
- `build/conversation-control.md` owns interruption, direct channel composition,
  helper errors, and observation loss.
- `build/conversation-handoff.md` owns application-authorized context transfer
  after predecessor settlement. It does not claim that summaries improve
  answers.
- `build/conversation-restoration.md` owns native retention, restoration, final
  receipts, one-use references, and lifetime bounds. Published interfaces do not
  establish installed-client qualification. Turn answers are not retention
  receipts.
- `build/dependencies.md` starts with a complete library example and owns
  dependency preparation guidance. Its workspace
  examples follow `spec/project-policy.md`'s root selection, direct membership,
  and supported lock formats. Resolution permission does not update a supplied lock.

  It also explains explicit review selection of separately mounted dependency roots.
  Keep invocation-relative operands distinct from project-relative diagnostic locations.
  Source selection preserves workspace membership and never grants live Run filesystem access.
- `reference/configuration.md` owns settings, entrypoint selection, terminal
  appearance, review change notation, and cached, strict, and fast installation
  verification. Keep verification defaults and limits aligned with execution
  policy and `SECURITY.md`. Fast mode does not skip Flow approval or sandbox
  enforcement.
- `reference/limits.md` owns the central task-based limits reference and supported
  override guidance. `scripts/limit-reference.ts` derives its numeric tables from
  implementation policy owners. Keep fixed and derived constraints explicit.
- `build/files.md` starts with a complete file-copy example and explains
  per-run files, review-pinned Binding resources, and
  their shared read attachment interface. It covers temporary packets for writable
  or declared-artifact-result targets, stdout-only non-file targets, and retained
  destinations. Child composition covers fixed reads, fresh outputs, held
  immutable artifacts, forwarding, and final/checkpoint export.
- `build/agent-method.md` starts with direct invocation and a complete caller.
  It explains the reusable method's pure library and
  published ordinary Agent Run artifact. It covers reviewed-source adoption,
  explicit caller context, local private response-schema placement and
  independent consumer result validation. Small one-call schemas stay beside
  their calls. Larger or reused schemas use ordinary descriptive files. Managed
  TypeSpec projection ownership remains explicit.
- `build/contracts.md` teaches optional managed TypeSpec authoring and generated
  file ownership, including named optional feature catalogs.
  `spec/contract-authoring.md` owns its exact host boundaries.
- `build/markdown.md` teaches one-file methods, supported Skill authoring, exact
  recipes and the installed sequential interpreter's limits.
- `build/channels.md` teaches application-owned live progress, semantic views,
  captured media, final display bundles and subprocess consumption. `contracts/` also explains named channel agreements. Root and
  package READMEs introduce the product and link to these owners.
- `start/*.diagram.json` and matching SVGs own explanatory diagrams alongside
  their guides. The shared diagram workflow is in `docs/AGENTS.md`.
- `acknowledgements.md` owns public acknowledgements, separate from the short
  root README. Credit documented work rather than promises or unanswered
  invitations; distinguish completed handovers from unsuccessful recovery
  efforts. Keep thanks concise; use recorded handles and profile links without
  adding preference-confirmation commentary.
- `research/use-cases.md` records outcome-oriented product hypotheses.
- `research/orchestration-patterns.md` records candidate reusable methods.

- `build/results.md` owns execution status, application outcomes, delivery,
  cleanup evidence, and result inspection.
  It explains project exploration before execution and explicit input-driven launches through the ordinary Run path.
  It distinguishes saved packets from explicitly retained application views.
  Neither inspection starts execution.
  Settings and appearance belong in `reference/configuration.md`.
  The quickstart links to results after the first outcome.
- `reference/troubleshooting.md` owns operational diagnosis and recovery across
  setup, review, execution, conversations, results, retained state, and cleanup.
  Topic guides link to its relevant section instead of duplicating repair procedures.
- `index.html` owns the standalone marketing page. `index.md` preserves its
  complete meaning in generated Markdown, including every example, method
  strategy, setup path, and qualification.
  The page moves from familiar app ideas to code and Agent composition, control,
  reusable Flows, architectural responsibilities, and a supported first run.
  Keep these two representations synchronized. Neither defines normative contracts.
  `understand/index.md` explains the common Flow boundary and Jig’s responsibilities.

  The terminal example uses interactive `jig run` for the first review and greeting.
- `examples/contact-import.md` owns the introductory CSV preview walkthrough: code,
  Agent and mixed mappers share one contract, and code validates the rows.
  Its declared preview artifact receives a fresh temporary packet. `--out` retains it.

- `examples/support-case.md` follows contact import with a useful policy decision.
  An Agent proposes a disputed charge. Code checks supplied account records. The
  caller receives eligibility rather than payment authorization. Its result-only
  target returns stdout unless the operator chooses `--out`.
- `examples/tested-patch.md` teaches reproduced failure, proposal, independent
  checks, and final patch evidence for one issue and one specialist.
- `examples/software-factory.md` teaches exact selection between reviewed repair
  configurations by default, optional semantic routing, retained healthy-peer
  evidence, and the human merge gate.

- `documentation.md` owns task-based discovery. `for-agents.md` owns
  authoring-skill installation and machine-readable entry paths.
  It recommends FLOW for portable methods and Jig for project work.
  `reference/glossary.md` owns introductory vocabulary
  and common questions. These guides defer to the linked exact contracts.
- `build/design.md` owns project design guidance for responsibility boundaries,
  local configuration, operator choices, relocation, and verification.
  It routes component design to FLOW and method selection to `understand/workflows.md`.
- `build/teams.md` explains collaboration through shared methods and explicit
  responsibility, without implying a hosted team product.

## Local Contracts

- Feature claims in guides describe only implemented behavior and defer to Jig
  specifications. General design advice must not imply that a future host
  surface is currently available.
- Contract landing pages explain offline identity/version/digest matching and
  keep downloadable descriptors separate from human guidance. Do not turn an
  identity URL into runtime fetching or change descriptor bytes to edit a page.
- Use cases and patterns are research, not commands, APIs, primitives, product
  availability, or roadmap promises.
- Jig should be able to host workflow methods without having to own each one.
  Keep method-specific semantics inside Flows, prompts, skills, graph libraries,
  or specialist packages unless the host must enforce authority or lifecycle.
- Put each concern in its smallest honest layer. These are overlapping design
  dimensions, not mutually exclusive method categories:
  - prompt technique: an Agent instruction, skill, or Flow recipe.
  - graph shape: ordinary Flow or graph-library composition.
  - feedback source: evidence supplied to a check, gate, or loop.
  - specialized optimizer: a reusable Flow or library.
  - recipe: concise runnable guidance using a current public surface.
  - host responsibility: admission, authority, containment, durable lifecycle,
    binding, or approval that Jig must enforce.
  - named pattern: a reusable structure whose boundary prevents a distinct
    failure.
- Add a candidate pattern only when it satisfies every condition below:
  - It addresses a recurring named failure.
  - It has a minimum structure whose removal changes the claim.
  - It is more than an ordinary graph shape.
  - It plausibly transfers to materially different jobs.
  - It states its collapse condition.
  - It defines a falsifiable comparison against the strongest credible simpler
    baseline, including cost and latency.
- Call a pattern supported only when comparative evidence isolates its
  irreducible structure's value from extra calls, tokens, tools, or authority.
  The result must also transfer beyond its originating example.
- Merge or remove a candidate when it collapses into a primitive, established
  method, domain recipe, or implementation brand. Preserve useful negative
  evidence with the relevant use case rather than keeping a dead pattern.
- Use an established name when its semantics fit. Do not rebrand a known
  technique merely because Jig can host it.
- Lesser or adjacent techniques may appear as short primary-source links grouped
  by family when they clarify provenance, mechanism, or selection. Do not write
  local surveys or full briefs merely for completeness.
- Organize probes around workflow families and their distinguishing property,
  not every branded technique. Compare one representative with the strongest
  simpler baseline. A passing probe supports only the tested variant.
- Multi-Agent structure is neither required nor sufficient for pattern status.
- Prefer executable, environmental, independent, or human feedback when it is
  available. Do not call self-critique verification.
- Preserve the current uniform record shape within each catalogue.

## Work Guidance

- Label illustrative design choices as examples and state the assumptions behind them.
- Keep shared component principles in FLOW guidance and Jig project practices in their canonical guide.

- Start task guides with prerequisites, one complete example, expected results,
  and a short path to troubleshooting. Put optional configuration and exact reference details afterward.
  Name the author or operator when their responsibilities differ.
  Keep authority conditions and failure limits beside the actions they constrain.
  Use ordinary language for consequences and link to exact contract owners.

- The software-factory guide awaits replacement. Exclude it from structural style
  checks until recreation. Restore the check when recreating the guide.
  Link, metadata, and publication checks still apply.

- Keep `pricing.md` persuasive and easy to scan. Place qualifications beside
  claims that determine who pays or what rights persist. Lead with unconditional
  free personal use and evaluation. Introduce small-business eligibility,
  financial thresholds, and purchase terms in the business section. Link to the
  license for edge cases instead of turning the page into legal commentary.
- Keep introductory guides focused on concepts and the first useful result.
  Group reference content by the reader's task rather than by individual diagnostics.
  Consolidate diagnosis and repair in `reference/troubleshooting.md`, settings in
  `reference/configuration.md`, and numeric bounds in `reference/limits.md`.
  Guides use brief contextual links to these owners. Do not create a separate page for one exceptional error.
  Keep API error semantics, domain outcomes, and required safety conditions beside the actions they explain.
- First-run file guidance explains that operating-system cleanup may remove
  automatic temporary packets. `--out` chooses a new retained location without
  overwriting an earlier result. Result-only examples do not promise a packet
  when output is omitted.

- Use `sh` fences for shell commands. Reserve `console` for transcripts with
  prompts and output, so command examples receive syntax highlighting.
- Present supported Agent clients as operator choices, not a product ranking. A
  preferred client in the development environment is not a user default.
- Keep the first greeting input simple: a JSON string with one type check and a
  fallback. Keep the generated starter, commands, and before/after results
  aligned throughout the tutorial.
- Start with the user's visible result and the simplest credible alternative.
- Explain an unfamiliar name in one short paragraph before presenting tests,
  topology, prerequisites, or metrics.
- Add structure only when it removes a demonstrated failure or enforces a
  boundary the simpler design cannot.

## Verification

- Check every local anchor and relative link after changing either catalogue.
- Build the Jig site into a fresh directory with `scripts/build-site.sh`.

## Child DOX Index

- [start/AGENTS.md](start/AGENTS.md) — Connected first-use tutorials and their source diagram.
- [build/AGENTS.md](build/AGENTS.md) — Practical application and operator tasks.
- [understand/AGENTS.md](understand/AGENTS.md) — Explanations and workflow choices.
- [reference/AGENTS.md](reference/AGENTS.md) — Lookup pages, troubleshooting, and generated limits.
- [examples/AGENTS.md](examples/AGENTS.md) — Complete application walkthroughs.
- [research/AGENTS.md](research/AGENTS.md) — Non-normative hypotheses and evaluation criteria.

- [spec/AGENTS.md](spec/AGENTS.md) — Current Jig specifications, machine
  schemas, and exact native invocation contracts.
