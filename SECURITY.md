# Security

Jig's direct-run alpha treats admitted project and FLOW package code as
untrusted. Its Linux host uses rootless cgroup-v2 and Bubblewrap containment;
qualified native Macs use an unprivileged sandbox, owned process coalition,
and private bounded storage. Neither path requires an installed privileged
helper or weakens containment when its mechanism is unavailable.

## What the boundary protects

An admitted Flow receives only its exact execution package, fixed runtime
support, explicitly supplied root attachments, private scratch space, and the
Run/0 channel. Linux uses private process and network namespaces; Mac uses a
restrictive native sandbox and selected network policy. The Flow does not
receive the project tree, host environment, ambient `PATH`, unrestricted host
process or network access, general host devices, inherited descriptors, or
Jig's control channel.
Trusted launchers exclude unselected descriptors before entering the sandbox
and before launching package code, including access through visible parent
processes. Missing enforcement refuses execution.

Linux applies aggregate CPU, memory, and process limits before package code can
execute. Mac establishes an exclusive process coalition before admission and
supervises its resource use; samples and termination are not hard kernel quotas
and can overshoot. Both paths fence owned descendants and confirm cleanup
before reporting completion.

The independent supervisor observes kernel core-dump state within its owned
cgroup and fences a detected crash without waiting for the Run deadline.
It preserves the actual termination signal rather than inferring the original
fault from stderr. This does not disable the host's core collector or promise
that no core data reaches it. Unconfirmed fencing or cleanup remains a failure.

Project evaluation, the fixed dependency installer, HTTP request worker, and Agent
provider worker use the same containment mechanism in separate scopes. The
preparation worker inherits networking only during review.
Jig validates supplied locks before the fixed installer's first fetch.
Without an authored lock, interactive Run asks before fresh resolution.
Standalone review uses `--allow-resolution-network` for that permission.
Resolution may contact dependency-selected private-network or loopback destinations before graph validation.
Failed or declined review cannot undo requests already made.

Resolution permission applies only to that review.
Run approval and new or changed resource delegations require separate consent.
Jig rejects known unsupported root declarations first. The resolved graph must
pass the usual source/integrity policy before frozen installation and
admission. Bun sees only captured manifests, the lock, and bounded declared
workspace-root patch files during installation, not other authored configuration
or foreign lockfiles. Patch declarations and bytes are captured, checked against
the lock, and retained with the prepared installation; Bun owns their application
inside the same script-disabled scope. An ordinary API-backed Agent
prepares its request as data and uses an exact reviewed HTTP grant; the
separate HTTP owner holds the credential and network authority. Native Codex and
Claude Code clients inherit networking only inside their admitted ACP
execution scope. Their executable, authentication and launch policy remain
operator configuration. Jig supplies no default model.

The operator can route the dependency installer's HTTPS requests through `JIG_DEPENDENCY_HTTPS_PROXY`.
Jig passes the URL and any credentials through the worker's private input.
Only the fixed installer's resolution and install subprocesses receive it.
Jig preserves TLS validation, lock integrity, disabled scripts, and explicit resolution permission.
Proxy configuration grants no network access to Flows or other resources.
Use host or proxy policy to enforce destination restrictions.

The selected native-client scope receives its bounded credential projection
through a transient private channel. Instructions and selected Skill text
arrive through the ordinary Agent Flow's admitted resource call. A
native ACP client starts with an empty work directory. Jig provides it no
filesystem, terminal, or MCP client capability, no MCP servers, and no
persistent permission. Claude profiles disable their tools. Codex uses
its pinned constrained workspace mode with permission requests refused. Linux
additionally supplies managed restrictions; subscription authentication stays
in memory with ephemeral storage, rather than in a tool-readable file.
On native ARM Macs, only the authenticated Codex profile may contact exact
preference services and read bounded notification mappings. Preference-value
reads and writes remain denied. A fresh trusted observation refreshes host state
and refuses configured forced policy or unavailable synchronization before
selection and each native launch or restoration. It refuses inherited sandbox
uncertainty and retains an internal deadline after caller loss. This is a
prelaunch snapshot, not continuous monitoring of later policy changes.

Genuine native session creation, fencing and cleanup are required for Mac
qualification. Offline placeholder credentials do not establish subscription
authentication or model execution. Canary absence does not certify a private
notification-page layout. Actual forced-policy refusal and expiry during a
stalled framework call remain separate native qualification gaps.
This is not a universal claim that native tools are disabled. Profiles also restrict extensions, plugins and native Skills as
specified in [Finite ACP](docs/jig/spec/finite-acp.md). Secrets never enter Flow environments, launch
arguments, Plans, locks, or retained Run state. Instructions and selected Skills
are explicit caller data, not secret authority or host-attested provenance.
Non-secret native client, model, and exact support identities
are reviewed as provider identity. Jig exposes
no public provider SPI or registry.

The HTTP Request worker receives one reviewed exact URL/method grant and its
optional bearer via private stdin. It alone has network access for that request.
Flow code gets neither the credential nor sockets. The worker forbids authored
imports, redirects, arbitrary headers and automatic retries. Request and
response sizes and deadlines are bounded, and optional operator-owned Schema/0
validates the JSON request body. Public grant policy is review-pinned; secrets
are excluded from identities and retained records. Revocation stops new commands;
cancel existing commands to stop their snapshotted authority. Remote effects
already accepted cannot be recalled. HTTP status is evidence, not domain success.
Exact HTTPS URLs use normal TLS verification. The operator can route them through
`JIG_HTTP_REQUEST_HTTPS_PROXY`. The worker gets the proxy URL privately and sends
its credentials only on CONNECT for the grant's hostname and port. A tunnel
failure ends the attempt. The endpoint bearer travels inside verified TLS.
Direct connections use host DNS, while the selected proxy resolves tunneled
destinations. Use host or proxy policy for IP-level restrictions. Explicit
numeric-loopback HTTP stays direct. Trust the selected service with its token.
The worker rejects literal echoes. Encoded disclosure is generally undetectable.
See [HTTP Request](docs/jig/spec/http-request.md) for the complete boundary.

Authored package code and lifecycle scripts never execute during preparation,
and every Flow Run remains offline.

The bundled Markdown interpreter runs inside that same keyless Flow envelope.
It selects only captured original recipes and calls an admitted ordinary Agent
through the reserved `markdown-agent` route. Model decisions, resource content
and `allowed-tools` text cannot create routes, credentials or host permissions.
Raw resource reads are limited to captured package bytes. Reasoning requests
carry complete bounded context; overflow fails instead of silently dropping
instructions. Markdown resources do not trigger dependency installation.

Project Command effects execute supplied immutable text using installed Bun
and reviewed Binding invocations in their own keyless, offline scopes. Their
collector stays outside candidate execution. Candidates see no Flow package,
host repository, credentials, or writable input controls. Collected output
and termination do not prove that repository tests ran honestly: candidate
code can interfere with their runner. Independent application assertions
must inspect captured behavior without importing candidate code.

The complementary Bun/TypeScript evaluator pins the reviewed recipe, compiler
configuration and locked development dependency closure before candidate work.
Its fixed generation, compilation and test phases use separate finite native
owners. Candidate code receives immutable inputs and prior phase outputs, only
the current phase's bounded writable roots, and scratch; it receives no installer,
network, credentials or choice of host executable. Candidate codegen and tests
remain untrusted computation. A passing phase is process evidence, not an
independent application acceptance decision.

Offline Tool grants select an exact executable and invocation from a
system-managed Linux Nix store. Jig verifies the chosen closure before
dispatch and projects only those store paths as read-only. The tool receives
the held source artifact and a fresh bounded output mount in its own
offline cgroup. Jig grants access to captured output after confirmed
descendant fencing and cleanup. The grant may explicitly allow nested user
namespaces for a tool's secondary sandbox.

### Submission identity, time and retained evidence

The installed application client invokes the installed machine boundary; it
neither embeds the native host nor reads protected state. Preparation issues an
opaque project-bound ticket and freezes request meaning without dispatch.
Acceptance atomically pins approval, request and bounded lifecycle/result
capacity before execution. Lookup is observational. Exact accepted duplicates
identify the original work; expiry, missing history, interrupted acknowledgment
and cleanup uncertainty never authorize replacement work or automatic retry.
Ticket possession identifies a record, not additional operator authority.
Local packet export can select an accepted Run by ID. Jig verifies the original
project state and retention before copying final bytes. The machine interface
authenticates its original ticket.

Native enforcement uses a once-frozen boot identity and suspend-inclusive
monotonic cutoff. Unix timestamps are presentation and retention hints, not
execution authority. Clock loss or a changed boot fails execution closed while
cleanup remains active. It is not reported as proof of elapsed deadline.
Execution terminal, cleanup, retained bytes and delivery are independent facts.

Checkpoint and final artifact bytes share the accepted retained allowance.
Every invocation's latest checkpoint remains under the original root attempt's ownership, quota, and retirement policy.
Retirement commits before collection. Unresolved execution and copier owners
continue to hold their accounting and bytes.

These recovery rules cover ordinary process loss under the documented protected
storage assumptions. They do not defend against a trusted operator rolling back
the protected database, keys and owner journals together, or against storage
hardware violating durable-write guarantees. SQLite reservation chunks account
for bounded page capacity, not unlimited physical disk availability: rollback
journals still require filesystem space. I/O or filesystem exhaustion can leave
an uncertain operation requiring reconciliation; deleting state or obtaining a
new ticket is not a safe recovery instruction. Native clock, containment,
crash-ordering and installed-consumer qualification remain separate evidence
requirements; source tests alone do not establish them.

## Supported trust boundary

### Workspace source capture

Review can capture separately mounted dependency directories through explicit
operator `--source-root` selections. The selected application already has its
own root. Additional roots must lie below the chosen Bun workspace and contain
actual declared members. Selection preserves workspace membership and existing
source and preparation limits.

Capture excludes case-folded `.jig` descendants at every depth.
Explicit selections naming protected paths are refused.

Each additional directory uses the existing native file-root acquisition and
qualified filesystem checks. Capture holds directory and mount identities and
revalidates them before accepting source. Replaced roots, remounts, unsafe links,
duplicate directory identities and unsupported filesystems refuse capture.
Unselected mount crossings remain refused, including same-filesystem bind mounts.
A deeper selected root cannot bypass an earlier unselected mount boundary.

This option does not permit mounted files, mounts inside captured package source,
or separately mounted project Flow directories. Project-authored configuration
cannot select roots. Operator operands are bounded and apply only to the current
review. Later reviews require explicit selections again.

Host paths and source-selection authority are not persisted in project locks or
admission records. Runs consume retained approved bytes without reopening these
directories. Approved-project inspection also requires no live source roots.
Source selection grants neither dependency networking nor runtime filesystem access.
Diagnostics expose closed causes and bounded project-relative locations, without
absolute host paths or native mount identities.

See [workspace capture](docs/jig/spec/project-policy.md#workspace-dependency-capture)
for the exact source-root contract and its fixed bounds.

### Local browser inspection

Operator-selected `--display web` runs a command-owned read-only HTTP display on
numeric IPv4 loopback, after execution admission or valid saved-packet capture.
It is separate from the outbound HTTP Request grant and gives Flows no network
or browser authority. Fixed bundled assets render validated semantic declarations
and host observations as inert text. They do not execute artifact HTML, SVG,
scripts or Markdown HTML. Browser controls can close presentation, not approve,
retry, cancel or apply work.

A random session capability in the initial URL fragment authorizes observation,
artifact and close requests. The browser removes the fragment and keeps the
capability in memory, without cookies or storage; reloading requires the original
terminal link. Possession delegates access to this command's observations and
presentation closure. Never include that link in result packets, diagnostics,
model journals or request logs. Exact parser-visible Host/Origin checks, present
fetch-site checks, no permissive CORS and restrictive CSP supplement authorization;
loopback binding alone is not access control. Native request parsing can normalize
the original request target before the handler observes it.

Artifact endpoints resolve only opaque identities in verified immutable captures,
never arbitrary paths, project roots or mutable output destinations. Live
inspection transfers bounded excerpts and retires delivery/checkpoint/native
authority under one finite completion allowance before waiting indefinitely.
Lost retirement acknowledgment or uncertain cleanup closes inspection and retains
known execution/delivery facts with a separate command-cleanup failure. Saved
inspection checks file consistency without authenticating recorded report claims.

Image previews use fixed bundled decoder code in a fresh process, with one active
renderer per command. Cancellation and the independent child watchdog kill the
whole process, including busy Wasm; input-pipe loss independently stops it after
parent death. Actual process exit precedes reuse. Source,
pixel, output, Wasm memory and cumulative imported-content limits bound image
work. These are not a hard quota on total Bun resident memory. Failed previews
preserve immutable textual evidence and saved-file access.

Application limits bound snapshots, client counts, stream queues and preview
suppliers after native parsing. They do not enforce a hard process memory/socket
quota on headers, ingress buffers or native copies before the handler. Local
traffic can exhaust availability or lose the CLI coordinator; normal independent
execution fencing and cleanup remain necessary. This boundary does not defend
against a compromised operator account, browser or trusted runtime. See the
[complete local display contract](docs/jig/spec/web-display.md).

### Installation verification

The operator controls installation change detection with
`--verification cached|strict|fast` on review, Run and inspection. The argument
overrides the `JIG_VERIFICATION` environment preference. The default, `cached`,
reuses SHA-256 digests while the selected canonical path and filesystem identity/metadata
match, including inode, permissions, size, and nanosecond modification/change
times. `strict` hashes current bytes at every verification boundary and bypasses
the cache. `fast` reuses stored digests without checking freshness; changed tool
bytes at the same path can retain an old reviewed identity. Cache misses require
hashing in every mode that uses the cache. These modes are an explicit
performance/integrity tradeoff, not equivalent byte-integrity guarantees.

The disposable cache is operator-private, outside project source, and stores
only installation paths, metadata and digests. Unsafe or invalid caches fall
back to fresh hashes. The policy never caches approval authority or changes
verification of captured packages, retained artifacts or invocation files.
All modes retain executable eligibility, sandbox enforcement, credential and
permission checks, limits, recovery, cancellation and cleanup. See
[installation verification](docs/jig/spec/project-policy.md#installation-verification-policy)
for the exact contract.

The alpha does not defend against:

- compromise of the host kernel, Linux systemd/Bubblewrap/cgroup v2, Mac
  sandbox/launchd/disk-image facilities, or Jig's fixed Bun runtime and trusted
  support files;
- the host administrator or another malicious process running as the same
  operating-system user;
- physical access or compromise outside the supported host; or
- denial of service within the documented resource ceilings or through
  bounded content-addressed storage retained while a project is reviewed.

An unsupported host or missing containment capability fails closed. Linux
does not replace cgroup-v2 ownership with `ulimit`, per-process accounting,
process-group killing, or `/proc` polling. Mac's coalition ownership and
supervised limits have a distinct, explicit overshoot tradeoff.

## Alpha ceilings

The table gives hard aggregate CPU, memory, and process ceilings on Linux.
Mac applies the same requested values through supervised sampling and
termination; short overshoot is possible. Wall-clock deadlines and confirmed
descendant fencing still apply on both hosts.

| Operation | Wall clock | Aggregate memory | Aggregate PIDs | CPU quota |
| --- | ---: | ---: | ---: | ---: |
| Each Flow execution scope | root deadline, at most 24 hours | 256 MiB | 64 | 50% of one CPU |
| Each Agent provider scope | parent's remaining root deadline | 256 MiB | 128 | 50% of one CPU |
| Each project-command scope | 10 seconds, within its parent deadline | 256 MiB | 64 | 50% of one CPU |
| Project evaluation | Linux: 3 seconds; Mac: 10 seconds | 256 MiB | 64 | 50% of one CPU |
| One dependency resolution and preparation | 60 seconds | 512 MiB | 64 | one CPU |

Root Runs default to 30 seconds. The trusted CLI caller may select a positive
integer duration with `--timeout`, using `ms`, `s`, `m`, or `h`, up to 24
hours. This is invocation policy, not FLOW metadata, project configuration, or
Flow-controlled authority. The deadline starts when the root Run is accepted;
project acquisition happens before it, and mandatory fencing and cleanup may
finish afterward. The memory, PID, and CPU ceilings in the table are fixed.

A Binding child Flow or effect runs in a separate scope while its parent
remains live. The root permits two sibling Flows or one exclusive effect;
each child permits one Flow or effect. The longest admitted branch is at most
five child Flow levels, reduced when another branch reserves capacity. Before
dispatch, durable root ownership reserves the longest admitted Flow path in
each branch, including its largest possible effect. Two simultaneous two-level
branches fit, each with its own effect. Reservations last
through confirmed fencing and cleanup, even after execution fails.

At most seven payload/provider envelopes fit the fixed root aggregate ceiling:
for example, the root, four child Flows and two effects, or the root, five
child Flows and one effect. The budget is 1,792 MiB memory,
576 tasks, and 3.5 CPU cores (100 ms quota period). The table's
individual Linux kernel ceilings stay unchanged and their reserved sum cannot exceed
that budget. On Mac, the same reservations bound admission but actual use can
overshoot before termination. Unused reservations are not borrowed. Trusted coordinators and
supervisors are outside this budget; this is not combined utilization accounting
or fair-share scheduling. Every child's deadline is capped by the root deadline.
The fixed reservation policy is part of the admitted launch identity; changing
it requires review, not silent reuse of an earlier admission.

After bounded project capture, one review dependency-planning phase uses
one 180-second cancellation deadline, performs at most 16 distinct dependency
preparations, and accepts at most 256 MiB of prepared file content across
them. Each contained preparation has the earlier 60-second hard deadline.
Each accepts at most 4,096 source files and 16 MiB of source content, and
produces at most 4,096 files and 32 MiB of prepared content.

The protected Package/0 store accepts at most 64 MiB per canonical artifact
and 1 GiB per project. Review may retain content-addressed source and
prepared artifacts before the user approves a Plan. Declined and superseded
artifacts therefore continue to consume the same fixed cap; Jig does not
silently garbage-collect review evidence in this alpha. Exact retained bytes
remain reusable at the cap, while a review requiring any new artifact fails
closed. This alpha has no selective reclamation command. Reclaiming space
requires closing Jig and intentionally removing the project's protected
`.jig` state, which also discards its local admission and Run history.

## File capture and delivery

Root read attachments contain immutable captured bytes, not live host mounts.
Capture accepts at most 64 MiB across 64 files. Selectors avoid enumerating
unselected subtrees. Linux descriptor-relative operations reject symlinks,
multiply linked files, nested mounts and protected host-state aliases. Source
and destination-parent filesystems must be ext4, XFS, Btrfs or tmpfs. This does
not detect secrets in explicitly selected files or defeat a malicious host user.

Bindings may select read-only project-relative resource trees for capture during
review. Their bytes and manifests are retained under the existing Package/0
store cap, including after declined review. They are not secret storage or live
host mounts. Each Run revalidates and projects only its selected Binding's
retained bytes, combined with per-run input under the same 64-file/64-MiB limit.

Children borrow complete immutable read views only through reviewed maps from
their immediate caller. Native provider scopes receive no attachment authority. Tool code receives no
additional execution privilege: all of its behavior is available within the
existing sandbox, without subcommand restrictions, network or credentials.

Each Flow has its own initially empty writable output. Linux uses a 16 MiB
anonymous tmpfs; original held descriptors retain it beyond writer fencing.
Closed Linux evaluation projects a read-only public aggregate while retaining
the original collector directory. Trusted setup closes privileged/control
references before package execution; collection keeps ordinary no-XDEV checks.
Payload writes are charged to its cgroup ceiling; the per-volume 16 MiB ceiling
still applies. Removing a cgroup does not release retained pages before the last
holder closes them. Mac uses the existing bounded 512 MiB per-Flow filesystem image,
with output on the original volume, under its
supervised process limits. This is a finite storage allocation, not a Linux
memory-accounting claim.

Final validation accepts at most 16 MiB of logical bytes, 64 singly linked
regular files and 256 entries.
It rejects oversized sparse files, links, special files and excess metadata.
After accepted child results and writer fencing, the controller captures an
immutable snapshot and confirms native/package/row cleanup before granting its
caller a participant-scoped reference. Explicit held references authorize
read-only delegation; paths and digests do not. No child output is copied into
a caller-owned folder. Unconfirmed descriptor retirement stays fatal and
uncertain even after native fencing; recovery never resumes the program.

Finite caps bound hostile allocation and trusted capture/export work. The
64 MiB input and 16 MiB output values are conservative host policy for bounded
file jobs, not portable FLOW limits or benchmark-derived optimums. Changing
them requires reviewing the complete retained-storage budget and runtime
policy together. Removing them is not a usability fallback.

At most six Flow envelopes coexist under the unchanged root reservation: one
root and five children, with one effect allowance. A two-branch shape reserves
an effect per branch and therefore admits fewer Flows. Whole immutable read
aliases share the root's original <=64 captures/64 MiB. Equal content alone does
not authenticate a shared view.

Each Flow materializes at most 64 MiB of unique
read bytes (Linux input tmpfs ceiling 128 MiB). Linux's six output backings sum
to at most 96 MiB. Mac's six 512 MiB images sum to at most 3 GiB allocated
storage, including scratch, input and output. Immutable artifact retention is
separately root-bounded to sixteen snapshots and 256 MiB of snapshots plus
materialized read views, with at most 256 live participant references.

Existing Mac output collection may retain one <=16 MiB anonymous snapshot per
Flow while its source volume retires, conservatively <=96 MiB across six
Flows. Streaming capture borrows <=64 KiB per active stream rather
than retaining whole-tree buffers. A root final packet may add <=16 MiB of
file staging.

Accepted and replacing checkpoint aggregates can overlap.
Each invocation retains at most 1 MiB of text and 2 MiB of canonical checkpoint JSON.
Associated artifact trees make the complete saved tree at most 16 MiB.
At most 64 checkpoint scopes share the original root attempt's retained artifact allowance.

The original <=64 MiB input captures, bounded capture buffers, protocol records,
checkpoint JSON and existing command/provider evidence have their separate
caps. These trusted coordinator/collector allocations are outside payload
cgroups. The root payload ceiling is not combined host utilization accounting.

Command inspection can add <=64 MiB of selected-input copies and <=16 MiB of verified delivered bytes.
The authenticated publication owner can overlap one separate <=16 MiB capture until retirement.
Byte suppliers return owned file copies within the same per-file bounds.
Thumbnail caches and decoder profiles have separate bounds.

No per-invocation source tree enters the retained Package/0 store.
Command cleanup preserves bounded request and terminal evidence and the intentionally retained result packet.
An accepted root terminal, checkpoint or already published packet does not depend on a new child storage journal.

Explicit final display selection can also retain application projections and detached evidence in the protected project-local `.jig/display` archive.
The application delivers the finite bundle through an ordinary declared output.
Verified final delivery binds its actual originating Run and exact captured evidence.
The archive grants no execution or file authority and does not establish current application state.
Its bounded acceptance receipts remain distinct from continuing evidence availability and application correctness.

A project command accepts at most 256 KiB of text across 64 files, 16 KiB of
stdin, and 32 arguments. Its collector retains the first 64 KiB of each pipe
and drains the remainder; decoded invalid UTF-8 can use more bytes than the
retained raw prefix. The command's named input tree uses the same bounded,
read-only projection. These invocation bytes do not become installed code
or retained package artifacts.

An explicit Codex `retainSessions: true` grant permits a separate private history
store: at most sixteen available 8 MiB snapshots per project, with 24-hour logical
expiry pruned on access. Only the owned, complete rollout for the qualified native
version is collected from bounded anonymous output, after clean process exit and
fencing. Credentials, native home directories, SQLite and logs are not copied.
The collector rejects known credential bytes; this is not a detector for secrets
explicitly supplied as conversation content. Retained history is sensitive local
data protected by the admission store's filesystem/ownership checks, not encrypted
storage or a secure-erasure promise. A current authorized caller atomically consumes
an exact-scope reference before restoration; uncertain or interrupted work is never
replayed. New references follow cleanup and store commit. See
[Finite ACP](docs/jig/spec/finite-acp.md) for the exact qualification ceiling.

The independent outer command owns output staging and removes it if its
execution coordinator dies during copying. Flow code sees neither the host
destination nor the delivery socket. On cancellation, the owner sends SIGTERM
to its exact trusted child and allows at most 60 seconds for cooperative Run
settlement and delivery before SIGKILL and reaping. The existing absolute
command expiry can shorten that wait and retains a 250 ms escalation grace;
later signals cannot extend either bound. Eligible interactive dashboards omit
the default outer command expiry so settled read-only inspection can wait for
the operator; explicit enclosing limits and bounded setup, Run execution and
cleanup remain enforced. This changes no payload deadline
or cancellation authority. The independent cgroup owner still fences the complete payload tree;
the child signal is not a substitute for that boundary. Atomic no-replace publication creates
private files and directories; it promises complete visibility, not power-loss
durability. A published packet survives later cancellation or acknowledgement
loss. Killing the whole host or both trusted owners is outside the coordinator-
loss cleanup guarantee. After confirmed settlement, an interrupted command can
publish its terminal record and previously accepted checkpoint, never unfinished
final output files. No automatic replay or general artifact-recovery service
is provided. Cleanup failures are surfaced rather than reported as zero residue.

Run Checkpoint is an optional, reviewed native effect for root and child invocations.
It requires no writable attachment or host output destination.
The protected original attempt retains one accepted aggregate per invocation, plus bounded replacement state.
The host derives each scope from the root Run and full authenticated invocation ancestry.
Sibling and repeated calls cannot overwrite one another's sequence or bytes.

The fixed maximum is 64 scopes, with 16 accepted saves and one active checkpoint control operation per invocation.
Worker reservations remain unchanged.

Child Checkpoint authenticates a settled direct child through the caller's original operation ID.
The caller must remain active under its complete ancestor chain.
The host verifies retained bytes and issues new held artifact custody through a successful retrieval operation.
Child failure itself grants no artifacts.
Another Run, sibling, grandchild, or active child cannot be selected through this interface.

Protocol decoding, immutable snapshots, serialized replies, file buffers, and final staging can coexist.
These trusted-owner allocations remain separate from the Run's cgroup memory ceiling and bounded by request, retention, and publication limits.
No control socket, project descriptor or host output path enters package code.
A retained record's identity is supplied by the host. Application evidence is not certified by retention.

On coordinator loss, that owner opens one recovery-only coordinator for the
bound project inode, epoch and Run. It must fence and release the complete tree
before publishing saved bytes. Recovery never submits work, extends execution
budgets or retries effects. Unconfirmed recovery delivers no saved files.
Previously accepted bytes survive cancellation, not death of both owners or
machine failure. Normal completion and interrupted progress remain distinct
in the output packet.

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Report it through
[GitHub's private vulnerability form](https://github.com/jiggy/jig/security/advisories/new).
Include the affected version, supported-host details, reproduction steps, and
the observed security impact. Never include secrets or third-party data.
