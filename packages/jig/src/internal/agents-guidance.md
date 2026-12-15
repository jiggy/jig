# Private native Agent resources

Apply these rules when the parent reading map selects this domain.
Read the [shared host contracts](AGENTS.md) before changing its implementation.

## Find a module

These links locate module rules. All selected domain requirements still apply.

- [private-acp-resources](#private-acp-resources)
- [acp-setup-diagnostics](#acp-setup-diagnostics)
- [finite-acp-policy](#finite-acp-policy)

## Ownership

- Admission storage retains private native-session snapshots under exact
  recipient scopes. It permits at most sixteen 8 MiB UTF-8 rollouts, with
  24-hour logical expiry. Atomic single-use claims reserve their row and capacity
  until restoration or accepted native resume. Claimed rows cannot be claimed again.

  Claims atomically bind to the consuming root, including project-lifetime
  snapshots. Successful resume discards the reservation. Failed startup restores
  its original scope and lifetime. Fenced root terminal recovery discards any
  outstanding claims while preserving unclaimed project-lifetime history.

  Access requires the current coordinator and an active prepared root Run. Run-scoped
  snapshots additionally bind to that root. Successors inherit their lifetime.

  Terminal commit atomically removes temporary state, including through
  recovery. Storage failure prevents terminal completion. Cross-Run snapshots
  retain their separate expiry policy. Native collectors own clean-close,
  content and current-grant validation. A reference grants no authority. Storage
  or ownership uncertainty must not become successful retention.

  Expected retention loss reports a closed reason. Only recognized
  content-profile rejection is optional. Unexpected collector/I/O errors remain
  execution failures.

- Native client launchers, reviewed runtime policy, private authentication and
  bounded process ownership. Ordinary Agent packages own method preparation,
  response interpretation and optional updates. No Agent method runs inside the
  coordinator. `codex-installation.ts` resolves the current official npm Codex
  launcher and Volta's recorded Npm installation to the declared native platform
  package. Read only bounded regular metadata, at most 64 KiB per record and 32
  package ancestors. Never execute a dispatcher, JavaScript launcher or package
  manager.

  Metadata and inferred native paths stay outside project routes even with an
  explicit wrapper override. An existing invalid nearest package cannot fall
  back to another installation. Only native executable/support bytes enter the
  provider identity and execution projection. Launch never rediscovers metadata.

### private-acp-resources

- `private-acp-resources.ts` captures operator configuration before project
  loading and resolves only each target's exact granted clients. Selected
  runtime identities enter the recipe and review. Launch revalidates their bytes
  and authentication. CLI and SDK planning retain per-target readiness.
  A known prerequisite refusal skips execution preparation for affected targets.
  Reject native destinations under sandbox-reserved paths during selection with
  the closed location diagnostic.

  Review and dispatch compose the same Bun and
  Agent file projection. Reject different sources assigned to one destination
  and deduplicate identical source and destination pairs.

  Share sealing's path predicate. Preflight neither mounts files nor replaces
  launch-time validation. Cache selected configurations by client, authProfile,
  model and reasoning effort. Model and effort are independent of authentication.

### acp-setup-diagnostics

- `acp-setup-diagnostics.ts` owns closed client/stage setup diagnostics and
  corrective hints. Preserve known failures through planning and CLI rendering.
  Raw exceptions, private paths and credentials never become recovery text. Keep
  cause separate from guidance. Installation and sandbox-helper advice follows
  the installed Linux or qualified macOS host. Rendering does not probe clients,
  choose another installation, or change containment authority.

  Codex helper discovery and runtime inspection preserve the sandbox stage,
  distinct from inspection of the selected client's installation. Planning
  locates a verified client literal in immutable captured Binding or
  named-policy source. Imported/computed selections use verified context or an
  honest captured file/slot fallback. The bounded lexical recognizer is owned by
  `src/project/agent-source-location.ts` under the package instructions. Never
  infer literal provenance from equal evaluated values or text matches.
  Executable discovery failures do not imply an absent installation: preserve
  rejected override facts without its value, retain selected-client repair and
  detect alternatives passively.

### finite-acp-policy

- `finite-acp-policy.ts` authorizes each native write for one finite ACP
  conversation. `native-agent-turn-policy.ts` owns Jig's default and allowed
  turn range for grant validation, controller dispatch and finite ACP
  enforcement. Only omission uses the default. Explicit invalid values remain
  refusals. Independent Agent transport contracts retain their own wire
  validation. `finite-acp-resource.ts` owns bounded framing, private startup and
  authentication, and essential channel delivery.

  Apply a reviewed effort after model selection on new and restored
  sessions. Require its exact confirmation before prompting and reject a
  conflicting configuration update. Each pinned adapter chooses its own
  option ID and checks the effort at its native prompt boundary after recovery.

  Credentialed providers supply private literal rejection patterns outside provider identity.
  Nonempty credentials shorter than eight UTF-8 bytes are refused before launch, with or without a Bearer prefix.
  Codex subscription output patterns include only nonempty access, ID and refresh tokens.
  Retained-history screening additionally includes credential-bearing environment values, gateway headers and all startup-token strings.

  The resource checks every projected string, including restored-session ready records, before public channel delivery.
  A match immediately fails the root Run through its private fatal-operation callback, including from nested Flows.
  This stops application delivery before publishing a match-dependent channel or operation failure.
  Native termination and owned cleanup still complete, and diagnostics use fixed text.
  Launch copies are cleared after completion, failure or cancellation.
  Matching covers literal values and JSON escapes, not arbitrary encodings or values split across ACP messages.

  Ordinary Agent Flows own protocol dialogue and answer interpretation. The
  resource reports actual termination only. `root-finite-acp-controller.ts` owns
  its durable lifetime, cancellation, fencing and recovery. Negotiate typed
  native diagnostics without adding client authority. Project warnings as closed
  notices, never answer chunks or raw private metadata. Authoritative errors
  remain failures even before session creation or after a turn.

  Preserve closed native-session/protocol failure explanations after possible
  dispatch without exposing exception text or weakening uncertainty and cleanup.
  Failed finite ACP operations identify the last host execution phase using
  fixed text. Starting a client does not establish remote dispatch. Native error
  text/data remain private.

  Native-session failures retain the specified closed category in `UNCERTAIN`
  details after successful cleanup. An optional native-reported HTTP error status
  retains only integers from 400 through 599. Never derive statuses from error text.
  Missing or malformed categories omit that detail without suppressing the failure.
  Malformed statuses are omitted independently. These reports establish neither
  an underlying provider cause nor permission to retry.

  `native-session-diagnostics.ts` classifies recognized request failures from the exact failed native exchange before private titles are discarded.
  It retains only the specification's closed `reportedReason` values and inspects at most 16,384 title characters.
  Unknown, malformed and oversized titles cannot expose text or alter failure, dispatch or cleanup decisions.
  A classification attributes a native report and never supplies retry permission.

  The authentic runtime retains its host-selected
  client identity. Only Codex's demonstrated `session/new` managed preference
  error shape maps to the closed reason specified in `finite-acp.md`.

  Build a fresh constant projection and discard raw fields/private guidance. The
  reason is an attributed native report, never permission to retry or a
  diagnosis of sandbox policy, credentials, effects, or cleanup.

An ACP grant without `client` is an unresolved default request.
Linking requires either a review operand or an interactive operator choice
after exact source capture. An explicit client pin is never overwritten.
Recheck retained sources after prompting and before qualification.
The admitted lock and native workers reject unresolved clients.
Readiness records distinguish omitted source clients from explicit pins.

## Local Contracts

- The finite resource enforces native protocol and prompt bounds before writes.
  ACP grants default to one turn. `maxTurns` explicitly permits up to eight
  serial turns without resetting aggregate limits. Consume cancellation racing
  idle settlement without native dispatch. Missing interruption settlement
  fences the resource after five seconds. A notification alone cannot authorize
  another turn.

  Reject leading-slash prompts because clients interpret them as control
  commands. A method's prefix is not the authority safeguard.

- The finite ACP peer refuses permission requests with the protocol's cancelled
  outcome, never a peer-supplied option ID. Permission refusal does not issue
  session control against an identity supplied by the request. Run cancellation
  remains tied to the owned session and host fencing.

- Native Codex subscription access comes from the current operator's file-backed
  Codex login. Project only its short-lived bearer. Never embed a development
  login, retain its refresh token, mount `CODEX_HOME`, or expose a host keyring
  to Agent execution. The private native launcher passes subscription
  bearer/account state through a one-use in-memory bootstrap to the pinned
  adapter. Its app-server login uses `chatgptAuthTokens` and ephemeral
  credential storage. Never write `auth.json` inside the execution volume.

  The canonical source permits optional `oauth_provenance` and `login_owner_id` token metadata.
  Discard their opaque values without interpreting issuer or login ownership.
  Preserve the four required token fields and reject all other source fields.
  The private bearer projection retains its exact four-field token schema.

  File ownership, permissions, link count, size, bearer expiry and account checks remain required.
  Open the login once without following a final link or blocking on a pipe.
  Check and read the same handle within the size bound, then verify the canonical file identity and metadata before projection.
  Unsupported fields produce the closed `login-layout` setup diagnostic without revealing field names or values.
  Credential refusals remain immediate checks, outside retained executable/model readiness evidence.

  Qualify this unstable native operation against the genuine selected client.
  Never substitute fabricated authentication or protocol success for native evidence.
  Startup evidence does not qualify online subscription routing or model execution.
  Its constrained profile disables Code
  Mode and its helper host. Unsupported optional tool startup must not inject
  private-path warnings into Agent answers.

- Codex Responses access selects the ACP gateway provider before native app-server startup.
  Startup retains only the reviewed HTTPS endpoint, provider name and Responses protocol.
  Gateway headers and credentials remain in the private ACP authentication exchange.
  The private broker matches the reviewed login method against the peer's ACP v2 `methodId`.
  Native startup and thread configuration must select the same provider.

- Codex's nested sandbox uses an unprivileged Bubblewrap. Selection uses its
  declarative binary wrapper's PATH prefix and operator PATH, excluding project
  routes. If no eligible PATH helper exists, selection uses the matching bundled
  helper. `JIG_BWRAP_PATH` selects only outer containment. Never substitute a
  system helper at the vendor bundle path. Keep bundled fallback off PATH to
  preserve Codex's vendor digest check.

- Codex and Claude Code inspect supported ELF metadata without executing it.
  Both support the bounded declarative binary wrapper.
  Resolve loader-owned libraries through the interpreter's canonical location.
  Retain individual executable, loader, and library files at installation paths.
  Identify them under the selected verification policy.

  Revalidate before launch. Identify each native file before reading its
  metadata, open nonblocking and verify the opened file is regular before
  parsing. Pathname substitution must not wait for a pipe writer. Inspection
  remains provisional until provider construction checks that interval under the
  same policy. The exported ELF reader is a private static inspection seam, not
  a provider, runtime validation or public API. Every native factory must verify
  the complete inspection against its authentic provider before returning it.

  Do not add an intermediate full-file hash pass or claim metadata reuse
  establishes fresh byte evidence. This comparison never replaces launch-time
  filesystem eligibility and installation verification. Reject unsupported or
  project-selected dependencies. Never mount a whole installation/store or
  import ambient loader variables. Each native launcher removes Bun's private
  loader override before starting its client.

  Static inspection can share verified native runtime metadata for the same
  executable within one planning or Run operation. Before reuse, recheck
  dependency resolution and the selected paths. Provider construction still
  binds that evidence to verified bytes and checks each operator configuration.
  New Plans and root Runs start with fresh resource owners.

## Work Guidance

- A provider adapter may narrow common Agent authority, never widen it.

- API-backed Agent behavior belongs to the ordinary Agent package and its exact
  HTTP grant. Native Codex and Claude Code retain constrained ACP launch
  and authentication support. An endpoint, credential, provider, or model used
  in development must not become a product default.

- Native Codex and Claude Code use a snapshot of the operator environment
  captured before project loading. Absolute client overrides are authoritative.
  Otherwise search absolute PATH entries in order, excluding the actual project
  tree and ancestor dependency directories through every symlink hop. Review may
  show the resolved operator executable path, never credentials or private
  retained paths. Launch revalidates the selected executable and support against
  reviewed identity under installation verification policy. It never repeats
  PATH discovery.

- Keep each native client a thin profile over the common ACP lifecycle. A new
  client must not require FLOW changes, and a public provider/customization SPI
  requires independent installed consumers to earn its shape.

- Close missing evidence with focused tests. Do not remove a selected client
  solely because prerelease live coverage lags.

## Verification

- Native installation regressions cover discovery, environment snapshots,
  missing/project-selected support, byte replacement, and credential expiry.
  `JIG_NATIVE_AGENT_STARTUP=1` with absolute `JIG_CODEX_STARTUP_PATH`,
  and `JIG_CLAUDE_STARTUP_PATH` enables
  `test/startup/native-agent-startup.test.ts` after building. It requires genuine
  clients to initialize and create a local session without network access using
  placeholder API keys. Missing selections fail instead of silently skipping.
  This establishes startup behavior, separate from live model calls and the hostile-host gate.

  Authentication and subscription evidence require actual operator-provided
  credentials through the ordinary private configuration and separately
  authorized qualification. Never record those credentials or substitute dummy
  login success.

- Finite ACP failures report their private preparation, sealing, admission,
  protocol, settlement or cleanup phase through the existing closed host-test
  observer, including nested Flow calls. Observer exceptions cannot change the
  terminal or interrupt cleanup. Post-protocol collection, session storage and
  receipt cancellation report settlement. Output descriptor-close failures
  report cleanup. Lifecycle repeat-success checks assert the Agent result as
  well as the outer Flow terminal. Project-session host-test causes distinguish
  fixed Mac cleanup refusals behind an unconfirmed fence.

  Storage recovery retains its guardian's closed failure step and cause behind
  the unconfirmed-cleanup error. The exported classifier remains a private test
  seam. Raw messages and unreadable message getters cannot become evidence.
  These codes change neither the public terminal nor recovery authority. The
  same exact-message classifier recognizes six fixed native output collection,
  cleanup, missing-capture, deadline and finite-file-profile causes. Nested
  secret canaries and message near-matches must remain absent from its bounded
  class/code projection.

  Contained repair host tests observe guardian recovery per invocation. They
  retain a fixed `output-capture` failure phase for actual snapshot failures.
  Preserve the same error even if observation fails.
  Capture, delivery and cleanup limits and outcomes stay unchanged. Successful
  diagnostic reruns do not explain an earlier failure.

  Run-status failures may record a closed phase and error code before public projection removes private detail.
  Read only bounded own data fields, and never messages, stacks or accessor values.
  Optional profiling must preserve the original error and cancellation behavior.
