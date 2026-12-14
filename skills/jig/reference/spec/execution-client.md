# Jig application execution

**Status:** prerelease contract.

This contract governs local application execution through the installed host.
The machine CLI and `@jigging/jig/client` use one acceptance and lifecycle model.
The project authoring entrypoint remains inert. Application clients do not import
native host machinery or open private host state directly.

FLOW still governs finite method invocation. Tasks, Kanban, Git, scheduling,
cumulative application budgets, acceptance policy and merge authority remain
application responsibilities.

## Call a reviewed target from Node

```js
import { Jig } from '@jigging/jig/client'

const jig = new Jig()
const result = await jig.run('hello', { input: 'Ada' })
```

`new Jig({ cwd, executable })` defaults to the working directory at construction
and to the executable shipped beside the client in the same npm package.
An executable override must be absolute. Each call resolves the executable to
one absolute file before starting the subprocesses. It uses no shell or
executable discovery through PATH or project contents.
Import and construction do not start a subprocess.

`run(target, { input, signal, persist })` takes JSON input and optional
`AbortSignal` and persistence callback. An exact `flow:`, `binding:` or
`npm:` selector uses the same canonical selector as the installed CLI.
A bare local name must uniquely match a Binding ID or the last segment of
an approved local Flow path. Missing or ambiguous matches refuse before
preparation. All approved matches participate in ambiguity checks, including
unavailable targets.

The inventory and pinned approval come from one protected observation.
The host still checks approval and launch readiness on submit.

The call requests the ordinary 30-second Run deadline and up to 1 MiB of
result JSON. It supplies no file inputs, artifact retention allowance,
artifact result selection, or packet destination. Each subprocess has a
bounded transport allowance of the Run deadline plus five minutes.
Use `createAttemptClient` to choose different limits, file inputs or
artifact retention explicitly.

The call prepares and submits once, joins the owning connection, and reads
the original ticket's result. The returned object includes the result's
`observation` and retained `output` when available, plus the submission
`role`. Check `observation.terminal` for success and the method outcome or
the failure code. Check `observation.cleanup` independently. An observer
reads one snapshot and can see work still in progress.

`result.recovery` contains the ticket, request digest, acceptance receipt,
and any joined terminal observation. It is omitted from object serialization.
If acceptance, completion, or the result read fails after submission was
attempted, `AttemptClientError.recovery` carries the known recovery facts.
A failed result read can still carry an already confirmed terminal and cleanup.
The error's `operation`, `code` and `uncertain` describe the failed operation.

An interrupted call never automatically submits another attempt.
Pass `persist(prepared)` to commit the complete prepared request to the
application's task store before submit.

Read [the application tutorial](../start/application.md) for a complete greeting example.

## Eight operations

| Verb | Request and result |
| --- | --- |
| `inspect` | Optional `target`. Reads approved inventory or that target's retained interface and `approval`. It does not review source or establish launch readiness. |
| `prepare` | `expectedApproval`, `target`, `input`, `files`, `constraints`, `outputIntent`. Captures inputs and returns `Prepared`, including the opaque `ticket`, `canonicalRequest`, `requestDigest`, `submitBefore` and `retainUntil`. No work dispatches. |
| `submit` | `ticket` plus the exact `canonicalRequest` as `request`. Returns owner/observer acceptance and its receipt. Only the owner connection carries execution completion. |
| `lookup` | `ticket`. Reads identity, dispatch, execution, terminal, cleanup and retention observations without advancing execution. |
| `cancel` | `ticket`. Requests scoped revocation and returns `acknowledged` plus an observation. Acknowledgement is not confirmed cleanup. |
| `reconcile` | `ticket`. Explicitly reacquires trusted recovery authority for an accepted, cleanup-pending attempt after owner loss. Returns the resulting observation only after cleanup confirms, otherwise refuses. It never prepares, submits or resumes execution. |
| `result` | `ticket`, optional `checkpointScope`. Reads the observation, retained `output`, final `artifactResults`, checkpoint inventory, and selected checkpoint detail. |
| `export` | `ticket`, new `destination`, optional `source: 'final' \| 'checkpoint'`, optional final `artifactResult`, or checkpoint `checkpointScope`. Returns destination, manifest digest, actual source, and selected checkpoint scope when applicable. |

`source` defaults to `final`. `artifactResult` selects one final name and
cannot be combined with `source: 'checkpoint'`. `outputIntent.receive` selects
retained artifact names, not live channel subscriptions. `packet` records packet
intent, not a destination path.

`checkpointScope` defaults to `root`. Export accepts it only with explicit
`source: 'checkpoint'`. A child scope is an opaque `sha256:` identifier from
the result inventory. It identifies retained progress under the original ticket,
without granting live invocation authority.

Prepare file entries use `{ port, source,
selection }`. Canonical file entries instead identify captured bytes with
`{ port, manifestDigest, bytes }`. Submit the returned request unchanged.

### Wrap a checkpoint-enabled method

Applications can submit a checkpoint-enabled method directly or select a reviewed Flow that wraps it.
[Flow composition](run-checkpoint.md#compose-inside-a-flow) gives each invocation a separate checkpoint scope under the original root attempt.
A Flow wrapper can retrieve a settled direct child's progress through the [Child Checkpoint contract](child-checkpoint.md).
The method's package and checkpoint declaration can remain unchanged.

An external application can also wrap the method through this client.
Select the method's reviewed Flow or Binding as the root target.
This application wrapper runs outside contained Flows.

Persist the complete `Prepared` value before submission, as in the [application call below](#a-complete-application-call).
The joined helper also supports `client.run(request, { persist })` for this boundary.
After interruption, use the saved ticket to [retrieve and export accepted checkpoint scopes](#export-an-accepted-checkpoint).
This preserves the original attempt and execution status without automatically retrying uncertain work.

### A complete application call

This example assumes an already reviewed `binding:repair` with one unbound
`source` read port and a declared forwarded result named `final`. The caller
chooses the installed executable and project directory. Its application store
must atomically persist the whole `Prepared` value with the task before submit.
The injected transaction below is an application responsibility, not a Jig API.

```ts
import {
  createAttemptClient,
  type Prepared,
  type PrepareRequest,
} from '@jigging/jig/client'

export async function repair(
  executable: string,
  projectDirectory: string,
  persistTaskTransaction: (prepared: Prepared) => Promise<void>,
) {
  const client = createAttemptClient({ executable, cwd: projectDirectory })
  const target = 'binding:repair'
  const inspected = await client.inspect({ target })
  if (inspected === null || Array.isArray(inspected) ||
      typeof inspected !== 'object' ||
      typeof inspected.approval !== 'string') {
    throw new Error('Review the project and select an approved target first')
  }
  const request: PrepareRequest = {
    expectedApproval: inspected.approval,
    target,
    input: { issue: 'Handle an empty document' },
    files: [{ port: 'source', source: './src', selection: ['main.ts'] }],
    constraints: {
      durationMs: 120_000,
      resultBytes: 1_048_576,
      artifactBytes: 33_554_432,
    },
    outputIntent: { packet: true, receive: ['final'] },
  }
  const prepared = await client.prepare(request)
  await persistTaskTransaction(prepared) // Commit before any launch-capable call.
  const submission = await client.submit({
    ticket: prepared.ticket,
    request: prepared.canonicalRequest,
  })
  // Save receipt as evidence too; Prepared already supplies recovery identity.
  const { receipt } = submission
  const completion = await submission.completion
  // An observer gets undefined completion: lookup never takes over the owner.
  const observation = completion ??
    await client.lookup({ ticket: prepared.ticket })
  const retained = await client.result({ ticket: prepared.ticket })
  let exported
  if (retained.observation.terminal?.status === 'succeeded' &&
      retained.observation.cleanup === 'confirmed' &&
      retained.artifactResults.some(
        artifact => artifact.name === 'final' &&
          artifact.availability === 'available',
      )) {
    exported = await client.export({
      ticket: prepared.ticket,
      destination: './exports/repair-001', // Existing parent, absent leaf.
      source: 'final',
      artifactResult: 'final',
    })
  }
  return { prepared, receipt, observation, retained, exported }
}
```

The application creates `exports/` beforehand and chooses a new destination.
An observer may still find pending work. It must not treat the absence of a
terminal as permission to submit another ticket. For interruption, call
`client.cancel({ ticket: prepared.ticket })`, then read observations until the
original owner settles. `submission.close()` revokes an owner connection's Run.
Closing an observer affects only that observer.

`client.run(request)` is the one-shot prepare/submit/join convenience. For the
same durability boundary use
`client.run(request, { persist: persistTaskTransaction })`: the helper awaits
that callback before submit. It returns `{ prepared, receipt, role,
observation }`.

A rejected transport or aborted call can leave an incomplete observation.
Use the persisted ticket to recover the original invocation.
`AttemptClientError` exposes `code`,
`operation` and conservative `uncertain`. A submission or join error from
the helper also carries its original ticket and known receipt in `recovery`.

## Preparation and exact acceptance

A host-issued opaque ticket identifies one prepared request. Preparation captures
and retains immutable input, target, selected approval, declared file identity,
requested execution constraints and output intent. It dispatches no package,
Agent, evaluation or command work.

Canonical requests order files by port and requested artifact-result names lexically.
The request digest is SHA-256 of the ASCII domain `JIG-Prepared-Attempt-Request/1`,
one zero byte, and the canonical JSON bytes of that request.
The client checks preparation and acceptance digests against this same identity.

A durable caller MUST persist the prepared ticket and canonical request in its
own durable task transaction before launch-capable submission. A one-shot joined
helper may coordinate preparation and submission, but cannot provide application
durability merely by returning a promise. Losing a preparation reply cannot have
started execution.

First acceptance atomically checks expected approval, binds the exact request to
one Run and reserves the required lifecycle and promised result capacity before
effects. Requested duration is frozen. Its accepted absolute deadline is computed
once. Repeated contact cannot extend it.

An exact duplicate with retained acceptance history identifies the original Run,
independent of subsequent approval changes. Reusing the ticket with changed
canonical meaning conflicts. It neither resolves against current approval nor
allocates another Run.

The first accepted submit owns foreground execution. Duplicate callers are
observers. Closing an observer does not cancel the original owner, close its
project session or revoke unrelated work.

Tickets identify records. They are not bearer permissions. Every operation still
requires the caller's independently established local project authority. Tickets
and prepared input MUST NOT be placed in command arguments, diagnostics or
observation dashboards.

## Observation, cancellation and uncertainty

Lookup is genuinely observational. It cannot acquire a pumping execution
controller, dispatch pending work, recover by running a method, renew validity,
extend a deadline, or repair missing state.

Read-only `inspect`, `lookup` and `result` may wait for genuine protected-state
contention within one bounded command allowance and caller cancellation.
Each attempt must close its previous state owner before reacquiring a consistent
snapshot. Persistent contention reports `PROJECT_BUSY`. This must not retry
mutating operations, reset deadlines, or conceal unsafe state or failed cleanup.

Cancellation requests revocation of the original owned invocation. Request
acknowledgement, local fencing and complete cleanup are separate facts. Natural
completion may win the cancellation race. An accepted terminal remains immutable.

When an accepted ticket remains cleanup-pending after its foreground owner is lost,
`reconcile` makes one explicit trusted project-session acquisition. The exclusive
coordinator refuses an active owner. After verified takeover, it recovers only
older durable execution, fencing and releasing descendants without launching a
replacement Run. Acquisition can also reconcile other pending older Runs in the
same project.

If recovery cannot confirm fencing or cleanup within its allowance, `reconcile`
returns `CLEANUP_UNRESOLVED` and leaves the protected evidence intact.
`PROJECT_BUSY` reports contention during acquisition. Preserve the original ticket.
For prepared or already settled identities, the command only returns their current observation.
Reconciliation does not reissue cancellation, renew deadlines, re-run a Flow,
recover remote effects, or turn retained checkpoints into final output.

The original safety owner must enforce deadlines and settle ownership without
lookup polling. Losing the execution owner fences and settles work. It does not
resume its Flow. Ordinary client/coordinator loss and independent-owner loss have
separate enforcement and evidence obligations.

Possibly accepted remote effects may remain uncertain after successful local
cleanup. Missing or expired history is not proof that work never dispatched.
Neither lookup, a helper, a new ticket nor a changed output destination may
silently replay uncertain work.

## Validity, retention and safe forgetting

Submission validity, acceptance-history retention, result-byte retention and
unresolved ownership have distinct lifetimes.

The host MUST validate a ticket's protected project/domain binding and bounded
validity independently of whether its attempt record still exists. Retirement
becomes durable before acceptance records are deleted. A retired or expired
ticket can never allocate another Run.

Records needed by active or cleanup-unresolved work remain reserved until that
ownership is conclusively settled. Clock anomalies may refuse unsafe new
issuance/acceptance but cannot disable cancellation or cleanup. Missing, damaged
or replaced protection state fails closed rather than initializing acceptance
for an old ticket.

The guarantee covers the documented ordinary process-loss cases. It does not
promise execution continuation across machine restart or detection of arbitrary
trusted-operator rollback of protected state and its keys.

Capacity exhaustion refuses new work before effects. It cannot evict required
non-reuse evidence or recommend deleting state or changing a ticket to retry
uncertain work. Validity and minimum retention cutoffs are explicit in prepared
results. Quotas and current availability remain inspectable bounded facts.

## Results and export

Public observations preserve these distinctions:

- Original acceptance and selected approval.
- Known dispatch versus unavailable or uncertain execution evidence.
- Immutable execution terminal, including application outcome/output or failure.
- Cancellation requested versus confirmed fencing and cleanup.
- Retained final artifacts, checkpoint artifacts and unavailable bytes.
- Export publication, destination collision and lost acknowledgement.

The receipt binds `runId`, `requestDigest`, `acceptedAt`, `target` and
`approval`, with artifact availability separately reported. `approval` is the
selected admission digest, not the current visible source or a new approval.
`dispatch: 'not-dispatched'` is a positive observation about a retained
unaccepted preparation or a terminal refusal with no execution lifecycle.
`possible` means effects cannot be excluded, including missing history and
accepted work without a proved successful terminal. The current host reports
`confirmed` for a successful execution terminal, not for every live dispatch.

It does not establish that a particular package instruction or provider request
ran, a remote consequence occurred, or the application's task succeeded.
Terminal, cleanup and retained-byte observations must be interpreted independently.

Result replies repeat their observation receipt's artifact availability exactly.
Without a receipt, their final-artifact list is empty.
Checkpoint artifacts remain a separate observation.

`checkpoints` lists at most 64 accepted scopes as `{ scope, sequence, digest }`.
It omits checkpoint payloads and private invocation identities.
`checkpointInventory` reports `available`, `expired`, or `unavailable` discovery.
Failed discovery returns an empty inventory without hiding the original execution observation or independently readable selected checkpoint.
An empty unavailable inventory does not establish that no checkpoint was saved.

`checkpoint` always reports the selected scope and its byte availability.
An unknown scope has `availability: 'unavailable'` and an empty `artifactResults` list.
Available detail includes the accepted `sequence`, `digest`, `evidence`, text `files`, and associated artifact availability.
Expired retention cannot expose saved payloads.

Result inspection does not retrieve a live artifact for a Flow.
That operation uses the separate settled-child contract and requires an active caller.
Ticket inspection and export preserve progress after root settlement, cancellation, or coordinator loss when retention and cleanup permit access.

The normal joined helper coordinates these facts without reducing them to an
application-success boolean. A method's `blocked` outcome remains a domain
answer, not a host decision that a task succeeded.

An explicit final artifact selection refers only to a held sealed snapshot
declared by the method contract. The host validates rights and pins selected
bytes with accepted root-result retention before retiring live invocation rights.
Domain JSON, a pathname or a supplied digest cannot manufacture that selection.

Export resolves retained host records and immutable bytes. An optional declared
artifact-result name selects that original final snapshot. It is not a raw host
path or a new execution target. Export acquires a bounded read pin and publishes
without replacement. Expiry cannot delete bytes under an accepted pin.

Export failure never changes execution outcome or re-executes the method.
Exported packets remain recorded local claims. Their internal hashes establish
consistency, not newly authenticated host provenance. Protected lookup and saved
packet inspection are different operations.

Export replies must match the requested destination, resolved against the client working directory, and selected source.
Omitting `source` selects `final`.
Checkpoint replies also echo `checkpointScope`.
The selected scope participates in the publication digest and protected delivery reconciliation.

### Export a local Run packet

From the original project directory, use a Run ID printed by `jig run`:

```sh
jig attempt export --run RUN_ID --out ./recovered-packet
```

The command requires local access to the protected project state. It selects one
accepted Run that requested a packet and verifies successful execution, confirmed
cleanup, and retained final bytes. The Run ID selects the record.

The export writes a JSON receipt and uses the same no-replace publisher as
ticket-based export. Write to a fresh destination under an existing parent.
The packet carries the original Run ID, outcome, result and verified artifact
bytes. Files use the named export layout under `files/`. Call records and
other observations captured only during the original command may be absent.

An exact repeated export can return its already recorded delivery receipt.
Missing or expired evidence refuses a new export. This command leaves the
original Run and its execution history intact. The machine `--json` form
requires a prepared ticket.

### Export an accepted checkpoint

Checkpoint export selects one invocation's latest accepted aggregate.
After confirmed root cleanup it can preserve useful progress from a failed or lost Run without rewriting that original status.
Inspect `result.checkpoints` to select a child scope, then request its detailed availability.
The default selection and ordinary command fallback remain the root scope.

```ts
import {
  createAttemptClient,
  type CheckpointScope,
  type Prepared,
} from '@jigging/jig/client'

export async function exportProgress(
  executable: string,
  projectDirectory: string,
  prepared: Prepared, // Loaded from the application's durable task record.
  checkpointScope: CheckpointScope = 'root',
) {
  const client = createAttemptClient({ executable, cwd: projectDirectory })
  const result = await client.result({ ticket: prepared.ticket, checkpointScope })
  if (result.observation.cleanup !== 'confirmed' ||
      result.checkpoint.availability !== 'available') return result
  const publication = await client.export({
    ticket: prepared.ticket,
    destination: './exports/repair-001-checkpoint',
    source: 'checkpoint',
    checkpointScope,
  })
  return { result, publication }
}
```

Checkpoint evidence records saved application data, not application acceptance or proof that external effects did not occur.
Validate progress before using it in another reviewed invocation.
Neither inspection nor export resumes execution or automatically retries uncertain work.

### Capacity and time limits

Request limits are 24 hours duration, 1 MiB result JSON and 256 MiB artifact
allowance. The artifact allowance bounds retained final artifacts and every
scope's latest checkpoint bytes together. Each checkpoint aggregate also retains
its own 16 MiB ceiling. At most 64 scopes, including root, may retain progress.
Checkpoint metadata shares the original 32 MiB control reservation.
Reaching capacity refuses the new save without evicting accepted scopes.

These are distinct from the live invocation's 256-reference, 16-snapshot,
256-MiB aggregate artifact budget, which counts retained and materialized live
bytes. Aliases do not create more live snapshot bytes.

Prepared inputs, accepted control/result reservations, retained artifacts and
checkpoint bytes use the protected attempt store's shared 4 GiB quota.
Review's source/prepared Package/0 archive is separate: 192 MiB per canonical
artifact and 1 GiB per project. None of these increases per-invocation file
limits. Reservations account for logical capacity before effects.
They are not a physical filesystem allocation or a guarantee against filesystem
`ENOSPC`, I/O failure, machine loss or trusted-operator state damage.

Retention is bounded, not permanent archival storage. Cross-boot clock
uncertainty may conservatively extend custody rather than reclaim required
evidence early. Loss of reliable retention-clock evidence can make bytes
unavailable without rewriting an established terminal or cleanup fact. Missing
history never establishes non-execution or grants replay permission.

## Machine command boundary

`jig attempt <operation> --json` is the installed machine boundary. Operations
are `inspect`, `prepare`, `submit`, `lookup`, `cancel`, `reconcile`, `result` and `export`.
Requests and replies are closed, versioned, bounded JSON records.
Unsupported framing and unknown fields refuse without a fallback.

Each stdin line has the envelope
`{ "protocolVersion": 1, "operation": "<verb>", "request": { ... } }`.
Unary replies have `event: "result"` and `value`. Errors have `event: "error"`,
`code` and a bounded `message`. Submit first emits `event: "accepted"` with
`role` and `receipt`, then only the owner receives `event: "terminal"` with
`observation`. Each frame also carries `protocolVersion` and `operation`.

Requests, including their terminating LF, are bounded to 1 MiB.
Stdout frames are bounded to 16 MiB and captured transport stderr to 64 KiB.
An unknown field is not an extension point.

Requests arrive on stdin, not argv. Submission reads one complete initial
request while retaining the owning connection through settlement. Client loss
and malformed extra input revoke that connection. Closing a duplicate observer
does not acquire cancellation authority over the original owner.

Machine stdout contains only bounded protocol records. Human diagnostics use
stderr, fixed safe causes and machine codes without echoing tickets, source
input or private exception text. EOF, truncation and missing terminal delivery
remain incomplete observations, not success or retry permission.

The TypeScript client uses the same installed executable and never introduces
another admission engine, persistent daemon, execution queue or public backend
framework. Importing it does not start a host.

## Verification obligations

Qualify the following:

- Identical and conflicting concurrent submissions.
- Approval races.
- Process loss around acceptance/dispatch/terminal/retention/export.
- Observational lookup and explicit recovery-only reconciliation of an older accepted Run.
- Retirement-before-GC.
- Clock anomalies.
- Storage exhaustion.
- Cancellation races.
- Malformed framing.

Native descendant fencing, protected-state ordering, installed Node/Bun clients
and public-only unfamiliar consumers require separate evidence. Source mocks
alone do not qualify enforcement, durable result availability, portability,
method quality or a release.

See [project policy](project-policy.md), [CLI experience](https://jig.md/spec/cli-experience.md),
[Run Checkpoint](run-checkpoint.md), [file guidance](../build/files.md) and
[results](../build/results.md) for their respective boundaries.
