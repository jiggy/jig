#!/usr/bin/env bun
import { randomBytes } from 'node:crypto'
import { lstat, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import type { WebAssets } from '@jigging/display-model'
import { webAssets } from '@jigging/display-web/assets'
import type { Reference } from '@jigging/reporting'
import manifest from '../package.json' with { type: 'json' }
import { ProjectAdministrationError, type ProjectSession } from './administration/project.js'
import {
  type RootAdministration,
  RootAdministrationError,
  type RootRunStatus,
  type RootRunTerminal,
} from './administration/root.js'
import {
  ATTEMPT_REQUEST_BYTES,
  type AttemptRequests,
  type AttemptVerb,
  parseAttemptEnvelope,
  parseAttemptFrame,
} from './attempt-contract.js'
import { preparePrivateCliRun, privateAttemptFailureMessage } from './cli-attempt-execution.js'
import { PrivateAttemptInput } from './cli-attempt-io.js'
import { PrivateCallEvidence } from './cli-call-evidence.js'
import { generateCallTypes, type generateProjectTypes } from './cli-call-types.js'
import { compareConfiguredRouting, parseCheck, renderCheck } from './cli-check.js'
import { approvedTargets, completionScript, invocationGuide } from './cli-discovery.js'
import { privateExecuteViews, privateRetainDisplayBundle } from './cli-display-archive.js'
import { parsePrivateExploreArguments, privateExecuteExplore } from './cli-explore.js'
import type { PrivateExploreLaunch } from './cli-explore-launch.js'
import { renderFlowBehavior, renderFlowBehaviorComparison } from './cli-flow-behavior.js'
import { flowContextRecord, renderFlowContext, renderFlowSearch } from './cli-flow-context.js'
import {
  privateCliHumanText,
  privateCliStyleEnabled,
  privateCliDiagnostic as renderDiagnostic,
} from './cli-presentation.js'
import { PrivateCliProgress, type PrivateProgressLifetime } from './cli-progress.js'
import { renderReviewAgentSelections, renderReviewAgentSetup } from './cli-review-agent-setup.js'
import { PrivateCliRunPresentation, privateCliInvalidInputText } from './cli-run-presentation.js'
import { privateSavedCallComparison } from './cli-saved-call-comparison.js'
import { privateSavedResultPlain } from './cli-saved-result-presentation.js'
import { asciiJsonString, CliDiagnostic, spellingHint, usage } from './cli-usage.js'
import { privateCliValueFields } from './cli-value-presentation.js'
import { CheckError } from './diagnostics.js'
import { ACP_SETUP_CAUSES, ACP_SETUP_HINTS } from './internal/acp-setup-diagnostics.js'
import {
  inspectPrivateApprovedProject,
  type PrivateInspectionEnvironmentCheck,
} from './internal/activation-admission-store.js'
import { addFlowUse } from './internal/add-use.js'
import {
  PRIVATE_BUN_HTTPS_PROXY_ENV,
  PRIVATE_BUN_HTTPS_PROXY_HINT,
} from './internal/bun-native-preparation-protocol.js'
import { PrivateCliOutput } from './internal/cli-output.js'
import { importContract } from './internal/contract-import.js'
import {
  PRIVATE_INSPECTION_COMPLETION_MS,
  type PrivateDeliveryInspectionCapture,
  privateBoundInspection,
  privateCaptureDeliveryInspection,
} from './internal/delivery-inspection.js'
import { privateViewReferences } from './internal/display-archive.js'
import type { PrivateDeliveryConnection, PrivateDeliveryReceipt } from './internal/file-delivery.js'
import {
  PrivateFileInputError,
  privateCaptureAttachments,
  privateReadOperatorFile,
  sha256,
} from './internal/file-input.js'
import {
  BehaviorComparisonError,
  compareFlowBehavior,
  decodeFlowBehaviorSnapshot,
  encodeFlowBehaviorSnapshot,
  flowBehaviorSnapshot,
} from './internal/flow-behavior/comparison.js'
import {
  type FlowContextOptions,
  type FlowInspectionOptions,
  record,
} from './internal/flow-inspection-scope.js'
import { findFlowNavigation } from './internal/flow-navigation.js'
import { PrivateInputInspectionCapture } from './internal/input-inspection.js'
import { PRIVATE_FLOW_NAVIGATION_LIMITS } from './internal/inspection-policy.js'
import { PrivateInstalledBundleError } from './internal/installed-bun-support.js'
import { PrivateAttemptError } from './internal/prepared-attempt-store.js'
import { privateProfileSpan } from './internal/private-profile.js'
import {
  PRIVATE_AGENT_PREFERENCE_ENV,
  PRIVATE_AGENT_PREFERENCE_HINT,
  type PrivateAgentReadinessReport,
} from './internal/review-agent-setup.js'
import { PrivateRootRunFiles } from './internal/root-run-files.js'
import {
  PRIVATE_MAX_ROOT_RUN_TIMEOUT_MS,
  PRIVATE_ROOTLESS_COMMAND_OVERHEAD_ALLOWANCE_MS,
  privatePresentationNow,
  privateRootlessCommandLifetime,
} from './internal/root-run-timeout-policy.js'
import type { PrivateRunChannelOutput } from './internal/run-channels.js'
import { PrivateRunDiagnostics } from './internal/run-diagnostics.js'
import { readPrivateSavedCalls } from './internal/saved-call-evidence.js'
import { PrivateSavedResultError, privateCaptureSavedResult } from './internal/saved-result.js'
import type { SlotSpecialization, specializeWorkingSlot } from './internal/specialize-slot.js'
import { JIG_STANDARD_CONTRACTS } from './internal/standard-contracts.js'
import type { inspectWorkingFlow, WorkingFlowReport } from './internal/working-flow-inspection.js'
import {
  PRIVATE_WORKSPACE_SOURCE_ROOT_LIMIT,
  PRIVATE_WORKSPACE_SOURCE_ROOT_PATH_BYTES,
} from './internal/workspace-source-roots.js'
import {
  canonicalJson,
  decodeJson1,
  JSON_1_LIMITS,
  Json1Error,
  type JsonValue,
  validateJson1,
} from './json.js'
import { bindingRef, parseRunTargetSelector, type RunTargetRef } from './project/author.js'
import { resolveProjectEntrypoint } from './project/entrypoint.js'
import { EVALUATOR_HINTS, evaluatorInspectionHint } from './project/evaluator-diagnostics.js'
import type { NativeAcpClient } from './project/grants.js'
import { checkProjectJigRequirement } from './project/jig-version.js'
import { DEPENDENCY_PREPARATION_LIMIT_POLICY } from './project/limits.js'
import { flowSelector, normalizeFlowPackage } from './project/package-selector.js'
import {
  createFlow,
  createProject,
  type ProjectInitAgent,
  ProjectInitError,
  type ProjectInitStarter,
} from './project-init.js'
import {
  parseRun,
  parseRunExport,
  parseTarget,
  parseVerification,
  privateRunDisplay,
} from './run-arguments.js'
import { SCHEMA_1_URI, schemaTypeMismatchText } from './schema/types.js'

const VERIFICATION_HELP = `Startup verification:
  --verification MODE  Select cached, strict, or fast for this command
  cached  Reuse installation hashes while file metadata matches (default)
  strict  Hash installed tool bytes at every verification boundary
  fast    Reuse installation hashes without checking freshness
The argument overrides JIG_VERIFICATION; when neither is set, cached is used.
Cache misses require hashing. Fast can miss changed tool bytes; approval and
sandbox requirements still apply. See https://jig.md/reference/configuration#startup-verification.`

const HELP = `Jig runs reusable methods with powers you approve.

Usage:
  jig init [directory]       Create a project with a small greeting Flow
  jig new <name>             Add an editable Flow to the current project
  jig types <package-path>   Print types for a Flow's invocation, settings and child calls
  jig types --project        Print TypeScript types for project Binding declarations
  jig add-use <package-path> <slot>           Declare an uncontracted collaborator
  jig add-use <package-path> <slot>=<source> [--optional]  Declare a named collaborator requirement
  jig specialize-slot <caller>  Give one caller slot its own child Binding
  jig check [--diff]         Check the working project's composition before review
  jig review [project]       Review changes and approve an exact revision
  jig run [target]           Choose or run a reviewed Flow or Binding
  jig explore [target]       Explore reviewed workflows and run with new input
  jig inspect [target]       Show the approved targets or a target's interface
  jig views [operation]      Inspect or manage retained application views
  jig attempt <operation>    Use the installed application execution boundary
  jig completion <shell>     Print shell completion for bash, zsh, or fish
  jig import-contract <jig:name|file|npm:package> <directory>  Copy an offline contract bundle
  jig --version             Print the installed version

Start here:
  jig init hello-jig
  cd hello-jig
  jig check
  jig review --allow-resolution-network
  jig run flow:flows/hello --input '"Ada"'

${VERIFICATION_HELP}

Command options and examples:
  jig <command> --help
Guide: https://jig.md/start/`

const COMMAND_HELP = {
  check: `Usage: jig check [--diff] [--json]

Capture the working project, evaluate its declarations in containment, and link its
configured targets. Success establishes linked configuration only.
No dependency installation, recipe preparation, approval or method execution.

  --diff  Show configured changes since the last local approval. Requires approval.
  --json  Emit one JSON result on success. Diagnostics go to stderr.

The diff compares target packages, caller slot selections, settings and the
entrypoint target. Source behavior and execution authority remain unchecked.`,
  explore: `Usage: jig explore [target] [--timeout DURATION] [--verification MODE]

Open the reviewed application map before starting a Run. Select a workflow,
enter JSON input, and start its ordinary contained Run from the browser.
The Run opens in its own read-only inspector; the explorer keeps your draft.

An explicit target accepts flow:<path>, npm:<package>, or binding:<id>.
Without a target, the reviewed entrypoint's workflow is selected when present.
Entrypoint input and file defaults are not applied: browser input is explicit.
Review source changes with jig review before running them.

Workflows needing unbound local input files or required channels remain
inspectable and show their existing jig run or composed-Flow requirements.
Writable outputs use Jig's ordinary fresh temporary result packet.

  --timeout DURATION  Execution deadline for each Run (default: 30s; maximum: 24h)
  --verification MODE Startup verification for each Run: cached, strict, or fast

One Run is owned at a time. Starting another closes the previous settled
inspector. Close explorer or Ctrl-C stops active work and waits for cleanup.
Closing an individual Run inspector affects presentation only.
Requires terminal stderr. No workflow starts merely by opening the explorer.

Examples:
  jig explore
  jig explore binding:repair --timeout 2m

${VERIFICATION_HELP}`,
  views: `Usage: jig views [list|context|receipt|remove|reset] [options]

  list [--definition ID [--instance KEY]] [--display plain|web] [--json]
  context [--json]
  receipt --request ID --generation GENERATION [--json]
  remove --definition ID --instance KEY --expected-revision REVISION [--json]
  reset --generation GENERATION [--json]

Context creates presentation storage and returns opaque publication metadata.
Receipt recovery returns the original acceptance without reinstalling removed material.
Reset invalidates older contexts. Close inspection leaves retained material intact.`,
  attempt: `Usage: jig attempt <inspect|prepare|submit|lookup|cancel|reconcile|result|export> --json
       jig attempt export --run RUN_ID --out DIR

The --json form reads one bounded JSON request envelope from stdin and writes
machine records to stdout. The application client uses this same boundary.
Requests contain protocolVersion: 1, operation, and request. Tickets and input
belong in stdin, never command arguments. This command does not approve source.

prepare captures the complete approved request without starting work. Durable
applications must save the returned ticket before submit. submit owns its finite
foreground connection; keep stdin open until its terminal record. Closing the
owning connection requests cancellation, not detached execution. A duplicate
observer cannot cancel the original owner merely by disconnecting.

lookup and result only read retained facts. cancel requests revocation; it does
not undo remote effects or acknowledge cleanup. reconcile tries to recover the
original older owner without submitting work. export publishes retained bytes
without executing the Flow. Expired or unavailable history is not permission
to retry. Use @jigging/jig/client for typed application integration.

From the original project directory, use export --run with the Run ID from
the result and a fresh destination. This recovers retained final output from
a successful, cleaned-up Run that requested a packet. It writes a JSON receipt.

Example:
  jig attempt lookup --json < lookup-request.json`,
  new: `Usage: jig new <name> [--use <slot=jig:name|slot=descriptor.json|slot=npm:package>]...

Create flows/<name> in the current Jig project. Names use lowercase letters,
digits and hyphens. Existing files are never replaced. The Flow uses the SDK
dependency declared by the project's package.json, or Jig's tested SDK version.
No installation, network, approval, source evaluation or execution occurs.

Example:
  $ jig new summarize

With a collaborator:
  $ jig new worker --use agent=jig:agent-run
--use copies the selected complete contract bundle into contracts/<slot> and
declares uses.<slot>. Repeat for up to 16 distinct slots. Descriptor paths are
relative to this project; jig: names select the installed standard library.
Browse it with jig import-contract --list. npm sources must already be installed in its tree
or an ancestor. Edit FLOW.ts to call the slots; providers and grants stay separate.
Review project membership in jig.ts if you use explicit arrays rather than discover().`,
  'add-use': `Usage: jig add-use <package-path> <slot>
       jig add-use <package-path> <slot>=<source> [--optional]

Declare a slot in the existing FLOW.meta.json. Run from the project root with
an exact local code package path. Use a slot name alone for an uncontracted
slot. With =<source>, Jig copies a named invocation agreement into
contracts/<slot>. Sources are jig:name, a descriptor file, or npm:package from
an existing installation.
Use --optional after slot=source to let the caller run without a selected collaborator.
The optional form requires a named invocation agreement.

  $ jig add-use flows/worker local-review
  $ jig add-use flows/worker review=./flows/editor/FLOW.contract.json
  $ jig add-use flows/worker review=./flows/editor/FLOW.contract.json --optional

Edit the caller and configure the slot in the project, then run jig check
and jig review.`,
  types: `Usage: jig types <package-path> | jig types --project

Select one project-relative package directory containing FLOW.ts. Print a
TypeScript declaration from its invocation contract, settings schema and child calls.
With --project, use contained declaration evaluation and link the working tree.
Print a declaration for Binding package selections, declared slots, and settings.
Both forms write the declaration to stdout. Run from the project root.

Examples:
  $ jig types flows/worker > flows/worker/FLOW.calls.d.ts
  $ jig types --project > jig.types.d.ts`,
  completion: `Usage: jig completion <bash|zsh|fish>

Print a completion script; Jig does not modify your shell configuration.
Load the script in your shell, or save it in that shell's completion directory.

Bash:
  $ source <(jig completion bash)
Zsh (after compinit):
  $ source <(jig completion zsh)
Fish:
  $ jig completion fish | source

The scripts use \`jig completion targets [prefix]\` to read approved selectors.
Lookup never evaluates source, checks providers, prepares dependencies or approves work.`,
  'specialize-slot': `Usage: jig specialize-slot binding:<caller> --slot <slot> --as <name> --select <child-slot>=<target>

Copy the Binding explicitly selected by the caller slot. Change one child
selection in the copy, then point the caller slot to it. The target accepts
flow:<path>, npm:<package>, or binding:<id> from the current configuration.

  jig specialize-slot binding:offer --slot sample --as offer-sample --select review=binding:editor

Run from the project root. Both Bindings must be standalone defineBinding
calls with literal values. Jig adds the copy to a literal bindings array
in a standalone defineJig declaration, or leaves discovery in place.
Inspect the reported paths and review before running the new configuration.`,
  'import-contract': `Usage: jig import-contract <jig:name|descriptor.json|npm:package> <new-directory>
       jig import-contract --list

Copy a local descriptor or an explicitly selected installed package's invocation
contract and referenced channel agreements into a new directory. An npm:package
selector resolves from the destination's parent toward its ancestors, so member-
local and project-root installations use the same command. Bytes and relative
paths are preserved.
Use jig:name for Jig's standard library of agreements, included in this installation.
List the available names with --list. Each imported bundle includes its license.
The source is validated without importing code, fetching, or approving work.
The destination parent must exist; existing destinations are never replaced.

Example:
  jig import-contract jig:agent-run flows/worker/contracts/agent-run`,
  inspect: `Usage: jig inspect [flow:path|binding:id] [--json]
       jig inspect --flow [target | path | --package PATH | --all] [--topology] [--approved] [--json]
       jig inspect --flow --find TEXT [--approved]
       jig inspect --flow --snapshot
       jig inspect --flow --compare BASELINE [--all]
       jig inspect --result DIRECTORY [--display plain|tui|web | --calls] [--json]
       jig inspect --result EARLIER --compare LATER [--display web | --json]

List the current project's approved targets, or show one target's retained
input/result schemas, settings, child slots, capabilities, files and channels.

Compare the last approval with the current local execution environment.
Changed environments require review; unverifiable environments remain unchecked.
Ordinary inspection and --approved read retained state without source evaluation.
--flow captures current source and evaluates declarations in containment.
No installation, provider requests, recovery, approval or project-state writes.
Ordinary approval inspection does not compare visible source.
Launch readiness and remote provider availability remain unchecked.

  --json     Emit JSON even in a terminal
             Piped output is JSON except for source reports and saved comparisons
  --flow     Explain supported source behavior as Markdown, including when piped
             A target retains callers, their other slots and shared package uses
  --all      With --flow: include every target, or every changed path in a comparison
  --package PATH  With --flow: find configured uses and callers. A bare package path also works.
  --find TEXT     With --flow: find handoffs by name, slot or Flow description
  --topology With --flow: emit configured connections
  --approved With --flow: use the last locally approved configuration
  --snapshot With --flow: emit a machine baseline for the complete application
  --compare BASELINE  With --flow: show current behavior changes from that baseline
  --compare LATER     With --result: compare recorded calls in two saved packets
  --result DIRECTORY  Inspect a saved packet without approval or new execution
  --calls             Show recorded child calls and application outcomes
  --display MODE      For saved results: plain (default), tui or web

Saved results are local recorded claims. Files are captured once and checked
against the recorded manifest; matching hashes do not authenticate the report.
No project, provider, verification setting or execution support is acquired.
Runs with --record-calls can retain bounded child-call evidence. Inspection exits 0
for valid consistent evidence (including failed Runs), 1 for unreadable/invalid
evidence, incomplete files or output failure, and 2 for external interruption.

Examples:
  jig inspect
  jig inspect flow:flows/hello
  jig inspect binding:repair --json
  jig inspect --result ./result-packet --display tui
  jig inspect --result ./yesterday --compare ./today
  jig inspect --result ./result-packet --display web

${VERIFICATION_HELP}`,
  init: `Usage: jig init [directory] [--bare] [--agent [codex|claude]]
       jig init [directory] --starter kitchen-shifts

Create an editable project and greeting Flow in the current directory by default.
A named destination creates a new directory. No installation, network
requests, approval, or execution happens during initialization.

  --bare     Omit the greeting; an explicit --agent still creates its starter
  --starter kitchen-shifts  Build a weekend kitchen roster

Examples:
  $ jig init
  $ jig init hello-jig

For the kitchen shifts example:
  $ jig init kitchen --starter kitchen-shifts

With an ordinary Agent:
  $ jig init my-app --agent codex
Use --agent without a client for an interactive choice. It writes a visible
dependency, Binding and default selection; client installation and authority
approval remain separate. Without --agent the greeting needs no Agent.
In-place initialization requires the scaffold paths to be available.`,
  review: `Usage: jig review [project] [--source-root DIRECTORY]... [--agent codex|claude] [--generate-contracts] [--allow-resolution-network] [--yes] [--allow-authority-changes] [--details]

Capture source, prepare dependencies, show changes, then ask for approval.
The project defaults to the current directory. This command has side effects:
it retains private snapshots and, after approval, updates jig.lock.

  --allow-resolution-network  Permit fresh resolution for missing dependency locks
  --source-root DIRECTORY     Capture an additional mounted workspace dependency root
                             Repeat for each root, relative to the current directory
  --yes                      Approve the displayed revision without a prompt
  --allow-authority-changes   Also approve new or changed resource grants
  --details                  Show complete policy and retained setup details
  --agent CLIENT             Select codex or claude for unpinned ACP grants for this review
  --generate-contracts                 Generate contracts with Jig's bundled TypeSpec tool
                             Writes managed companions before Run approval

Examples:
  jig review
  jig review --allow-resolution-network
  jig review ./my-project --yes
  jig review ./apps/demo --source-root ./packages/helper

Resolution can contact dependency-selected public or private-network services
before graph validation. Requests cannot be undone by declining approval.
--yes alone does not approve new resource authority or resolution networking.
Review shows which targets can run. Missing Agent prerequisites block affected targets.
Diagnostics identify the captured source setting and detected executable options.
Omit client in an ACP grant to select an Agent during interactive review.
--agent CLIENT selects only unpinned ACP grants, leaving source
unchanged. Explicit client pins and their model or retention requirements stay intact.
Set ${PRIVATE_AGENT_PREFERENCE_ENV}=codex or claude in your operator environment to remember a choice.
Unset it to clear the preference. --agent takes precedence for one review.
Run uses the approved client and code together; review never rewrites grants.
Supplied locks stay frozen; stale locks must be updated explicitly.
Set ${PRIVATE_BUN_HTTPS_PROXY_ENV} to route the fixed installer's HTTPS requests.

Review defaults to ${DEPENDENCY_PREPARATION_LIMIT_POLICY.default.maxPreparations} distinct dependency preparations.
For larger libraries, set limits.dependencies.maxPreparations in jig.ts
or ${DEPENDENCY_PREPARATION_LIMIT_POLICY.environment.maxPreparations}.
The supported range is ${DEPENDENCY_PREPARATION_LIMIT_POLICY.minimum}-${DEPENDENCY_PREPARATION_LIMIT_POLICY.maximum.maxPreparations}. Exported environment values take precedence.
Aggregate byte and time limits still apply. See https://jig.md/reference/limits.

--source-root selects additional directories inside the enclosing Bun workspace.
Paths may be absolute or relative to the invocation directory.
The optional [project] operand does not change path resolution.
The selected project root already has source authority. Each additional root
must be selected explicitly on every review that needs it. Unselected nested
mounts and links remain refused. Flow directories inside the project keep their
existing capture boundary. This option grants no network or Run filesystem access.
At most ${PRIVATE_WORKSPACE_SOURCE_ROOT_LIMIT} roots are accepted, each at most ${PRIVATE_WORKSPACE_SOURCE_ROOT_PATH_BYTES} UTF-8 bytes.

${VERIFICATION_HELP}`,
  run: `Usage: jig run [flow:path|npm:package|binding:id] [options]

Run an exact reviewed target in the current project.
On a terminal, Jig offers review on first use or when reviewed inputs change.
Approval defaults to no. Fresh dependency resolution asks separately.
Scripts and explicit machine output use only retained approval.
Omit the target to use the approved project entrypoint and its default arguments.
Your options override its defaults. An explicit target uses no entrypoint defaults.
Without an entrypoint, terminals offer a chooser and scripts require a target.
Unavailable alternatives remain unavailable until a new review approves them.

  --json             Emit exact JSON/NDJSON even in a terminal
  --input JSON|@FILE  Supply JSON inline or from a file (default: {})
  --attach NAME=DIR   Capture a declared read attachment; repeat for each name
  --select NAME=FILE  Select a relative file within an attachment; repeat as needed
  --out DIR          Choose a new result directory (file outputs default to temp)
  --record-calls     Include bounded child-call evidence in the result and any packet
  --receive CHANNEL  Stream a declared output channel; repeat for distinct names
  --updates off      Disable automatic Flow updates on terminal stderr
  --display MODE     Select auto (default), plain, tui or web
  --display-bundle NAME=FILE  Retain one selected final application display bundle
  --timeout DURATION Set the execution deadline (default: 30s; maximum: 24h)
                     Units: ms, s, m, h. Cleanup still runs after the deadline.

Examples:
  jig run flow:flows/hello --input '"Ada"'
  jig run binding:repair --input @issue.json --attach source=./src --out ./review
  jig run binding:worker --receive progress --timeout 2m
  With a reviewed project entrypoint:
  jig run --display web

Ctrl-C cancels owned work and waits for cleanup. Repeating a run starts new work.
Auto opens TUI in suitable interactive terminals; otherwise it uses ordinary output.
q asks before leaving TUI; Escape returns within it. Use --display plain for logs.
Terminal stdout shows readable results and live channel text. Redirect stdout or
use --json for JSON (NDJSON with --receive). Diagnostics and status use stderr.
Scripts should check the result and exit status.
File outputs default to a fresh temporary packet; Jig reports its path on stderr.
Temporary storage may be cleared. Use --out DIR to keep a packet in a chosen location.
Web prints a private local browser link on terminal stderr after work starts.
Close inspection leaves running work alone; settled inspection has no idle expiry.
--json and --receive take precedence. --updates off suppresses automatic Flow views.

${VERIFICATION_HELP}`,
} as const

const RESOLUTION_WARNING =
  'Bun may contact dependency-selected public or private-network services before graph validation; requests cannot be undone, and unsupported dependencies may still fail. Applies only to this review; Runs gain no network access.'

const textDecoder = new TextDecoder()

/** Private injection seam until the installed host owns project acquisition. */
export interface PrivateCliCommandHost {
  readonly prepareRun?: typeof preparePrivateCliRun
  readonly inspectRunApproval?: (
    project: string,
    signal?: AbortSignal,
  ) => Promise<{ readonly approval: string; readonly current: boolean } | undefined>
  readonly generateProjectTypes?: (
    project: string,
    signal?: AbortSignal,
  ) => ReturnType<typeof generateProjectTypes>
  readonly specializeSlot?: (
    project: string,
    request: SlotSpecialization,
    signal?: AbortSignal,
  ) => ReturnType<typeof specializeWorkingSlot>
  readonly inspectFlow?: (
    project: string,
    options: FlowInspectionOptions,
    signal?: AbortSignal,
  ) => ReturnType<typeof inspectWorkingFlow>
  readonly inspectFlowReport?: (
    project: string,
    options: FlowInspectionOptions,
    signal?: AbortSignal,
  ) => Promise<WorkingFlowReport>
  acquire(
    project: string,
    options?: {
      readonly expectedAdmissionDigest?: string
      readonly runTimeoutMs?: number
      readonly files?: PrivateRootRunFiles
      readonly channelOutput?: PrivateRunChannelOutput
      readonly sourceRoots?: readonly string[]
      readonly allowResolutionNetwork?: boolean
      readonly confirmResolutionNetwork?: (path: string) => Promise<boolean>
      readonly onApproval?: (digest: string) => void
      readonly onResolution?: (packagePath: string) => void
      readonly onNotice?: (text: string) => void
      readonly onStage?: (stage: string) => void
      readonly onAgentReadiness?: (report: PrivateAgentReadinessReport) => void
      readonly agentOverride?: NativeAcpClient
      readonly onAgentSelection?: () => Promise<NativeAcpClient | undefined>
      readonly generateContracts?: boolean
      readonly onGeneration?: (packagePath: string, files: readonly string[]) => void
    },
  ): Promise<ProjectSession>
  readonly delivery?: PrivateDeliveryConnection
  pause?(milliseconds: number): Promise<void>
}

export interface PrivateCliOptions {
  /** The installed launcher supplies a fresh ordinary command for each explorer Run. */
  readonly exploreLaunch?: PrivateExploreLaunch
  readonly onWebDisplay?: (url: string) => Promise<void>
  readonly onRunSettled?: PrivateProgressLifetime['onRunSettled']
  readonly webAssets?: WebAssets
  readonly presentationDeadline?: number | undefined
  readonly dashboardInputStream?: typeof process.stdin
  readonly standardContractDirectory?: string
  readonly expectedAdmissionDigest?: string
  readonly inspectEnvironment?: PrivateInspectionEnvironmentCheck
  /** Installed owner handoff only; never changes root admission authority. */
  readonly runArgumentsPrepared?: boolean
  readonly host?: PrivateCliCommandHost
  readonly currentDirectory?: string
  readonly signal?: AbortSignal
  readonly interactive?: boolean
  readonly terminalOutput?: boolean
  readonly terminalError?: boolean
  readonly writeStderr?: (text: string) => Promise<void>
  readonly confirm?: (prompt: string, signal?: AbortSignal) => Promise<boolean>
  readonly answer?: (prompt: string, signal?: AbortSignal) => Promise<string>
  readonly writeOutput?: (text: string) => void
  readonly writeRecord?: (text: string) => Promise<void>
  readonly writeError?: (text: string) => void
  readonly attemptInputStream?: Readable
  /** Installed composition seam; the application client never receives this host. */
  readonly executeAttempt?: <V extends AttemptVerb>(input: {
    readonly operation: V
    readonly request: AttemptRequests[V]
    readonly host: PrivateCliCommandHost
    readonly currentDirectory: string
    readonly clientClosed: AbortSignal
    readonly signal?: AbortSignal
    readonly writeRecord: (record: JsonValue) => Promise<void>
  }) => Promise<number>
}

interface CliRuntime {
  readonly standardContractDirectory?: string
  expectedAdmissionDigest?: string
  readonly inspectEnvironment?: PrivateInspectionEnvironmentCheck
  readonly humanOutput: boolean
  readonly outputColor: boolean
  readonly outputColumns: number
  readonly terminalError: boolean
  readonly progress: PrivateCliProgress
  readonly host: PrivateCliCommandHost
  readonly currentDirectory: string
  readonly signal?: AbortSignal
  readonly interactive: boolean
  readonly dashboardInput: boolean
  readonly dashboardInputStream: typeof process.stdin
  readonly confirm: (prompt: string, signal?: AbortSignal, output?: Writable) => Promise<boolean>
  readonly answer: (prompt: string, signal?: AbortSignal, output?: Writable) => Promise<string>
  readonly writeOutput: (text: string) => void
  readonly writeRecord: (text: string) => Promise<void>
  readonly writeError: (text: string) => void
  readonly writeDiagnostic: (text: string) => void
  readonly writeNotice: (text: string) => void
  readonly writeReview: (text: string) => Promise<void>
}

export async function main(
  arguments_: readonly string[] = process.argv.slice(2),
  options: PrivateCliOptions = {},
): Promise<number> {
  const runtime = cliRuntime(options)
  let code: number
  let presentationCloseFailed = false
  try {
    code = await executeCommand(arguments_, options, runtime)
  } finally {
    try {
      await runtime.progress.closeWorkspace()
    } catch {
      presentationCloseFailed = true
    } finally {
      runtime.progress.close()
    }
  }
  try {
    await runtime.progress.flush()
  } catch {
    return privateCliSavedResultInspection(arguments_) ? (runtime.signal?.aborted ? 2 : 1) : 2
  }
  return presentationCloseFailed ? (privateCliSavedResultInspection(arguments_) ? 1 : 2) : code
}

async function executeCommand(
  arguments_: readonly string[],
  options: PrivateCliOptions,
  runtime: CliRuntime,
): Promise<number> {
  if (arguments_.length === 1 && arguments_[0] === '--version') {
    runtime.writeOutput(`${manifest.version}\n`)
    return 0
  }
  if (isHelpRequest(arguments_)) {
    runtime.writeOutput(
      `${arguments_.length === 1 ? HELP : COMMAND_HELP[arguments_[0] as keyof typeof COMMAND_HELP]}\n`,
    )
    return 0
  }
  if (arguments_.length === 0) {
    runtime.writeOutput(`${HELP}\n`)
    return 0
  }

  try {
    if (runtime.host.inspectRunApproval && privateCliInteractiveRun(arguments_, options)) {
      await checkProjectJigRequirement(runtime.currentDirectory)
      const observed = await runtime.host.inspectRunApproval(
        runtime.currentDirectory,
        runtime.signal,
      )
      runtime.signal?.throwIfAborted()
      if (observed?.current) {
        runtime.expectedAdmissionDigest = observed.approval
      } else {
        const code = await executeReview(['review'], runtime, {
          arguments: arguments_,
          onApproval: (digest) => {
            runtime.expectedAdmissionDigest = digest
          },
        })
        if (code !== 0) return code
        if (runtime.expectedAdmissionDigest === undefined)
          throw new PrivateAttemptError(
            'APPROVAL_CHANGED',
            'The review did not return an exact approval.',
          )
      }
      options = { ...options, expectedAdmissionDigest: runtime.expectedAdmissionDigest }
    }
    const prepared = await privateCliPrepareArguments(arguments_, options)
    if ('exitCode' in prepared) return prepared.exitCode
    arguments_ = prepared.arguments
    if (runtime.expectedAdmissionDigest === undefined && prepared.admissionDigest !== undefined)
      runtime.expectedAdmissionDigest = prepared.admissionDigest
    if (arguments_[0] === 'import-contract') return await executeImportContract(arguments_, runtime)
    if (arguments_[0] === 'add-use') return await executeAddUse(arguments_, runtime)
    if (arguments_[0] === 'init') return await executeInit(arguments_, runtime)
    if (arguments_[0] === 'new') return await executeNew(arguments_, runtime)
    if (arguments_[0] === 'types') return await executeTypes(arguments_, runtime)
    if (arguments_[0] === 'specialize-slot') return await executeSpecializeSlot(arguments_, runtime)
    if (arguments_[0] === 'check') return await executeCheck(arguments_, runtime)
    if (arguments_[0] === 'completion') return await executeCompletion(arguments_, runtime)
    if (arguments_[0] === 'attempt') return await executeAttempt(arguments_, options, runtime)
    if (arguments_[0] === 'review') return await executeReview(arguments_, runtime)
    if (arguments_[0] === 'explore')
      return await privateExecuteExplore(arguments_, {
        currentDirectory: runtime.currentDirectory,
        terminalError: runtime.terminalError,
        assets: options.webAssets ?? webAssets,
        ...(options.exploreLaunch === undefined ? {} : { launch: options.exploreLaunch }),
        ...(runtime.signal === undefined ? {} : { signal: runtime.signal }),
        ...(options.presentationDeadline === undefined
          ? {}
          : { presentationDeadline: options.presentationDeadline }),
        writeError:
          options.writeStderr ??
          ((text) => {
            // A launch capability must bypass progress journals and diagnostics.
            if (options.writeError) options.writeError(text)
            else process.stderr.write(text)
          }),
      })
    if (arguments_[0] === 'run') return await executeRun(arguments_, runtime)
    if (arguments_[0] === 'inspect') return await executeInspect(arguments_, runtime)
    if (arguments_[0] === 'views') {
      const code = await privateExecuteViews(arguments_, {
        currentDirectory: runtime.currentDirectory,
        humanOutput: runtime.humanOutput,
        terminalError: runtime.terminalError,
        ...(runtime.signal ? { signal: runtime.signal } : {}),
        ...(runtime.progress.lifetime.presentationDeadline === undefined
          ? {}
          : { presentationDeadline: runtime.progress.lifetime.presentationDeadline }),
        assets: options.webAssets ?? webAssets,
        writeRecord: runtime.writeRecord,
        writeError: runtime.writeError,
      })
      runtime.signal?.throwIfAborted()
      return code
    }
    runtime.writeError(
      renderDiagnostic(
        'JIG_UNKNOWN_COMMAND',
        `Unknown command ${asciiJsonString(arguments_[0]!.slice(0, 128))}.${spellingHint(arguments_[0]!, Object.keys(COMMAND_HELP))}\n\nHelp:\n  $ jig --help`,
        'Error: Unknown command',
      ),
    )
    return 2
  } catch (error) {
    if (runtime.signal?.aborted) {
      runtime.writeError(
        renderDiagnostic(
          'JIG_COMMAND_INTERRUPTED',
          'The command was interrupted. Inspect any result and completed steps before starting new work. Cancellation does not undo completed effects.',
        ),
      )
      return 2
    }
    return renderFailure(error, runtime)
  }
}

function parseUnresolvedRun(arguments_: readonly string[]): ReturnType<typeof parseRun> {
  return arguments_[1] !== undefined && !arguments_[1].startsWith('-')
    ? parseRun(arguments_)
    : parseRun(['run', 'flow:flows/placeholder', ...arguments_.slice(1)], true)
}

/** Machine output, redirected terminals and inherited pins cannot approve. */
export function privateCliInteractiveRun(
  arguments_: readonly string[],
  options: PrivateCliOptions,
): boolean {
  if (
    arguments_[0] !== 'run' ||
    isHelpRequest(arguments_) ||
    options.runArgumentsPrepared ||
    options.expectedAdmissionDigest !== undefined ||
    !(
      options.interactive ??
      (process.stdin.isTTY === true &&
        process.stdout.isTTY === true &&
        process.stderr.isTTY === true)
    )
  )
    return false
  try {
    const parsed = parseUnresolvedRun(arguments_)
    return !parsed.json
  } catch {
    return false
  }
}

/** Resolve reviewed invocation and output once, before host/command-owner acquisition. */
export async function privateCliPrepareArguments(
  arguments_: readonly string[],
  options: PrivateCliOptions = {},
): Promise<{ arguments: readonly string[]; admissionDigest?: string } | { exitCode: number }> {
  if (!isHelpRequest(arguments_) && ['review', 'new'].includes(arguments_[0] ?? '')) {
    try {
      const cwd = options.currentDirectory ?? process.cwd()
      const directory = arguments_[0] === 'review' ? parseReview(arguments_, cwd).project : cwd
      await checkProjectJigRequirement(directory)
    } catch (error) {
      return { exitCode: renderFailure(error, cliRuntime(options)) }
    }
  }
  if (arguments_[0] !== 'run' || isHelpRequest(arguments_)) return { arguments: arguments_ }
  const runtime = cliRuntime(options)
  try {
    const explicit = arguments_[1] !== undefined && !arguments_[1].startsWith('-')
    if (options.runArgumentsPrepared) {
      if (!explicit)
        throw new CliDiagnostic(
          'JIG_COMMAND_UNAVAILABLE',
          'The retained Run selection is invalid. No Flow was started. Start a fresh jig run command.',
          2,
        )
      parseRun(arguments_)
      return { arguments: arguments_ }
    }
    if (explicit && parseRun(arguments_).output !== undefined) return { arguments: arguments_ }
    // The placeholder is only syntax validation; it is never dispatched.
    if (!explicit) parseRun(['run', 'flow:flows/placeholder', ...arguments_.slice(1)], true)
    let admissionDigest: string | undefined
    let writableTargets: readonly string[] = []
    let snapshot: Record<string, JsonValue>
    try {
      snapshot = (await inspectPrivateApprovedProject(
        runtime.currentDirectory,
        undefined,
        undefined,
        !explicit,
        (digest, writable) => {
          admissionDigest = digest
          writableTargets = writable
        },
      )) as Record<string, JsonValue>
    } catch {
      throw new CliDiagnostic(
        'JIG_INSPECTION_UNAVAILABLE',
        'The approved Run selection could not be read safely. No Flow was started. If a review is in progress, wait and retry; otherwise diagnose the project state:\n\n  $ jig review',
        2,
      )
    }
    if (
      options.expectedAdmissionDigest !== undefined &&
      admissionDigest !== options.expectedAdmissionDigest
    )
      throw new PrivateAttemptError('APPROVAL_CHANGED', 'Approval changed before Run selection.')
    const prepare = async (effective: readonly string[]) => {
      const parsed = parseRun(effective)
      const selector =
        parsed.target.kind === 'flow'
          ? flowSelector(parsed.target.path)
          : `binding:${parsed.target.id}`
      let prepared = effective
      if (parsed.output === undefined && writableTargets.includes(selector)) {
        let destination: string
        try {
          const parent = await realpath(tmpdir())
          if (!(await lstat(parent)).isDirectory())
            throw new Error('temporary parent is not a directory')
          destination = resolve(parent, `jig-result-${randomBytes(16).toString('hex')}`)
          if (Buffer.byteLength(destination) > 4096) throw new Error('output path limit')
        } catch {
          throw new CliDiagnostic(
            'JIG_RUN_FILES_INVALID',
            'Temporary output storage is unavailable. No Flow was started. Add --out ./result-packet to the same invocation, preserving its target and inputs. Choose a new directory with an existing supported parent.',
            1,
          )
        }
        prepared = [...effective, '--out', destination]
      }
      return {
        arguments: prepared,
        ...(admissionDigest === undefined ? {} : { admissionDigest }),
      }
    }
    if (explicit) return await prepare(arguments_)
    if (typeof snapshot.entrypoint === 'string') {
      const effective = resolveProjectEntrypoint(
        snapshot.entrypoint,
        arguments_.slice(1),
        runtime.currentDirectory,
      )
      return await prepare(effective)
    }
    parseRun(['run', 'flow:flows/placeholder', ...arguments_.slice(1)])
    const targets = approvedTargets(snapshot, true)
    const unavailable = approvedTargets(snapshot).filter(({ available }) => !available)
    if (unavailable.length)
      runtime.writeError(
        `Unavailable alternatives: ${unavailable.map(({ target }) => asciiJsonString(target)).join(', ')}. Correct their reported setup and review again.\n\n  $ jig review\n\n`,
      )
    if (targets.length === 0)
      throw new CliDiagnostic(
        'JIG_TARGET_NOT_FOUND',
        unavailable.length
          ? 'No reviewed targets can run with this configuration. No Flow was started. Correct the reported setup, then review again:\n\n  $ jig review'
          : 'No approved targets. Review your project first. No Flow was started.\n\n  $ jig review',
        1,
      )
    if (!runtime.interactive)
      usage(
        'run',
        'An exact target is required without a project entrypoint or interactive terminal. List approved targets:\n\n  $ jig inspect',
      )
    runtime.writeError(
      `Choose a reviewed target\n\n${targets
        .map(
          ({ target, description }, index) =>
            `  ${index + 1}. ${asciiJsonString(target)}${description ? ` — ${asciiJsonString(description)}` : ''}`,
        )
        .join('\n')}\n\nThis runs the approved revision, not unreviewed edits.\n`,
    )
    const answer = (await runtime.answer('Target number (empty cancels): ', runtime.signal)).trim()
    runtime.signal?.throwIfAborted()
    if (answer === '') {
      runtime.writeError('No target selected. No Flow was started.\n')
      return { exitCode: 1 }
    }
    const index = /^[1-9][0-9]*$/.test(answer) ? Number(answer) - 1 : -1
    const target = targets[index]
    if (target === undefined) usage('run', 'Choose a listed target number. No Flow was started.')
    return await prepare(['run', target.target, ...arguments_.slice(1)])
  } catch (error) {
    if (runtime.signal?.aborted) {
      runtime.writeError('Target selection cancelled. No Flow was started.\n')
      return { exitCode: 2 }
    }
    return { exitCode: renderFailure(error, runtime) }
  } finally {
    runtime.progress.close()
  }
}

async function executeCompletion(
  arguments_: readonly string[],
  runtime: CliRuntime,
): Promise<number> {
  if (arguments_[1] === 'targets' && arguments_.length <= 3) {
    const prefix = arguments_[2] ?? ''
    try {
      const targets = approvedTargets(
        await inspectPrivateApprovedProject(runtime.currentDirectory),
        true,
      )
      await runtime.writeRecord(
        targets
          .filter(({ target }) => target.startsWith(prefix))
          .map(({ target }) => target)
          .join('\n') + (targets.some(({ target }) => target.startsWith(prefix)) ? '\n' : ''),
      )
      return 0
    } catch {
      return 1
    } // Shell completion stays quiet and never repairs state.
  }
  const script = arguments_.length === 2 ? completionScript(arguments_[1]!) : undefined
  if (script === undefined) usage('completion', 'Choose bash, zsh, or fish.')
  await runtime.writeRecord(script)
  return 0
}

async function executeNew(arguments_: readonly string[], runtime: CliRuntime): Promise<number> {
  const name = arguments_[1]
  if (name === undefined || name.startsWith('-'))
    usage('new', 'Supply one Flow name, optionally followed by --use slot=source.')
  const uses: { slot: string; source: string }[] = []
  for (let index = 2; index < arguments_.length; index += 2) {
    const declaration = arguments_[index + 1]
    if (arguments_[index] !== '--use' || declaration === undefined || declaration.startsWith('-'))
      usage('new', 'Use --use slot=source for each selected collaborator contract.')
    const separator = declaration.indexOf('=')
    if (separator <= 0 || separator === declaration.length - 1)
      usage('new', 'Use --use slot=source with a local descriptor or installed npm package.')
    uses.push({ slot: declaration.slice(0, separator), source: declaration.slice(separator + 1) })
  }
  try {
    const path = await createFlow(
      runtime.currentDirectory,
      name,
      uses,
      runtime.signal,
      runtime.standardContractDirectory,
    )
    runtime.writeOutput(
      `Created Flow ${asciiJsonString(path)}.\n\nNext:\n  Edit ${path}/FLOW.ts.\n  If jig.ts uses explicit membership, add ${asciiJsonString(path)}.\n  jig review --allow-resolution-network\n  jig run ${shellWord(`flow:${path}`)}\n\nNo dependencies installed or execution approved.\n`,
    )
    return 0
  } catch (error) {
    if (error instanceof ProjectInitError) {
      runtime.writeError(renderDiagnostic(error.code, error.message))
      return error.kind === 'invalid' ? 1 : 2
    }
    if (error instanceof CheckError) {
      const location =
        error.path === undefined ? '' : `Location: ${asciiJsonString(error.path.slice(0, 1024))}. `
      runtime.writeError(
        renderDiagnostic(
          error.code,
          `Flow creation failed. ${location}${asciiJsonString(error.message.slice(0, 2048))} No Flow was published. Check the selected contract source and try again.`,
        ),
      )
      return error.kind === 'invalid' ? 1 : 2
    }
    if (runtime.signal?.aborted) {
      runtime.writeError('Flow creation cancelled. Unpublished files were removed.\n')
      return 2
    }
    throw error
  }
}

async function executeAddUse(arguments_: readonly string[], runtime: CliRuntime): Promise<number> {
  const [, path, declaration, option] = arguments_
  const optional = option === '--optional'
  const separator = declaration?.indexOf('=') ?? -1
  if (
    (arguments_.length !== 3 && !(arguments_.length === 4 && optional)) ||
    path === undefined ||
    path.startsWith('-') ||
    declaration === undefined ||
    declaration.startsWith('-') ||
    separator === 0 ||
    separator === declaration.length - 1
  )
    usage('add-use', 'Specify one exact local Flow package path and one slot or slot=source.')
  const slot = separator === -1 ? declaration : declaration.slice(0, separator)
  try {
    const descriptor = await addFlowUse(
      runtime.currentDirectory,
      path,
      slot,
      separator === -1 ? undefined : declaration.slice(separator + 1),
      optional,
      runtime.signal,
      runtime.standardContractDirectory,
    )
    let subject = descriptor === undefined ? 'uncontracted slot ' : ''
    if (optional) subject = 'optional slot '
    const agreement = descriptor === undefined ? '' : ` using ${asciiJsonString(descriptor)}`
    runtime.writeOutput(
      `Declared ${subject}${asciiJsonString(slot)} in ${asciiJsonString(`${path}/FLOW.meta.json`)}${agreement}.\nEdit the caller to use the slot. Configure its target, then run jig check and jig review.\n`,
    )
    return 0
  } catch (error) {
    if (error instanceof CheckError) {
      const location =
        error.path === undefined ? '' : `\nLocation: ${asciiJsonString(error.path.slice(0, 1024))}`
      runtime.writeError(
        renderDiagnostic(error.code, asciiJsonString(error.message.slice(0, 2048)) + location),
      )
      return error.kind === 'invalid' ? 1 : 2
    }
    if (runtime.signal?.aborted) {
      runtime.writeError('Collaborator declaration cancelled before publication.\n')
      return 2
    }
    throw error
  }
}

async function executeTypes(arguments_: readonly string[], runtime: CliRuntime): Promise<number> {
  const path = arguments_[1]
  const project = path === '--project'
  if (arguments_.length !== 2 || path === undefined || (!project && path.startsWith('-')))
    usage('types', 'Specify --project or one project-relative Flow package directory.')
  const generate = project
    ? runtime.host.generateProjectTypes
    : (root: string, signal?: AbortSignal) => generateCallTypes(root, path, signal)
  if (generate === undefined)
    throw new CliDiagnostic(
      'JIG_TYPES_UNAVAILABLE',
      'Project types require the installed Jig declaration evaluator on a supported host.',
      2,
    )
  try {
    const declaration = await generate(runtime.currentDirectory, runtime.signal)
    runtime.signal?.throwIfAborted()
    await runtime.writeRecord(declaration)
    return 0
  } catch (error) {
    if (!(error instanceof CheckError)) throw error
    const invalidSource = error.kind === 'invalid'
    const location =
      error.path === undefined || error.path.startsWith('/')
        ? ''
        : ` at ${asciiJsonString(error.path.slice(0, 1024))}`
    const pointer =
      error.pointer === undefined ? '' : ` ${asciiJsonString(error.pointer.slice(0, 1024))}`
    const cause =
      (project ? evaluatorInspectionHint(error.code) : undefined) ??
      (invalidSource
        ? asciiJsonString(error.message.slice(0, 1024))
        : project
          ? 'Check the declarations, installed dependencies, and supported host setup.'
          : 'Could not capture the package safely. Check its location and readability.')
    const subject = project ? 'Binding types' : 'Flow types'
    const section = project ? 'type-check-binding-declarations' : 'type-check-a-flow'
    throw new CliDiagnostic(
      error.code,
      `Could not generate ${subject}${location}${pointer}. ${cause}\nNext step: https://jig.md/build/contracts#${section}`,
      invalidSource ? 1 : 2,
    )
  }
}

function parseSpecializeSlot(arguments_: readonly string[]): SlotSpecialization {
  const options = new Map<string, string>()
  const command = 'specialize-slot'
  for (let i = 2; i < arguments_.length; i += 2) {
    const flag = arguments_[i]!
    const value = arguments_[i + 1]
    if (
      !['--slot', '--as', '--select'].includes(flag) ||
      options.has(flag) ||
      value === undefined ||
      value.startsWith('-')
    )
      usage(command, 'Supply one --slot, --as, and --select child-slot=target.')
    options.set(flag, value)
  }
  const caller = arguments_[1]
  const selection = options.get('--select') ?? ''
  const separator = selection.indexOf('=')
  if (!caller?.startsWith('binding:') || separator < 1 || options.size !== 3)
    usage(
      command,
      'Supply an exact binding:<caller>, --slot, --as, and --select child-slot=target.',
    )
  try {
    const localName = (value: string) => {
      if (value.trim() !== value) throw new Error('invalid name')
      return bindingRef(value).id
    }
    const target = parseRunTargetSelector(selection.slice(separator + 1), 'new slot target')
    return {
      caller: localName(caller.slice(8)),
      slot: localName(options.get('--slot')!),
      name: localName(options.get('--as')!),
      childSlot: localName(selection.slice(0, separator)),
      target:
        target.kind === 'binding' ? 'binding:' + localName(target.id) : flowSelector(target.path),
    }
  } catch {
    usage(
      command,
      'Use LocalNames and an exact flow:<path>, npm:<package>, or binding:<id> selection.',
    )
  }
}

async function executeSpecializeSlot(
  arguments_: readonly string[],
  runtime: CliRuntime,
): Promise<number> {
  const request = parseSpecializeSlot(arguments_)
  if (runtime.host.specializeSlot === undefined)
    throw new CliDiagnostic(
      'JIG_SPECIALIZE_SLOT_UNAVAILABLE',
      'Run the installed Jig command on a host that supports working-tree inspection.',
      2,
    )
  try {
    const edit = await runtime.host.specializeSlot(
      runtime.currentDirectory,
      request,
      runtime.signal,
    )
    const name = 'binding:' + request.name
    runtime.writeOutput(
      [
        `Updated ${asciiJsonString(edit.callerPath)} slot ${request.slot}: ${edit.childSelector} → ${name}`,
        `Created ${asciiJsonString(edit.newPath)} from ${asciiJsonString(edit.childPath)}`,
        `  Slot ${request.childSlot}: ${asciiJsonString(edit.previous)} → ${asciiJsonString(request.target)}`,
        ...(edit.membershipPath === undefined
          ? []
          : [
              `Added ${asciiJsonString(edit.newPath)} to bindings in ${asciiJsonString(edit.membershipPath)}`,
            ]),
        '',
        `Inspect the new configuration with jig inspect --flow ${name}.`,
        'Review changed source with jig review before running it.',
        '',
      ].join('\n'),
    )
    return 0
  } catch (error) {
    if (
      error instanceof CheckError &&
      !['PROJECT_JIG_VERSION_MISMATCH', 'PROJECT_JIG_REQUIREMENT_INVALID'].includes(error.code)
    ) {
      const where =
        error.path === undefined ? '' : ` At ${asciiJsonString(error.path)}${error.pointer ?? ''}.`
      throw new CliDiagnostic(
        error.code.startsWith('SPECIALIZE_SLOT_')
          ? 'JIG_' + error.code
          : 'JIG_SPECIALIZE_SLOT_REFUSED',
        error.code.startsWith('SPECIALIZE_SLOT_')
          ? error.message + where
          : `${error.code}.${where} ${asciiJsonString(error.message.slice(0, 1024))} Inspect the working configuration and correct the reported source issue.`,
        error.kind === 'invalid' ? 1 : 2,
      )
    }
    throw error
  }
}

async function executeCheck(arguments_: readonly string[], runtime: CliRuntime): Promise<0> {
  const { diff, json } = parseCheck(arguments_)
  if (runtime.host.inspectFlow === undefined)
    throw new CliDiagnostic(
      'JIG_CHECK_UNAVAILABLE',
      'Checking working configuration requires the installed Jig declaration evaluator on a supported host.',
      2,
    )

  let working: JsonValue
  try {
    working = (
      await runtime.host.inspectFlow(runtime.currentDirectory, { all: true }, runtime.signal)
    ).topology
  } catch (error) {
    if (error instanceof CheckError) {
      if (['PROJECT_JIG_VERSION_MISMATCH', 'PROJECT_JIG_REQUIREMENT_INVALID'].includes(error.code))
        throw error
      const hint = evaluatorInspectionHint(error.code)
      const where =
        error.path === undefined
          ? ''
          : ` at ${asciiJsonString((error.path + (error.pointer ?? '')).slice(0, 1024))}`
      throw new CliDiagnostic(
        'JIG_CHECK_FAILED',
        hint === undefined
          ? `Working configuration check failed (${error.code})${where}. ${asciiJsonString(error.message.slice(0, 1024))} Check the declarations and installed dependencies.`
          : `Working configuration evaluation failed (${error.code}). ${hint}`,
        error.kind === 'invalid' ? 1 : 2,
      )
    }
    throw new CliDiagnostic(
      'JIG_CHECK_UNAVAILABLE',
      'Working configuration could not be checked safely. Check installed dependencies and supported host setup.',
      2,
    )
  }
  runtime.signal?.throwIfAborted()

  let routingDiff: ReturnType<typeof compareConfiguredRouting> | undefined
  if (diff) {
    let approved: JsonValue
    try {
      approved = await inspectPrivateApprovedProject(
        runtime.currentDirectory,
        undefined,
        undefined,
        false,
        undefined,
        undefined,
        { all: true },
      )
    } catch {
      throw new CliDiagnostic(
        'JIG_INSPECTION_UNAVAILABLE',
        'Working configuration linked. The retained approval could not be read safely. If a review is in progress, wait and retry.',
        2,
      )
    }
    if (record(approved).state === 'unreviewed')
      throw new CliDiagnostic(
        'JIG_CHECK_NO_APPROVAL',
        'Working configuration linked. There is no retained approval to compare. Use jig check for a check without a baseline.',
        1,
      )
    routingDiff = compareConfiguredRouting(approved, working)
  }
  runtime.signal?.throwIfAborted()
  await runtime.writeRecord(renderCheck(json, routingDiff))
  return 0
}

/** Whether the installed command needs the private host environment. */
export function privateCliRequiresHost(arguments_: readonly string[]): boolean {
  if (isHelpRequest(arguments_)) return false
  if (arguments_[0] === 'types') return arguments_.length === 2 && arguments_[1] === '--project'
  if (arguments_[0] === 'attempt')
    return ['submit', 'reconcile'].includes(privateCliAttemptOperation(arguments_) ?? '')
  try {
    if (arguments_[0] === 'check') {
      parseCheck(arguments_)
      return true
    }
    if (arguments_[0] === 'specialize-slot') {
      parseSpecializeSlot(arguments_)
      return true
    }
    if (arguments_[0] === 'inspect') {
      const parsed = parseInspect(arguments_)
      return parsed.flow && !parsed.approved
    }
    if (arguments_[0] === 'review') {
      parseReview(arguments_, '.')
      return true
    }
    if (arguments_[0] === 'run') {
      parseUnresolvedRun(arguments_)
      return true
    }
  } catch {
    // Invalid syntax must be explained even on an unsupported host.
  }
  return false
}

/** Use the command grammar, never scan option values as though they were flags. */
export function privateCliVerification(arguments_: readonly string[]): string | undefined {
  if (isHelpRequest(arguments_)) return undefined
  if (arguments_[0] === 'review') return parseReview(arguments_, '.').verification
  if (arguments_[0] === 'run') return parseUnresolvedRun(arguments_).verification
  if (arguments_[0] === 'inspect') return parseInspect(arguments_).verification
  if (arguments_[0] === 'explore') return parsePrivateExploreArguments(arguments_).verification
  return undefined
}

function isHelpRequest(arguments_: readonly string[]): boolean {
  const help = arguments_.at(-1) === '--help' || arguments_.at(-1) === '-h'
  return (
    help &&
    (arguments_.length === 1 ||
      (arguments_.length === 2 && Object.hasOwn(COMMAND_HELP, arguments_[0]!)) ||
      (arguments_.length === 3 &&
        arguments_[0] === 'attempt' &&
        ATTEMPT_OPERATIONS.includes(arguments_[1] as AttemptVerb)))
  )
}

const ATTEMPT_OPERATIONS: readonly AttemptVerb[] = [
  'inspect',
  'prepare',
  'submit',
  'lookup',
  'cancel',
  'reconcile',
  'result',
  'export',
]

/** Validate the whole grammar before installed host acquisition or stdin reads. */
export function privateCliAttemptOperation(arguments_: readonly string[]): AttemptVerb | undefined {
  if (
    arguments_.length !== 3 ||
    arguments_[0] !== 'attempt' ||
    arguments_[2] !== '--json' ||
    !ATTEMPT_OPERATIONS.includes(arguments_[1] as AttemptVerb)
  )
    return undefined
  return arguments_[1] as AttemptVerb
}

async function executeAttempt(
  arguments_: readonly string[],
  options: PrivateCliOptions,
  runtime: CliRuntime,
): Promise<number> {
  const localExport = parseRunExport(arguments_)
  if (localExport !== undefined) {
    try {
      if (runtime.host.delivery?.exportAttempt === undefined)
        throw new Error('the independent delivery owner is unavailable')
      const receipt = await runtime.host.delivery.exportAttempt(
        { projectRoot: runtime.currentDirectory, ...localExport },
        runtime.signal,
      )
      await runtime.writeRecord(
        `${textDecoder.decode(canonicalJson(receipt as unknown as JsonValue))}\n`,
      )
      return 0
    } catch {
      throw new CliDiagnostic(
        'JIG_RUN_EXPORT_UNAVAILABLE',
        'The retained Run packet could not be exported. Use the original project directory and Run ID. Check that the successful result is still retained and the destination is a new directory under an existing parent. No Flow was started.',
        2,
      )
    }
  }
  const operation = privateCliAttemptOperation(arguments_)
  if (operation === undefined)
    usage('attempt', 'Use --json with a request on stdin, or export --run RUN_ID --out DIR.')
  const input = new PrivateAttemptInput(options.attemptInputStream ?? process.stdin, {
    maxBytes: ATTEMPT_REQUEST_BYTES,
    ...(runtime.signal === undefined ? {} : { signal: runtime.signal }),
  })
  const writeRecord = async (record: JsonValue) => {
    parseAttemptFrame(operation, record)
    await runtime.writeRecord(`${Buffer.from(canonicalJson(record)).toString()}\n`)
  }
  let validated = false
  try {
    const envelope = parseAttemptEnvelope(operation, await input.request)
    validated = true
    if (options.executeAttempt === undefined) {
      await writeRecord({
        protocolVersion: 1,
        operation,
        event: 'error',
        code: 'UNAVAILABLE',
        message:
          'The installed execution boundary is unavailable. Restore the complete installation.',
      })
      return 2
    }
    return await options.executeAttempt({
      operation,
      request: envelope.request,
      host: runtime.host,
      currentDirectory: runtime.currentDirectory,
      clientClosed: input.closed,
      ...(runtime.signal === undefined ? {} : { signal: runtime.signal }),
      writeRecord,
    })
  } catch {
    await writeRecord({
      protocolVersion: 1,
      operation,
      event: 'error',
      code: !validated
        ? 'INVALID_REQUEST'
        : operation === 'submit'
          ? 'EXECUTION_UNCERTAIN'
          : 'INTERNAL',
      message: !validated
        ? 'The machine request is invalid or incomplete. Supply one bounded request envelope on stdin.'
        : 'The request could not be completed. Reconcile the original ticket; do not replay uncertain work.',
    })
    return runtime.signal?.aborted ? 2 : 1
  } finally {
    input.dispose()
  }
}

async function executeImportContract(
  arguments_: readonly string[],
  runtime: CliRuntime,
): Promise<number> {
  if (arguments_.length === 2 && arguments_[1] === '--list') {
    runtime.writeOutput(
      `Jig standard contracts\n\n${JIG_STANDARD_CONTRACTS.map((entry) => `  jig:${entry.name} (${entry.kind})\n    ${entry.description}`).join('\n')}\n\nImport template (replace NAME with a name above):\n\n  $ jig import-contract jig:NAME contracts/NAME\n\nThe parent directory must exist. Importing an agreement does not select an implementation or grant permissions.\n`,
    )
    return 0
  }
  if (arguments_.length !== 3 || arguments_.slice(1).some((value) => value.startsWith('-')))
    usage(
      'import-contract',
      'Specify jig:name, a descriptor file or npm:package and one new directory; use --list to browse Jig contracts.',
    )
  try {
    const result = await importContract(
      /^(npm:|jig:)/.test(arguments_[1]!)
        ? arguments_[1]!
        : resolve(runtime.currentDirectory, arguments_[1]!),
      resolve(runtime.currentDirectory, arguments_[2]!),
      runtime.signal,
      runtime.standardContractDirectory,
    )
    runtime.writeOutput(
      `Imported ${result.files} contract files into ${asciiJsonString(arguments_[2]!)}.\nUse ${asciiJsonString(basename(result.descriptor))} in ${result.kind === 'channel' ? 'an optional channel declaration' : "the caller's slot declaration"}, then review the project.\n`,
    )
    return 0
  } catch (error) {
    if (error instanceof CheckError) {
      runtime.writeError(
        renderDiagnostic(
          error.code,
          `Contract import failed.${error.path === undefined ? '' : `\nLocation: ${asciiJsonString(error.path)}`}\n${asciiJsonString(error.message)}\nNo destination was replaced and no execution was approved.`,
        ),
      )
      return error.kind === 'invalid' ? 1 : 2
    }
    throw error
  }
}

function packageInspectionCommand(path: string): string {
  const operand = /^[A-Za-z0-9._/-]+$/.test(path) && !path.startsWith('-') ? path : 'PATH'
  return `jig inspect --flow --package ${operand}`
}

function parseInspect(arguments_: readonly string[]) {
  let targetOperand: string | undefined
  let packagePath: string | undefined
  let json = false
  let verification: string | undefined
  let resultDirectory: string | undefined
  let display: 'plain' | 'tui' | 'web' | undefined
  let flow = false
  let calls = false
  let approved = false
  let all = false
  let topology = false
  let snapshot = false
  let comparison: string | undefined
  let find: string | undefined
  for (let index = 1; index < arguments_.length; index++) {
    const value = arguments_[index]!
    if (value === '--topology' && !topology) {
      topology = true
      continue
    }
    if (value === '--package') {
      const next = arguments_[++index]
      if (packagePath !== undefined || next === undefined || next.startsWith('-'))
        usage('inspect', 'Specify --package with one Flow package path.')
      try {
        packagePath = normalizeFlowPackage(next)
      } catch {
        usage('inspect', 'Use a project-relative Flow package path or an exact npm: package name.')
      }
      continue
    }
    if (value === '--find') {
      const next = arguments_[++index]?.trim()
      const maximum = PRIVATE_FLOW_NAVIGATION_LIMITS.phraseCharacters
      if (find !== undefined || !next || next.startsWith('-') || [...next].length > maximum)
        usage('inspect', `Specify --find with one search phrase of up to ${maximum} characters.`)
      find = next
      continue
    }
    if (value === '--snapshot' && !snapshot) {
      snapshot = true
      continue
    }
    if (value === '--compare') {
      const next = arguments_[++index]
      if (comparison !== undefined || next === undefined || next.startsWith('-'))
        usage(
          'inspect',
          'Specify --compare with one behavior baseline file or later saved packet directory.',
        )
      comparison = next
      continue
    }
    if (value === '--all') {
      if (all) usage('inspect', '--all may only be supplied once.')
      all = true
      continue
    }
    if (value === '--approved' && !approved) {
      approved = true
      continue
    }
    if (value === '--calls' && !calls) {
      calls = true
      continue
    }
    if (value === '--flow' && !flow) {
      flow = true
      continue
    }
    if (value === '--result') {
      const next = arguments_[++index]
      if (resultDirectory !== undefined || next === undefined || next.startsWith('-'))
        usage('inspect', 'Specify --result with one saved packet directory.')
      resultDirectory = next
      continue
    }
    if (value === '--display') {
      const next = arguments_[++index]
      if (display !== undefined || (next !== 'plain' && next !== 'tui' && next !== 'web'))
        usage('inspect', 'Saved-result --display accepts plain, tui or web once.')
      display = next
      continue
    }
    if (value === '--verification') {
      if (verification !== undefined) usage('inspect', '--verification may only be supplied once.')
      verification = parseVerification('inspect', arguments_[++index])
      continue
    }
    if (value === '--json' && !json) json = true
    else if (!value.startsWith('-') && targetOperand === undefined) targetOperand = value
    else usage('inspect', 'Specify at most one target and one --json option.')
  }
  let selector: string | undefined
  let pathOperand: string | undefined
  if (targetOperand !== undefined && flow && !targetOperand.includes(':')) {
    if (packagePath !== undefined)
      usage('inspect', '--package selects a scope. Omit --all and the target.')
    try {
      pathOperand = normalizeFlowPackage(targetOperand)
    } catch {
      usage(
        'inspect',
        'Use a project-relative Flow package or file path, or an exact target selector.',
      )
    }
  } else if (targetOperand !== undefined) {
    try {
      const target = parseTarget(targetOperand)
      selector = target.kind === 'flow' ? flowSelector(target.path) : `binding:${target.id}`
    } catch {
      usage('inspect', 'Use an exact flow:path or binding:id target.')
    }
  }
  if (resultDirectory !== undefined && (selector !== undefined || verification !== undefined))
    usage('inspect', '--result cannot be combined with a target or --verification.')
  if (calls && (resultDirectory === undefined || display !== undefined))
    usage('inspect', '--calls requires --result DIRECTORY. Omit --display.')
  if (display !== undefined && resultDirectory === undefined)
    usage('inspect', '--display requires --result DIRECTORY.')
  if (approved && !flow) usage('inspect', '--approved requires --flow.')
  if (all && !flow) usage('inspect', '--all requires --flow.')
  if (topology && !flow) usage('inspect', '--topology requires --flow.')
  if (packagePath !== undefined && !flow) usage('inspect', '--package requires --flow.')
  if (
    resultDirectory !== undefined &&
    comparison !== undefined &&
    (calls || (display !== undefined && (json || display !== 'web')))
  )
    usage('inspect', 'Use --result EARLIER --compare LATER with optional --display web or --json.')
  if (
    find !== undefined &&
    (!flow ||
      topology ||
      json ||
      snapshot ||
      comparison !== undefined ||
      all ||
      packagePath !== undefined ||
      targetOperand !== undefined ||
      resultDirectory !== undefined)
  )
    usage('inspect', 'Use --flow --find TEXT, optionally with --approved.')
  if (
    (snapshot || (comparison !== undefined && resultDirectory === undefined)) &&
    (!flow ||
      approved ||
      topology ||
      json ||
      selector !== undefined ||
      packagePath !== undefined ||
      pathOperand !== undefined ||
      (snapshot && (all || comparison !== undefined)))
  )
    usage(
      'inspect',
      'Use --flow --snapshot or --flow --compare BASELINE to inspect the complete working tree.',
    )
  if (all && targetOperand !== undefined)
    usage('inspect', '--all cannot be combined with a target or path.')
  if (packagePath !== undefined && (all || selector !== undefined))
    usage('inspect', '--package selects a scope. Omit --all and the target.')
  if (flow && resultDirectory !== undefined)
    usage('inspect', 'Use --calls to inspect recorded invocations in a saved packet.')
  return {
    selector,
    packagePath,
    pathOperand,
    json,
    verification,
    resultDirectory,
    display: display ?? 'plain',
    calls,
    flow,
    approved,
    all,
    topology,
    snapshot,
    comparison,
    find,
  }
}

/** Complete grammar classification before any installed inspection probes. */
export function privateCliSavedResultInspection(arguments_: readonly string[]): boolean {
  if (arguments_[0] !== 'inspect' || isHelpRequest(arguments_)) return false
  try {
    return parseInspect(arguments_).resultDirectory !== undefined
  } catch {
    return false
  }
}

async function executeSavedResultInspect(
  parsed: ReturnType<typeof parseInspect>,
  runtime: CliRuntime,
): Promise<number> {
  let packet: Awaited<ReturnType<typeof privateCaptureSavedResult>> | undefined
  let later: typeof packet
  try {
    packet = await privateCaptureSavedResult(
      resolve(runtime.currentDirectory, parsed.resultDirectory!),
      runtime.signal,
      parsed.comparison === undefined &&
        !parsed.json &&
        runtime.humanOutput &&
        (parsed.display === 'tui' || parsed.display === 'web'),
    )
    if (parsed.comparison !== undefined)
      later = await privateCaptureSavedResult(
        resolve(runtime.currentDirectory, parsed.comparison),
        runtime.signal,
        false,
      )
    for (const capture of [packet, later]) {
      if (capture?.finding)
        runtime.writeError(
          renderDiagnostic(
            'JIG_RESULT_FILES_INCOMPLETE',
            capture.finding,
            'Saved file verification incomplete',
          ),
        )
    }
    if (later) {
      runtime.signal?.throwIfAborted()
      const comparison = privateSavedCallComparison(packet, later)
      if (parsed.json) {
        await runtime.writeRecord(`${textDecoder.decode(canonicalJson(comparison.json))}\n`)
        return comparison.jsonComplete ? 0 : 1
      }
      if (parsed.display === 'web' && runtime.humanOutput)
        await runtime.progress.inspectSavedComparison(
          comparison.browser,
          runtime.dashboardInput,
          runtime.dashboardInputStream,
        )
      runtime.signal?.throwIfAborted()
      await runtime.writeRecord(comparison.text)
      return comparison.complete ? 0 : 1
    }
    if (parsed.calls) {
      const evidence = readPrivateSavedCalls(packet.record.callEvidence, packet.record.runId)
      if (evidence === undefined) {
        runtime.writeError(
          renderDiagnostic(
            'JIG_RESULT_CALLS_UNAVAILABLE',
            packet.record.callEvidence === undefined
              ? 'This packet has no saved call record. To capture another Run, use --record-calls with a fresh --out directory.'
              : 'The saved call record is invalid or belongs to a different Run.',
          ),
        )
        return 1
      }
      if (parsed.json || !runtime.humanOutput) {
        await runtime.writeRecord(`${textDecoder.decode(canonicalJson(evidence))}\n`)
      } else {
        const lines = [
          `Recorded calls for ${asciiJsonString(evidence.root)}`,
          `Coverage: ${evidence.coverage}`,
          ...(evidence.coverage === 'complete' && evidence.calls.length === 0
            ? ['No child calls were recorded.']
            : []),
          ...(evidence.omittedEvents === 0 ? [] : [`Omitted events: ${evidence.omittedEvents}`]),
          ...evidence.calls.map((call) => {
            const parent = call.parent === undefined ? '' : ` (parent #${call.parent})`
            const route =
              call.caller === undefined
                ? asciiJsonString(call.slot) + ' (unmatched)'
                : `${asciiJsonString(call.caller)} · ${asciiJsonString(call.slot)} → ${asciiJsonString(call.target!)}`
            const outcome = call.outcome === undefined ? '' : ` · ${asciiJsonString(call.outcome)}`
            return `  #${call.id}${parent}  ${route}  ${call.state}${outcome}`
          }),
        ]
        await runtime.writeRecord(lines.join('\n') + '\n')
      }
      return packet.complete && evidence.coverage === 'complete' ? 0 : 1
    }
    if (parsed.json || !runtime.humanOutput) {
      await runtime.writeRecord(`${textDecoder.decode(canonicalJson(packet.record))}\n`)
    } else {
      if (parsed.display === 'tui' || parsed.display === 'web')
        await runtime.progress.inspectSavedResult(
          packet,
          runtime.dashboardInput,
          runtime.dashboardInputStream,
          parsed.display,
        )
      runtime.signal?.throwIfAborted()
      // Recorded text bypasses trusted host-command recognition and styling.
      await runtime.writeRecord(privateSavedResultPlain(packet))
    }
    return packet.complete ? 0 : 1
  } catch (error) {
    if (runtime.signal?.aborted) {
      runtime.writeError(
        renderDiagnostic(
          'JIG_COMMAND_INTERRUPTED',
          'Saved inspection was interrupted. No work was started and the recorded result is unchanged.',
        ),
      )
      return 2
    }
    if (error instanceof PrivateSavedResultError)
      runtime.writeError(
        renderDiagnostic('JIG_RESULT_UNAVAILABLE', error.message, 'Saved result unavailable'),
      )
    else
      runtime.writeError(
        renderDiagnostic(
          'JIG_RESULT_INSPECTION_FAILED',
          'Saved inspection could not finish or deliver its output. The recorded result is unchanged. No work was started.',
          'Saved inspection failed',
        ),
      )
    return 1
  } finally {
    await runtime.progress.closeWorkspace().catch(() => undefined)
    later?.close()
    packet?.close()
  }
}

async function executeInspect(arguments_: readonly string[], runtime: CliRuntime): Promise<number> {
  const parsed = parseInspect(arguments_)
  if (parsed.resultDirectory !== undefined) return executeSavedResultInspect(parsed, runtime)
  const { selector, packagePath, pathOperand, json } = parsed
  let flowView: FlowContextOptions = {
    ...(selector === undefined ? {} : { target: selector }),
    ...(packagePath === undefined ? {} : { packagePath }),
    ...(parsed.all ? { all: true } : {}),
  }
  const flowScope = { ...flowView, ...(pathOperand === undefined ? {} : { pathOperand }) }
  let snapshot: JsonValue
  let bindingDeclarations: ReadonlyMap<string, string> | undefined
  runtime.signal?.throwIfAborted()
  try {
    if (parsed.flow && parsed.approved && parsed.find !== undefined) {
      const approved = await inspectPrivateApprovedProject(
        runtime.currentDirectory,
        undefined,
        undefined,
        true,
        undefined,
        undefined,
        { all: true },
      )
      if (typeof record(approved).revision !== 'string')
        throw new CliDiagnostic(
          'JIG_APPROVAL_REQUIRED',
          'No locally approved revision to search. Use this command to search current source.\n\n  $ jig inspect --flow --find TEXT',
          1,
        )
      runtime.signal?.throwIfAborted()
      const search = await findFlowNavigation(approved, parsed.find)
      runtime.signal?.throwIfAborted()
      await runtime.writeRecord(renderFlowSearch(search))
      return 0
    }
    if (parsed.flow && !parsed.approved && !parsed.topology && !json) {
      if (runtime.host.inspectFlowReport === undefined)
        throw new CliDiagnostic(
          'JIG_SOURCE_INSPECTION_UNAVAILABLE',
          'Behavior inspection needs the installed Jig declaration evaluator on a supported host. Use the installed jig command.',
          2,
        )
      let before: ReturnType<typeof decodeFlowBehaviorSnapshot> | undefined
      if (parsed.comparison !== undefined)
        try {
          before = decodeFlowBehaviorSnapshot(
            privateReadOperatorFile(
              resolve(runtime.currentDirectory, parsed.comparison),
              JSON_1_LIMITS.bytes,
            ),
          )
        } catch (error) {
          throw new BehaviorComparisonError(
            error instanceof BehaviorComparisonError
              ? error.message
              : 'Read a regular baseline file produced by jig inspect --flow --snapshot.',
          )
        }
      const inspected = await runtime.host.inspectFlowReport(
        runtime.currentDirectory,
        {
          ...flowScope,
          ...(parsed.find === undefined ? {} : { find: parsed.find }),
          ...(parsed.all || parsed.snapshot || before ? { all: true } : {}),
        },
        runtime.signal,
      )
      runtime.signal?.throwIfAborted()
      if (inspected.kind === 'search') {
        await runtime.writeRecord(renderFlowSearch(inspected.search))
        return 0
      }
      if (inspected.kind === 'index') {
        await runtime.writeRecord(
          renderFlowContext(inspected.topology, {
            indexDeclarations: inspected.bindingDeclarations,
          }),
        )
        return 0
      }
      const report = inspected.behavior
      const output = parsed.snapshot
        ? encodeFlowBehaviorSnapshot(flowBehaviorSnapshot(report))
        : before
          ? renderFlowBehaviorComparison(
              compareFlowBehavior(before, flowBehaviorSnapshot(report)),
              parsed.all,
            )
          : renderFlowBehavior(report)
      await runtime.writeRecord(output)
      return 0
    }
    if (parsed.flow && !parsed.approved) {
      if (runtime.host.inspectFlow === undefined)
        throw new CliDiagnostic(
          'JIG_SOURCE_INSPECTION_UNAVAILABLE',
          'Working-tree inspection needs the installed Jig declaration evaluator on a supported host. Use the installed jig command; --approved selects only retained approval.',
          2,
        )
      const inspected = await runtime.host.inspectFlow(
        runtime.currentDirectory,
        flowScope,
        runtime.signal,
      )
      snapshot = inspected.topology
      flowView = inspected.scope
      bindingDeclarations = inspected.bindingDeclarations
    } else {
      snapshot = await inspectPrivateApprovedProject(
        runtime.currentDirectory,
        parsed.flow ? undefined : selector,
        runtime.inspectEnvironment,
        !parsed.flow && runtime.humanOutput && !json && selector === undefined,
        undefined,
        undefined,
        parsed.flow
          ? {
              ...flowScope,
              onScope: (scope) => {
                flowView = scope
              },
            }
          : undefined,
      )
    }
  } catch (error) {
    if (error instanceof CliDiagnostic) throw error
    if (error instanceof BehaviorComparisonError)
      throw new CliDiagnostic('JIG_BEHAVIOR_COMPARISON_FAILED', error.message, 1)
    if (
      error instanceof CheckError &&
      ['PROJECT_JIG_VERSION_MISMATCH', 'PROJECT_JIG_REQUIREMENT_INVALID'].includes(error.code)
    )
      throw error
    if (
      parsed.flow &&
      error instanceof CheckError &&
      (error.code === 'INSPECTION_PACKAGE_MISSING' || error.code === 'INSPECTION_TARGET_MISSING')
    )
      throw new CliDiagnostic(
        error.code === 'INSPECTION_PACKAGE_MISSING'
          ? 'JIG_PACKAGE_NOT_FOUND'
          : 'JIG_TARGET_NOT_FOUND',
        `${error.message} List configured targets and packages with this command.\n\n  $ jig inspect --flow --topology --all${parsed.approved ? ' --approved' : ''}${!parsed.approved && pathOperand !== undefined ? '\n\n  To look up a phrase, use jig inspect --flow --find TEXT.' : ''}`,
        1,
      )
    if (
      error instanceof CheckError &&
      error.code === 'INSPECTION_PACKAGE_SCOPE_REQUIRED' &&
      error.path !== undefined
    )
      throw new CliDiagnostic(
        'JIG_PACKAGE_SCOPE_REQUIRED',
        `${error.message} Inspect its configured uses with this command.\n\n  $ ${packageInspectionCommand(error.path)}`,
        1,
      )
    if (parsed.flow && !parsed.approved && error instanceof CheckError) {
      const evaluatorHint = evaluatorInspectionHint(error.code)
      if (evaluatorHint !== undefined)
        throw new CliDiagnostic(
          'JIG_SOURCE_INSPECTION_FAILED',
          `Working-tree configuration evaluation failed (${error.code}). ${evaluatorHint}\n\nIf the project has a retained approval, inspect its topology with this command.\n\n  $ jig inspect --flow --approved`,
          error.kind === 'invalid' ? 1 : 2,
        )
      throw new CliDiagnostic(
        'JIG_SOURCE_INSPECTION_FAILED',
        `Working-tree inspection failed (${error.code})${error.path ? ' at ' + asciiJsonString(error.path) : ''}: ${error.message}. Correct the local declaration or missing dependency and retry. No project approval or lock was changed.`,
        error.kind === 'invalid' ? 1 : 2,
      )
    }
    if (error instanceof CheckError && error.code === 'INSPECTION_TARGET_MISSING')
      throw new CliDiagnostic(
        'JIG_TARGET_NOT_FOUND',
        'That target is not in the approved revision. List approved targets:\n\n  $ jig inspect\n\nTo review source changes:\n  $ jig review',
        1,
      )
    if (parsed.flow && !parsed.approved)
      throw new CliDiagnostic(
        'JIG_SOURCE_INSPECTION_UNAVAILABLE',
        'Working-tree source or dependency inspection could not finish safely. Check the local declarations, installed dependencies and supported-host setup. No approval or project lock was changed.',
        2,
      )
    throw new CliDiagnostic(
      'JIG_INSPECTION_UNAVAILABLE',
      'The approved snapshot could not be read safely. No state was changed. If a review is in progress, wait and retry; otherwise diagnose the project state:\n\n  $ jig review',
      2,
    )
  }
  runtime.signal?.throwIfAborted()
  if (parsed.flow && !json) {
    await runtime.writeRecord(renderFlowContext(snapshot, { ...flowView, bindingDeclarations }))
    return 0
  }
  if (parsed.flow && json) {
    const context = flowContextRecord(snapshot, flowView)
    await runtime.writeRecord(`${textDecoder.decode(canonicalJson(context))}\n`)
    return 0
  }
  if (runtime.humanOutput && !json) {
    const state =
      typeof snapshot === 'object' && snapshot !== null && 'state' in snapshot
        ? snapshot.state
        : 'unchecked'
    const explanation =
      state === 'review-required'
        ? 'Review required\n\n  The execution environment has changed since approval.\n  Inspect the changes and approve before running again:\n\n  $ jig review'
        : state === 'environment-matches'
          ? 'Approval environment matches\n\n  Current local execution identities match this approval.\n  Run still revalidates launch authority; remote provider availability is not checked.'
          : 'Approval validity not checked\n\n  The current execution environment could not be verified.\n  Diagnose missing support or configuration before running:\n\n  $ jig review'
    runtime.writeOutput(
      state === 'unreviewed'
        ? 'No approved revision\n\n  Review and approve this project. Nothing was changed.\n\n  $ jig review\n'
        : `${explanation}\n\n  The interfaces below belong to the last approved revision. Visible source changes are not checked.\n\n${invocationGuide(snapshot)}${selector === undefined ? '' : privateCliValueFields(snapshot)}\n`,
    )
  } else await runtime.writeRecord(`${textDecoder.decode(canonicalJson(snapshot))}\n`)
  return 0
}

async function executeInit(arguments_: readonly string[], runtime: CliRuntime): Promise<number> {
  let bare = false
  let destination: string | undefined
  let agent: ProjectInitAgent | 'choose' | undefined
  let starter: ProjectInitStarter | undefined
  for (let index = 1; index < arguments_.length; index++) {
    const value = arguments_[index]!
    if (value === '--bare' && !bare) bare = true
    else if (value === '--agent' && agent === undefined) {
      const next = arguments_[index + 1]
      if (next !== undefined && ['codex', 'claude'].includes(next)) {
        agent = next as ProjectInitAgent
        index++
      } else agent = 'choose'
    } else if (value === '--starter' && starter === undefined) {
      const next = arguments_[++index]
      if (next !== 'kitchen-shifts') usage('init', 'Use --starter kitchen-shifts.')
      starter = next
    } else if (!value.startsWith('-') && destination === undefined) destination = value
    else usage('init', 'Specify at most one directory and one initialization mode.')
  }
  const directory = destination ?? '.'
  const inPlace = directory === '.'
  if (starter !== undefined && (bare || agent !== undefined))
    usage('init', 'Choose --starter kitchen-shifts on its own, or use --bare or --agent.')
  if (agent === 'choose') {
    if (!runtime.interactive)
      usage(
        'init',
        'Choose explicitly: --agent codex, --agent claude. Interactive selection requires a terminal.',
      )
    runtime.writeNotice(
      'Choose your native Agent client. This writes ordinary project files only; installation, authentication and grant approval remain separate.\n',
    )
    const answer = (
      await runtime.answer('Client [codex / claude; empty cancels]: ', runtime.signal)
    ).trim()
    runtime.signal?.throwIfAborted()
    if (answer === '') {
      runtime.writeOutput('Initialization cancelled. No files were created.\n')
      return 0
    }
    if (!['codex', 'claude'].includes(answer))
      usage('init', 'Choose codex or claude; no files were created.')
    agent = answer as ProjectInitAgent
  }
  try {
    runtime.signal?.throwIfAborted()
    const flowSkillBundled = await createProject(
      resolve(runtime.currentDirectory, directory),
      undefined,
      bare,
      agent,
      starter,
      inPlace,
    )
    runtime.writeOutput(
      `Created Jig project ${asciiJsonString(directory)}.\n\nOpen README.md in the project directory to get started.\n`,
    )
    if (!flowSkillBundled) {
      runtime.progress.notice(
        'WARNING: FLOW authoring skill is missing.\n' +
          'From the project directory, run `npx skills add jiggy/flow --skill flow`.\n',
        'warning',
      )
    }
    return 0
  } catch (error) {
    if (error instanceof ProjectInitError) {
      runtime.writeError(
        renderDiagnostic(
          error.code,
          `${error.message}.\nNext step: ${error.code === 'JIG_INIT_DESTINATION_EXISTS' || error.code === 'JIG_INIT_PATH_EXISTS' ? 'Run jig init with a new directory name.' : error.code === 'JIG_INIT_CLEANUP_FAILED' ? 'Inspect the incomplete destination and preserve unfamiliar files before removing it; see jig init --help.' : 'Check the destination parent directory and its write permissions; see jig init --help.'}`,
        ),
      )
      return error.kind === 'invalid' ? 1 : 2
    }
    throw error
  }
}

function shellWord(value: string): string {
  // Do not turn an untrusted path into pasteable shell operators or new lines.
  return `'${value.replaceAll("'", "'\\''")}'`
}

async function executeReview(
  arguments_: readonly string[],
  runtime: CliRuntime,
  launch?: { readonly arguments: readonly string[]; readonly onApproval: (digest: string) => void },
): Promise<number> {
  let resolutionNoticeShown = false
  const parsed = parseReview(arguments_, runtime.currentDirectory)
  runtime.progress.note(
    `Reviewing ${asciiJsonString(basename(resolve(runtime.currentDirectory, parsed.project)))}`,
  )
  let readiness: PrivateAgentReadinessReport | undefined
  let selectedReviewAgent = parsed.agent
  let unchanged = false
  let resolutionDeclined = false
  const unsafeRetryPath =
    parsed.project.length > 4096 || /[\p{Cc}\u2028\u2029]/u.test(parsed.project)
  const reviewCommand = (agent = parsed.agent) =>
    [
      'jig',
      'review',
      ...(parsed.project === runtime.currentDirectory
        ? []
        : [unsafeRetryPath ? 'PROJECT_DIRECTORY' : shellWord(parsed.project)]),
      ...(agent === undefined ? [] : ['--agent', agent]),
      ...parsed.sourceRoots.flatMap((path) => ['--source-root', shellWord(path)]),
      ...(parsed.allowResolutionNetwork ? ['--allow-resolution-network'] : []),
      ...(parsed.generate ? ['--generate-contracts'] : []),
      ...(parsed.verification === undefined ? [] : ['--verification', parsed.verification]),
    ].join(' ')
  const retry = reviewCommand()
  const setupPresentation = {
    details: parsed.details,
    retryCommand: retry,
    agentRetryCommands: {
      codex: reviewCommand('codex'),
      claude: reviewCommand('claude'),
    },
  }
  function showSetup(): void {
    if (readiness === undefined) return
    const choices = renderReviewAgentSelections(readiness, {
      ...(selectedReviewAgent === undefined ? {} : { agent: selectedReviewAgent }),
      details: parsed.details,
    })
    if (choices !== '') runtime.writeError(choices)
    if (!readiness.selectedAcpUnavailable) return
    if (unsafeRetryPath && parsed.project !== runtime.currentDirectory)
      runtime.writeError(
        'The retry below is a template: replace PROJECT_DIRECTORY with your safely quoted project path.\n\n',
      )
    runtime.writeError(renderReviewAgentSetup(readiness, setupPresentation))
  }
  const result = await withProjectSession(
    resolve(runtime.currentDirectory, parsed.project),
    runtime,
    async (session) => {
      const plan = await privateProfileSpan('project-planning', () =>
        session.plan({ lockMode: 'update' }),
      )
      runtime.signal?.throwIfAborted()
      runtime.progress.complete(true)
      if (plan.state === 'unchanged') {
        unchanged = true
        return 0
      }
      const previewLimit = 12 * 1024
      const clipped = plan.review.text.length > previewLimit
      if (launch === undefined)
        runtime.writeOutput(
          `${(parsed.details ? plan.review.details : plan.review.text).trimEnd()}\n`,
        )
      else if (clipped) {
        const end = plan.review.text.lastIndexOf('\n', previewLimit)
        await runtime.writeReview(
          `${plan.review.text.slice(0, end)}\n\nOpen details to read the remaining policy before approving.\n\n`,
        )
      } else {
        await runtime.writeReview(`${plan.review.text.trimEnd()}\n\n`)
      }
      showSetup()
      if (parsed.yes && plan.review.authorityChanges && !parsed.allowAuthorityChanges)
        throw new CliDiagnostic(
          'JIG_AUTHORITY_APPROVAL_REQUIRED',
          'New or changed resource grants need explicit approval. Review the delegation changes, then use interactive review or add --allow-authority-changes to --yes.',
          2,
        )
      if (launch !== undefined) {
        const requested = launch.arguments[1]
        const action =
          requested !== undefined && !requested.startsWith('-')
            ? `Continue with ${asciiJsonString(requested.slice(0, 256))} after approval.\n`
            : 'Continue with the reviewed default or choose a reviewed target after approval.\n'
        runtime.writeNotice(action)
        let answer = (
          await runtime.answer(
            clipped
              ? 'Open exact review details? [d/N] '
              : 'Approve this exact revision and continue? [y/N/d for details] ',
            runtime.signal,
            process.stderr,
          )
        ).trim()
        if (/^(?:d|details)$/i.test(answer)) {
          await runtime.writeReview(`${plan.review.details.trimEnd()}\n\n`)
          answer = (
            await runtime.answer(
              'Approve this exact revision and continue? [y/N] ',
              runtime.signal,
              process.stderr,
            )
          ).trim()
        } else if (clipped) answer = ''
        if (
          !/^(?:y|yes)$/i.test(answer) ||
          (plan.review.authorityChanges &&
            !(await runtime.confirm(
              'Allow the displayed new or changed resource grants? [y/N] ',
              runtime.signal,
              process.stderr,
            )))
        ) {
          runtime.writeError(
            renderDiagnostic(
              'JIG_CHANGES_DECLINED',
              'Approval declined. No Flow was started. Any previous approval is still active.',
            ),
          )
          return 1
        }
      } else if (!parsed.yes) {
        if (!runtime.interactive)
          throw new CliDiagnostic(
            'JIG_APPROVAL_REQUIRED',
            `Review the displayed changes. To approve this exact revision without a prompt, rerun with --yes:\n\n  $ ${retry} --yes`,
            2,
          )
        runtime.progress.note('Waiting for your approval. No Flow has been started.')
        if (
          !(await runtime.confirm(
            'Approve this exact revision for execution? [y/N] ',
            runtime.signal,
          ))
        ) {
          runtime.writeError(
            renderDiagnostic(
              'JIG_CHANGES_DECLINED',
              'The proposed changes were not approved. Any existing approval remains unchanged. Dependency requests already made cannot be undone.',
            ),
          )
          return 1
        }
      }
      runtime.signal?.throwIfAborted()
      runtime.progress.stage('Recording approval for the reviewed revision')
      await session.apply({
        planDigest: plan.planDigest,
        allowAuthorityChanges: !parsed.yes || parsed.allowAuthorityChanges,
      })
      runtime.progress.complete()
      return 0
    },
    {
      ...(parsed.agent === undefined ? {} : { agentOverride: parsed.agent }),
      ...(launch === undefined
        ? {}
        : {
            onApproval: launch.onApproval,
            confirmResolutionNetwork: async (path: string) => {
              runtime.progress.complete(true)
              runtime.writeNotice(
                `Fresh dependency resolution is needed for ${asciiJsonString(path.slice(0, 512))}.\n${RESOLUTION_WARNING}\n\n`,
              )
              const allowed = await runtime.confirm(
                'Allow fresh dependency resolution for this review? [y/N] ',
                runtime.signal,
                process.stderr,
              )
              resolutionDeclined = !allowed
              return allowed
            },
          }),
      ...(runtime.interactive && !parsed.yes && parsed.agent === undefined
        ? {
            onAgentSelection: async (): Promise<NativeAcpClient | undefined> => {
              runtime.progress.complete(true)
              runtime.writeNotice(
                'This project uses the default Agent selection. Choose the native client for this review. Installation and credentials will be checked before approval.\n',
              )
              const answer = (
                await runtime.answer(
                  'Agent [codex / claude; Enter cancels]: ',
                  runtime.signal,
                  launch ? process.stderr : undefined,
                )
              ).trim()
              runtime.signal?.throwIfAborted()
              if (answer === '') {
                runtime.writeNotice('Agent selection cancelled. No approval was recorded.\n')
                return undefined
              }
              const chosen = answer
              if (!['codex', 'claude'].includes(chosen as string)) {
                runtime.writeNotice('Choose codex or claude. No approval was recorded.\n')
                return undefined
              }
              selectedReviewAgent = chosen as NativeAcpClient
              return selectedReviewAgent
            },
          }
        : {}),
      ...(parsed.sourceRoots.length === 0
        ? {}
        : {
            sourceRoots: Object.freeze(
              parsed.sourceRoots.map((path) => resolve(runtime.currentDirectory, path)),
            ),
          }),
      onAgentReadiness: (report) => {
        readiness = report
      },
      ...(parsed.allowResolutionNetwork
        ? {
            allowResolutionNetwork: true,
            onResolution: () => {
              if (resolutionNoticeShown) return
              resolutionNoticeShown = true
              runtime.writeNotice(
                'Warning: Dependency network access allowed\n\n  Scope: Dependency preparation across this review; Runs gain no network access.\n  Bun may contact dependency-selected public or private-network services\n  before graph validation. Requests cannot be undone; unsupported\n  dependencies may still fail.\n\n',
              )
            },
          }
        : {}),
      ...(parsed.generate
        ? {
            generateContracts: true,
            onGeneration: (path: string, files: readonly string[]) =>
              runtime.writeNotice(
                `Generating ${asciiJsonString(path)}: ${files.map(asciiJsonString).join(', ')}. These writes do not approve execution.\n`,
              ),
          }
        : {}),
    },
  ).catch((error: unknown) => {
    if (
      !resolutionDeclined ||
      !(error instanceof ProjectAdministrationError) ||
      error.diagnostic?.code !== 'PACKAGE_BUN_RESOLUTION_PERMISSION_REQUIRED'
    )
      throw error
    runtime.writeError(
      renderDiagnostic(
        'JIG_RESOLUTION_DECLINED',
        'Dependency resolution declined. No approval was recorded and no Flow was started.',
      ),
    )
    return 1
  })
  runtime.signal?.throwIfAborted()
  if (launch !== undefined) return result
  if (result === 0) {
    if (unchanged) {
      showSetup()
      if (readiness?.unavailableTargets)
        runtime.writeOutput(
          `Approved targets: ${readiness.readyTargets} ready, ${readiness.unavailableTargets} unavailable.\n`,
        )
    }
    if (readiness?.readyTargets === 0)
      runtime.writeOutput(
        `${unchanged ? 'Approval unchanged' : 'Review recorded'}\n\n  No approved targets are ready. Resolve the retained target requirements and review again.\n  No Flow was started.\n\n  $ jig inspect\n`,
      )
    else if (readiness?.entrypoint?.state === 'unavailable')
      runtime.writeOutput(
        `${unchanged ? 'Approval unchanged' : 'Review recorded'}\n\n  The approved default target is unavailable. Inspect its retained cause, or choose a ready target explicitly.\n  No Flow was started.\n\n  $ jig inspect\n`,
      )
    else if (readiness?.unavailableTargets)
      runtime.writeOutput(
        `${unchanged ? 'Approval unchanged' : 'Review recorded'}\n\n  Some approved targets are unavailable. Choose a ready target from the approved list.\n  No Flow was started.\n\n  $ jig inspect\n`,
      )
    else
      runtime.writeOutput(
        'Project ready\n\n  The exact reviewed revision is approved. No Flow was started.\n  Start the application or choose a ready target:\n\n  $ jig run\n\n  For a different target or options:\n  $ jig run --help\n',
      )
  }
  return result
}

async function executeRun(arguments_: readonly string[], runtime: CliRuntime): Promise<number> {
  const parsed = parseRun(arguments_)
  if (parsed.displayBundle && parsed.output === undefined)
    usage('run', '--display-bundle requires a result destination selected with --out.')
  const rootTarget =
    parsed.target.kind === 'flow' ? flowSelector(parsed.target.path) : `binding:${parsed.target.id}`
  const explorer = runtime.progress.lifetime.onRunSettled !== undefined
  const callEvidence = parsed.recordCalls || explorer ? new PrivateCallEvidence() : undefined
  runtime.progress.model.configureWorkspace({
    target: rootTarget,
    limitMs: parsed.timeoutMs,
    startedAt: privatePresentationNow(),
  })
  const automaticPresentation = !parsed.json && parsed.receive.length === 0
  let display = privateRunDisplay(
    parsed.display,
    runtime.dashboardInput &&
      runtime.terminalError &&
      typeof runtime.dashboardInputStream.setRawMode === 'function' &&
      process.env.TERM !== 'dumb',
    runtime.humanOutput,
  )
  if (automaticPresentation && display === 'tui') {
    try {
      await runtime.progress.prepareTuiDisplay(runtime.dashboardInput, runtime.dashboardInputStream)
    } catch (error) {
      if (parsed.display !== 'auto') throw error
      display = 'auto'
      runtime.progress.notice('TUI support unavailable; using ordinary display.\n')
    }
  }
  const dashboardRequested = automaticPresentation && display === 'tui'
  const webRequested = automaticPresentation && parsed.display === 'web' && runtime.terminalError
  const workspaceRequested = dashboardRequested || webRequested
  if (webRequested) {
    try {
      runtime.progress.prepareWeb()
    } catch {
      throw new CliDiagnostic(
        'JIG_WEB_UNAVAILABLE',
        'The local web display could not be prepared. Check this Jig installation and local listener availability, or use --display plain. No Flow was started.',
        1,
      )
    }
  }
  if (automaticPresentation && !workspaceRequested)
    await runtime.progress.configureDisplay(
      display === 'web' ? 'plain' : display,
      runtime.dashboardInput,
      runtime.dashboardInputStream,
    )
  // Immutable delivery capture must be selected before publication, even though
  // the screen waits for trusted root dispatch rather than prerequisite checks.
  if (
    parsed.displayBundle ||
    ((webRequested || dashboardRequested) &&
      runtime.terminalError &&
      (webRequested ||
        (runtime.dashboardInput &&
          typeof runtime.dashboardInputStream.setRawMode === 'function' &&
          process.env.TERM !== 'dumb')))
  )
    runtime.host.delivery?.enableInspection?.()
  runtime.progress.note(
    `Running ${asciiJsonString(parsed.target.kind === 'flow' ? flowSelector(parsed.target.path) : `binding:${parsed.target.id}`)}`,
  )
  if (parsed.output !== undefined)
    runtime.progress.notice(
      `  Output: ${asciiJsonString(resolve(runtime.currentDirectory, parsed.output))}\n`,
      'info',
      false,
    )
  if (runtime.expectedAdmissionDigest !== undefined) {
    const settings = [`  Timeout: ${parsed.timeoutMs / 1000}s`]
    if (parsed.inputFile !== undefined)
      settings.push(
        `  Input file: ${asciiJsonString(resolve(runtime.currentDirectory, parsed.inputFile))}`,
      )
    for (const attachment of parsed.attachments) {
      settings.push(
        `  Attachment ${asciiJsonString(attachment.name)}: ${asciiJsonString(resolve(runtime.currentDirectory, attachment.directory))}`,
      )
      for (const path of attachment.select) settings.push(`    Select: ${asciiJsonString(path)}`)
    }
    for (const name of parsed.receive) settings.push(`  Receive: ${asciiJsonString(name)}`)
    // Operator invocation paths belong to terminal setup, never browser snapshots.
    runtime.progress.note(settings.join('\n'), false)
  }
  runtime.progress.stage('Reading selected inputs')
  const outputStop = new AbortController()
  runtime.progress.onOutputFailure((error) => outputStop.abort(error))
  runtime = {
    ...runtime,
    signal: AbortSignal.any([
      outputStop.signal,
      ...(runtime.signal === undefined ? [] : [runtime.signal]),
    ]),
  }
  const presentation =
    runtime.humanOutput && !parsed.json
      ? new PrivateCliRunPresentation(
          runtime.writeRecord,
          runtime.outputColor,
          runtime.outputColumns,
        )
      : undefined
  let selectedRunId: string | undefined
  const earlyTerminals = new Map<string, Extract<RootRunStatus, { state: 'terminal' }>>()
  let settledRoot: Extract<RootRunStatus, { state: 'terminal' }> | undefined
  const diagnostics = new PrivateRunDiagnostics()
  let rootDispatched = false
  let dashboardEntry: Promise<void> | undefined
  let cleanupFailed = false
  let diagnosticSource = '[]'
  const writeLive = (text: string, diagnostic = false): void => {
    try {
      if (diagnostic) runtime.writeDiagnostic(text)
      else runtime.writeOutput(text)
    } catch (error) {
      outputStop.abort()
      throw error
    }
  }
  const presentCalls = !parsed.json && parsed.receive.length === 0
  const channelOutput: PrivateRunChannelOutput = {
    receive: parsed.receive,
    dispatched: (runId) => {
      callEvidence?.dispatched(runId)
      rootDispatched = true
      if (!workspaceRequested) return
      // Root execution never waits on terminal setup. The CLI joins it before settlement.
      dashboardEntry ??= runtime.progress
        .configureDisplay(
          webRequested ? 'web' : 'tui',
          runtime.dashboardInput,
          runtime.dashboardInputStream,
        )
        .catch((error) => outputStop.abort(error))
    },
    ...(presentCalls || callEvidence !== undefined
      ? {
          composition: (
            value: import('./cli-composition.js').PrivateRunComposition,
            candidate: string,
            runId: string,
          ) => {
            callEvidence?.admit(runId, candidate, value)
            if (!presentCalls) return
            runtime.progress.observeComposition(value)
            if (!webRequested || value.state !== 'available') return
            // Presentation reads its own retained bytes and never delays execution.
            void import('./cli-admitted-behavior.js')
              .then(({ readAdmittedCompositionBehavior }) =>
                readAdmittedCompositionBehavior(
                  runtime.currentDirectory,
                  candidate,
                  value,
                  outputStop.signal,
                ),
              )
              .then((expanded) => runtime.progress.model.observeSourceBehavior(value, expanded))
              .catch(() => {})
          },
          call: (event: import('./cli-run-model.js').PrivateCallEvent, runId: string) => {
            callEvidence?.observe(runId, event)
            if (presentCalls) runtime.progress.observeCall(event)
          },
        }
      : {}),
    ...(parsed.receive.length === 0 && !parsed.json && parsed.updates !== 'off'
      ? {
          updates: {
            open: (port: string) => runtime.progress.observe(port, true),
            ambiguous: (ports: readonly string[]) =>
              runtime.progress.notice(
                `Multiple optional user-update outputs: ${ports.join(', ')}. Use --receive NAME for existing stdout channel records.\n`,
              ),
          },
        }
      : {}),
    terminal(status) {
      if (status.runId === selectedRunId) {
        settledRoot = status
        runtime.progress.stopUpdates()
      } else if (selectedRunId === undefined && earlyTerminals.size < 8)
        earlyTerminals.set(status.runId, status)
    },
    async record(value) {
      try {
        if (presentation) await presentation.channel(value)
        else await runtime.writeRecord(`${textDecoder.decode(canonicalJson(value))}\n`)
      } catch (error) {
        outputStop.abort()
        throw error
      }
    },
    diagnostic(bytes, operations = [], origin) {
      const decoded = diagnostics.record(bytes, operations)
      const admission = {
        provenance: 'host-observed' as const,
        ...(origin === undefined ? {} : { emitter: origin.emitter }),
        ...(origin?.call === undefined ? {} : origin.call),
      }
      if (runtime.progress.workspaceActive) {
        runtime.progress.diagnostic(decoded, operations, false, admission)
        return
      }
      if (workspaceRequested)
        runtime.progress.model.addDiagnostic(decoded, operations, false, admission)
      const source = JSON.stringify(operations)
      if (source !== diagnosticSource) {
        diagnosticSource = source
        writeLive(
          `\nDiagnostics (${operations.length === 0 ? 'root' : asciiJsonString(operations.join(' / '))}):\n`,
          true,
        )
      }
      // Diagnostics are untrusted text, not terminal-control instructions.
      writeLive(
        decoded.replace(
          // biome-ignore lint/suspicious/noControlCharactersInRegex: Escape untrusted terminal controls while preserving tabs and line feeds.
          /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g,
          (value) => `\\u${value.charCodeAt(0).toString(16).padStart(4, '0')}`,
        ),
        true,
      )
      // Fullscreen journal admission does not prove this bounded evidence was
      // delivered in scrollback. Preserve the full capture for its final result.
      if (!runtime.progress.workspaceUsed) presentation?.diagnostic(decoded, operations)
    },
  }
  const terminalFrame = (record: JsonValue): JsonValue =>
    parsed.receive.length === 0 ? record : { type: 'terminal', result: record }
  let terminalEmissionStarted = false
  const emitTerminal = async (record: JsonValue): Promise<void> => {
    terminalEmissionStarted = true
    if (presentation) {
      await presentation.result(record)
      return
    }
    await runtime.writeRecord(`${textDecoder.decode(canonicalJson(terminalFrame(record)))}\n`)
  }
  let input = parsed.input
  try {
    if (parsed.inputFile !== undefined) {
      const path = resolve(runtime.currentDirectory, parsed.inputFile)
      input = decodeJson1(privateReadOperatorFile(path, JSON_1_LIMITS.bytes))
    }
  } catch (error) {
    const message =
      error instanceof PrivateFileInputError
        ? error.message
        : error instanceof Json1Error
          ? `the selected --input file is not FLOW JSON/0: ${error.message}`
          : (error as NodeJS.ErrnoException).code === 'ENOENT'
            ? 'the selected --input file does not exist'
            : (error as NodeJS.ErrnoException).code === 'EACCES'
              ? 'the selected --input file is not readable by the current operator'
              : '--input file capture failed; check that it is a stable, readable regular file'
    throw new CliDiagnostic(
      'JIG_RUN_INPUT_INVALID',
      `${message}\nFile: ${asciiJsonString(parsed.inputFile!.slice(0, 512))}\nCheck --input and the file contents. No Flow was started.`,
      1,
    )
  }
  let capture: ReturnType<typeof privateCaptureAttachments>
  try {
    capture = privateCaptureAttachments(
      parsed.attachments.map((item) => ({
        ...item,
        directory: resolve(runtime.currentDirectory, item.directory),
      })),
    )
  } catch (error) {
    throw new CliDiagnostic(
      'JIG_RUN_FILES_INVALID',
      error instanceof PrivateFileInputError
        ? error.message
        : 'selected input must be a bounded regular-file tree without links or protected host state; check --attach and --select',
      1,
    )
  }
  const files = new PrivateRootRunFiles(
    capture.attachments,
    parsed.output !== undefined,
    runtime.host.delivery,
    parsed.displayBundle?.attachment,
    workspaceRequested || parsed.displayBundle
      ? (attachments) => inputCapture?.setSource(attachments)
      : undefined,
  )
  let inputCapture: PrivateInputInspectionCapture | undefined
  let inputSelection = ''
  let inputInventory = ''
  let unsubscribeInput: (() => void) | undefined
  const publishInput = () => {
    if (!inputCapture) return
    const inventory = {
      generation: inputCapture.generation,
      sourcePublisher: 'root' as const,
      provenance: 'captured-input' as const,
      phase: inputCapture.phase,
      files: inputCapture.files,
    }
    const signature = JSON.stringify(inventory)
    if (signature === inputInventory) return
    inputInventory = signature
    runtime.progress.model.setInputCapture(inventory)
  }
  if (workspaceRequested || parsed.displayBundle) {
    inputCapture = new PrivateInputInspectionCapture(capture.attachments, publishInput)
    runtime.progress.model.setInputArtifacts(
      (publisher, reference) =>
        publisher === 'root' &&
        inputCapture!.files.some(
          (file) => file.attachment === reference.attachment && file.path === reference.path,
        )
          ? `${reference.attachment}/${reference.path}`
          : undefined,
      async (path) => inputCapture!.preview(path),
      async (path) => inputCapture!.read(path),
    )
    unsubscribeInput = runtime.progress.model.subscribeSemantic(() => {
      const selected = [...runtime.progress.model.views.values()]
        .filter((view) => view.publisher === 'root')
        .flatMap((view) => privateViewReferences(view.value))
        .filter((reference) => reference.kind === 'input-artifact')
      const signature = JSON.stringify(selected)
      if (signature === inputSelection) return
      inputSelection = signature
      inputCapture!.select(selected)
      publishInput()
    })
    publishInput()
  }
  let inspectionCapture: PrivateDeliveryInspectionCapture | undefined
  let fileCompletionDeadline: number | undefined
  let localFileClosure: Promise<void> | undefined
  let knownTerminal: JsonValue | undefined
  let knownExecution: JsonValue | undefined
  let knownDelivery: PrivateDeliveryReceipt | undefined
  let deliveryFinalization: Promise<void> | undefined
  let deliveryRetirementFailed = false
  let deliveryCleanupFailureReported = false
  let localFileClosureFailed = false
  let localFileClosureFailureReported = false
  let publicationAttempted = false
  let publicationFailed = false
  const closeLocalFiles = (): Promise<void> => {
    localFileClosure ??= Promise.resolve().then(async () => {
      unsubscribeInput?.()
      unsubscribeInput = undefined
      inputCapture?.retireSource()
      let failed = false
      let failure: unknown
      try {
        const close = files.close()
        const deadline = fileCompletionDeadline ?? runtime.progress.lifetime.presentationDeadline
        await (deadline === undefined ? close : privateBoundInspection(close, { deadline }))
      } catch (error) {
        failed = true
        failure = error
      }
      try {
        capture.close()
      } catch (error) {
        if (!failed) failure = error
        failed = true
      }
      if (failed) {
        localFileClosureFailed = true
        cleanupFailed = true
        throw failure
      }
    })
    return localFileClosure
  }
  const finalizeDelivery = (
    receipt: PrivateDeliveryReceipt | undefined,
  ): Promise<void> | undefined => {
    // A later failure must join the original operation, including its rejection.
    if (deliveryFinalization !== undefined) return deliveryFinalization
    // Spending the command's authority can remove its loss-recovery binding.
    // Unknown work or a failed project close must retain that original owner.
    if (knownTerminal === undefined || cleanupFailed) return undefined
    fileCompletionDeadline = Math.min(
      privatePresentationNow() + PRIVATE_INSPECTION_COMPLETION_MS,
      runtime.progress.lifetime.presentationDeadline ?? Infinity,
    )
    const bound = { deadline: fileCompletionDeadline }
    // Execution cancellation does not cancel spending file authority. This
    // cleanup has its own finite deadline, including after a Run abort.
    deliveryFinalization = Promise.resolve().then(async () => {
      let failed = false
      let failure: unknown
      try {
        if (dashboardEntry !== undefined || parsed.displayBundle) {
          inspectionCapture = await privateCaptureDeliveryInspection(
            runtime.host.delivery,
            receipt,
            {
              presentationDeadline: bound.deadline,
            },
          )
          if (parsed.displayBundle && !publicationAttempted) {
            publicationAttempted = true
            try {
              if (receipt?.status !== 'written' || receipt.source !== 'final')
                throw new CliDiagnostic(
                  'JIG_DISPLAY_BUNDLE_UNAVAILABLE',
                  'The selected display bundle requires verified final delivery. A checkpoint or unavailable delivery cannot publish a final edition.',
                  1,
                )
              const result = await privateRetainDisplayBundle({
                directory: runtime.currentDirectory,
                selection: parsed.displayBundle,
                source: { runId: selectedRunId!, sourceId: 'root' },
                deadline: bound.deadline,
                readOutput: (attachment, path) => {
                  const selected = files.outputAttachments.includes(attachment)
                    ? path
                    : files.artifactResultNames.includes(attachment)
                      ? `${attachment}/${path}`
                      : undefined
                  return selected === undefined ? undefined : inspectionCapture!.read(selected)
                },
                selectInput: (selected) =>
                  inputCapture?.select([
                    ...selected,
                    ...[...runtime.progress.model.views.values()]
                      .filter((view) => view.publisher === 'root')
                      .flatMap((view) => privateViewReferences(view.value))
                      .filter((reference) => reference.kind === 'input-artifact'),
                  ]),
                readInput: (attachment, path) => inputCapture?.read(`${attachment}/${path}`),
              })
              runtime.writeError(
                `Display publication: ${JSON.stringify(result).replace(/[^\u0020-\u007e]/gu, (value) => asciiJsonString(value).slice(1, -1))}\n`,
              )
            } catch (error) {
              publicationFailed = true
              renderFailure(error, runtime)
              runtime.writeError(
                renderDiagnostic(
                  'JIG_DISPLAY_PUBLICATION_FAILED',
                  'The final display publication was not confirmed. The domain result is unchanged. Inspect its receipt before publishing again.',
                ),
              )
            }
          }
        } else if (runtime.host.delivery !== undefined) {
          if (runtime.host.delivery.retire === undefined)
            throw new Error('file authority retirement is unavailable')
          await privateBoundInspection(runtime.host.delivery.retire(bound), bound)
        }
      } catch (error) {
        deliveryRetirementFailed = true
        failed = true
        failure = error
      }
      try {
        await closeLocalFiles()
      } catch (error) {
        if (!failed) failure = error
        failed = true
      }
      if (failed) throw failure
    })
    return deliveryFinalization
  }
  const reportDeliveryCleanupFailure = (): void => {
    if (!deliveryRetirementFailed || deliveryCleanupFailureReported) return
    deliveryCleanupFailureReported = true
    runtime.writeError(
      renderDiagnostic(
        dashboardEntry === undefined
          ? 'JIG_DELIVERY_CLEANUP_FAILED'
          : 'JIG_INSPECTION_CLEANUP_FAILED',
        'Execution and packet delivery retain their reported results. File authority retirement could not be confirmed. Inspect effects before starting new work.',
      ),
    )
  }
  const reportLocalFileCleanupFailure = (): void => {
    if (!localFileClosureFailed || localFileClosureFailureReported) return
    localFileClosureFailureReported = true
    runtime.writeError(
      renderDiagnostic(
        'JIG_RUN_CLEANUP_FAILED',
        'Local file resources could not be confirmed closed. Preserve known results and settle existing work before starting another command.',
      ),
    )
  }
  try {
    if (parsed.output !== undefined) {
      // An explanatory check only: the delivery owner still revalidates and
      // publishes without replacement. This grants no filesystem authority.
      const outputDestination = resolve(runtime.currentDirectory, parsed.output)
      const occupied = await lstat(outputDestination).then(
        () => true,
        (error) => {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
          throw new CliDiagnostic(
            'JIG_OUTPUT_INVALID',
            'cannot inspect --out; check its path and directory permissions. No Flow was started.',
            1,
          )
        },
      )
      if (occupied)
        throw new CliDiagnostic(
          'JIG_OUTPUT_EXISTS',
          `output destination ${asciiJsonString(parsed.output.slice(0, 512))} already exists.\nChoose a new --out directory. Existing files are never replaced. No Flow was started.`,
          1,
        )
      if (runtime.host.delivery === undefined)
        throw new CliDiagnostic(
          'JIG_DELIVERY_UNAVAILABLE',
          'the installed file-delivery owner is unavailable',
          2,
        )
      try {
        await runtime.host.delivery.prepare(
          outputDestination,
          capture.attachments.map((item) => item.rootFd),
        )
      } catch {
        throw new CliDiagnostic(
          'JIG_OUTPUT_INVALID',
          '--out requires a new destination outside input roots and protected state, beneath an existing supported directory. No Flow was started.',
          1,
        )
      }
    }
    runtime.progress.complete()
    const preparedAttempt = await (runtime.host.prepareRun ?? preparePrivateCliRun)({
      projectRoot: runtime.currentDirectory,
      ...(runtime.expectedAdmissionDigest === undefined
        ? {}
        : { expectedApproval: runtime.expectedAdmissionDigest }),
      target:
        parsed.target.kind === 'flow'
          ? flowSelector(parsed.target.path)
          : `binding:${parsed.target.id}`,
      input,
      captured: capture.attachments,
      output: files.identity.output,
      durationMs: parsed.timeoutMs,
    })
    let status: Extract<RootRunStatus, { state: 'terminal' }>
    try {
      status = await withProjectSession(
        runtime.currentDirectory,
        runtime,
        async (session) => {
          runtime.progress.stage('Checking invocation inputs and admitting the reviewed target')
          const accepted = await session.rootAdministration.startPreparedRun({
            ticket: preparedAttempt.ticket,
            request: preparedAttempt.canonicalRequest,
          })
          const receipt = accepted.receipt
          selectedRunId = receipt.runId
          settledRoot = earlyTerminals.get(receipt.runId)
          earlyTerminals.clear()
          runtime.progress.complete()
          runtime.progress.stage('Waiting for the result (Ctrl-C to cancel)')
          try {
            return await waitForTerminal(
              session.rootAdministration,
              receipt.runId,
              runtime.host.pause ?? defaultPause,
              runtime.signal,
            )
          } finally {
            await presentation?.finish()
          }
        },
        {
          ...(runtime.expectedAdmissionDigest === undefined
            ? {}
            : { expectedAdmissionDigest: runtime.expectedAdmissionDigest }),
          runTimeoutMs: parsed.timeoutMs,
          channelOutput,
          files,
        },
        () => {
          cleanupFailed = true
        },
      )
    } catch (error) {
      if (!runtime.signal?.aborted || settledRoot === undefined || outputStop.signal.aborted)
        throw error
      status = settledRoot
    }
    let record = publicTerminal(status.terminal)
    knownTerminal = knownExecution = record
    await dashboardEntry
    runtime.progress.stopUpdates()
    const runDiagnostics = diagnostics.snapshot()
    if (runDiagnostics.entries.length !== 0 || runDiagnostics.truncated)
      record = { ...(record as Record<string, JsonValue>), runDiagnostics }
    if (runtime.signal?.aborted)
      record = { ...(record as Record<string, JsonValue>), command: { status: 'interrupted' } }
    if (cleanupFailed)
      record = {
        ...(record as Record<string, JsonValue>),
        cleanup: { status: 'failed', code: 'PROJECT_CLOSE_FAILED' },
      }
    knownTerminal = record
    if (cleanupFailed) await runtime.progress.closeWorkspace().catch(() => undefined)
    const includeFiles =
      !cleanupFailed && !runtime.signal?.aborted && status.terminal.status === 'succeeded'
    // Packet publication needs its evidence before command finalization.
    const packetCalls =
      parsed.output === undefined
        ? undefined
        : callEvidence?.finish(status.runId, rootTarget, includeFiles)
    let delivery: PrivateDeliveryReceipt | undefined
    if (parsed.output !== undefined) {
      record = {
        ...(record as Record<string, JsonValue>),
        runId: status.runId,
        method: files.method ?? null,
        input: { digest: sha256(canonicalJson(input)), attachments: files.identity.attachments },
      } as unknown as JsonValue
      knownTerminal = record
      const savedCalls = parsed.recordCalls ? packetCalls : undefined
      try {
        runtime.progress.stage('Publishing the result packet')
        delivery = await runtime.host.delivery!.publish(
          record,
          includeFiles ? files.deliveryOutput(runtime.signal) : undefined,
          runtime.signal,
          savedCalls,
        )
      } catch {
        delivery = {
          status: 'unknown',
          destination: resolve(runtime.currentDirectory, parsed.output),
          code: 'CHANNEL_LOST',
        }
      }
      knownDelivery = delivery
      if (delivery.status === 'written') runtime.progress.complete(true)
      record = {
        ...(record as Record<string, JsonValue>),
        delivery,
        ...(savedCalls === undefined || !runtime.host.delivery!.callEvidenceRetained
          ? {}
          : { callEvidence: savedCalls }),
        ...(runtime.host.delivery!.checkpoint === undefined
          ? {}
          : { checkpoint: runtime.host.delivery!.checkpoint }),
      } as unknown as JsonValue
      knownTerminal = record
    }
    // Publication can itself be interrupted after the first record snapshot.
    if (runtime.signal?.aborted)
      record = { ...(record as Record<string, JsonValue>), command: { status: 'interrupted' } }
    knownTerminal = record
    let encodedRecord: Uint8Array
    let fileFinalizationFailed = false
    try {
      const finalization = finalizeDelivery(delivery)
      if (finalization !== undefined) await finalization
      else {
        await runtime.progress.closeWorkspace().catch(() => undefined)
        await closeLocalFiles()
      }
    } catch {
      inspectionCapture?.close()
      inspectionCapture = undefined
      fileFinalizationFailed = true
      cleanupFailed = true
      record = {
        ...(record as Record<string, JsonValue>),
        cleanup: (record as Record<string, JsonValue>).cleanup ?? {
          status: 'failed',
          code:
            dashboardEntry === undefined
              ? 'COMMAND_FINALIZATION_FAILED'
              : 'INSPECTION_CLOSE_FAILED',
        },
      }
      knownTerminal = record
      await runtime.progress.closeWorkspace()
      reportDeliveryCleanupFailure()
      reportLocalFileCleanupFailure()
    }
    const recordedCalls =
      parsed.output === undefined
        ? callEvidence?.finish(
            status.runId,
            rootTarget,
            !cleanupFailed && !runtime.signal?.aborted && status.terminal.status === 'succeeded',
          )
        : packetCalls
    if (parsed.output === undefined && parsed.recordCalls && recordedCalls !== undefined) {
      const extended = {
        ...(record as Record<string, JsonValue>),
        runId: status.runId,
        callEvidence: recordedCalls,
      }
      try {
        validateJson1(terminalFrame(extended))
        record = extended
        knownTerminal = record
      } catch (error) {
        // Optional observations must fit alongside the ordinary terminal frame.
        if (!(error instanceof Json1Error)) throw error
        runtime.writeError(
          renderDiagnostic(
            'JIG_REPORT_LIMIT',
            'Requested child-call evidence was omitted because the combined result exceeds JSON/0 limits. The ordinary execution result and exit status are unchanged. Missing evidence does not prove that no child calls occurred. Repeating the command starts new work.',
          ),
        )
      }
    }
    const artifact = inspectionCapture
      ? {
          resolve: (publisher: string, ref: Extract<Reference, { kind: 'artifact' }>) => {
            if (publisher !== 'root') return undefined
            const path = files.outputAttachments.includes(ref.attachment)
              ? ref.path
              : files.artifactResultNames.includes(ref.attachment)
                ? `${ref.attachment}/${ref.path}`
                : undefined
            return path !== undefined &&
              inspectionCapture!.files.some((f) => f.path === path && f.state !== 'unavailable')
              ? path
              : undefined
          },
          preview: async (path: string) => {
            const preview = inspectionCapture!.preview(path)
            return !preview || (preview.text === undefined && !preview.image)
              ? undefined
              : {
                  text: preview.text ?? '',
                  ...(preview.image ? { image: preview.image } : {}),
                  bytes: preview.bytes,
                  clipped: preview.clipped,
                }
          },
          read: async (path: string) => inspectionCapture!.read(path),
          capture: {
            generation: inspectionCapture.generation,
            sourcePublisher: 'root',
            provenance: 'verified-delivery' as const,
            phase: delivery?.status === 'written' ? ('ready' as const) : ('unavailable' as const),
            files: inspectionCapture.files,
          },
        }
      : undefined
    try {
      encodedRecord = canonicalJson(record)
    } catch {
      // File manifests or late observations may exceed JSON/0 even when the
      // accepted terminal fits. Preserve that terminal; never truncate it or
      // reinterpret a report failure as permission to repeat the Run.
      if (dashboardEntry !== undefined) {
        runtime.writeError(
          renderDiagnostic(
            'JIG_REPORT_LIMIT',
            'The expanded report exceeds JSON/0 limits. The execution terminal is preserved; inspect any result packet before starting new work.',
          ),
        )
        await runtime.progress.settleDisplay(
          {
            ...(publicTerminal(status.terminal) as Record<string, JsonValue>),
            ...((record as Record<string, JsonValue>).cleanup !== undefined
              ? { cleanup: (record as Record<string, JsonValue>).cleanup! }
              : {}),
            ...(delivery === undefined ? {} : { delivery }),
          } as JsonValue,
          artifact,
          recordedCalls,
        )
      } else await runtime.progress.closeWorkspace()
      await emitTerminal(publicTerminal(status.terminal))
      runtime.writeError(
        renderDiagnostic(
          'JIG_REPORT_LIMIT',
          `the expanded report exceeds JSON/0 limits; execution terminal preserved; delivery ${delivery?.status ?? 'not requested'}${cleanupFailed ? '; cleanup failed' : ''}; inspect any --out destination before starting new work`,
        ),
      )
      return 2
    }
    const terminal = status.terminal
    await runtime.progress.settleDisplay(decodeJson1(encodedRecord), artifact, recordedCalls)
    await emitTerminal(decodeJson1(encodedRecord))
    if (terminal.status === 'succeeded' && !presentation)
      runtime.progress.note(
        `Execution completed. Application outcome: ${asciiJsonString(terminal.outcome)}. See output in the JSON result.`,
      )
    if (delivery !== undefined && !presentation)
      runtime.progress.note(
        `Delivery: ${delivery.status}. Destination: ${asciiJsonString(parsed.output!)}.${delivery.status === 'written' ? ' Inspect result.json and files/.' : ' Check the destination before starting new work.'}`,
      )
    if (runtime.host.delivery?.checkpoint != null && !presentation)
      runtime.progress.note(
        'Retained checkpoint information is in result.json; it is not proof of successful execution.',
      )
    // Finish with the cause and recovery action, after any retained evidence.
    if (terminal.status !== 'succeeded')
      runtime.writeError(
        privateCliRunFailure(
          terminal,
          parsed.target,
          runDiagnostics.entries.some((entry) => entry.stderrBytes > 0),
          rootDispatched,
          cleanupFailed,
        ),
      )
    if (cleanupFailed || fileFinalizationFailed || publicationFailed) return 2
    if (delivery !== undefined && delivery.status !== 'written') {
      runtime.writeError(
        renderDiagnostic(
          'JIG_DELIVERY_FAILED',
          [
            delivery.status === 'unknown'
              ? 'Execution is settled. Delivery was unconfirmed. Inspect the original destination first.'
              : 'Execution is settled. Packet delivery failed.',
            terminal.status === 'succeeded'
              ? `To export retained files to a fresh directory, run:\n\n  $ jig attempt export --run ${shellWord(status.runId)} --out ./recovered-packet`
              : 'Repeating the Run starts new work.',
          ].join('\n'),
        ),
      )
      return 2
    }
    if (runtime.signal?.aborted) return 2
    return status.terminal.status === 'succeeded' ? 0 : status.terminal.status === 'failed' ? 1 : 2
  } catch (error) {
    await runtime.progress.closeWorkspace().catch(() => undefined)
    let retirementFailed = false
    try {
      const finalization = finalizeDelivery(knownDelivery)
      await (finalization ?? closeLocalFiles())
    } catch {
      retirementFailed = true
      cleanupFailed = true
      reportDeliveryCleanupFailure()
      reportLocalFileCleanupFailure()
    }
    if (knownTerminal !== undefined) {
      if (!terminalEmissionStarted) {
        const final = {
          ...(knownTerminal as Record<string, JsonValue>),
          cleanup: (knownTerminal as Record<string, JsonValue>).cleanup ?? {
            status: 'failed',
            code:
              retirementFailed && dashboardEntry !== undefined
                ? 'INSPECTION_CLOSE_FAILED'
                : 'COMMAND_FINALIZATION_FAILED',
          },
        }
        let retained: JsonValue
        try {
          retained = decodeJson1(canonicalJson(final))
        } catch {
          retained = knownExecution!
        }
        await emitTerminal(retained)
      }
      renderFailure(error, runtime)
      return 2
    }
    // Unconfirmed execution or project cleanup cannot spend recovery authority
    // or hold an inspector. The original source-exit owner settles unknown work.
    if (localFileClosureFailed && !runtime.signal?.aborted) {
      renderFailure(error, runtime)
      return 2
    }
    // Keep the command's original interruption and primary-error projection.
    throw error
  } finally {
    // Success and catch already observed this same close, including failure.
    // A repeated finally join cannot replace the primary error or renew time.
    await closeLocalFiles().catch(() => undefined)
    inspectionCapture?.close()
    await inputCapture?.close()
  }
}

function parseReview(
  arguments_: readonly string[],
  currentDirectory: string,
): {
  readonly project: string
  readonly yes: boolean
  readonly allowAuthorityChanges: boolean
  readonly details: boolean
  readonly allowResolutionNetwork: boolean
  readonly verification: string | undefined
  readonly generate: boolean
  readonly agent: NativeAcpClient | undefined
  readonly sourceRoots: readonly string[]
} {
  let agent: NativeAcpClient | undefined
  const sourceRoots: string[] = []
  let project: string | undefined
  let yes = false
  let allowAuthorityChanges = false
  let allowResolutionNetwork = false
  let details = false
  let generate = false
  let verification: string | undefined
  for (let index = 1; index < arguments_.length; index++) {
    const argument = arguments_[index]!
    if (argument === '--source-root') {
      const value = arguments_[++index]
      if (value === undefined || value.length === 0 || value.startsWith('-'))
        usage(
          'review',
          '--source-root requires a directory. Prefix a leading dash with ./ or use an absolute path.',
        )
      if (sourceRoots.length >= PRIVATE_WORKSPACE_SOURCE_ROOT_LIMIT)
        usage(
          'review',
          `--source-root accepts at most ${PRIVATE_WORKSPACE_SOURCE_ROOT_LIMIT} directories.`,
        )
      if (
        /[\p{Cc}\u2028\u2029]/u.test(value) ||
        Buffer.from(value).toString('utf8') !== value ||
        Buffer.byteLength(value) > PRIVATE_WORKSPACE_SOURCE_ROOT_PATH_BYTES ||
        Buffer.byteLength(resolve(currentDirectory, value)) >
          PRIVATE_WORKSPACE_SOURCE_ROOT_PATH_BYTES
      )
        usage(
          'review',
          `--source-root requires a valid directory path of at most ${PRIVATE_WORKSPACE_SOURCE_ROOT_PATH_BYTES} UTF-8 bytes without control characters.`,
        )
      sourceRoots.push(value)
      continue
    }
    if (argument === '--agent') {
      if (agent !== undefined) usage('review', '--agent may only be supplied once.')
      const value = arguments_[++index]
      if (value === undefined || !['codex', 'claude'].includes(value))
        usage('review', '--agent requires codex or claude.')
      agent = value as NativeAcpClient
      continue
    }
    if (argument === '--verification') {
      if (verification !== undefined) usage('review', '--verification may only be supplied once.')
      verification = parseVerification('review', arguments_[++index])
      continue
    }
    if (argument === '--yes' && !yes) yes = true
    else if (argument === '--allow-authority-changes' && !allowAuthorityChanges)
      allowAuthorityChanges = true
    else if (argument === '--details' && !details) details = true
    else if (argument === '--generate-contracts' && !generate) generate = true
    else if (argument === '--allow-resolution-network' && !allowResolutionNetwork)
      allowResolutionNetwork = true
    else if (!argument.startsWith('-') && project === undefined) project = argument
    else
      usage(
        'review',
        argument.startsWith('-')
          ? `Unknown or repeated review option ${asciiJsonString(argument.slice(0, 128))}.`
          : 'Specify only one project directory.',
      )
  }
  return {
    project: project ?? currentDirectory,
    yes,
    details,
    allowAuthorityChanges,
    allowResolutionNetwork,
    generate,
    verification,
    agent,
    sourceRoots: Object.freeze(sourceRoots),
  }
}

/** Private installed-launcher seam; it deliberately exposes no package API. */
export function privateCliCommandLifetimeMs(
  arguments_: readonly string[],
  interactiveDashboard = false,
  terminalStderr = false,
  terminalStdout = false,
  reviewBeforeRun = false,
): number | null {
  if (privateCliAttemptOperation(arguments_) === 'submit')
    return privateRootlessCommandLifetime(24 * 60 * 60 * 1000)
  if (privateCliAttemptOperation(arguments_) === 'reconcile')
    return privateRootlessCommandLifetime(5 * 60 * 1000)
  if (arguments_[0] !== 'run') return PRIVATE_ROOTLESS_COMMAND_OVERHEAD_ALLOWANCE_MS
  try {
    const parsed = parseUnresolvedRun(arguments_)
    if (
      ((interactiveDashboard &&
        privateRunDisplay(parsed.display, interactiveDashboard, terminalStdout) === 'tui') ||
        (terminalStderr && parsed.display === 'web')) &&
      !parsed.json &&
      parsed.receive.length === 0
    )
      return null
    return privateRootlessCommandLifetime(
      reviewBeforeRun && (arguments_[1] === undefined || arguments_[1].startsWith('-'))
        ? PRIVATE_MAX_ROOT_RUN_TIMEOUT_MS
        : parsed.timeoutMs,
    )
  } catch {
    // `main` renders invalid invocations inside this short bounded envelope.
    return PRIVATE_ROOTLESS_COMMAND_OVERHEAD_ALLOWANCE_MS
  }
}

/** Private phase identity. Exception text never selects the combined-failure path. */
class PrivateCliSessionCloseFailure extends AggregateError {
  constructor(
    readonly operationCompleted: boolean,
    readonly operationFailure: unknown,
    readonly closeFailure: unknown,
  ) {
    super(
      operationCompleted ? [closeFailure] : [operationFailure, closeFailure],
      'project session close failed',
    )
  }
}

const PROJECT_FAILURE_CAUSES: Readonly<Record<ProjectAdministrationError['code'], string>> = {
  AUTHORITY_APPROVAL_REQUIRED: 'Resource authority requires explicit approval.',
  INVALID_REQUEST: 'The project request was invalid.',
  PROJECT_NOT_FOUND: 'The project could not be found.',
  PROJECT_UNSAFE: 'The project could not be opened safely.',
  PROJECT_STATE_INVALID: 'The retained project state was incompatible or damaged.',
  INVALID_CANDIDATE: 'The project definition was invalid.',
  LOCK_MISMATCH: 'The project lock did not match the reviewed state.',
  PLAN_NOT_FOUND: 'The reviewed project plan was unavailable.',
  STALE_PLAN: 'The reviewed project plan was stale.',
  PROJECT_BUSY: 'The project was already in use.',
  CLEANUP_UNRESOLVED: 'Jig could not confirm cleanup of earlier work.',
  PROJECT_CLOSED: 'The project session was closed.',
  UNAVAILABLE: 'Required project support was unavailable.',
  INTERNAL: 'The host reported an internal failure.',
}

const ROOT_FAILURE_CAUSES: Readonly<Record<RootAdministrationError['code'], string>> = {
  INVALID_REQUEST: 'The Run request was invalid.',
  SUBMISSION_CONFLICT: 'The Run request conflicted with existing work.',
  RUN_NOT_FOUND: 'The Run could not be found.',
  PROJECT_BUSY: 'The project was already in use.',
  CLEANUP_UNRESOLVED: 'Jig could not confirm cleanup of earlier work.',
  PROJECT_CLOSED: 'The project session was closed.',
  UNAVAILABLE: 'Required execution support was unavailable.',
  INTERNAL: 'The host reported an internal failure.',
}

const CLI_FAILURE_CAUSES: Readonly<Record<string, string>> = {
  JIG_USAGE: 'The command arguments were invalid.',
  JIG_COMMAND_UNAVAILABLE: 'The command could not finish.',
  JIG_INSPECTION_UNAVAILABLE: 'The approved snapshot could not be read safely.',
  JIG_TARGET_NOT_FOUND: 'The selected target was not in the approved revision.',
  JIG_AUTHORITY_APPROVAL_REQUIRED: 'Resource authority requires explicit approval.',
  JIG_APPROVAL_REQUIRED: 'The project revision requires approval.',
  JIG_WEB_UNAVAILABLE: 'The local web display could not be prepared.',
  JIG_TUI_UNAVAILABLE: 'The terminal display could not be prepared.',
  JIG_RUN_INPUT_INVALID: 'The Run input was invalid.',
  JIG_RUN_FILES_INVALID: 'The invocation files were invalid or unavailable.',
  JIG_DISPLAY_BUNDLE_UNAVAILABLE: 'The selected display bundle could not be retained.',
  JIG_OUTPUT_INVALID: 'The output destination was invalid or unavailable.',
  JIG_OUTPUT_EXISTS: 'The output destination already existed.',
  JIG_DELIVERY_UNAVAILABLE: 'The result delivery owner was unavailable.',
}

function sessionFailureClassification(error: unknown): { code: string; cause: string } {
  try {
    const causes =
      error instanceof ProjectAdministrationError
        ? PROJECT_FAILURE_CAUSES
        : error instanceof RootAdministrationError
          ? ROOT_FAILURE_CAUSES
          : error instanceof CliDiagnostic
            ? CLI_FAILURE_CAUSES
            : undefined
    if (causes !== undefined) {
      // A known class alone does not make a mutated code or accessor public data.
      const code: unknown = Object.getOwnPropertyDescriptor(error, 'code')?.value
      if (typeof code === 'string' && Object.hasOwn(causes, code))
        return { code, cause: (causes as Readonly<Record<string, string>>)[code]! }
    }
  } catch {
    // Arbitrary thrown values, including proxies, cannot break safe projection.
  }
  return { code: 'UNCLASSIFIED', cause: 'The cause could not be determined.' }
}

function renderSessionCloseFailure(error: PrivateCliSessionCloseFailure): string {
  const operation = sessionFailureClassification(error.operationFailure)
  const close = sessionFailureClassification(error.closeFailure)
  return renderDiagnostic(
    'JIG_CLEANUP_FAILED',
    [
      error.operationCompleted
        ? 'Operation: completed. This does not establish execution success.'
        : `Operation failure: ${operation.code}\n${operation.cause}`,
      `Close failure: ${close.code}\n${close.cause}`,
      'Cleanup could not be confirmed. Preserve the project state and any existing result.',
      'Do not start new work or follow earlier retry advice until the existing work is settled.',
      'If you saved an application ticket, observe that original attempt.',
      'If no saved ticket or result is available, request recovery help from Jig maintainers before retrying.',
      'Next step: https://jig.md/reference/troubleshooting#unconfirmed-cleanup',
    ].join('\n\n'),
  )
}

async function withProjectSession<T>(
  project: string,
  runtime: CliRuntime,
  operation: (session: ProjectSession) => Promise<T>,
  acquisition?: Parameters<PrivateCliCommandHost['acquire']>[1],
  onSettledCloseFailure?: () => void,
): Promise<T> {
  runtime.signal?.throwIfAborted()
  runtime.progress.stage('Verifying Jig runtime')
  const session = await runtime.host.acquire(project, {
    ...acquisition,
    onNotice: (text) => runtime.writeNotice(text),
    onStage: (stage) => {
      runtime.progress.complete(true)
      runtime.progress.stage(stage)
    },
  })
  runtime.progress.complete()
  let closePromise: Promise<void> | undefined
  const close = () => (closePromise ??= session.close())
  const onAbort = () => {
    void close().catch(() => undefined)
  }
  runtime.signal?.addEventListener('abort', onAbort, { once: true })

  let completed = false
  let result: T | undefined
  let failure: unknown
  try {
    runtime.signal?.throwIfAborted()
    result = await operation(session)
    completed = true
  } catch (error) {
    failure = error
  }

  let closeFailure: PrivateCliSessionCloseFailure | undefined
  try {
    runtime.progress.stopUpdates()
    runtime.progress.stage('Stopping remaining work and cleaning up')
    await privateProfileSpan('project-session-close', close)
    runtime.progress.complete()
    if (runtime.signal?.aborted)
      runtime.progress.note('Cleanup complete. The command remains interrupted.')
  } catch (error) {
    closeFailure = new PrivateCliSessionCloseFailure(completed, failure, error)
    onSettledCloseFailure?.()
    // Cleanup uncertainty must survive a missing terminal or broken stdout.
    // The callback enriches a result when available; it does not own this warning.
    runtime.writeError(renderSessionCloseFailure(closeFailure))
  } finally {
    runtime.signal?.removeEventListener('abort', onAbort)
  }

  if (closeFailure !== undefined && (!completed || onSettledCloseFailure === undefined))
    throw closeFailure
  if (!completed) throw failure
  return result as T
}

async function waitForTerminal(
  administration: RootAdministration,
  runId: string,
  pause: (milliseconds: number) => Promise<void>,
  signal?: AbortSignal,
): Promise<Extract<RootRunStatus, { readonly state: 'terminal' }>> {
  while (true) {
    signal?.throwIfAborted()
    const status = await administration.runStatus({ runId })
    if (status.state === 'terminal') return status
    await pause(10)
  }
}

export function publicTerminal(terminal: RootRunTerminal): JsonValue {
  if (terminal.status === 'succeeded') {
    return {
      status: terminal.status,
      outcome: terminal.outcome,
      output: terminal.output,
      diagnostics: terminal.diagnostics,
    } as unknown as JsonValue
  }
  if (terminal.status === 'failed') {
    return {
      status: terminal.status,
      code: terminal.code,
      message: terminal.message,
      ...(terminal.details === undefined ? {} : { details: terminal.details }),
      diagnostics: terminal.diagnostics,
    } as unknown as JsonValue
  }
  return {
    status: terminal.status,
    code: terminal.code,
    message: terminal.message,
  }
}

function cliRuntime(options: PrivateCliOptions): CliRuntime {
  let recordOutput: PrivateCliOutput | undefined
  const writeError =
    options.writeError ??
    ((text: string) => {
      process.stderr.write(text)
    })
  const writeOutput =
    options.writeOutput ??
    ((text: string) => {
      process.stdout.write(text)
    })
  const terminal = options.terminalError ?? options.terminalOutput ?? process.stderr.isTTY === true
  const errorColor = privateCliStyleEnabled(terminal)
  const outputColor = privateCliStyleEnabled(
    options.terminalOutput ?? process.stdout.isTTY === true,
  )
  const progress = new PrivateCliProgress(
    terminal,
    options.writeStderr ?? writeError,
    options.signal,
    privateCliStyleEnabled(terminal),
    () => process.stderr.columns ?? 80,
    (text) =>
      privateCliHumanText(text, errorColor, terminal ? process.stderr.columns || 80 : undefined),
    {
      presentationDeadline: options.presentationDeadline,
      ...(options.webAssets === undefined ? {} : { webAssets: options.webAssets }),
      ...(options.onWebDisplay === undefined ? {} : { onWebDisplay: options.onWebDisplay }),
      ...(options.onRunSettled === undefined ? {} : { onRunSettled: options.onRunSettled }),
    },
  )
  return {
    ...(options.expectedAdmissionDigest === undefined
      ? {}
      : { expectedAdmissionDigest: options.expectedAdmissionDigest }),
    ...(options.standardContractDirectory === undefined
      ? {}
      : { standardContractDirectory: options.standardContractDirectory }),
    humanOutput: options.terminalOutput ?? process.stdout.isTTY === true,
    outputColor,
    outputColumns: process.stdout.columns || 80,
    terminalError: terminal,
    progress,
    host: options.host ?? unavailableHost,
    ...(options.inspectEnvironment === undefined
      ? {}
      : { inspectEnvironment: options.inspectEnvironment }),
    currentDirectory: options.currentDirectory ?? process.cwd(),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    interactive:
      options.interactive ?? (process.stdin.isTTY === true && process.stdout.isTTY === true),
    dashboardInput: options.interactive ?? process.stdin.isTTY === true,
    dashboardInputStream: options.dashboardInputStream ?? process.stdin,
    confirm: async (prompt, signal, output) => {
      progress.pause()
      await progress.flush()
      signal?.throwIfAborted()
      return (options.confirm ?? terminalConfirmation)(prompt, signal, output)
    },
    answer: async (prompt, signal, output) => {
      progress.pause()
      await progress.flush()
      signal?.throwIfAborted()
      return (options.answer ?? terminalAnswer)(prompt, signal, output)
    },
    writeRecord: async (text) => {
      await progress.closeWorkspace()
      progress.pause()
      await progress.flush()
      if (options.writeRecord) await options.writeRecord(text)
      else if (options.writeOutput) writeOutput(text)
      else {
        recordOutput ??= new PrivateCliOutput(process.stdout, new AbortController())
        await recordOutput.write(text)
      }
    },
    writeOutput: (text) => {
      progress.pause()
      writeOutput(
        privateCliHumanText(
          text,
          outputColor,
          (options.terminalOutput ?? process.stdout.isTTY === true)
            ? process.stdout.columns || 80
            : undefined,
        ),
      )
    },
    writeError: (text) => {
      progress.pause()
      progress.notice(text, 'error')
    },
    writeNotice: (text) => progress.notice(text),
    writeReview: async (text) => {
      progress.pause()
      await progress.flush()
      // The planner already bounded and escaped the exact review. Keep it out
      // of the transient progress queue and off machine stdout.
      for (let offset = 0; offset < text.length; offset += 16384) {
        options.signal?.throwIfAborted()
        await (options.writeStderr ?? writeError)(text.slice(offset, offset + 16384))
      }
    },
    writeDiagnostic: (text) => {
      progress.diagnostic(text)
    },
  }
}

const unavailableHost: PrivateCliCommandHost = {
  async acquire() {
    throw new ProjectAdministrationError('UNAVAILABLE', 'the installed Jig host is unavailable')
  },
}

async function terminalConfirmation(
  prompt: string,
  signal?: AbortSignal,
  output?: Writable,
): Promise<boolean> {
  return /^(?:y|yes)$/i.test((await terminalAnswer(prompt, signal, output)).trim())
}

async function terminalAnswer(
  prompt: string,
  signal?: AbortSignal,
  output: Writable = process.stdout,
): Promise<string> {
  signal?.throwIfAborted()
  const terminal = createInterface({
    input: process.stdin,
    output,
    // Line prompts need no raw-mode cursor editor, including on plain terminals.
    terminal: false,
  })
  try {
    return await new Promise<string>((resolve, reject) => {
      const abort = () => {
        reject(signal?.reason)
        terminal.close()
      }
      terminal.once('close', () => {
        signal?.removeEventListener('abort', abort)
        resolve('')
      })
      signal?.addEventListener('abort', abort, { once: true })
      terminal.question(prompt, resolve)
    })
  } finally {
    terminal.close()
  }
}

async function defaultPause(milliseconds: number): Promise<void> {
  await delay(milliseconds)
}

/** Package-private presentation of an already classified command failure. */
export function renderFailure(error: unknown, runtime: Pick<CliRuntime, 'writeError'>): 1 | 2 {
  if (
    error instanceof CheckError &&
    ['PROJECT_JIG_VERSION_MISMATCH', 'PROJECT_JIG_REQUIREMENT_INVALID'].includes(error.code)
  ) {
    runtime.writeError(renderDiagnostic(error.code, error.message))
    return 1
  }
  if (error instanceof PrivateAttemptError) {
    runtime.writeError(
      renderDiagnostic(
        `JIG_ATTEMPT_${error.code}`,
        `${privateAttemptFailureMessage(error.code)}\nNext step: https://jig.md/build/results`,
      ),
    )
    return error.code === 'CLEANUP_UNRESOLVED' || error.code === 'EXECUTION_UNCERTAIN' ? 2 : 1
  }
  // The phase diagnostic was emitted before propagation, including on interruption.
  // Ordinary operation hints may suggest replay, so they do not apply here.
  if (error instanceof PrivateCliSessionCloseFailure) return 2
  if (error instanceof CliDiagnostic) {
    runtime.writeError(renderDiagnostic(error.code, error.message))
    return error.exitCode
  }
  if (error instanceof PrivateInstalledBundleError) {
    runtime.writeError(
      renderDiagnostic(
        'JIG_COMMAND_UNAVAILABLE',
        'The installed Jig runtime is incomplete or invalid. Restore the complete installation. Inspect any result or effects before retrying. See https://jig.md/start/#install.',
      ),
    )
    return 2
  }
  if (error instanceof ProjectAdministrationError) {
    const projected = projectError(error.code)
    const candidateHints: Record<string, string> = {
      PROJECT_JIG_VERSION_MISMATCH: error.message,
      PROJECT_JIG_REQUIREMENT_INVALID: error.message,
      ...ACP_SETUP_HINTS,
      PROJECT_AGENT_OVERRIDE_UNUSED:
        '--agent selects unpinned ACP grants, or affirms a matching pinned client without changing it. Use the pinned client or omit --agent',
      PROJECT_AGENT_SELECTION_REQUIRED: `an unpinned ACP grant needs an operator choice. Review interactively, specify --agent codex or --agent claude, or set ${PRIVATE_AGENT_PREFERENCE_ENV}`,
      PROJECT_AGENT_PREFERENCE_INVALID: PRIVATE_AGENT_PREFERENCE_HINT,
      ...EVALUATOR_HINTS,
      AUTHORING_STALE:
        'run jig review --generate-contracts to refresh the authored contract before review',
      DISPLAY_BUNDLE_OUTPUT_INVALID:
        'Select a declared writable attachment or artifact result with --display-bundle NAME=FILE. Inspect the approved target interface before running again.',
      AUTHORING_INTERRUPTED:
        'run jig review --generate-contracts to finish the recorded batch; resolve edited-file conflicts first',
      AUTHORING_CONFLICT:
        'a generated destination was edited or is not owned by this generator; preserve your changes and restore or move the conflicting file before generating',
      AUTHORING_NODE:
        'contract generation needs Node 22+; set JIG_AUTHORING_NODE_PATH to its absolute executable',
      AUTHORING_COMPILER:
        'the bounded compiler did not complete; check Node 22+ and retry generation',
      AUTHORING_COMPILE: asciiJsonString(error.message),
      METADATA_DELIMITER: 'when present, FLOW.md frontmatter needs two exact --- delimiter lines',
      METADATA_INVALID_YAML:
        'FLOW.md metadata is not valid YAML; check indentation, quotes and key/value syntax',
      METADATA_DUPLICATE_KEY: 'FLOW.md repeats a metadata key; keep one value for each key',
      METADATA_DESCRIPTION: 'when present, description must be nonempty text',
      METADATA_FIELD:
        'a metadata field has an unsupported shape; check the indicated field against https://flow.jig.md/spec/package-format',
      METADATA_YAML_FEATURE:
        'use ordinary YAML values without anchors, aliases, tags or merge keys in FLOW.md',
      METADATA_USES: 'use {} for an uncontracted slot or a package-local contract reference',
      METADATA_REFERENCE: 'use a canonical package-local ./ contract reference',
      PACKAGE_ENTRYPOINT_MISSING:
        'the selected package needs one exact-case FLOW.<suffix> entrypoint',
      PACKAGE_METADATA_OWNER:
        'keep Markdown frontmatter in FLOW.md; use FLOW.meta.json only with a code entrypoint',
      PACKAGE_SCHEMA_OWNER: 'place invocation input and result schemas in FLOW.contract.json',
      SCHEMA_INVALID:
        error.diagnostic?.pointer === '/$schema'
          ? `Set the root "$schema" to "${SCHEMA_1_URI}" in the indicated file, then run jig review again.`
          : 'Correct the indicated schema declaration using FLOW Schema/0; see https://flow.jig.md/spec/schema-files.',
      SCHEMA_INVALID_JSON:
        'Use valid UTF-8 JSON/0 without duplicate keys and within its value limits; see https://flow.jig.md/spec/json-values.',
      SCHEMA_KEYWORD_UNSUPPORTED:
        'Correct the indicated schema using supported FLOW Schema/0 keywords. Run jig review again. See https://flow.jig.md/spec/schema-files.',
      SCHEMA_REFERENCE_INVALID:
        'Use an acyclic same-document reference spelled #/$defs/<name> to an existing root definition; see https://flow.jig.md/spec/schema-files.',
      SCHEMA_LIMIT_EXCEEDED:
        'Reduce schema size or validation work to the FLOW Schema/0 limits; see https://flow.jig.md/spec/schema-files.',
      PACKAGE_PROFILE_UNSUPPORTED:
        'use a runtime and single-invocation contract supported by this host',
      PACKAGE_METADATA_UNSUPPORTED:
        'this host cannot honor the indicated metadata requirement; use a qualified host or revise that requirement explicitly',
      PACKAGE_TOOLS_UNSUPPORTED:
        'the selected runtime cannot enforce this allowed-tools restriction',
      CONTRACT_FIELD: 'check FLOW.contract.json fields against FLOW Invocation Contract/0',
      CONTRACT_IDENTITY:
        'a required interface must declare both its canonical id and exact version',
      CONTRACT_LIMIT:
        'reduce the invocation descriptor or its referenced channel closure to the documented bounds',
      MARKDOWN_FENCE_UNCLOSED: 'close each executable flow fence explicitly',
      MARKDOWN_LIMIT: 'the Markdown procedure exceeds its parser or recipe bounds',
      PROJECT_BINDING_INTERFACE_MISMATCH:
        'select a Flow offering the identical required contract id, version and digest',
      PROJECT_BINDING_INTERFACE_UNRESOLVED:
        'bind each required Flow slot to an exact compatible Flow or Binding',
      PACKAGE_ENTRYPOINT_AMBIGUOUS:
        'keep only one root FLOW.<suffix> implementation in the package',
      PROJECT_BINDING_SETTINGS_INVALID:
        'Binding settings do not match the Flow settings schema; correct the indicated value',
      PROJECT_BINDING_ATTACHMENTS_INVALID:
        'check the Binding attachment directories: use stable project-relative regular-file trees without links, protected state or nested mounts, within the file limits',
      PROJECT_BINDING_ATTACHMENT_UNDECLARED:
        'select only attachment names declared read-only in the Flow contract',
      PROJECT_BINDING_ATTACHMENTS_NOT_CAPTURED:
        'the selected Binding files could not be retained consistently; review stable source directories again',
      PROJECT_BINDING_PACKAGE_MISSING:
        'the Binding references a Flow not selected by jig.ts; correct the path or project membership',
      PROJECT_ENTRYPOINT_INVALID:
        'Fix entrypoint in jig.ts: use an invokable Flow or Binding followed by valid jig run invocation arguments, project-relative paths, and declared unbound attachments or outgoing channels. Operator flags such as --verification are not project defaults.',
      PROJECT_DEFAULT_MISSING:
        'defaultProviders in jig.ts names a missing Flow or Binding; create the selected local Binding and include its Flow in discovery, or correct the selector. Provider selection does not create Bindings',
      PROJECT_DEFAULT_CONTRACT:
        'use a contract ID as the defaultProviders key and select an ordinary Flow offering that same named contract; host-only resource contracts are not eligible',
      PROJECT_DEFAULT_INTERFACE_MISMATCH:
        'the selected default must offer the identical required contract id, version and digest; correct the selection or use an explicit compatible slot',
      PROJECT_DEFAULT_UNAVAILABLE:
        'the selected default cannot run with its current configuration; configure its required slots and grants before review',
      PROJECT_PROVIDER_AMBIGUOUS:
        'more than one implementation matches this contract; choose one in defaultProviders or configure the consumer slot explicitly',
      PROJECT_DEPENDENCY_MISSING:
        'declare the selected npm package in this project package.json dependencies, then review its Flow and required grants',
      PROJECT_DEPENDENCY_IDENTITY:
        'the resolved package does not match its declared name; correct the dependency and review again',
      PROJECT_DEPENDENCY_MANIFEST:
        'provide a bounded valid package.json for the project and the selected Flow dependency',
      PROJECT_DEPENDENCY_UNAVAILABLE:
        'this host cannot prepare npm Flow targets; use a host with declared dependency support',
      PROJECT_DEPENDENCY_LIMIT:
        'select at most 256 npm Flow packages within the existing dependency preparation limits',
      PROJECT_BINDING_SLOT_MISSING:
        'a child slot references a target not selected by jig.ts; correct the slot or project membership',
      PROJECT_BINDING_SLOT_NOT_DIRECT:
        'the selected child Flow cannot run directly with its current slots or settings. Configure its required providers through defaultProviders in jig.ts, or select a Binding that supplies its slots and settings. Then run jig review. No Flow was started by this review.',
      PROJECT_CHILD_BOUND_ATTACHMENTS_UNSUPPORTED:
        'The selected child Binding already retains its own attachments. Select a child Binding without retained attachments. Configure its files through the complete attachment map at this caller slot. No Flow was started by this review. See https://jig.md/build/files.',
      PROJECT_CHILD_ATTACHMENT_MAPPING_INVALID:
        'The child attachment map does not match the caller and child interfaces. Map every declared child attachment with compatible access. Use create only for a writable child attachment. No Flow was started by this review. See https://jig.md/build/files.',
      PROJECT_GRANT_MISSING:
        'the slot names a grant not included by jig.ts; include grants: discover("./grants") and provide the matching <name>.json, or use an inline policy',
      PROJECT_GRANT_INVALID:
        'the grant must contain a supported closed HTTP, command or ACP policy; check its fields against https://jig.md/spec/grants',
      PROJECT_GRANTS_LIMIT:
        'keep the grant catalog within 256 entries and 1 MiB total, with at most 32 KiB per file',
      PROJECT_MEMBER_MISSING:
        'a selected project member is missing; restore it or update the membership in jig.ts',
      PROJECT_MEMBER_COLLISION:
        'project members have colliding paths or names; give each selected member a distinct identity',
      PROJECT_EVALUATION_FAILED:
        'the project definition could not be evaluated; check the indicated module for unknown fields, invalid values, syntax or import errors. defineJig accepts flows, bindings, grants, defaultProviders, entrypoint and limits',
      PROJECT_LIMITS_INVALID: `Check limits.dependencies in jig.ts and these environment variables: ${Object.values(DEPENDENCY_PREPARATION_LIMIT_POLICY.environment).join(', ')}. Values must stay within supported ranges. Prepared byte and file limits must also fit artifact capacity. See https://jig.md/reference/limits.`,
      PROJECT_EVALUATION_LIMIT:
        'project evaluation exceeded a capture or execution limit; keep authoring modules small and inert. The specific limiting resource was not retained. Preserve this diagnostic if a small declaration fails. No Flow was started',
      PROJECT_DECLARATION_INVALID:
        'export a valid defineJig or defineBinding declaration from the indicated module',
      CHANNEL_FIELD: 'check channel declarations and descriptors against FLOW Channel Contract/0',
      CHANNEL_LIMIT: 'check channel declaration counts and descriptor bounds',
      CHANNEL_REFERENCE: 'use a canonical package-local ./ channel contract path',
      PACKAGE_BUN_RESOLUTION_PERMISSION_REQUIRED: `supply bun.lock or rerun jig review with --allow-resolution-network. ${RESOLUTION_WARNING}`,
      PACKAGE_BUN_RESOLUTION_FAILED:
        'dependency resolution failed; requests may already have occurred; check package declarations and registry availability',
      PACKAGE_BUN_RESOLUTION_VERSION_UNAVAILABLE:
        'a requested dependency version or tag is unavailable in the registry; check package.json against published versions or use a declared local workspace dependency',
      PACKAGE_BUN_RESOLVED_SOURCE_UNSUPPORTED:
        'resolved dependencies are unsupported; requests may already have occurred; use integrity-pinned default npm registry dependencies',
      PACKAGE_BUN_SOURCE_UNSUPPORTED:
        'Jig could not identify the unsupported dependency source. Inspect the workspace manifest, lock and patch declarations; see https://jig.md/build/dependencies.',
      PACKAGE_BUN_LOCK_REGISTRY_UNSUPPORTED: unsupportedRegistryLockHint(error),
      PACKAGE_BUN_LOCK_VERSION_UNSUPPORTED:
        'the supplied Bun lock format is unsupported by this host; generate it explicitly with Bun 1.4.4, then review again. Jig does not convert or replace supplied locks',
      PACKAGE_BUN_MANIFEST_SHAPE: 'package.json must contain an object',
      PACKAGE_BUN_MANIFEST_FIELD:
        'the indicated manifest field is unsupported here; use default npm registry dependencies or declared workspace members, with patches declared only at the workspace root',
      PACKAGE_BUN_MANIFEST_DEPENDENCIES:
        'the indicated dependency section must be an object mapping package names to version requests',
      PACKAGE_BUN_MANIFEST_NAME:
        'use valid npm package names; an invalid dependency name is not displayed',
      PACKAGE_BUN_MANIFEST_SOURCE:
        'the indicated dependency request is unsupported; use a default npm registry version or a declared workspace: dependency, not file, Git, URL or custom-registry sources',
      PACKAGE_BUN_MANIFEST_PATCH:
        'patchedDependencies must map exact registry package versions to safe relative .patch files within the documented limits',
      PACKAGE_BUN_WORKSPACE_MISSING:
        'declare the Flow and each workspace dependency in an ancestor package.json workspaces list; workspace dependencies never fall back to npm',
      PACKAGE_BUN_WORKSPACE_INVALID:
        'check workspace membership, unique package names, safe relative paths, root lock, and declared patch files (at most 1 MiB each); links, local member locks, and dependency overrides are unsupported',
      PACKAGE_BUN_WORKSPACE_MOUNT:
        'workspace capture reached an unselected mount boundary at the indicated project-relative location. Select this mounted directory with jig review --source-root DIRECTORY if it contains declared workspace members. A deeper member selection cannot bypass this boundary. Resolve DIRECTORY from the invocation directory. Alternatively, use source without nested mounts. Mounted files and mounts inside package source remain unsupported',
      PACKAGE_BUN_WORKSPACE_SOURCE_MISSING:
        'the indicated workspace source is missing. Restore the declared member or source file, then review again',
      PACKAGE_BUN_WORKSPACE_SOURCE_SYMLINK:
        'the indicated workspace source is a symbolic link. Use ordinary source directories and files. --source-root does not permit links',
      PACKAGE_BUN_WORKSPACE_SOURCE_INVALID:
        'the indicated workspace path is not an ordinary directory. Use a real directory without symbolic links, then review again',
      PACKAGE_BUN_WORKSPACE_SOURCE_ACCESS:
        'the indicated workspace source cannot be read. Check its directory and file permissions, then review again',
      PACKAGE_BUN_WORKSPACE_SOURCE_UNAVAILABLE:
        'the indicated workspace source could not be opened safely. Check that the source is stable and accessible on a qualified host',
      PACKAGE_BUN_SOURCE_ROOT_INVALID:
        'select distinct ordinary directories below the enclosing Bun workspace root. Omit the already selected project root. Links, duplicate directories and workspace-root overrides are unsupported',
      PACKAGE_BUN_SOURCE_ROOT_MISSING:
        'the selected source-root directory is missing. Restore it or correct --source-root relative to the invocation directory, then review again',
      PACKAGE_BUN_SOURCE_ROOT_UNREADABLE:
        'the selected source-root directory cannot be read. Check its permissions, then review again',
      PACKAGE_BUN_SOURCE_ROOT_UNAVAILABLE:
        'the selected source-root directory could not be acquired safely. Check that the directory is stable and accessible on a qualified host',
      PACKAGE_BUN_WORKSPACE_VERSION:
        'a workspace package version does not satisfy its workspace: declaration; correct the declaration or local package version',
      PACKAGE_BUN_WORKSPACE_BUILD_REQUIRED:
        'a declared workspace export is missing; build the local dependency before jig review',
      PACKAGE_BUN_WORKSPACE_CHANGED:
        'workspace inputs changed during capture; retry review after the edits settle',
      PROJECT_HTTP_UNAVAILABLE:
        'configure the selected slot grants and bearer environment variables before review',
      PROJECT_ACP_UNAVAILABLE:
        'configure the native client named in the affected ACP grant: its operator executable, model and authentication; then retry jig review',
      PACKAGE_BUN_LOCK_INVALID: 'bun.lock is invalid; correct the supplied lock',
      PACKAGE_FLOW_IMPORT_OUTSIDE_CAPTURE: error.message,
      PACKAGE_BUN_LOCK_STALE: staleDependencyLockHint(error),
      PACKAGE_BUN_PROXY_INVALID: PRIVATE_BUN_HTTPS_PROXY_HINT,
      PACKAGE_BUN_INPUT_LIMIT:
        'the selected package sources exceed the preparation limit; reduce captured package files and see https://jig.md/build/dependencies',
      PACKAGE_BUN_OUTPUT_LIMIT: dependencyPreparationLimitHint(error),
      PACKAGE_BUN_PROJECT_COUNT_LIMIT: dependencyPreparationLimitHint(error),
      PACKAGE_BUN_PROJECT_OUTPUT_LIMIT:
        'Reduce the prepared dependency content or the Flow selection in jig.ts, then review again. The aggregate byte limit covers the whole review. See https://jig.md/reference/limits.',
    }
    const hint =
      candidateHints[error.diagnostic?.code ?? ''] ??
      (error.diagnostic?.code === 'PACKAGE_BUN_NODE_MODULES'
        ? 'move generated node_modules outside the Flow package; jig review prepares its locked production dependencies'
        : error.diagnostic?.code === 'PACKAGE_BUN_PREPARATION_FAILED'
          ? 'locked dependencies could not be prepared; check registry access, the preparation proxy, and package availability'
          : undefined)
    runtime.writeError(
      error.diagnostic !== undefined
        ? renderProjectDiagnostic(error, hint ?? projected.message)
        : renderDiagnostic(error.code, projected.message),
    )
    return projected.exitCode
  }
  if (error instanceof RootAdministrationError) {
    if (
      error.details &&
      typeof error.details === 'object' &&
      !Array.isArray(error.details) &&
      (error.details as Record<string, JsonValue>).code === 'RUN_APPROVAL_CHANGED'
    ) {
      runtime.writeError(
        renderDiagnostic(
          'RUN_APPROVAL_CHANGED',
          'The project approval changed after selection. Inspect it with jig inspect, then invoke jig run again. No Flow was started by this invocation.',
        ),
      )
      return 2
    }

    if (
      error.code === 'UNAVAILABLE' &&
      error.details !== null &&
      typeof error.details === 'object' &&
      !Array.isArray(error.details) &&
      ['ADMISSION_MISSING', 'STALE_PLAN'].includes(
        String((error.details as Record<string, JsonValue>).code),
      )
    ) {
      runtime.writeError(
        renderDiagnostic(
          String((error.details as Record<string, JsonValue>).code),
          'The project has no usable reviewed revision. No Flow was started. Complete jig review before running.',
        ),
      )
      return 2
    }
    if (
      error.details !== null &&
      typeof error.details === 'object' &&
      !Array.isArray(error.details) &&
      (error.details as Record<string, JsonValue>).code === 'RUN_ATTACHMENTS_INVALID'
    ) {
      runtime.writeError(
        renderDiagnostic(
          'JIG_RUN_FILES_INVALID',
          renderFileMappingGuidance(
            (error.details as Record<string, JsonValue>).fileMapping,
            (error.details as Record<string, JsonValue>).fileLimitExceeded === true,
          ),
        ),
      )
      return 1
    }
    const projected = rootError(error.code)
    runtime.writeError(renderDiagnostic(error.code, projected.message))
    return projected.exitCode
  }
  runtime.writeError(
    renderDiagnostic(
      'JIG_COMMAND_UNAVAILABLE',
      'The cause could not be determined. Inspect the result and any effects before starting new work. Check https://jig.md/build/results and include this diagnostic code when reporting the failure.',
    ),
  )
  return 2
}

function renderFileMappingGuidance(
  value: JsonValue | undefined,
  fileLimitExceeded: boolean,
): string {
  const mapping =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, JsonValue>)
      : {}
  const names = (key: string): string[] =>
    Array.isArray(mapping[key])
      ? (mapping[key] as JsonValue[])
          .slice(0, 8)
          .filter(
            (name): name is string =>
              typeof name === 'string' &&
              /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) &&
              name.length <= 64,
          )
      : []
  const missing = names('missingReads'),
    unknown = names('unknownNames'),
    bound = names('boundOverrides'),
    writable = names('missingWritableDestination')
  const lines = ['Invocation files do not match this reviewed target. No Flow was started.']
  if (missing.length)
    lines.push(`Missing read attachments: ${missing.map(asciiJsonString).join(', ')}.`)
  if (unknown.length)
    lines.push(`Remove undeclared attachment mappings: ${unknown.map(asciiJsonString).join(', ')}.`)
  if (bound.length)
    lines.push(
      `Remove overrides of review-pinned attachments: ${bound.map(asciiJsonString).join(', ')}.`,
    )
  if (writable.length)
    lines.push(
      `Supply a result destination for writable attachments: ${writable.map(asciiJsonString).join(', ')}.`,
    )
  if (!missing.length && !unknown.length && !bound.length && !writable.length)
    lines.push(
      fileLimitExceeded
        ? 'Combined input attachments exceed the 64-file/64-MiB limit. Reduce the supplied files.'
        : 'Supply exactly the declared unbound read attachments and the required output destination; captured Binding attachments cannot be overridden.',
    )
  if (missing.length || writable.length) {
    const flags = missing.map((name) => `--attach ${shellWord(`${name}=./${name}-input`)}`)
    if (writable.length) flags.push('--out ./result-packet')
    lines.push(
      '',
      'Template: replace the target and input directories; retain your other required input/options:',
      '',
      `  $ jig run <target> ${flags.join(' ')}`,
    )
  }
  lines.push(
    '',
    'Inspect the approved interface and complete invocation template:',
    '',
    '  $ jig inspect <target>',
    '',
    'A bare jig run uses the approved entrypoint defaults when the project supplies them.',
  )
  return lines.join('\n')
}

function projectError(code: ProjectAdministrationError['code']): {
  readonly message: string
  readonly exitCode: 1 | 2
} {
  const invalid =
    code === 'INVALID_REQUEST' ||
    code === 'PROJECT_NOT_FOUND' ||
    code === 'PROJECT_UNSAFE' ||
    code === 'PROJECT_STATE_INVALID' ||
    code === 'INVALID_CANDIDATE' ||
    code === 'LOCK_MISMATCH' ||
    code === 'PLAN_NOT_FOUND' ||
    code === 'STALE_PLAN'
  const messages: Record<ProjectAdministrationError['code'], string> = {
    AUTHORITY_APPROVAL_REQUIRED: 'Review resource delegation changes and approve them explicitly.',
    INVALID_REQUEST:
      'The project request is invalid. Check the command options with jig review --help.',
    PROJECT_NOT_FOUND:
      'the project was not found; change into a Jig project or pass its directory to jig review',
    PROJECT_UNSAFE:
      'The project cannot be opened safely. Check its ownership and permissions against https://jig.md/start/#supported-host.',
    PROJECT_STATE_INVALID:
      'the retained .jig state is incompatible with this Jig build or damaged; preserve .jig and jig.lock for recovery. Once prior work is confirmed stopped and cleaned up, move them outside the project and run jig review again',
    INVALID_CANDIDATE:
      'The project definition is invalid. Check jig.ts and the selected Flow declarations; see https://jig.md/start/.',
    LOCK_MISMATCH:
      'The project lock does not match the reviewed state. Inspect and approve the current revision:\n\n  $ jig review',
    PLAN_NOT_FOUND:
      'The reviewed project changes are no longer available. Inspect a fresh proposal:\n\n  $ jig review',
    STALE_PLAN:
      'The project changed before approval could be recorded. Let source edits settle, then:\n\n  $ jig review',
    PROJECT_BUSY:
      'the project is already in use; wait for its current command to finish or cancel that command; do not delete .jig to bypass ownership',
    CLEANUP_UNRESOLVED:
      'Jig could not confirm cleanup of earlier work. Preserve .jig and the original recovery record. See https://jig.md/reference/troubleshooting#unconfirmed-cleanup.',
    PROJECT_CLOSED:
      'The project session is closed. Inspect any result and cleanup status before starting another command.',
    UNAVAILABLE:
      'The project command is unavailable. Check the supported host and installation requirements at https://jig.md/start/#supported-host.',
    INTERNAL:
      'The project command failed; its cause could not be determined. Preserve any result and check https://jig.md/build/results before starting new work.',
  }
  return { message: messages[code], exitCode: invalid ? 1 : 2 }
}

function rootError(code: RootAdministrationError['code']): {
  readonly message: string
  readonly exitCode: 1 | 2
} {
  const invalid =
    code === 'INVALID_REQUEST' || code === 'SUBMISSION_CONFLICT' || code === 'RUN_NOT_FOUND'
  const messages: Record<RootAdministrationError['code'], string> = {
    INVALID_REQUEST:
      'The Run request is invalid. Check the target and options with jig run --help.',
    SUBMISSION_CONFLICT:
      'The Run request conflicts with existing work. Inspect the existing result and effects before starting new work; see https://jig.md/build/results.',
    RUN_NOT_FOUND:
      'The Run could not be found. Its effects are not established by this failure. Check https://jig.md/build/results before starting new work.',
    PROJECT_BUSY:
      'The project is already in use. Wait for the current command to finish or cancel it and wait for cleanup.',
    CLEANUP_UNRESOLVED:
      'Jig could not confirm cleanup of earlier work. Preserve .jig and the original recovery record. See https://jig.md/reference/troubleshooting#unconfirmed-cleanup.',
    PROJECT_CLOSED:
      'The project session is closed. Inspect any result and cleanup status before starting another command.',
    UNAVAILABLE:
      'The Run command is unavailable. Check https://jig.md/start/#supported-host and inspect any existing result before starting new work.',
    INTERNAL:
      'The Run command failed; its cause could not be determined. Inspect the result and any effects, and check https://jig.md/build/results before starting new work.',
  }
  return { message: messages[code], exitCode: invalid ? 1 : 2 }
}

export function privateCliRunFailure(
  terminal: Exclude<RootRunTerminal, { readonly status: 'succeeded' }>,
  target: RunTargetRef,
  hasRunDiagnostics = false,
  rootDispatched = true,
  cleanupUnconfirmed = false,
): string {
  if (cleanupUnconfirmed)
    return renderDiagnostic(
      terminal.code,
      `${terminal.status === 'lost' ? 'Execution was lost.' : terminal.code === 'CANCELLED' ? 'Execution was cancelled.' : 'Execution failed.'}${terminal.message.trim() ? `\n\nReported cause:\n  ${asciiJsonString(terminal.message)}` : ''}\n\nCleanup remains unconfirmed. Preserve the result and settle existing work before following any retry advice.\nNext step: https://jig.md/reference/troubleshooting#unconfirmed-cleanup`,
      terminal.status === 'lost' ? 'Execution lost' : 'Run failed',
    )
  if (terminal.code === 'PROTOCOL_ERROR')
    return renderDiagnostic(
      'JIG_RUN_PROTOCOL_ERROR',
      'The Flow did not complete the FLOW Run/0 exchange.\nCheck its SDK version against this Jig release and keep stdout reserved for protocol messages.\nInspect the result and any effects before another Run; review source changes first. See https://flow.jig.md/spec/run-sdk.',
    )
  const details =
    terminal.status === 'failed' &&
    terminal.details !== null &&
    typeof terminal.details === 'object' &&
    !Array.isArray(terminal.details)
      ? (terminal.details as Record<string, JsonValue>)
      : undefined
  if (
    !rootDispatched &&
    terminal.code === 'UNAVAILABLE' &&
    details?.code === 'RUN_TARGET_UNAVAILABLE'
  ) {
    const availability =
      details.availability &&
      typeof details.availability === 'object' &&
      !Array.isArray(details.availability)
        ? (details.availability as Record<string, JsonValue>)
        : {}
    const causes = Array.isArray(availability.causes) ? availability.causes : []
    const reasons = causes.slice(0, 16).flatMap((value) => {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return []
      const cause = value as Readonly<Record<string, JsonValue>>
      const diagnostic = typeof cause.diagnostic === 'string' ? cause.diagnostic : ''
      if (typeof cause.slot !== 'string') return []
      const slot = asciiJsonString(cause.slot)
      if (Object.hasOwn(ACP_SETUP_CAUSES, diagnostic))
        return [`Slot ${slot}: ${ACP_SETUP_CAUSES[diagnostic]}\n${ACP_SETUP_HINTS[diagnostic]}`]
      const blocked =
        cause.target && typeof cause.target === 'object' && !Array.isArray(cause.target)
          ? (cause.target as Record<string, JsonValue>)
          : {}
      const child =
        blocked.kind === 'binding' && typeof blocked.id === 'string'
          ? `binding:${blocked.id}`
          : blocked.kind === 'flow' && typeof blocked.path === 'string'
            ? flowSelector(blocked.path)
            : undefined
      return child === undefined
        ? []
        : [
            `Required target ${asciiJsonString(child)} at slot ${slot} is unavailable. Inspect its retained cause:\n\n  $ jig inspect ${shellWord(child)}`,
          ]
    })
    if (causes.length > 16)
      reasons.push(`Inspect the target to see ${causes.length - 16} more retained causes.`)
    return renderDiagnostic(
      'RUN_TARGET_UNAVAILABLE',
      [
        'This target was approved as unavailable. No Flow was started.',
        ...(reasons.length === 0
          ? ['Required execution support was unavailable during review.']
          : reasons),
        'After correcting the reported setup or selected grant, review again:\n\n  $ jig review',
      ].join('\n\n'),
      'Target unavailable',
    )
  }
  if (terminal.code === 'REVIEW_REQUIRED')
    return renderDiagnostic(
      'REVIEW_REQUIRED',
      'The current execution environment no longer matches your approval. Jig, its runtime, the selected Agent configuration, or sandbox support has changed.\nNo Flow was started for this Run.\n\nNext step: Inspect the changes and approve the revision before running this target again:\n\n  $ jig review',
      'Review required',
    )
  if (details?.code === 'RUN_TARGET_NOT_FOUND') {
    const targets = Array.isArray(details.availableTargets)
      ? details.availableTargets
          .slice(0, 16)
          .filter((value): value is string => typeof value === 'string')
      : []
    return renderDiagnostic(
      'JIG_RUN_TARGET_NOT_FOUND',
      `That target is not in the reviewed revision. No Flow was started.\n\nReviewed targets:\n${targets.length === 0 ? '  None. Add a Flow under flows/ first.' : targets.map((target) => `  ${asciiJsonString(target.slice(0, 512))}`).join('\n')}\n\nNext step: Choose an exact target above. No target is selected automatically. After changing jig.ts, review it:\n\n  $ jig review`,
    )
  }
  if (terminal.code === 'INVALID_INPUT')
    return renderDiagnostic(
      'JIG_RUN_INPUT_INVALID',
      privateCliInvalidInputText(
        details,
        shellWord(target.kind === 'flow' ? `flow:${target.path}` : `binding:${target.id}`),
      ),
    )
  if (terminal.status === 'lost')
    return renderDiagnostic(
      terminal.code,
      'Effects may be uncertain; do not blindly repeat the Run. Inspect the result and any effects before starting new work. See https://jig.md/build/results.',
      'Execution lost',
    )
  if (
    terminal.code === 'EXECUTION_FAILED' &&
    terminal.diagnostics.stderrBytes === 0 &&
    (!terminal.message.trim() || terminal.message === 'root Run execution failed')
  )
    return renderDiagnostic(
      terminal.code,
      `Execution failed, but the host did not retain a more specific cause.\n${hasRunDiagnostics ? 'See the attributed diagnostics shown above; diagnostic text is not a confirmed cause.' : 'No Flow diagnostic text was captured. This result does not establish whether the Flow started.'}\n\nInspect any effects before starting new work. See https://jig.md/build/results.`,
      'Run failed',
    )
  const reasons: Record<string, string> = {
    CANCELLED: 'Execution was cancelled.',
    DEADLINE_EXCEEDED: 'Execution reached its deadline.',
    OWNER_CLOSED: 'Execution stopped because its owner closed.',
    OPERATION_CONFLICT: 'The operation conflicts with existing work.',
    UNAVAILABLE: 'Required execution support was unavailable.',
    PERMISSION_DENIED: 'The requested action was outside the approved permissions.',
    RESOURCE_EXHAUSTED: 'Execution reached a resource limit.',
    INVALID_RESULT: 'A Flow or one of its operations rejected a returned result.',
    UNCERTAIN: 'The operation may have produced effects; do not blindly repeat the Run.',
    EXECUTION_FAILED: 'The Flow could not complete execution.',
    CHANNEL_LOST: 'A required connection was lost.',
    LAGGED: 'A required receiver could not keep up with its channel.',
    DISCONNECTED: 'A required participant disconnected.',
  }
  return renderDiagnostic(
    terminal.code,
    `${reasons[terminal.code] ?? 'The cause could not be determined.'}${terminal.message.trim() ? `\n\nReported cause:\n  ${asciiJsonString(terminal.message)}` : ''}\n\nInspect any effects before starting new work. See https://jig.md/build/results.`,
    terminal.code === 'CANCELLED' ? 'Run cancelled' : 'Run failed',
  )
}

function staleDependencyLockHint(error: ProjectAdministrationError): string {
  const lockPath = error.diagnostic?.lockPath
  const directory = lockPath === undefined ? undefined : dirname(lockPath)
  const afterRepair =
    'Inspect the updated bun.lock, then rerun your jig review command.\n    --allow-resolution-network permits resolving missing locks; it does not update a supplied lock.'
  const command = 'bun install --lockfile-only --ignore-scripts'
  const repair =
    directory !== undefined && /^[\x20-\x7e]+$/.test(directory)
      ? `From the reviewed project's directory, update the dependency lock:\n\n  $ ${command} --cwd ${shellWord(directory)}`
      : `Open the directory containing the supplied bun.lock, then update the dependency lock:\n\n  $ ${command}`
  return `${repair}\n\n    ${afterRepair}`
}

function unsupportedRegistryLockHint(error: ProjectAdministrationError): string {
  const path = error.diagnostic?.path
  if (path === undefined || !/^[\x20-\x7e]+$/.test(path))
    return 'Configure Bun to use the default npm registry. Delete the indicated bun.lock, then run bun install --lockfile-only --ignore-scripts in its directory. Inspect the new lock and retry review.'
  const directory = dirname(path)
  return `Configure Bun to use the default npm registry. From the reviewed project directory, regenerate the dependency lock:\n\n  $ rm -- ${shellWord(path)}\n  $ bun install --lockfile-only --ignore-scripts --cwd ${shellWord(directory)}\n\n    Regeneration can change dependency versions. Inspect the new lock, then retry jig review.`
}

function dependencyPreparationLimitHint(error: ProjectAdministrationError): string {
  if (error.diagnostic?.code === 'PACKAGE_BUN_PROJECT_COUNT_LIMIT')
    return `Set limits.dependencies.maxPreparations in jig.ts or ${DEPENDENCY_PREPARATION_LIMIT_POLICY.environment.maxPreparations} to an integer between ${DEPENDENCY_PREPARATION_LIMIT_POLICY.minimum} and ${DEPENDENCY_PREPARATION_LIMIT_POLICY.maximum.maxPreparations}. Exported environment values take precedence. The allowance counts distinct dependency preparations per review. Aggregate byte and time limits still apply. It grants no additional network or Run authority.\n\n    Rerun your review command after adjusting the allowance. See https://jig.md/reference/limits.`
  const detail = error.diagnostic?.preparationLimit
  if (detail?.profile === 'evaluation')
    return 'The evaluation dependency tree exceeds its fixed preparation profile. Reduce its dependencies and see https://jig.md/reference/limits. Production dependency overrides do not apply to evaluation.'
  const field =
    detail?.dimension === 'bytes'
      ? 'maxPreparedBytes'
      : detail?.dimension === 'files'
        ? 'maxPreparedFiles'
        : undefined
  const keys: readonly ('maxPreparedBytes' | 'maxPreparedFiles')[] =
    field === undefined ? ['maxPreparedBytes', 'maxPreparedFiles'] : [field]
  return `The prepared execution tree includes source, production dependencies, lock and layout bytes. Adjust ${keys.map((key) => `limits.dependencies.${key} in jig.ts or ${DEPENDENCY_PREPARATION_LIMIT_POLICY.environment[key]}`).join('; ')}. Exported environment values take precedence. Then rerun your review command. See https://jig.md/reference/limits.`
}

function renderProjectDiagnostic(error: ProjectAdministrationError, message: string): string {
  const diagnostic = error.diagnostic
  if (diagnostic === undefined) return renderDiagnostic(error.code, message)
  const pointer =
    diagnostic.pointer === undefined ? '' : `\n  Value: ${asciiJsonString(diagnostic.pointer)}`
  const mismatch = schemaTypeMismatchText(diagnostic.typeMismatch)
  const schemaKeyword =
    diagnostic.code === 'SCHEMA_KEYWORD_UNSUPPORTED' && diagnostic.pointer?.startsWith('/')
      ? diagnostic.pointer
          .slice(diagnostic.pointer.lastIndexOf('/') + 1)
          .replaceAll('~1', '/')
          .replaceAll('~0', '~')
      : undefined
  const cause =
    schemaKeyword !== undefined
      ? `The schema keyword ${asciiJsonString(schemaKeyword)} is not supported by FLOW Schema/0.`
      : diagnostic.code === 'PACKAGE_BUN_LOCK_STALE'
        ? 'The package declarations in package.json no longer match bun.lock.'
        : diagnostic.code === 'PACKAGE_BUN_LOCK_REGISTRY_UNSUPPORTED'
          ? 'The dependency lock contains a non-default registry source.'
          : diagnostic.code === 'PACKAGE_BUN_PROJECT_COUNT_LIMIT'
            ? 'Review reached its limit for distinct dependency preparations. No Flow was started by this review.'
            : diagnostic.code === 'PACKAGE_BUN_PROJECT_OUTPUT_LIMIT'
              ? 'The prepared files and layouts exceed the fixed aggregate review limit.'
              : ACP_SETUP_CAUSES[diagnostic.code]
  const lock =
    diagnostic.lockPath === undefined || diagnostic.lockPath === diagnostic.path
      ? ''
      : `\n  Dependency lock: ${asciiJsonString(diagnostic.lockPath)}`
  const detail = diagnostic.preparationLimit
  const field =
    detail?.dimension === 'preparations'
      ? 'maxPreparations'
      : detail?.dimension === 'bytes'
        ? 'maxPreparedBytes'
        : 'maxPreparedFiles'
  const unit =
    detail?.dimension === 'preparations'
      ? 'distinct dependency preparations'
      : detail?.dimension === 'bytes'
        ? 'bytes'
        : 'file/alias records'
  const limit =
    detail === undefined
      ? ''
      : `\n  Observed: at least ${detail.observed} ${unit}\n  Effective limit: ${detail.maximum}\n  Limit source: ${detail.profile === 'evaluation' ? 'fixed evaluation profile' : detail.origin === 'environment' ? DEPENDENCY_PREPARATION_LIMIT_POLICY.environment[field] : detail.origin === 'project' ? `jig.ts limits.dependencies.${field}` : detail.origin === 'default' ? 'built-in default' : 'preparation policy'}`
  const selection =
    ACP_SETUP_CAUSES[diagnostic.code] !== undefined && diagnostic.pointer?.startsWith('/slots/')
      ? '\n  Agent selection: the resource grant at this Binding slot.'
      : ''
  const alternative = selection
    ? '\n\n  Use another installed client\n    Edit client in the ACP grant selected by this slot (its inline Binding value or named JSON file), choosing codex or claude. Check model and client-specific policy, then review the change:\n\n  $ jig review'
    : ''
  return `Review could not finish\n\n${cause === undefined ? '' : `  Cause: ${cause}\n\n`}  Location: ${asciiJsonString(diagnostic.path)}${pointer}${lock}${limit}${selection}${mismatch === undefined ? '' : `\n  ${mismatch}`}\n\n  Next step\n    ${message}${alternative}\n\n  Diagnostic code: ${diagnostic.code}\n  Category: ${error.code}\n`
}

if (import.meta.main) {
  const controller = new AbortController()
  const interrupt = () => {
    controller.abort()
  }
  process.once('SIGINT', interrupt)
  process.once('SIGTERM', interrupt)
  try {
    process.exitCode = await main(process.argv.slice(2), { signal: controller.signal })
  } finally {
    process.removeListener('SIGINT', interrupt)
    process.removeListener('SIGTERM', interrupt)
  }
}
