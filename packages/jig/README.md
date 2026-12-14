# `@jigging/jig`

Put reusable Agent methods to work with powers you approve. Choose your Agents,
combine specialists, inspect their results, and stop owned work.

## Install

```sh
npm install --global @jigging/jig@alpha
```

The developer alpha supports qualified Linux x86_64 and native Apple Silicon
Macs with macOS 15 or newer. Linux needs Bubblewrap and a systemd user manager with
delegated cgroup v2 controllers. Mac needs no administrator setup or `sudo`;
its supervised resource limits can briefly overshoot. See the
[complete supported-host requirements](https://jig.md/start/#supported-host).
npm installs Jig's exact Bun runtime dependency alongside the package.
Linux ARM64 and Intel Macs are unsupported. npm's independent OS and CPU allowlists may permit
installation there, but the launcher refuses execution before selecting a runtime.

## Get started

Create an editable first Flow:

```sh
jig init hello-jig
cd hello-jig
jig check
jig review --allow-resolution-network
jig run flow:flows/hello --input '"Ada"'
```

The generated DOX hierarchy and bundled skills guide scoped edits and verification.
Source builds warn when the [FLOW skill](https://jig.md/for-agents#install-authoring-skills) needs separate installation.
Initialization installs nothing and approves nothing. Review prepares the SDK
privately and asks for approval. The resolution flag allows dependency-selected
network requests before approval; declining cannot undo those requests. Runs
gain no network access. No separate Bun install is needed.

Then [add a support-reply Agent](https://jig.md/build/agents#build-your-first-agent-method)
to that same project. Read the [first Flow guide](https://jig.md/start/#1-create-the-project), or try
[an issue becoming a tested patch](https://jig.md/examples/tested-patch): selected
local source becomes a reviewable patch with executed checks, while the original
repository stays unchanged.

Use `jig init kitchen --starter kitchen-shifts` to try the [scoped route exercise](https://jig.md/build/compose#test-a-scoped-route).

Project commands:

```text
jig init [directory] [--bare] [--agent [codex|claude]]
jig init [directory] --starter kitchen-shifts
jig new <name> [--use slot=jig:name|slot=descriptor.json|slot=npm:package]...
jig add-use <package-path> <slot>
jig add-use <package-path> <slot>=<source> [--optional]
jig types <package-path>
jig types --project
jig specialize-slot binding:<caller> --slot <slot> --as <name> --select <child-slot>=<target>
jig check [--diff] [--json]
jig review [project] [--generate-contracts] [--allow-resolution-network] [--allow-authority-changes] [--yes] [--details]
jig run [flow:path|npm:package|binding:id] [options]
jig inspect [flow:path|npm:package|binding:id] [--json]
jig inspect --flow [target | --all] [--topology] [--approved] [--json]
jig inspect --flow bindings/example.ts
jig inspect --flow --find export
jig inspect --flow --snapshot
jig inspect --flow --compare BASELINE [--all]
jig inspect --result <directory> [--display plain|tui|web] [--json]
jig import-contract <jig:name|descriptor.json|npm:package> <new-directory>
jig import-contract --list
jig completion <bash|zsh|fish>
```

Runs open TUI in suitable interactive terminals, with ordinary output otherwise.
`jig run --display tui` explicitly opens a terminal workspace with Activity,
Execution, application views, compact record tables and expandable evidence once
root execution begins. Initial review, input, file and runtime refusals stay in
ordinary output.
Large layouts group views in a navigation rail; `v` opens all views at any size.
Context appears beside the list when it adds information. Enter opens full
details; `!` opens retained causes, `d` opens attributed diagnostics, and `?`
explains the current keys.
q asks before leaving, with Stay selected; live work continues inline after
confirmation. Escape dismisses a panel or returns from a reference jump, and
stays in the TUI at the top level.
Ctrl-C during work cancels and waits for cleanup. After work and delivery settle,
keyboard Ctrl-C asks before closing read-only result inspection. Inspection stays open until you
leave, subject to any explicit enclosing command limit.
File previews use
verified immutable delivery. Use `--display plain`
for nonanimated summaries. `--json` and effective `--receive` preserve exact
machine/channel output. Flow authors compose views through the portable
[reporting agreement](https://jig.md/build/channels), without terminal code or
host-specific domain adapters.

`jig run --display web` publishes a private loopback browser link on terminal
stderr after execution starts. It shows the same semantic views, actual calls,
causes and delivered file contents with independent navigation in each tab.
Close inspection or press q to leave; closing a tab does not cancel work or end
inspection. There is no automatic inspection timeout. The web display needs no
development server and initializes no native terminal renderer. `--json` and
effective `--receive` take precedence; redirected Run stdout remains exact JSON.
See [live progress and views](https://jig.md/build/channels).

The TUI uses pinned OpenTUI Core, installed with Jig and loaded only for
an eligible TUI. Automatic selection falls back to ordinary output when native
support is unavailable; explicit TUI refuses before execution with
`JIG_TUI_UNAVAILABLE`. Restore the complete installation or select `--display plain`. Flows and the reporting SDK do not depend on OpenTUI.

`review` shows changed policy; `--details` also includes unchanged policy. `--yes` approves without a prompt but does not grant resolution network
permission. `--bare` creates only an empty project skeleton.

`new` adds ordinary editable source under `flows/<name>` without installation or
approval. Jig's [standard library](https://jig.md/contracts/) uses one `jig:`
namespace. `import-contract --list` lists its invocation and channel agreements
offline. For example, `jig new worker --use agent=jig:agent-run` copies the complete
Agent agreement and declares the collaborator slot. Importing preserves exact
descriptors and licenses as local snapshots; implementations and grants remain
separately selected and reviewed. Channel agreements belong under `channels`.
Use `jig add-use flows/worker review` to declare an uncontracted slot in an existing code Flow.
Supply `review=./flows/editor/FLOW.contract.json` to require and copy a named agreement.
Add `--optional` to the named form when the caller can run with the slot unbound.
Edit the caller, configure its target, and use ordinary check and review.

Interactive `jig run` can offer an explicit choice of ready approved targets;
scripts must name a target when no entrypoint is declared. An unavailable
Agent disables only targets that depend on it; unrelated code methods can
still be reviewed and run. Inspection includes unavailable targets and their
retained cause. Shell completion offers ready approved targets.
A Binding can pin a declared read attachment with
`attachments: { reference: './resources/reference' }`. Review captures and
identifies its files; Runs use those approved bytes without repeating `--attach`
or exposing the live source directory. See [working with files](https://jig.md/start/.html).
Child routes can combine fixed reads with `{ create: true }` writable mappings
or `{ supplied: 'read' }` held-artifact inputs. Each call owns fresh output;
`FLOW.contract.json` declares allowed forwarded `artifactResults` names
separately from ordinary domain results.

In a Node application, call a reviewed target from your project directory.

```js
import { Jig } from '@jigging/jig/client'

const jig = new Jig()
const result = await jig.run('hello', { input: 'Ada' })
```

The call returns the execution observation, retained output when available,
and a private recovery ticket. Check the execution status, Flow outcome and
cleanup before using output.

The same subpath exports `createAttemptClient` for explicit file inputs,
limits, delivery and recovery. Its eight installed-host operations are `inspect`,
`prepare`, `submit`, `lookup`, `cancel`, `reconcile`, `result` and `export`. Prepare captures
immutable input without dispatch; durable applications persist the returned
ticket and canonical request in their own task transaction before submit.
`Jig.run(target, { input, persist })` and the lower-level
`client.run(request, { persist })` await that transaction before launch.
An accepted receipt binds the original
target and approval. Duplicate observers never take over or cancel its owner.
Read [application execution](https://jig.md/spec/execution-client) for complete
typed examples, conservative dispatch observations and recovery without replay.

Export uses retained final bytes or a selected invocation's latest accepted checkpoint without
rerunning work. Checkpoints need no writable attachment or output
destination. After confirmed cleanup, checkpoint export preserves the original
failed/lost status. Native root writable files stay flat under packet `files/`.
Forwarded snapshots use `files/<result-name>/`. Explicit final-name export
selects that snapshot without its name prefix.

Checkpoint-enabled methods compose through ordinary reviewed child routes.
Each invocation keeps its own sequence and accepted aggregate under the original root attempt.
A parent Flow uses [Child Checkpoint](https://jig.md/spec/child-checkpoint) to retrieve a settled direct child's saved evidence, text, and associated artifacts.
It can inspect that work and pass it to another reviewed method while preserving the original child's result.
Application tickets expose the retained scope inventory, its availability, and selected checkpoint export after the root ends.
Retrieval does not replay work or decide whether an application should accept it.

Live artifacts have a 256 MiB aggregate budget. Durable requests separately
select retained artifact allowance up to 256 MiB for final and latest checkpoint
bytes, within a shared 4 GiB attempt store. Review's Package/0 archive has its
own 1 GiB project cap. Reserved capacity is logical accounting, not a physical
filesystem free-space or `ENOSPC` guarantee. Missing history is never proof
that work did not run.

For service access, `slots: { reference: 'grant:documents' }` selects an independently
configured operator grant. Jig enforces its exact endpoint, method, credential
reference and limits outside the Flow. The same ordinary call can retrieve a
document or support an editable API client without handing it a secret or a
network socket. See [delegated HTTP access](https://jig.md/build/http).

`--generate-contracts` compiles authored TypeSpec contracts and publishes their
managed JSON and types before the separate execution-approval question. Plain
review does not compile; already-generated contracts need no compiler runtime.

Declare a project starting point using familiar Run arguments in `jig.ts`:

```ts
entrypoint: "binding:factory --input @batch.json --attach source=fixtures --timeout 8m",
```

After review, `jig run` uses that entrypoint. Explicit options override defaults;
an explicit target bypasses them. Declaration paths are project-relative and job
files are captured when invoked. Targets with file outputs receive a fresh
temporary packet when output is omitted; Jig reports its path. Packets survive
command exit, but the operating system may clear temporary storage. Use `--out DIR`
to keep a packet in a chosen location; existing destinations are never replaced.
Targets with neither a writable attachment nor declared `artifactResults`
return their result on stdout unless output is selected. Either declaration
makes a target packet-eligible, even when a handler forwards no artifacts.
A target-only string is valid too. See [project entrypoints](https://jig.md/reference/configuration#project-entrypoint).

`inspect` lists approved targets or shows a target's retained interface without
evaluating source, contacting providers, preparing dependencies or changing state.
It checks that approval against current local execution identities and reports
changed or unverifiable environments. It does not check visible source edits,
launch readiness or remote availability; Run still revalidates before execution.

Use `jig inspect --flow` to read supported source routes before a Run.
Use `jig inspect --flow --find TEXT` to locate a handoff by slot, target name, or Flow description.
Add `--topology` for a configured connection map.
Focus on a target to see its caller continuations and other uses of the same implementation.
The [source behavior guide](https://jig.md/build/results#inspect-source-behavior) explains partial coverage and how to verify a route.

Use `jig specialize-slot` when one caller needs its own configuration of a shared child.
Supply the exact caller Binding and slot, a new Binding name, and the child slot and target.
The command supports discovery and literal Binding membership in `jig.ts`.
See [Binding authoring](https://jig.md/build/design#give-one-caller-slot-its-own-child-binding).

Use `jig check` to link the complete working configuration before review.

On hosts that need a proxy for npm fetches, configure `JIG_DEPENDENCY_HTTPS_PROXY` in the operator environment.
See the [dependency preparation proxy guide](https://jig.md/build/dependencies#dependency-preparation-proxy).
Use `--diff` to show configured changes since the last local approval.
Source behavior and execution readiness require separate checks.

`jig inspect --result ./result-packet --display tui` reopens saved result,
file and diagnostic evidence without starting work or requiring a project.
Use `--display web` for browser inspection instead.
Run with `--record-calls --json` to read child-call evidence directly.
Add `--out DIR` to keep it in a result packet.
Use `jig inspect --result DIR --calls` to read it. From any directory, use
`jig inspect --result EARLIER --compare LATER` to compare two saved call records.
Add `--display web` to open the comparison in the private browser inspector.
These are recorded local claims, not a new execution verdict. File previews use
captured bytes checked against the packet manifest. See [results](https://jig.md/build/results).

`run` executes the approved revision and shows a YAML terminal result after
settling owned work. `--receive` streams labelled channel text. Redirect stdout
or use `--json` for exact JSON (NDJSON with `--receive`). Terminal-only elapsed
status, cancellation updates, and diagnostics use stderr. An application outcome such
as `blocked` is not task success even when execution completed correctly.
Use `jig <command> --help` for focused help and `jig --version` for the installed
version.

Agents are ordinary Flow packages. Select an admitted implementation with
`defaultProviders: { 'https://jig.md/contracts/agent-run': 'binding:agent' }`
in `jig.ts`, or through an explicit consumer slot. With one eligible provider,
review can select it without a map. The Binding can select a declared dependency
with `package: 'npm:@jigging/agent-acp'`.
Its Binding grants the underlying HTTP endpoint or finite ACP resource;
replacing the method does not require a host plugin.

Native Codex and Claude Code clients selected by ACP grants are discovered on the operator's
`PATH`. Absolute `CODEX_PATH` and `CLAUDE_PATH` overrides select a
specific installation. Review shows the resolved executable; project-local
binaries are excluded from implicit discovery. See [Choose an Agent](https://jig.md/build/agents)
for supported installations and authentication.
Keep a simple ACP policy inline in its Binding. Review reports a missing selected
client with its captured setting and detected executable alternatives. Edit the
source for a lasting preference, or use `jig review --agent codex` to propose Codex
for all selected ACP resources in this approval. The flag leaves source unchanged;
repeat it on later reviews. Bare review returns to source choices, while Run keeps
using the exact approved client and code. Model pins or incompatible retention
can refuse a cross-client override. Unavailable selected ACP prerequisites stop
CLI review before new approval; no Flow starts. An ACP grant can pin effort
with `reasoningEffort: 'low'`, including when the operator chooses the client
during review. Jig requires the selected client to confirm it before a prompt.

## Guides

- [Markdown methods](https://jig.md/build/markdown)
- [Choose an Agent](https://jig.md/build/agents)
- [Working with files](https://jig.md/start/.html)
- [Delegated HTTP access](https://jig.md/build/http)
- [Dependencies](https://jig.md/build/dependencies)
- [Author contracts once](https://jig.md/build/contracts)
- [Type-check Flow inputs, returns, settings and child calls](https://jig.md/build/contracts#type-check-a-flow)
- [Type-check project Binding declarations](https://jig.md/build/contracts#type-check-binding-declarations)
- [Workflow design](https://jig.md/understand/workflows)
- [Project authoring](https://jig.md/spec/project-sdk)
- [Execution policy](https://jig.md/spec/project-policy)
- [Security boundary](https://github.com/jiggy/jig/blob/main/SECURITY.md)

Jig is prerelease software. [FLOW](https://flow.jig.md/) remains an independent
standard for portable methods.

## License and editable source

Jig's adoption notice and complete Bread text are in [LICENSE.md](https://github.com/jiggy/flow/blob/main/packages/jig/LICENSE.md),
with retained [pricing](https://github.com/jiggy/flow/blob/main/packages/jig/PRICING.md) and the [license mapping](https://github.com/jiggy/flow/blob/main/packages/jig/LICENSES.md).
Jig is source-available: personal non-business use, genuine evaluation, and
business use below US$1m in consolidated group annual revenue are free. Larger
groups need company coverage for operational use. Purchases preserve rights to
covered releases after nonrenewal, across the Group's applications. Distributing
Jig requires its corresponding source, including modifications; separate
independent application files can remain private.

FLOW and third-party components keep their separate terms.
Download the source archive from the matching `jig-v<version>` entry on
[GitHub Releases](https://github.com/jiggy/jig/releases). Each release links
its source and build instructions; npm contains the runnable distribution.

Copyright © 2026 Victor Duarte <zvictor> and contributors.
