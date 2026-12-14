import { createHash, randomUUID } from 'node:crypto'
import { type BigIntStats, constants } from 'node:fs'
import { type FileHandle, realpath } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { ProjectAdministrationError } from '../administration/project.js'
import type {
  AttemptCheckpoint,
  AttemptConstraints,
  AttemptObservation,
  AttemptReceipt,
  CanonicalRequest,
  CheckpointScope,
  Prepared,
} from '../attempt-contract.js'
import { parseAttemptFrame } from '../attempt-contract.js'
import { CheckError, invalid, unavailable } from '../diagnostics.js'
import { canonicalJson, decodeJson1, JSON_1_LIMITS, Json1Error, type JsonValue } from '../json.js'
import { type InspectedPackage, inspectCapturedPackage } from '../package/inspect.js'
import { isDirectRunEligible } from '../project/flow-source.js'
import { resolveInvocationSlots } from '../project/invocation-slots.js'
import {
  projectInvocationRequirements,
  type RunTargetIdentity,
} from '../project/package-project.js'
import type { PrivateActivationRequest } from '../project/package-resolution.js'
import { flowSelector } from '../project/package-selector.js'
import {
  openPrivateProjectRoot,
  type PrivateProjectRoot,
  requirePrivateProjectRoot,
} from '../project/root.js'
import { SchemaDiagnostic } from '../schema/index.js'
import {
  createPrivateActivationAdmission,
  createPrivateActivationPlanV2,
  decodePrivateActivationAdmission,
  decodePrivateActivationCandidateV5,
  decodePrivateActivationPlanV2,
  encodePrivateActivationAdmission,
  encodePrivateActivationCandidateV5,
  encodePrivateActivationPlanV2,
  findPrivateActivationCandidateTargetV5,
  type PrivateActivationAdmission,
  type PrivateActivationCandidateArtifactV5,
  type PrivateActivationCandidateTarget,
  type PrivateActivationPlanV2,
  privateActivationAdmissionDigest,
  privateActivationCandidateDigestV5,
  privateActivationPlanDigestV2,
  requirePrivateCreatedActivationCandidateV5,
} from './activation-admission.js'
import {
  readPrivateAttemptCheckpoint,
  readPrivateAttemptCheckpointFiles,
  readPrivateAttemptCheckpointInventory,
  retainPrivateAttemptCheckpoint,
} from './attempt-checkpoint-store.js'
import { type PrivateAttemptClock, readPrivateAttemptClock } from './attempt-clock.js'
import { privateAttemptExportOwner } from './attempt-export-owner.js'
import { verifyBoundAttachment } from './bound-attachments.js'
import type { PrivateBunExecutionArtifact } from './bun-execution-layout.js'
import type { PrivateCapturedOutput } from './captured-output.js'
import {
  privateChildLocation as descriptorChild,
  statPrivateFile as lstat,
  mkdirPrivateFile,
  openPrivateFile as open,
  type PrivateFileLocation,
  renamePrivateFile as rename,
  unlinkPrivateFile as unlink,
} from './descriptor-files.js'
import type { PrivateCapturedAttachment } from './file-input.js'
import {
  type FlowContextOptions,
  type FlowInspectionOptions,
  resolveFlowInspectionPath,
} from './flow-inspection-scope.js'
import { requiresAuthorityApproval } from './grant-review.js'
import { privateDomainDigest } from './identity.js'
import {
  normalizePrivateLinuxConfirmedEnforcementReceipt,
  normalizePrivateLinuxOwnerStateAllocationIdentity,
  normalizePrivateLinuxOwnerStateCancellation,
  normalizePrivateLinuxOwnerStateReleaseReceipt,
  normalizePrivateLinuxPreparedOwnerIdentity,
  normalizePrivateLinuxSealedOwnerIdentity,
  type PrivateLinuxConfirmedEnforcementReceipt,
  type PrivateLinuxOwnerStateAllocationIdentity,
  type PrivateLinuxOwnerStateCancellation,
  type PrivateLinuxOwnerStateReleaseReceipt,
  type PrivateLinuxPreparedOwnerIdentity,
  type PrivateLinuxSealedOwnerIdentity,
} from './linux-rootless-backend.js'
import { normalizePrivateBootDeadline } from './native-clock.js'
import {
  captureStoredPackage,
  inspectStoredPackageFiles,
  normalizePackageArtifactRef,
  type PackageArtifactRef,
} from './package-artifact-store.js'
import {
  normalizePrivatePackageMaterializationAllocationIdentity,
  normalizePrivatePackageMaterializationLeaseIdentity,
  type PrivatePackageMaterializationAllocationIdentity,
  type PrivatePackageMaterializationLeaseIdentity,
} from './package-materialization.js'
import {
  acceptPrivatePreparedAttempt,
  attemptQuery,
  attemptRefuse,
  attemptWrite,
  authenticatePrivateAttempt,
  consumePrivateAttemptControlReservation,
  consumePrivateAttemptReservation,
  deletePrivateRetiredAttempts,
  PRIVATE_ATTEMPT_SCHEMA,
  PrivateAttemptError,
  type PrivateAttemptRow,
  type PrivateAuthenticatedAttempt,
  persistPrivatePreparedAttempt,
  privateAttemptBaseObservation,
  privateAttemptManifestDigest,
  privateAttemptReceipt,
  privateAttemptRequest,
  privateAttemptResultDigest,
  privateAttemptRetentionState,
  readPrivateAttemptInputs,
  reconcilePrivateAttemptExportOwners,
  requirePrivateAttemptAcceptable,
  requirePrivateAttemptMeaning,
  reservePrivateAttemptExportMetadata,
  retainedPrivateAttemptArtifacts,
  retainPrivateAttemptArtifacts,
  retirePrivateAttempts,
  selectPrivatePacketAttempt,
} from './prepared-attempt-store.js'
import { privateProfileSpan, privateProfileSyncSpan } from './private-profile.js'
import {
  isPrivateCheckpointScope,
  PrivateCheckpointRejected,
  privateRunCheckpointScope,
  type RunCheckpointIdentity,
} from './private-run-checkpoint.js'
import { verifyPrivateRetainedProjectEvaluation } from './project-evaluation-retention.js'
import {
  decodePrivateProjectLocalLock,
  encodePrivateProjectLocalLock,
  type PrivateLockPackage,
  type PrivateProjectLocalLock,
  privateProjectLocalLockDigest,
} from './project-local-lock.js'
import {
  canReservePrivateRootOperation,
  isPrivateBranchDepth,
  isPrivateChildFlowAllocation,
} from './root-operation-limits.js'
import { type PrivateRunFileIdentity, requirePrivateRootFileMapping } from './root-run-files.js'
import {
  createPrivateExternalSubmissionOrigin,
  createPrivateRootRunRequest,
  decodePrivateRootRunOrigin,
  decodePrivateRootRunRequest,
  encodePrivateRootRunOrigin,
  failedPrivateRootTerminal,
  normalizePrivateRootSpawnIntent,
  normalizePrivateRootTerminal,
  type PrivateRootRunOrigin,
  type PrivateRootRunRequest,
  type PrivateRootRunSnapshot,
  type PrivateRootRunSpawnIntent,
  type PrivateRootRunTerminal,
  privateRootRequestDigest,
  privateRootRunIdentityDigest,
  privateRootRunOriginDigest,
  privateRootSpawnIntentDigest,
  privateRootSubmissionDigest,
  privateRootTerminalBytes,
} from './root-run-state.js'

export type {
  PrivateRootRunSnapshot,
  PrivateRootRunSpawnIntent,
  PrivateRootRunTerminal,
} from './root-run-state.js'

const STATE_DIRECTORY = '.jig'
export const PRIVATE_PACKAGE_STORE_DIRECTORY = 'private-package-store'
const DATABASE_NAME = 'jig.sqlite3'
const COORDINATOR_DATABASE_NAME = 'coordinator.sqlite3'
const LOCK_NAME = 'jig.lock'
const LOCK_STAGE_NAME = 'jig-lock.stage'
const SCHEMA_VERSION = 1n
const APPLICATION_ID = 0x4a494731n // JIG1
const COORDINATOR_SCHEMA_VERSION = 1n
const COORDINATOR_APPLICATION_ID = 0x4a494743n // JIGC
const BUSY_TIMEOUT_MS = 250
const MAX_STORED_BYTES = 16_777_216
const MAX_SAFE_REVISION = BigInt(Number.MAX_SAFE_INTEGER)
const DIGEST = /^sha256:[0-9a-f]{64}$/
const WIRE_ID = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/
const NATIVE_SESSION_BYTES = 8 * 1024 * 1024
const NATIVE_SESSION_COUNT = 16
// A claimed row keeps its capacity reservation until it is restored or
// explicitly discarded. Its scope sentinel makes it unclaimable by callers.
const NATIVE_SESSION_CLAIM_PREFIX = 'claimed:'
const NATIVE_SESSION_RETENTION_MS = 24 * 60 * 60 * 1_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\s\S])/
const stateTurns = new Map<string, Promise<void>>()

const CREATE_CANDIDATES =
  'CREATE TABLE candidates (revision INTEGER PRIMARY KEY CHECK (revision BETWEEN 1 AND 9007199254740991), candidate_digest TEXT NOT NULL, candidate_bytes BLOB NOT NULL CHECK (length(candidate_bytes) BETWEEN 1 AND 16777216), lock_bytes BLOB NOT NULL CHECK (length(lock_bytes) BETWEEN 1 AND 16777216)) STRICT'
const CREATE_CANDIDATE_HEAD =
  'CREATE TABLE candidate_head (singleton INTEGER PRIMARY KEY CHECK (singleton = 1), revision INTEGER REFERENCES candidates(revision)) STRICT'
const CREATE_REVIEW_PLANS =
  'CREATE TABLE review_plans (plan_digest TEXT PRIMARY KEY, candidate_revision INTEGER NOT NULL REFERENCES candidates(revision), plan_bytes BLOB NOT NULL CHECK (length(plan_bytes) BETWEEN 1 AND 16777216)) STRICT'
const CREATE_ADMISSIONS =
  'CREATE TABLE admissions (revision INTEGER PRIMARY KEY CHECK (revision BETWEEN 1 AND 9007199254740991), admission_digest TEXT NOT NULL UNIQUE, base_generation TEXT UNIQUE REFERENCES admissions(admission_digest), plan_digest TEXT NOT NULL UNIQUE REFERENCES review_plans(plan_digest), admission_bytes BLOB NOT NULL CHECK (length(admission_bytes) BETWEEN 1 AND 16777216)) STRICT'
const CREATE_ADMISSION_HEAD =
  'CREATE TABLE admission_head (singleton INTEGER PRIMARY KEY CHECK (singleton = 1), revision INTEGER REFERENCES admissions(revision)) STRICT'
const CREATE_COORDINATOR_HEAD =
  'CREATE TABLE coordinator_head (singleton INTEGER PRIMARY KEY CHECK (singleton = 1), epoch INTEGER NOT NULL CHECK (epoch BETWEEN 0 AND 9007199254740991), preparation_owner_digest TEXT, preparation_owner_bytes BLOB, CHECK ((preparation_owner_digest IS NULL) = (preparation_owner_bytes IS NULL)), CHECK (preparation_owner_bytes IS NULL OR length(preparation_owner_bytes) BETWEEN 1 AND 16777216)) STRICT'
const CREATE_ROOT_RUNS =
  'CREATE TABLE root_runs (run_id TEXT PRIMARY KEY, origin_digest TEXT NOT NULL UNIQUE, origin_bytes BLOB NOT NULL CHECK (length(origin_bytes) BETWEEN 1 AND 16777216), admission_digest TEXT NOT NULL REFERENCES admissions(admission_digest), candidate_revision INTEGER NOT NULL REFERENCES candidates(revision), coordinator_epoch INTEGER NOT NULL CHECK (coordinator_epoch BETWEEN 1 AND 9007199254740991), request_bytes BLOB NOT NULL CHECK (length(request_bytes) BETWEEN 1 AND 16777216)) STRICT'
const CREATE_ROOT_SPAWN_INTENTS =
  'CREATE TABLE root_spawn_intents (run_id TEXT PRIMARY KEY REFERENCES root_runs(run_id), intent_digest TEXT NOT NULL UNIQUE, intent_bytes BLOB NOT NULL CHECK (length(intent_bytes) BETWEEN 1 AND 16777216)) STRICT'
const CREATE_ROOT_EXECUTION_LIFECYCLES =
  'CREATE TABLE root_execution_lifecycles (run_id TEXT PRIMARY KEY REFERENCES root_spawn_intents(run_id), allocation_digest TEXT NOT NULL UNIQUE, allocation_bytes BLOB NOT NULL CHECK (length(allocation_bytes) BETWEEN 1 AND 16777216), plan_digest TEXT UNIQUE, plan_bytes BLOB, backing_digest TEXT UNIQUE, backing_bytes BLOB, sandbox_digest TEXT UNIQUE, sandbox_bytes BLOB, prepared_digest TEXT UNIQUE, prepared_bytes BLOB, provisional_digest TEXT UNIQUE, provisional_bytes BLOB, fence_digest TEXT UNIQUE, fence_bytes BLOB, release_digest TEXT UNIQUE, release_bytes BLOB, admitted_digest TEXT UNIQUE, admitted_bytes BLOB, CHECK ((plan_digest IS NULL) = (plan_bytes IS NULL)), CHECK ((backing_digest IS NULL) = (backing_bytes IS NULL)), CHECK ((sandbox_digest IS NULL) = (sandbox_bytes IS NULL)), CHECK ((prepared_digest IS NULL) = (prepared_bytes IS NULL)), CHECK ((provisional_digest IS NULL) = (provisional_bytes IS NULL)), CHECK ((fence_digest IS NULL) = (fence_bytes IS NULL)), CHECK ((release_digest IS NULL) = (release_bytes IS NULL)), CHECK ((admitted_digest IS NULL) = (admitted_bytes IS NULL)), CHECK (backing_digest IS NULL OR plan_digest IS NOT NULL), CHECK (sandbox_digest IS NULL OR backing_digest IS NOT NULL), CHECK (prepared_digest IS NULL OR sandbox_digest IS NOT NULL), CHECK (fence_digest IS NULL OR sandbox_digest IS NOT NULL), CHECK (admitted_digest IS NULL OR (provisional_digest IS NOT NULL AND release_digest IS NOT NULL))) STRICT'
const CREATE_ROOT_CHILD_OWNERS =
  'CREATE TABLE root_child_owners (parent_run_id TEXT NOT NULL REFERENCES root_execution_lifecycles(run_id), scope_operation_id TEXT NOT NULL, operation_id TEXT NOT NULL, allocation_digest TEXT NOT NULL UNIQUE, allocation_bytes BLOB NOT NULL CHECK (length(allocation_bytes) BETWEEN 1 AND 16777216), sandbox_digest TEXT UNIQUE, sandbox_bytes BLOB, fence_digest TEXT UNIQUE, fence_bytes BLOB, cleanup_digest TEXT UNIQUE, cleanup_bytes BLOB, phase_history_digest TEXT, phase_history_bytes BLOB, CHECK ((phase_history_digest IS NULL) = (phase_history_bytes IS NULL)), CHECK (phase_history_bytes IS NULL OR length(phase_history_bytes) BETWEEN 1 AND 16777216), CHECK ((sandbox_digest IS NULL) = (sandbox_bytes IS NULL)), CHECK ((fence_digest IS NULL) = (fence_bytes IS NULL)), CHECK ((cleanup_digest IS NULL) = (cleanup_bytes IS NULL)), CHECK (fence_digest IS NULL OR sandbox_digest IS NOT NULL), CHECK (cleanup_digest IS NULL OR fence_digest IS NOT NULL), PRIMARY KEY (parent_run_id, scope_operation_id, operation_id)) STRICT'
const CREATE_ROOT_TERMINALS =
  'CREATE TABLE root_terminals (run_id TEXT PRIMARY KEY REFERENCES root_runs(run_id), terminal_digest TEXT NOT NULL, terminal_bytes BLOB NOT NULL CHECK (length(terminal_bytes) BETWEEN 1 AND 16777216)) STRICT'
const CREATE_COORDINATOR_LOCK =
  'CREATE TABLE coordinator_lock (singleton INTEGER PRIMARY KEY CHECK (singleton = 1)) STRICT'
const CREATE_NATIVE_SESSIONS =
  'CREATE TABLE native_sessions (reference TEXT PRIMARY KEY, scope_digest TEXT NOT NULL, root_run_id TEXT REFERENCES root_runs(run_id), native_id TEXT NOT NULL, rollout_path TEXT NOT NULL, content_digest TEXT NOT NULL, content_bytes BLOB NOT NULL CHECK (length(content_bytes) BETWEEN 1 AND 8388608), created_at INTEGER NOT NULL CHECK (created_at BETWEEN 0 AND 9007199168340991), expires_at INTEGER NOT NULL CHECK (expires_at = created_at + 86400000)) STRICT'
const EXPECTED_SCHEMA = Object.freeze(
  [
    ...PRIVATE_ATTEMPT_SCHEMA.slice(0, 3).map(([name, sql]) =>
      Object.freeze({
        type: 'table',
        name,
        table: name,
        sql,
      }),
    ),
    Object.freeze({
      type: 'table',
      name: 'admission_head',
      table: 'admission_head',
      sql: CREATE_ADMISSION_HEAD,
    }),
    Object.freeze({
      type: 'table',
      name: 'admissions',
      table: 'admissions',
      sql: CREATE_ADMISSIONS,
    }),
    Object.freeze({
      type: 'table',
      name: 'candidate_head',
      table: 'candidate_head',
      sql: CREATE_CANDIDATE_HEAD,
    }),
    Object.freeze({
      type: 'table',
      name: 'candidates',
      table: 'candidates',
      sql: CREATE_CANDIDATES,
    }),
    Object.freeze({
      type: 'table',
      name: 'coordinator_head',
      table: 'coordinator_head',
      sql: CREATE_COORDINATOR_HEAD,
    }),
    Object.freeze({
      type: 'table',
      name: 'native_sessions',
      table: 'native_sessions',
      sql: CREATE_NATIVE_SESSIONS,
    }),
    ...PRIVATE_ATTEMPT_SCHEMA.slice(3).map(([name, sql]) =>
      Object.freeze({
        type: 'table',
        name,
        table: name,
        sql,
      }),
    ),
    Object.freeze({
      type: 'table',
      name: 'review_plans',
      table: 'review_plans',
      sql: CREATE_REVIEW_PLANS,
    }),
    Object.freeze({
      type: 'table',
      name: 'root_child_owners',
      table: 'root_child_owners',
      sql: CREATE_ROOT_CHILD_OWNERS,
    }),
    Object.freeze({
      type: 'table',
      name: 'root_execution_lifecycles',
      table: 'root_execution_lifecycles',
      sql: CREATE_ROOT_EXECUTION_LIFECYCLES,
    }),
    Object.freeze({ type: 'table', name: 'root_runs', table: 'root_runs', sql: CREATE_ROOT_RUNS }),
    Object.freeze({
      type: 'table',
      name: 'root_spawn_intents',
      table: 'root_spawn_intents',
      sql: CREATE_ROOT_SPAWN_INTENTS,
    }),
    Object.freeze({
      type: 'table',
      name: 'root_terminals',
      table: 'root_terminals',
      sql: CREATE_ROOT_TERMINALS,
    }),
  ].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
)

const authenticPlanningBases = new WeakMap<object, PrivateActivationPlanningSnapshot>()
const authenticCoordinators = new WeakMap<
  object,
  {
    readonly device: bigint
    readonly inode: bigint
  }
>()

interface SqliteRunResult {
  readonly changes: number
  readonly lastInsertRowid: number | bigint
}

interface SqliteStatement<Row> {
  safeIntegers(enabled: boolean): SqliteStatement<Row>
  get(...bindings: readonly unknown[]): Row | null
  all(...bindings: readonly unknown[]): Row[]
  run(...bindings: readonly unknown[]): SqliteRunResult
  finalize(): void
}

interface SqliteDatabase {
  readonly inTransaction: boolean
  exec(sql: string): void
  query<Row>(sql: string): SqliteStatement<Row>
  close(throwOnError?: boolean): void
}

interface SqliteErrorConstructor {
  new (...args: readonly unknown[]): Error & { readonly code?: string; readonly errno?: number }
  readonly prototype: Error & { readonly code?: string; readonly errno?: number }
}

interface SqliteModule {
  readonly Database: { open(path: string, flags?: number): SqliteDatabase }
  readonly SQLiteError: SqliteErrorConstructor
  readonly constants: Readonly<Record<string, number>>
}

interface CandidateRow {
  readonly revision: bigint
  readonly candidate_digest: string
  readonly candidate_bytes: Uint8Array
  readonly lock_bytes: Uint8Array
}

interface CandidateHeadRow {
  readonly singleton: bigint
  readonly revision: bigint | null
}

interface CandidateCountRow {
  readonly count: bigint
  readonly minimum: bigint | null
  readonly maximum: bigint | null
}

interface PlanRow {
  readonly plan_digest: string
  readonly candidate_revision: bigint
  readonly plan_bytes: Uint8Array
}

interface AdmissionRow {
  readonly revision: bigint
  readonly admission_digest: string
  readonly base_generation: string | null
  readonly plan_digest: string
  readonly admission_bytes: Uint8Array
}

interface AdmissionHeadRow {
  readonly singleton: bigint
  readonly revision: bigint | null
}

interface AdmissionCountRow {
  readonly count: bigint
  readonly minimum: bigint | null
  readonly maximum: bigint | null
  readonly roots: bigint | null
}

interface StateOwner {
  readonly root: PrivateProjectRoot
  readonly directory: FileHandle
  readonly database: SqliteDatabase
  verify(): Promise<void>
  finish(): Promise<void>
  dispose(): Promise<void>
}

type PrivateProjectRootSource = string | PrivateProjectRoot

interface CoordinatorLock {
  readonly database: SqliteDatabase
  verify(): Promise<void>
  dispose(): Promise<void>
}

interface ReacquiredArtifacts {
  inspection(digest: string): InspectedPackage
  dispose(): Promise<void>
}

interface RootRunRow {
  readonly run_id: string
  readonly origin_digest: string
  readonly origin_bytes: Uint8Array
  readonly admission_digest: string
  readonly candidate_revision: bigint
  readonly coordinator_epoch: bigint
  readonly request_bytes: Uint8Array
}

interface RootSpawnRow {
  readonly run_id: string
  readonly intent_digest: string
  readonly intent_bytes: Uint8Array
}

interface RootTerminalRow {
  readonly run_id: string
  readonly terminal_digest: string
  readonly terminal_bytes: Uint8Array
}

interface RootExecutionLifecycleRow {
  readonly run_id: string
  readonly allocation_digest: string
  readonly allocation_bytes: Uint8Array
  readonly plan_digest: string | null
  readonly plan_bytes: Uint8Array | null
  readonly backing_digest: string | null
  readonly backing_bytes: Uint8Array | null
  readonly sandbox_digest: string | null
  readonly sandbox_bytes: Uint8Array | null
  readonly prepared_digest: string | null
  readonly prepared_bytes: Uint8Array | null
  readonly provisional_digest: string | null
  readonly provisional_bytes: Uint8Array | null
  readonly fence_digest: string | null
  readonly fence_bytes: Uint8Array | null
  readonly release_digest: string | null
  readonly release_bytes: Uint8Array | null
  readonly admitted_digest: string | null
  readonly admitted_bytes: Uint8Array | null
}

interface RootChildOwnerRow {
  readonly parent_run_id: string
  readonly scope_operation_id: string
  readonly operation_id: string
  readonly allocation_digest: string
  readonly allocation_bytes: Uint8Array
  readonly sandbox_digest: string | null
  readonly sandbox_bytes: Uint8Array | null
  readonly fence_digest: string | null
  readonly fence_bytes: Uint8Array | null
  readonly cleanup_digest: string | null
  readonly cleanup_bytes: Uint8Array | null
  readonly phase_history_digest: string | null
  readonly phase_history_bytes: Uint8Array | null
}

/**
 * Invocation-local compare-and-set token for an activation-planning attempt.
 * It is deliberately neither serializable authority nor a public project
 * revision.
 */
declare const PRIVATE_ACTIVATION_PLANNING_BASE: unique symbol

export interface PrivateActivationPlanningBase {
  readonly [PRIVATE_ACTIVATION_PLANNING_BASE]: true
}

interface PrivateActivationPlanningSnapshot {
  readonly projectRoot: {
    readonly device: string
    readonly inode: string
  }
  readonly candidate: {
    readonly revision: number | null
    readonly digest: string | null
  }
  readonly admission: {
    readonly revision: number | null
    readonly digest: string | null
  }
  readonly admittedPreparations: ReadonlyMap<string, PrivateBunExecutionArtifact>
  readonly admittedNpmPreparation: PrivateBunExecutionArtifact | undefined
}

export interface PrivateActivationReviewPlan {
  readonly plan: PrivateActivationPlanV2
  readonly planBytes: Uint8Array
  readonly planDigest: string
  readonly baseCandidate: PrivateActivationCandidateArtifactV5 | null
  readonly candidate: PrivateActivationCandidateArtifactV5
}

export type PrivateActivationPlanResult =
  | { readonly state: 'unchanged'; readonly admissionDigest: string }
  | ({ readonly state: 'applicable' } & PrivateActivationReviewPlan)

export interface PrivateActivationAdmissionReceipt {
  readonly admission: PrivateActivationAdmission
  readonly admissionBytes: Uint8Array
  readonly admissionDigest: string
}

export type PrivateActivationApplyReceipt =
  | ({ readonly operation: 'admission' } & PrivateActivationAdmissionReceipt)
  | {
      readonly operation: 'lock-repair'
      readonly planDigest: string
      readonly admissionDigest: string
    }

/** Exclusive, process-held authority for one project coordinator generation. */
export interface PrivateProjectCoordinator {
  readonly projectRoot: string
  readonly epoch: number
  readonly recoveredRootRuns: readonly PrivateRootRunSnapshot[]
  verify(): Promise<void>
  dispose(): Promise<void>
}

export interface PrivateBunPreparationOwnerFact {
  readonly digest: string
  readonly value: JsonValue
}

export interface PrivateRootRunSubmission {
  readonly run: PrivateRootRunSnapshot
  readonly accepted?: boolean
}

export type PrivateRootExecutionCheckpointName =
  | 'plan'
  | 'backing'
  | 'sandbox'
  | 'prepared'
  | 'provisional'
  | 'fence'
  | 'release'
  | 'admitted'

export interface PrivateRootExecutionFact {
  readonly digest: string
  readonly value: JsonValue
}

export interface PrivateRootExecutionLifecycle {
  readonly runId: string
  readonly allocation: PrivateRootExecutionFact
  readonly plan?: PrivateRootExecutionFact
  readonly backing?: PrivateRootExecutionFact
  readonly sandbox?: PrivateRootExecutionFact
  readonly prepared?: PrivateRootExecutionFact
  readonly provisional?: PrivateRootExecutionFact
  readonly fence?: PrivateRootExecutionFact
  readonly release?: PrivateRootExecutionFact
  readonly admitted?: PrivateRootExecutionFact
}

export interface PrivateRootChildOwnerFact {
  readonly digest: string
  readonly value: JsonValue
}

export interface PrivateRootChildPhaseCheckpoint extends PrivateRootChildOwnerFact {
  readonly phase: 'generate' | 'compile' | 'test'
  readonly checkpoint: 'plan' | 'sandbox' | 'fence' | 'cleanup'
}

export interface PrivateRootChildOwnerLifecycle {
  readonly parentRunId: string
  /** Present for the one Agent or project command owned by a direct child Flow. */
  readonly parentOperationId?: string
  readonly operationId: string
  readonly allocation: PrivateRootChildOwnerFact
  readonly sandbox?: PrivateRootChildOwnerFact
  readonly fence?: PrivateRootChildOwnerFact
  readonly cleanup?: PrivateRootChildOwnerFact
  readonly phaseHistory: readonly PrivateRootChildPhaseCheckpoint[]
  readonly phaseHistoryDigest: string | null
}

export interface PrivateNativeSessionReceipt {
  readonly reference: string
  readonly expiresAtUnixMs: number
}

export interface PrivateNativeSessionSnapshot extends PrivateNativeSessionReceipt {
  readonly lifetime: 'run' | 'project'
  readonly nativeId: string
  readonly rolloutPath: string
  readonly bytes: Uint8Array
  readonly digest: string
}

interface NativeSessionAccess {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly parentRunId: string
  readonly scopeDigest: string
}

interface NativeSessionRow {
  readonly root_run_id: string | null
  readonly reference: string
  readonly scope_digest: string
  readonly native_id: string
  readonly rollout_path: string
  readonly content_digest: string
  readonly content_bytes: Uint8Array
  readonly created_at: bigint
  readonly expires_at: bigint
}

export interface PrivateRootExecutionWork {
  readonly run: PrivateRootRunSnapshot
  readonly intent: PrivateRootRunSpawnIntent
  readonly lifecycle: PrivateRootExecutionLifecycle
}

/** Create or verify inert protected project state without granting authority. */
export async function initializePrivateActivationState(input: {
  readonly projectRoot: PrivateProjectRootSource
}): Promise<void> {
  const owner = await openStateOwner(input.projectRoot, true)
  let failure: unknown
  try {
    await owner.finish()
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

export interface PrivateReacquiredRootExecutionWork extends PrivateRootExecutionWork {
  readonly candidate: PrivateActivationCandidateArtifactV5
}

/**
 * Snapshot both policy heads for a later atomic publication attempt. The
 * returned capability is invocation-local and exposes none of those facts.
 */
export async function capturePrivateActivationPlanningBase(input: {
  readonly projectRoot: string | PrivateProjectRoot
}): Promise<PrivateActivationPlanningBase> {
  const owner = await openStateOwner(input.projectRoot, true)
  let failure: unknown
  try {
    const base = await immediate(owner, () => {
      const candidate = readCandidateHead(owner.database, owner.root)
      const admission = readAdmissionHead(owner.database, owner.root)
      const admittedPreparations = new Map<string, PrivateBunExecutionArtifact>()
      let admittedNpmPreparation: PrivateBunExecutionArtifact | undefined
      if (admission.revision !== null) {
        const receipt = loadAndCrossCheckAdmission(
          owner.database,
          requireAdmissionRow(owner.database, admission.revision),
          owner.root,
        )
        const admittedCandidate = loadCandidateRow(
          requireCandidateRow(owner.database, BigInt(receipt.admission.candidateRevision)),
        )
        requireCandidateRoot(admittedCandidate, owner.root)
        admittedNpmPreparation = admittedCandidate.candidate.npmPreparation
        for (const { request, disposition } of admittedCandidate.candidate.targets)
          if (
            disposition.state === 'ready' &&
            disposition.execution.preparation !== undefined &&
            !admittedPreparations.has(request.packagePath)
          )
            admittedPreparations.set(request.packagePath, disposition.execution)
      }
      const snapshot = Object.freeze({
        projectRoot: Object.freeze({
          device: owner.root.information.dev.toString(),
          inode: owner.root.information.ino.toString(),
        }),
        candidate: Object.freeze({
          revision: candidate.revision === null ? null : safeRevision(candidate.revision),
          digest:
            candidate.revision === null
              ? null
              : requireCandidateRow(owner.database, candidate.revision).candidate_digest,
        }),
        admission: Object.freeze({
          revision: admission.revision === null ? null : safeRevision(admission.revision),
          digest:
            admission.revision === null
              ? null
              : requireAdmissionRow(owner.database, admission.revision).admission_digest,
        }),
        admittedPreparations,
        admittedNpmPreparation,
      })
      const token = Object.freeze({}) as PrivateActivationPlanningBase
      authenticPlanningBases.set(token, snapshot)
      return token
    })
    await owner.finish()
    return base
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/**
 * Find preparation evidence for the same package location, independently of target selection.
 * It is not authority for the fresh request. The opaque planning base ties it to the heads
 * that final Candidate publication will compare-and-set.
 */
export function readPrivateAdmittedExecutionReuse(
  planningBase: PrivateActivationPlanningBase,
  packagePath: string,
): PrivateBunExecutionArtifact | undefined {
  return requirePrivateActivationPlanningBase(planningBase).admittedPreparations.get(packagePath)
}

export function readPrivateAdmittedNpmPreparation(
  planningBase: PrivateActivationPlanningBase,
): PrivateBunExecutionArtifact | undefined {
  return requirePrivateActivationPlanningBase(planningBase).admittedNpmPreparation
}

/**
 * Failure-atomically publish one factory Candidate/5 and its classification
 * against an earlier opaque head snapshot. No candidate or Plan becomes
 * visible when either head changed or classification fails.
 */
export async function publishPrivateActivationReviewPlan(input: {
  readonly projectRoot: string | PrivateProjectRoot
  readonly packageStoreRoot: PrivateFileLocation
  readonly planningBase: PrivateActivationPlanningBase
  readonly candidate: PrivateActivationCandidateArtifactV5
  readonly lockMode: 'update' | 'locked'
  /** A private pre-commit display gate. Throwing rolls back Candidate and Plan publication. */
  readonly beforePersistApplicable?: (review: PrivateActivationReviewPlan) => void | Promise<void>
}): Promise<PrivateActivationPlanResult> {
  requireLockMode(input.lockMode)
  const planningBase = requirePrivateActivationPlanningBase(input.planningBase)
  const created = requirePrivateCreatedActivationCandidateV5(input.candidate)
  const encoded = encodePrivateActivationCandidateV5(created)
  requireStoredSize(encoded.candidate, 'candidate')
  requireStoredSize(encoded.lock, 'candidate lock')
  const candidateDigest = privateActivationCandidateDigestV5(created)
  const owner = await openStateOwner(input.projectRoot, false)
  let artifacts: ReacquiredArtifacts | undefined
  let failure: unknown
  try {
    requirePlanningBaseRoot(planningBase, owner.root)
    requireCandidateRoot(created, owner.root)
    artifacts = await reacquireCandidateArtifacts(input.packageStoreRoot, created)
    const persisted = await immediate(owner, async () => {
      const candidateHead = readCandidateHead(owner.database, owner.root)
      const admissionHead = readAdmissionHead(owner.database, owner.root)
      requirePlanningBaseHeads(owner.database, planningBase, candidateHead, admissionHead)

      const published = insertOrReuseCandidate(
        owner.database,
        owner.root,
        candidateHead,
        created,
        encoded,
        candidateDigest,
      )

      const classified = await classifyAndPersistPrivateActivationReview(
        owner,
        published.row,
        created,
        admissionHead,
        input.lockMode,
        input.beforePersistApplicable,
      )
      if (published.inserted) advanceCandidateHead(owner.database, candidateHead, published.row)
      const finalHead = readCandidateHead(owner.database, owner.root)
      if (finalHead.revision !== published.row.revision) {
        corrupt('integrated planning did not publish its exact candidate head')
      }
      if (classified.state === 'unchanged') return classified
      const storedCandidate = loadCandidateRow(published.row)
      requireCandidateRoot(storedCandidate, owner.root)
      return Object.freeze({ ...classified, candidate: storedCandidate })
    })
    await owner.finish()
    if (persisted.state === 'unchanged') return persisted
    return persisted
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, artifacts, failure)
  }
}

/**
 * Take the single local coordinator lease, advance its durable epoch, and
 * expose every unresolved older-epoch spawn intent for exact recovery before
 * the controller accepts more work. Epoch takeover itself never fabricates a
 * terminal before execution ownership has been fenced and released.
 */
export async function openPrivateProjectCoordinator(input: {
  readonly projectRoot: string | PrivateProjectRoot
}): Promise<PrivateProjectCoordinator> {
  const owner = await openStateOwner(input.projectRoot, false)
  let lock: CoordinatorLock | undefined
  try {
    lock = await openCoordinatorLock(owner)
    try {
      lock.database.exec('BEGIN EXCLUSIVE')
    } catch (error) {
      if (isSqliteBusy(error))
        unavailable('COORDINATOR_BUSY', 'another coordinator owns this project')
      throw error
    }
    const recovered = await immediate(owner, () => {
      const current = readCoordinatorEpoch(owner.database)
      if (current >= MAX_SAFE_REVISION) {
        unavailable('COORDINATOR_EPOCH_EXHAUSTED', 'project coordinator epoch is exhausted')
      }
      const epoch = current + 1n
      const changed = runFinalized(
        owner.database,
        'UPDATE coordinator_head SET epoch = ?1 WHERE singleton = 1 AND epoch = ?2',
        [epoch, current],
      ).changes
      if (changed !== 1) corrupt('coordinator epoch compare-and-set did not update exactly one row')
      return Object.freeze({
        epoch: safeRevision(epoch),
        runs: reconcileRootRunsBeforeEpoch(owner.database, owner.root, epoch),
      })
    })

    let disposed = false
    const coordinator: PrivateProjectCoordinator = Object.freeze({
      projectRoot: owner.root.requestedPath,
      epoch: recovered.epoch,
      recoveredRootRuns: recovered.runs,
      async verify(): Promise<void> {
        if (disposed || !lock!.database.inTransaction) {
          unavailable('COORDINATOR_CLOSED', 'project coordinator lease is no longer held')
        }
        await owner.verify()
        await lock!.verify()
      },
      async dispose(): Promise<void> {
        if (disposed) return
        disposed = true
        const failures: unknown[] = []
        try {
          await lock!.dispose()
        } catch (error) {
          failures.push(error)
        }
        try {
          await owner.dispose()
        } catch (error) {
          failures.push(error)
        }
        if (failures.length > 0) {
          throw new AggregateError(failures, 'project coordinator cleanup did not complete')
        }
      },
    })
    authenticCoordinators.set(
      coordinator,
      Object.freeze({
        device: owner.root.information.dev,
        inode: owner.root.information.ino,
      }),
    )
    // The coordinator retains the separate lease DB and identity handles,
    // not an ordinary state-I/O turn throughout the execution lifetime.
    await owner.finish()
    await coordinator.verify()
    return coordinator
  } catch (error) {
    const failures: unknown[] = [error]
    try {
      await lock?.dispose()
    } catch (cleanup) {
      failures.push(cleanup)
    }
    try {
      await owner.dispose()
    } catch (cleanup) {
      failures.push(cleanup)
    }
    if (failures.length > 1) {
      throw new AggregateError(
        failures,
        'project coordinator acquisition and cleanup did not both complete',
      )
    }
    throw error
  }
}

/** Read the single private cleanup proof for an interrupted Bun preparation. */
export async function readPrivateBunPreparationOwner(input: {
  readonly projectRoot: string
  readonly coordinator: PrivateProjectCoordinator
}): Promise<PrivateBunPreparationOwnerFact | null> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const fact = readBunPreparationOwner(owner.database)
    await coordinator.verify()
    await owner.finish()
    return fact
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Compare-and-set the one cumulative Bun preparation cleanup proof. */
export async function replacePrivateBunPreparationOwner(input: {
  readonly projectRoot: string
  readonly coordinator: PrivateProjectCoordinator
  readonly expectedDigest: string | null
  readonly value: JsonValue | null
}): Promise<PrivateBunPreparationOwnerFact | null> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  if (input.expectedDigest !== null) requireDigest(input.expectedDigest, 'Bun preparation owner')
  const encoded = input.value === null ? null : canonicalJson(input.value)
  if (encoded !== null) requireStoredSize(encoded, 'Bun preparation owner')
  const digest =
    input.value === null
      ? null
      : privateDomainDigest('JIG-Private-Bun-Preparation-Owner/1', input.value)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const fact = await immediate(owner, () => {
      const current = readBunPreparationOwner(owner.database)
      if ((current?.digest ?? null) !== input.expectedDigest) {
        invalid('PREPARATION_OWNER_CONFLICT', 'Bun preparation cleanup ownership changed')
      }
      const changed = runFinalized(
        owner.database,
        'UPDATE coordinator_head SET preparation_owner_digest = ?1, preparation_owner_bytes = ?2 WHERE singleton = 1 AND preparation_owner_digest IS ?3',
        [digest, encoded, input.expectedDigest],
      ).changes
      if (changed !== 1) corrupt('Bun preparation cleanup owner compare-and-set failed')
      return readBunPreparationOwner(owner.database)
    })
    await coordinator.verify()
    await owner.finish()
    return fact
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/**
 * Allocate or replay one root Run under the currently admitted generation.
 * Durable execution ownership is acquired from the persisted work record;
 * duplicate submissions observe the same Run and never create another one.
 */
export async function submitPrivateRootRun(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly packageStoreRoot: PrivateFileLocation
  readonly submissionId: string
  readonly expectedAdmissionDigest?: string
  readonly target: RunTargetIdentity
  readonly input: JsonValue
  readonly files?: PrivateRunFileIdentity
  readonly identifyFiles?: (request: PrivateActivationRequest) => void
  readonly deadlineUnixMs: number
  readonly preparedAttempt?: { readonly ticket: string; readonly request: CanonicalRequest }
}): Promise<PrivateRootRunSubmission> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  const owner = await openStateOwner(input.projectRoot, false)
  let artifacts: ReacquiredArtifacts | undefined
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const attempt =
      input.preparedAttempt === undefined
        ? undefined
        : authenticatePrivateAttempt(
            owner.database,
            attemptProjectDigest(owner.root),
            input.preparedAttempt.ticket,
          )
    if (attempt) requirePrivateAttemptMeaning(attempt, input.preparedAttempt!.request)
    const origin = createPrivateExternalSubmissionOrigin(
      attempt?.claims.ticketNonce ?? input.submissionId,
    )
    const request = createPrivateRootRunRequest(input)
    const originDigest = privateRootRunOriginDigest(origin)
    const submissionDigest = privateRootSubmissionDigest(request)
    const replay = findRootRunByOrigin(owner.database, originDigest)
    if (replay !== null) {
      const run = loadRootRunSnapshot(owner.database, replay, owner.root)
      requireSameExternalSubmission(run, submissionDigest)
      await owner.finish()
      return Object.freeze({ run, accepted: false })
    }
    if (attempt) {
      requirePrivateAttemptAcceptable(attempt, await readPrivateAttemptClock())
      if (input.expectedAdmissionDigest !== attempt.request!.expectedApproval)
        attemptRefuse('REQUEST_CONFLICT', 'Approval differs from the frozen request.')
    }

    const head = readAdmissionHead(owner.database, owner.root)
    if (head.revision === null)
      unavailable('ADMISSION_MISSING', 'no activation generation is active')
    const admissionRow = requireAdmissionRow(owner.database, head.revision)
    const admission = loadAndCrossCheckAdmission(owner.database, admissionRow, owner.root)
    if (
      input.expectedAdmissionDigest !== undefined &&
      input.expectedAdmissionDigest !== admission.admissionDigest
    )
      unavailable(
        'RUN_APPROVAL_CHANGED',
        'approval changed after selecting the project entrypoint. Invoke again to use the current approval',
      )

    const candidateRow = requireCandidateRow(
      owner.database,
      BigInt(admission.admission.candidateRevision),
    )
    const candidate = loadCandidateRow(candidateRow)
    requireCandidateRoot(candidate, owner.root)
    artifacts = await reacquireCandidateArtifacts(input.packageStoreRoot, candidate)

    const fileTarget = findPrivateActivationCandidateTargetV5(candidate, request.target)
    if (fileTarget !== undefined) {
      requirePrivateRootFileMapping(fileTarget.request, request.files)
      input.identifyFiles?.(fileTarget.request)
    }
    const terminal = rootPreflightTerminal(candidate, request, artifacts)
    const originBytes = encodePrivateRootRunOrigin(origin)
    requireStoredSize(originBytes, 'root Run origin')

    const created = await immediate(owner, async () => {
      await coordinator.verify()
      const raced = findRootRunByOrigin(owner.database, originDigest)
      if (raced !== null) {
        const run = loadRootRunSnapshot(owner.database, raced, owner.root)
        requireSameExternalSubmission(run, submissionDigest)
        return Object.freeze({ run, accepted: false })
      }
      const acceptanceClock = attempt ? await readPrivateAttemptClock() : undefined
      const currentAttempt = attempt
        ? authenticatePrivateAttempt(
            owner.database,
            attemptProjectDigest(owner.root),
            input.preparedAttempt!.ticket,
          )
        : undefined
      if (currentAttempt) {
        requirePrivateAttemptMeaning(currentAttempt, input.preparedAttempt!.request)
        requirePrivateAttemptAcceptable(currentAttempt, acceptanceClock!)
      }
      const currentHead = readAdmissionHead(owner.database, owner.root)
      if (currentHead.revision !== head.revision)
        stale('active generation changed before root Run allocation')
      const currentAdmission = requireAdmissionRow(owner.database, head.revision!)
      const currentCandidate = requireCandidateRow(owner.database, candidateRow.revision)
      requireSameAdmissionRow(admissionRow, currentAdmission)
      requireSameCandidateRow(candidateRow, currentCandidate)
      loadAndCrossCheckAdmission(owner.database, currentAdmission, owner.root)
      const acceptedRequest = currentAttempt
        ? createPrivateRootRunRequest({
            ...input,
            deadlineUnixMs:
              acceptanceClock!.unixMs + currentAttempt.request!.constraints.durationMs,
          })
        : request
      const requestBytes = canonicalJson(acceptedRequest as unknown as JsonValue)
      requireStoredSize(requestBytes, 'root Run request')
      const runId = privateRootRunIdentityDigest({
        project: {
          device: owner.root.information.dev.toString(),
          inode: owner.root.information.ino.toString(),
        },
        origin,
        requestDigest: privateRootRequestDigest(acceptedRequest),
        coordinatorEpoch: coordinator.epoch,
      })

      runFinalized(
        owner.database,
        'INSERT INTO root_runs(run_id, origin_digest, origin_bytes, admission_digest, candidate_revision, coordinator_epoch, request_bytes) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
        [
          runId,
          originDigest,
          originBytes,
          admission.admissionDigest,
          candidateRow.revision,
          coordinator.epoch,
          requestBytes,
        ],
      )
      if (currentAttempt) {
        acceptPrivatePreparedAttempt(owner.database, currentAttempt, runId, acceptanceClock!)
        consumePrivateAttemptControlReservation(
          owner.database,
          runId,
          requestBytes.length + originBytes.length + 8192,
        )
      }

      if (terminal !== undefined) {
        persistRootTerminal(owner.database, runId, terminal)
        const row = requireRootRunRow(owner.database, runId)
        return Object.freeze({
          run: loadRootRunSnapshot(owner.database, row, owner.root),
          accepted: true,
        })
      }

      const selectedTarget = findPrivateActivationCandidateTargetV5(candidate, request.target)
      if (selectedTarget === undefined || selectedTarget.disposition.state !== 'ready') {
        corrupt('root Run preflight omitted an unavailable candidate terminal')
      }
      const intent = normalizePrivateRootSpawnIntent({
        kind: 'private-root-spawn-intent/1',
        runId,
        admissionDigest: admission.admissionDigest,
        candidateRevision: safeRevision(candidateRow.revision),
        coordinatorEpoch: coordinator.epoch,
        requestDigest: selectedTarget.request.digest,
        recipeDigest: selectedTarget.disposition.recipeDigest,
        observationDigest: selectedTarget.disposition.observationDigest,
        deadlineUnixMs: acceptedRequest.deadlineUnixMs,
      })
      const intentBytes = canonicalJson(intent as unknown as JsonValue)
      requireStoredSize(intentBytes, 'root Run spawn intent')
      const intentDigest = privateRootSpawnIntentDigest(intent)
      consumePrivateAttemptControlReservation(owner.database, runId, intentBytes.length + 4096)
      runFinalized(
        owner.database,
        'INSERT INTO root_spawn_intents(run_id, intent_digest, intent_bytes) VALUES (?1, ?2, ?3)',
        [runId, intentDigest, intentBytes],
      )
      const allocation = normalizeRootExecutionAllocation({
        kind: 'private-root-execution-allocation/1',
        runId,
        spawnIntentDigest: intentDigest,
        coordinatorEpoch: coordinator.epoch,
        value: null,
      })
      const allocationBytes = canonicalJson(allocation)
      requireStoredSize(allocationBytes, 'root execution allocation')
      consumePrivateAttemptControlReservation(owner.database, runId, allocationBytes.length + 4096)
      runFinalized(
        owner.database,
        'INSERT INTO root_execution_lifecycles(run_id, allocation_digest, allocation_bytes) VALUES (?1, ?2, ?3)',
        [runId, rootExecutionAllocationDigest(allocation), allocationBytes],
      )
      const run = loadRootRunSnapshot(
        owner.database,
        requireRootRunRow(owner.database, runId),
        owner.root,
      )
      return Object.freeze({ run, accepted: true })
    })
    await owner.finish()
    return created
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, artifacts, failure)
  }
}

/** Persist one monotonic, write-once execution checkpoint. */
export async function recordPrivateRootExecutionCheckpoint(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly runId: string
  readonly checkpoint: PrivateRootExecutionCheckpointName
  readonly value: JsonValue
}): Promise<PrivateRootExecutionLifecycle> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.runId, 'root Run')
  const checkpoint = requireRootExecutionCheckpointName(input.checkpoint)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const lifecycle = await immediate(owner, async () => {
      await coordinator.verify()
      const runRow = requireRootRunRow(owner.database, input.runId)
      const run = loadRootRunSnapshot(owner.database, runRow, owner.root)
      if (run.state === 'terminal') invalid('RUN_ALREADY_TERMINAL', 'root Run is already terminal')
      if (run.coordinatorEpoch > coordinator.epoch)
        corrupt('root Run belongs to a future coordinator epoch')
      const row = requireRootExecutionLifecycle(owner.database, input.runId)
      const before = loadRootExecutionLifecycle(owner.database, row, runRow)
      const envelope = normalizeRootExecutionCheckpoint(
        {
          kind: `private-root-execution-${checkpoint}/1`,
          runId: input.runId,
          allocationDigest: before.allocation.digest,
          value:
            checkpoint === 'provisional' || checkpoint === 'admitted'
              ? (normalizePrivateRootTerminal(input.value) as unknown as JsonValue)
              : input.value,
        },
        checkpoint,
      )
      const bytes = canonicalJson(envelope)
      requireStoredSize(bytes, `root execution ${checkpoint}`)
      const digest = rootExecutionCheckpointDigest(checkpoint, envelope)
      const current = executionFact(before, checkpoint)
      if (current !== undefined) {
        if (current.digest !== digest || !sameBytes(checkpointBytes(row, checkpoint)!, bytes)) {
          invalid(
            'RUN_EXECUTION_CHECKPOINT_CONFLICT',
            `root execution ${checkpoint} checkpoint differs`,
          )
        }
        return before
      }
      requireCheckpointAuthority(run, coordinator, checkpoint, envelope.value)
      requireCheckpointOrder(before, checkpoint, envelope.value)
      consumePrivateAttemptControlReservation(
        owner.database,
        input.runId,
        bytes.length + 4096,
        checkpoint === 'provisional' ||
          checkpoint === 'fence' ||
          checkpoint === 'release' ||
          checkpoint === 'admitted',
      )
      const columns = checkpointColumns(checkpoint)
      const changed = runFinalized(
        owner.database,
        `UPDATE root_execution_lifecycles SET ${columns.digest} = ?1, ${columns.bytes} = ?2 WHERE run_id = ?3 AND ${columns.digest} IS NULL`,
        [digest, bytes, input.runId],
      ).changes
      if (changed !== 1) corrupt('root execution checkpoint compare-and-set failed')
      return loadRootExecutionLifecycle(
        owner.database,
        requireRootExecutionLifecycle(owner.database, input.runId),
        runRow,
      )
    })
    await owner.finish()
    return lifecycle
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/**
 * Durably own one invocation-local child envelope before any child resource
 * can be created. This is a cleanup ledger, not child history: successful
 * cleanup deletes the row and no child terminal is retained here.
 */
export async function allocatePrivateRootChildOwner(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly parentRunId: string
  readonly parentOperationId?: string
  readonly operationId: string
  readonly allocation: JsonValue
}): Promise<PrivateRootChildOwnerLifecycle> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.parentRunId, 'parent root Run')
  requireWireId(input.operationId, 'child operation')
  if (input.parentOperationId !== undefined)
    requireWireId(input.parentOperationId, 'parent child operation')
  const bytes = canonicalJson(input.allocation)
  requireStoredSize(bytes, 'child owner allocation')
  const digest = privateDomainDigest('JIG-Private-Root-Child-Owner-Allocation/1', input.allocation)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const lifecycle = await immediate(owner, async () => {
      await coordinator.verify()
      const runRow = requireRootRunRow(owner.database, input.parentRunId)
      const run = loadRootRunSnapshot(owner.database, runRow, owner.root)
      if (run.state === 'terminal')
        invalid('RUN_ALREADY_TERMINAL', 'parent root Run is already terminal')
      if (run.coordinatorEpoch !== coordinator.epoch) {
        invalid('RUN_OWNER_CHANGED', 'only the active parent coordinator may allocate child work')
      }
      const existing = findRootChildOwner(
        owner.database,
        input.parentRunId,
        input.operationId,
        input.parentOperationId,
      )
      if (existing !== null) {
        const loaded = loadRootChildOwner(existing)
        if (loaded.allocation.digest !== digest || !sameBytes(existing.allocation_bytes, bytes)) {
          invalid('RUN_CHILD_OWNER_CONFLICT', 'child operation owner was reused differently')
        }
        return loaded
      }
      const parentDepth = requireActiveChildScope(
        owner.database,
        input.parentRunId,
        input.parentOperationId,
      )
      if (isPrivateChildFlowAllocation(input.allocation)) {
        const depth = (input.allocation as Record<string, JsonValue>).flowDepth
        if (
          !isPrivateBranchDepth(depth) ||
          (parentDepth !== undefined && depth >= parentDepth) ||
          findFlowOwner(owner.database, input.parentRunId, input.operationId) !== null
        )
          invalid('RUN_CHILD_OWNER_CONFLICT', 'Flow owner identity or reserved depth is invalid')
      }
      if (
        input.parentOperationId !== undefined &&
        (input.allocation === null ||
          typeof input.allocation !== 'object' ||
          Array.isArray(input.allocation) ||
          ![
            'private-root-child-owner-allocation/1',
            'private-root-agent-owner-allocation/1',
            'private-contained-effect-owner/1',
          ].includes(String((input.allocation as Record<string, JsonValue>).kind)))
      ) {
        invalid(
          'RUN_CHILD_OWNER_CONFLICT',
          'a child Flow may own only a bounded Flow or contained effect',
        )
      }
      if (input.parentOperationId === undefined) {
        const query = statement<{ readonly allocation_bytes: Uint8Array }>(
          owner.database,
          'SELECT allocation_bytes FROM root_child_owners WHERE parent_run_id = ?1 AND scope_operation_id = ?2',
        )
        try {
          const allocations = query
            .all(input.parentRunId, '')
            .map((row) => decodeJson1(row.allocation_bytes))
          if (!canReservePrivateRootOperation(allocations, input.allocation))
            invalid(
              'RUN_CHILD_CAPACITY',
              'the root operation or aggregate resource budget is occupied',
            )
        } finally {
          query.finalize()
        }
      } else if (
        countScopedRootChildOwners(owner.database, input.parentRunId, input.parentOperationId) !==
        0n
      ) {
        invalid('RUN_CHILD_CAPACITY', 'the child Flow already has an active operation')
      }
      consumePrivateAttemptControlReservation(
        owner.database,
        input.parentRunId,
        bytes.length + 4096,
      )
      runFinalized(
        owner.database,
        'INSERT INTO root_child_owners(parent_run_id, scope_operation_id, operation_id, allocation_digest, allocation_bytes) VALUES (?1, ?2, ?3, ?4, ?5)',
        [input.parentRunId, input.parentOperationId ?? '', input.operationId, digest, bytes],
      )
      return loadRootChildOwner(
        requireRootChildOwner(
          owner.database,
          input.parentRunId,
          input.operationId,
          input.parentOperationId,
        ),
      )
    })
    await owner.finish()
    return lifecycle
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Record the sealed owner before the Backend may admit child package code. */
export async function recordPrivateRootChildSandbox(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly parentRunId: string
  readonly parentOperationId?: string
  readonly operationId: string
  readonly allocationDigest: string
  readonly sandbox: JsonValue
}): Promise<PrivateRootChildOwnerLifecycle> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.parentRunId, 'parent root Run')
  requireWireId(input.operationId, 'child operation')
  if (input.parentOperationId !== undefined)
    requireWireId(input.parentOperationId, 'parent child operation')
  requireDigest(input.allocationDigest, 'child allocation')
  const bytes = canonicalJson(input.sandbox)
  requireStoredSize(bytes, 'child sandbox owner')
  const digest = privateDomainDigest('JIG-Private-Root-Child-Sandbox/1', input.sandbox)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const lifecycle = await immediate(owner, async () => {
      await coordinator.verify()
      const row = requireRootChildOwner(
        owner.database,
        input.parentRunId,
        input.operationId,
        input.parentOperationId,
      )
      if (row.allocation_digest !== input.allocationDigest) {
        invalid('RUN_CHILD_OWNER_CONFLICT', 'child sandbox names a different allocation')
      }
      if (row.sandbox_digest !== null) {
        if (row.sandbox_digest !== digest || !sameBytes(row.sandbox_bytes!, bytes)) {
          invalid('RUN_CHILD_OWNER_CONFLICT', 'child sandbox owner differs')
        }
        return loadRootChildOwner(row)
      }
      const runRow = requireRootRunRow(owner.database, input.parentRunId)
      const run = loadRootRunSnapshot(owner.database, runRow, owner.root)
      if (run.state === 'terminal')
        invalid('RUN_ALREADY_TERMINAL', 'parent root Run is already terminal')
      if (run.coordinatorEpoch !== coordinator.epoch) {
        invalid('RUN_OWNER_CHANGED', 'only the active parent coordinator may seal child work')
      }
      requireActiveChildScope(owner.database, input.parentRunId, input.parentOperationId)
      consumePrivateAttemptControlReservation(
        owner.database,
        input.parentRunId,
        bytes.length + 4096,
      )
      const changed = runFinalized(
        owner.database,
        'UPDATE root_child_owners SET sandbox_digest = ?1, sandbox_bytes = ?2 WHERE parent_run_id = ?3 AND operation_id = ?4 AND scope_operation_id = ?5 AND sandbox_digest IS NULL',
        [digest, bytes, input.parentRunId, input.operationId, input.parentOperationId ?? ''],
      ).changes
      if (changed !== 1) corrupt('child sandbox owner compare-and-set failed')
      return loadRootChildOwner(
        requireRootChildOwner(
          owner.database,
          input.parentRunId,
          input.operationId,
          input.parentOperationId,
        ),
      )
    })
    await owner.finish()
    return lifecycle
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Persist the exact process-tree fence before releasing any child resource. */
export async function recordPrivateRootChildFence(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly parentRunId: string
  readonly parentOperationId?: string
  readonly operationId: string
  readonly allocationDigest: string
  readonly sandboxDigest: string
  readonly fence: JsonValue
}): Promise<PrivateRootChildOwnerLifecycle> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.parentRunId, 'parent root Run')
  requireWireId(input.operationId, 'child operation')
  if (input.parentOperationId !== undefined)
    requireWireId(input.parentOperationId, 'parent child operation')
  requireDigest(input.allocationDigest, 'child allocation')
  requireDigest(input.sandboxDigest, 'child sandbox')
  const bytes = canonicalJson(input.fence)
  requireStoredSize(bytes, 'child fence')
  const digest = privateDomainDigest('JIG-Private-Root-Child-Fence/1', input.fence)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const lifecycle = await immediate(owner, async () => {
      await coordinator.verify()
      const row = requireRootChildOwner(
        owner.database,
        input.parentRunId,
        input.operationId,
        input.parentOperationId,
      )
      if (
        row.allocation_digest !== input.allocationDigest ||
        row.sandbox_digest !== input.sandboxDigest
      ) {
        invalid('RUN_CHILD_OWNER_CONFLICT', 'child fence names a different owner')
      }
      if (row.fence_digest !== null) {
        if (row.fence_digest !== digest || !sameBytes(row.fence_bytes!, bytes)) {
          invalid('RUN_CHILD_OWNER_CONFLICT', 'child fence differs')
        }
        return loadRootChildOwner(row)
      }
      requireSettledRootChildPhases(row)
      consumePrivateAttemptControlReservation(
        owner.database,
        input.parentRunId,
        bytes.length + 4096,
        true,
      )
      const changed = runFinalized(
        owner.database,
        'UPDATE root_child_owners SET fence_digest = ?1, fence_bytes = ?2 WHERE parent_run_id = ?3 AND operation_id = ?4 AND scope_operation_id = ?5 AND fence_digest IS NULL',
        [digest, bytes, input.parentRunId, input.operationId, input.parentOperationId ?? ''],
      ).changes
      if (changed !== 1) corrupt('child fence compare-and-set failed')
      return loadRootChildOwner(
        requireRootChildOwner(
          owner.database,
          input.parentRunId,
          input.operationId,
          input.parentOperationId,
        ),
      )
    })
    await owner.finish()
    return lifecycle
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Record completed physical cleanup before the active ledger row may vanish. */
export async function recordPrivateRootChildCleanup(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly parentRunId: string
  readonly parentOperationId?: string
  readonly operationId: string
  readonly allocationDigest: string
  readonly sandboxDigest: string
  readonly fenceDigest: string
  readonly cleanup: JsonValue
}): Promise<PrivateRootChildOwnerLifecycle> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.parentRunId, 'parent root Run')
  requireWireId(input.operationId, 'child operation')
  if (input.parentOperationId !== undefined)
    requireWireId(input.parentOperationId, 'parent child operation')
  requireDigest(input.allocationDigest, 'child allocation')
  requireDigest(input.sandboxDigest, 'child sandbox')
  requireDigest(input.fenceDigest, 'child fence')
  const bytes = canonicalJson(input.cleanup)
  requireStoredSize(bytes, 'child cleanup')
  const digest = privateDomainDigest('JIG-Private-Root-Child-Cleanup/1', input.cleanup)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const lifecycle = await immediate(owner, async () => {
      await coordinator.verify()
      const row = requireRootChildOwner(
        owner.database,
        input.parentRunId,
        input.operationId,
        input.parentOperationId,
      )
      if (
        row.allocation_digest !== input.allocationDigest ||
        row.sandbox_digest !== input.sandboxDigest ||
        row.fence_digest !== input.fenceDigest
      ) {
        invalid('RUN_CHILD_OWNER_CONFLICT', 'child cleanup names different durable evidence')
      }
      if (row.cleanup_digest !== null) {
        if (row.cleanup_digest !== digest || !sameBytes(row.cleanup_bytes!, bytes)) {
          invalid('RUN_CHILD_OWNER_CONFLICT', 'child cleanup differs')
        }
        return loadRootChildOwner(row)
      }
      requireSettledRootChildPhases(row)
      consumePrivateAttemptControlReservation(
        owner.database,
        input.parentRunId,
        bytes.length + 4096,
        true,
      )
      const changed = runFinalized(
        owner.database,
        'UPDATE root_child_owners SET cleanup_digest = ?1, cleanup_bytes = ?2 WHERE parent_run_id = ?3 AND operation_id = ?4 AND scope_operation_id = ?5 AND cleanup_digest IS NULL',
        [digest, bytes, input.parentRunId, input.operationId, input.parentOperationId ?? ''],
      ).changes
      if (changed !== 1) corrupt('child cleanup compare-and-set failed')
      return loadRootChildOwner(
        requireRootChildOwner(
          owner.database,
          input.parentRunId,
          input.operationId,
          input.parentOperationId,
        ),
      )
    })
    await owner.finish()
    return lifecycle
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** List every active child envelope which must be fenced before parent close. */
export async function listPrivateRootChildOwners(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly parentRunId: string
}): Promise<readonly PrivateRootChildOwnerLifecycle[]> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.parentRunId, 'parent root Run')
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const query = statement<RootChildOwnerRow>(
      owner.database,
      [
        'SELECT *',
        'FROM root_child_owners WHERE parent_run_id = ?1 ORDER BY scope_operation_id DESC, operation_id',
      ].join(' '),
    )
    let rows: readonly RootChildOwnerRow[]
    try {
      rows = query.all(input.parentRunId).map(copiedRootChildOwnerRow)
    } finally {
      query.finalize()
    }
    const values = Object.freeze(rows.map(loadRootChildOwner))
    await owner.finish()
    return values
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Delete one ledger entry only after its exact resources were fenced and released. */
export async function closePrivateRootChildOwner(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly parentRunId: string
  readonly parentOperationId?: string
  readonly operationId: string
  readonly allocationDigest: string
  readonly sandboxDigest: string | null
  readonly fenceDigest: string | null
  readonly cleanupDigest: string | null
  readonly phaseHistoryDigest?: string | null
}): Promise<void> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.parentRunId, 'parent root Run')
  requireWireId(input.operationId, 'child operation')
  if (input.parentOperationId !== undefined)
    requireWireId(input.parentOperationId, 'parent child operation')
  requireDigest(input.allocationDigest, 'child allocation')
  if (input.sandboxDigest !== null) requireDigest(input.sandboxDigest, 'child sandbox')
  if (input.fenceDigest !== null) requireDigest(input.fenceDigest, 'child fence')
  if (input.cleanupDigest !== null) requireDigest(input.cleanupDigest, 'child cleanup')
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    await immediate(owner, async () => {
      await coordinator.verify()
      const row = findRootChildOwner(
        owner.database,
        input.parentRunId,
        input.operationId,
        input.parentOperationId,
      )
      if (
        row !== null &&
        isPrivateChildFlowAllocation(loadRootChildOwner(row).allocation.value) &&
        countScopedRootChildOwners(owner.database, input.parentRunId, input.operationId) !== 0n
      ) {
        invalid('RUN_EXECUTION_INCOMPLETE', 'child Flow still has an active operation owner')
      }
      if (row === null) return
      requireSettledRootChildPhases(row)
      if (
        (row.phase_history_digest !== null &&
          input.phaseHistoryDigest !== row.phase_history_digest) ||
        (input.phaseHistoryDigest !== undefined &&
          input.phaseHistoryDigest !== row.phase_history_digest) ||
        row.allocation_digest !== input.allocationDigest ||
        row.sandbox_digest !== input.sandboxDigest ||
        row.fence_digest !== input.fenceDigest ||
        row.cleanup_digest !== input.cleanupDigest ||
        (row.sandbox_digest !== null && row.cleanup_digest === null)
      ) {
        invalid('RUN_CHILD_OWNER_CONFLICT', 'child owner close differs from durable ownership')
      }
      const changed = runFinalized(
        owner.database,
        'DELETE FROM root_child_owners WHERE parent_run_id = ?1 AND operation_id = ?2 AND allocation_digest = ?3 AND scope_operation_id = ?4 AND phase_history_digest IS ?5',
        [
          input.parentRunId,
          input.operationId,
          input.allocationDigest,
          input.parentOperationId ?? '',
          row.phase_history_digest,
        ],
      ).changes
      if (changed !== 1) corrupt('child owner close compare-and-delete failed')
    })
    await owner.finish()
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** List unresolved spawn work without granting execution authority. */
export async function listPrivateRootExecutionWork(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly epoch: 'current' | 'older'
}): Promise<readonly PrivateRootExecutionWork[]> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    if (input.epoch !== 'current' && input.epoch !== 'older') {
      throw new TypeError('root execution work epoch must be current or older')
    }
    const comparison = input.epoch === 'current' ? '=' : '<'
    const query = statement<RootRunRow>(
      owner.database,
      [
        'SELECT root_runs.run_id, root_runs.origin_digest, root_runs.origin_bytes,',
        'root_runs.admission_digest, root_runs.candidate_revision, root_runs.coordinator_epoch, root_runs.request_bytes',
        'FROM root_runs JOIN root_spawn_intents USING (run_id)',
        'LEFT JOIN root_terminals USING (run_id)',
        `WHERE root_terminals.run_id IS NULL AND root_runs.coordinator_epoch ${comparison} ?1`,
        'ORDER BY root_runs.run_id',
      ].join(' '),
    ).safeIntegers(true)
    let rows: readonly RootRunRow[]
    try {
      rows = query.all(BigInt(coordinator.epoch)).map(copiedRootRunRow)
    } finally {
      query.finalize()
    }
    const work = rows.map((row): PrivateRootExecutionWork => {
      const spawn = findRootSpawn(owner.database, row.run_id)
      if (spawn === null) corrupt('unresolved execution work has no spawn intent')
      const lifecycle = requireRootExecutionLifecycle(owner.database, row.run_id)
      return Object.freeze({
        run: loadRootRunSnapshot(owner.database, row, owner.root),
        intent: loadRootSpawnRow(spawn, row),
        lifecycle: loadRootExecutionLifecycle(owner.database, lifecycle, row),
      })
    })
    await owner.finish()
    return Object.freeze(work)
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/**
 * Reopen one unresolved Run from its pinned admission and candidate revision,
 * then reprove every protected Package/0 artifact before returning work. This
 * never consults the current candidate or admission head.
 */
export async function reacquirePrivateRootExecutionWork(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly packageStoreRoot: PrivateFileLocation
  readonly runId: string
}): Promise<PrivateReacquiredRootExecutionWork> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.runId, 'root Run')
  const owner = await openStateOwner(input.projectRoot, false)
  let artifacts: ReacquiredArtifacts | undefined
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const initialRunRow = requireRootRunRow(owner.database, input.runId)
    const initialRun = loadRootRunSnapshot(owner.database, initialRunRow, owner.root)
    if (initialRun.state === 'terminal')
      invalid('RUN_ALREADY_TERMINAL', 'root Run is already terminal')
    if (initialRun.coordinatorEpoch > coordinator.epoch)
      corrupt('root Run belongs to a future coordinator epoch')
    const initialCandidateRow = requireCandidateRow(
      owner.database,
      initialRunRow.candidate_revision,
    )
    const candidate = loadCandidateRow(initialCandidateRow)
    requireCandidateRoot(candidate, owner.root)
    artifacts = await reacquireCandidateArtifacts(input.packageStoreRoot, candidate)

    const work = await immediate(owner, async () => {
      await coordinator.verify()
      const currentRunRow = requireRootRunRow(owner.database, input.runId)
      const currentCandidateRow = requireCandidateRow(
        owner.database,
        initialRunRow.candidate_revision,
      )
      requireSameCandidateRow(initialCandidateRow, currentCandidateRow)
      const run = loadRootRunSnapshot(owner.database, currentRunRow, owner.root)
      if (run.state === 'terminal')
        invalid('RUN_ALREADY_TERMINAL', 'root Run became terminal during reacquisition')
      if (
        run.candidateRevision !== safeRevision(initialCandidateRow.revision) ||
        run.admissionDigest !== initialRun.admissionDigest ||
        privateRootRunOriginDigest(run.origin) !== privateRootRunOriginDigest(initialRun.origin) ||
        run.coordinatorEpoch !== initialRun.coordinatorEpoch
      ) {
        corrupt('root Run identity changed during pinned candidate reacquisition')
      }
      const spawn = findRootSpawn(owner.database, input.runId)
      if (spawn === null) corrupt('unresolved execution work has no spawn intent')
      const lifecycle = requireRootExecutionLifecycle(owner.database, input.runId)
      return Object.freeze({
        run,
        intent: loadRootSpawnRow(spawn, currentRunRow),
        candidate,
        lifecycle: loadRootExecutionLifecycle(owner.database, lifecycle, currentRunRow),
      })
    })
    await owner.finish()
    return work
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, artifacts, failure)
  }
}

/**
 * Bind a spawning terminal to exact provisional, fence, and release evidence.
 * Result admission remains the controller's responsibility before this call.
 */
export async function closePrivateRootExecution(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly runId: string
  readonly terminal: PrivateRootRunTerminal
  readonly artifacts?: Readonly<Record<string, PrivateCapturedOutput>>
}): Promise<PrivateRootRunSnapshot> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.runId, 'root Run')
  const terminal = normalizePrivateRootTerminal(input.terminal)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const run = await immediate(owner, async () => {
      await coordinator.verify()
      const runRow = requireRootRunRow(owner.database, input.runId)
      if (runRow.coordinator_epoch > BigInt(coordinator.epoch)) {
        corrupt('root Run belongs to a future coordinator epoch')
      }
      const before = loadRootRunSnapshot(owner.database, runRow, owner.root)
      if (before.state === 'terminal') {
        if (
          !sameBytes(privateRootTerminalBytes(before.terminal!), privateRootTerminalBytes(terminal))
        ) {
          invalid('RUN_TERMINAL_CONFLICT', 'root Run already has a different terminal')
        }
        return before
      }
      const lifecycleRow = requireRootExecutionLifecycle(owner.database, input.runId)
      const lifecycle = loadRootExecutionLifecycle(owner.database, lifecycleRow, runRow)
      requireExecutionClosable(lifecycle)
      if (countRootChildOwners(owner.database, input.runId) !== 0n) {
        invalid('RUN_EXECUTION_INCOMPLETE', 'root Run still owns child execution resources')
      }
      const admitted = normalizePrivateRootTerminal(lifecycle.admitted!.value)
      if (!sameBytes(privateRootTerminalBytes(admitted), privateRootTerminalBytes(terminal))) {
        invalid(
          'RUN_TERMINAL_CONFLICT',
          'final terminal differs from its admitted terminal checkpoint',
        )
      }
      persistRootTerminal(owner.database, input.runId, terminal)
      if (terminal.status === 'succeeded' && input.artifacts !== undefined)
        retainPrivateAttemptArtifacts(owner.database, input.runId, input.artifacts)
      return loadRootRunSnapshot(owner.database, runRow, owner.root)
    })
    await owner.finish()
    return run
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

function countRootChildOwners(database: SqliteDatabase, parentRunId: string): bigint {
  const query = statement<{ readonly count: bigint }>(
    database,
    'SELECT count(*) AS count FROM root_child_owners WHERE parent_run_id = ?1',
  )
  try {
    return query.get(parentRunId)?.count ?? 0n
  } finally {
    query.finalize()
  }
}

function countScopedRootChildOwners(
  database: SqliteDatabase,
  parentRunId: string,
  parentOperationId?: string,
): bigint {
  const query = statement<{ readonly count: bigint }>(
    database,
    'SELECT count(*) AS count FROM root_child_owners WHERE parent_run_id = ?1 AND scope_operation_id = ?2',
  )
  try {
    return query.get(parentRunId, parentOperationId ?? '')?.count ?? 0n
  } finally {
    query.finalize()
  }
}

/** Every ancestor must still own active capacity before a nested allocation. */
function requireActiveChildScope(
  database: SqliteDatabase,
  parentRunId: string,
  parentOperationId?: string,
): number | undefined {
  if (requireRootExecutionLifecycle(database, parentRunId).fence_digest !== null) {
    invalid('RUN_CHILD_PARENT_INACTIVE', 'the parent root Run is fenced')
  }
  if (parentOperationId === undefined) return
  const parent = findFlowOwner(database, parentRunId, parentOperationId)
  if (parent === null || parent.sandbox_digest === null || parent.fence_digest !== null) {
    invalid('RUN_CHILD_PARENT_INACTIVE', 'the parent child Flow has no active sandbox')
  }
  const allocation = loadRootChildOwner(parent).allocation.value
  if (
    allocation === null ||
    typeof allocation !== 'object' ||
    Array.isArray(allocation) ||
    (allocation as Record<string, JsonValue>).kind !== 'private-root-child-owner-allocation/1'
  ) {
    invalid('RUN_CHILD_PARENT_INACTIVE', 'only a Flow may own a nested operation')
  }
  const depth = (allocation as Record<string, JsonValue>).flowDepth
  if (!isPrivateBranchDepth(depth))
    invalid('RUN_CHILD_PARENT_INACTIVE', 'parent has no reserved depth')
  let descendant = parent
  let descendantDepth = depth
  while (descendant.scope_operation_id !== '') {
    const ancestor = findFlowOwner(database, parentRunId, descendant.scope_operation_id)
    const ancestorDepth =
      ancestor === null
        ? undefined
        : (loadRootChildOwner(ancestor).allocation.value as Record<string, JsonValue>).flowDepth
    if (
      ancestor === null ||
      ancestor.sandbox_digest === null ||
      ancestor.fence_digest !== null ||
      !isPrivateBranchDepth(ancestorDepth) ||
      ancestorDepth <= descendantDepth
    )
      invalid('RUN_CHILD_PARENT_INACTIVE', 'the ancestor Flow has no active reserved sandbox')
    descendant = ancestor
    descendantDepth = ancestorDepth
  }
  return depth
}

/** Flow owner identifiers are unique within a root, even across sibling scopes. */
function findFlowOwner(
  database: SqliteDatabase,
  parentRunId: string,
  operationId: string,
): RootChildOwnerRow | null {
  const query = statement<RootChildOwnerRow>(
    database,
    'SELECT * FROM root_child_owners WHERE parent_run_id = ?1 AND operation_id = ?2',
  )
  try {
    const rows = query
      .all(parentRunId, operationId)
      .filter((row) => isPrivateChildFlowAllocation(loadRootChildOwner(row).allocation.value))
    if (rows.length > 1) corrupt('ambiguous Flow owner identity')
    return rows[0] === undefined ? null : copiedRootChildOwnerRow(rows[0])
  } finally {
    query.finalize()
  }
}

/** Retain one collector-validated native rollout; grants and clean close remain caller-owned. */
export async function savePrivateNativeSession(
  input: NativeSessionAccess & {
    readonly lifetime?: 'run'
    readonly nativeId: string
    readonly rolloutPath: string
    readonly bytes: Uint8Array
  },
): Promise<PrivateNativeSessionReceipt | undefined> {
  if (input.lifetime !== undefined && input.lifetime !== 'run')
    throw new TypeError('native session lifetime is invalid')
  const { nativeId, rolloutPath, scopeDigest } = input
  requireNativeSessionPath(nativeId, rolloutPath)
  const bytes = copyNativeSessionBytes(input.bytes)
  const digest = nativeSessionContentDigest(bytes)
  return await accessNativeSessions(input, (database, now) => {
    const query = statement<{ readonly count: bigint }>(
      database,
      'SELECT count(*) AS count FROM native_sessions',
    )
    let count: bigint
    try {
      count = query.get()!.count
    } finally {
      query.finalize()
    }
    if (count > BigInt(NATIVE_SESSION_COUNT)) corrupt('native session count exceeds its bound')
    if (count === BigInt(NATIVE_SESSION_COUNT)) return undefined
    const receipt = Object.freeze({
      reference: randomUUID(),
      expiresAtUnixMs: now + NATIVE_SESSION_RETENTION_MS,
    })
    runFinalized(
      database,
      'INSERT INTO native_sessions(reference, scope_digest, native_id, rollout_path, content_digest, content_bytes, created_at, expires_at, root_run_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)',
      [
        receipt.reference,
        scopeDigest,
        nativeId,
        rolloutPath,
        digest,
        bytes,
        now,
        receipt.expiresAtUnixMs,
        input.lifetime === 'run' ? input.parentRunId : null,
      ],
    )
    return receipt
  })
}

/** Atomically consumes the reference. Missing receipts never authorize a replay or release. */
export async function claimPrivateNativeSession(
  input: NativeSessionAccess & { readonly reference: string },
): Promise<PrivateNativeSessionSnapshot | undefined> {
  const { reference, scopeDigest } = input
  if (typeof reference !== 'string' || !UUID.test(reference))
    throw new TypeError('native session reference must be a lowercase UUID')
  return await accessNativeSessions(input, (database) => {
    const query = statement<NativeSessionRow>(
      database,
      'SELECT reference, scope_digest, root_run_id, native_id, rollout_path, content_digest, content_bytes, created_at, expires_at FROM native_sessions WHERE reference = ?1 AND scope_digest = ?2 AND (root_run_id IS NULL OR root_run_id = ?3)',
    )
    let row: NativeSessionRow | null
    try {
      row = query.get(reference, scopeDigest, input.parentRunId)
    } finally {
      query.finalize()
    }
    if (row === null) return undefined
    let bytes: Uint8Array
    try {
      requireNativeSessionPath(row.native_id, row.rollout_path)
      bytes = copyNativeSessionBytes(row.content_bytes)
      if (
        row.reference !== reference ||
        row.scope_digest !== scopeDigest ||
        nativeSessionContentDigest(bytes) !== row.content_digest ||
        typeof row.created_at !== 'bigint' ||
        typeof row.expires_at !== 'bigint' ||
        row.created_at < 0n ||
        row.expires_at > MAX_SAFE_REVISION ||
        row.expires_at - row.created_at !== BigInt(NATIVE_SESSION_RETENTION_MS)
      )
        throw new TypeError('native session record is inconsistent')
    } catch {
      corrupt('stored native session differs from its bounded identity')
    }
    // Root terminal recovery must reclaim even project-lifetime claims. Keep
    // the original lifetime in the returned snapshot for a safe release.
    const reserved = runFinalized(
      database,
      'UPDATE native_sessions SET scope_digest = ?3, root_run_id = ?4 WHERE reference = ?1 AND scope_digest = ?2',
      [reference, scopeDigest, `${NATIVE_SESSION_CLAIM_PREFIX}${scopeDigest}`, input.parentRunId],
    )
    if (reserved.changes !== 1) corrupt('native session claim did not reserve its reference')
    return Object.freeze({
      reference: row.reference,
      lifetime: row.root_run_id === null ? 'project' : 'run',
      nativeId: row.native_id,
      rolloutPath: row.rollout_path,
      bytes,
      digest: row.content_digest,
      expiresAtUnixMs: Number(row.expires_at),
    })
  })
}

/** Restore a previously claimed session snapshot when native setup failed non-destructively. */
export async function releaseClaimedPrivateNativeSession(
  input: NativeSessionAccess & { readonly snapshot: PrivateNativeSessionSnapshot },
): Promise<void> {
  const { snapshot, scopeDigest } = input
  return await accessNativeSessions(input, (database, now) => {
    if (snapshot.expiresAtUnixMs <= now || snapshot.expiresAtUnixMs < NATIVE_SESSION_RETENTION_MS)
      return
    const restored = runFinalized(
      database,
      'UPDATE native_sessions SET scope_digest = ?2, root_run_id = ?5 WHERE reference = ?1 AND scope_digest = ?3 AND root_run_id = ?4',
      [
        snapshot.reference,
        scopeDigest,
        `${NATIVE_SESSION_CLAIM_PREFIX}${scopeDigest}`,
        input.parentRunId,
        snapshot.lifetime === 'project' ? null : input.parentRunId,
      ],
    )
    if (restored.changes !== 1) corrupt('native session claim cannot be restored')
  })
}

/** Consume a claimed capacity reservation after the native resume was accepted. */
export async function discardClaimedPrivateNativeSession(
  input: NativeSessionAccess & { readonly snapshot: PrivateNativeSessionSnapshot },
): Promise<void> {
  const { snapshot, scopeDigest } = input
  await accessNativeSessions(input, (database, now) => {
    const discarded = runFinalized(
      database,
      'DELETE FROM native_sessions WHERE reference = ?1 AND scope_digest = ?2 AND root_run_id = ?3',
      [snapshot.reference, `${NATIVE_SESSION_CLAIM_PREFIX}${scopeDigest}`, input.parentRunId],
    )
    // Expiration removes the reservation at the start of accessNativeSessions.
    // That is a normal terminal outcome, not missing ownership evidence.
    if (discarded.changes !== 1 && snapshot.expiresAtUnixMs > now)
      corrupt('native session claim cannot be discarded')
  })
}

async function accessNativeSessions<T>(
  input: NativeSessionAccess,
  operation: (database: SqliteDatabase, now: number) => T,
): Promise<T> {
  const { projectRoot, parentRunId, scopeDigest } = input
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(parentRunId, 'native session parent root Run')
  requireDigest(scopeDigest, 'native session recipient scope')
  const owner = await openStateOwner(projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const result = await immediate(owner, async () => {
      await coordinator.verify()
      const now = Date.now()
      if (
        !Number.isSafeInteger(now) ||
        now < 0 ||
        now > Number.MAX_SAFE_INTEGER - NATIVE_SESSION_RETENTION_MS
      )
        throw new TypeError('native session retention time is invalid')
      const runRow = requireRootRunRow(owner.database, parentRunId)
      const run = loadRootRunSnapshot(owner.database, runRow, owner.root)
      if (run.state === 'terminal')
        invalid('RUN_ALREADY_TERMINAL', 'native session parent root Run is already terminal')
      if (run.coordinatorEpoch !== coordinator.epoch)
        invalid('RUN_OWNER_CHANGED', 'native sessions require the active parent coordinator')
      const lifecycle = loadRootExecutionLifecycle(
        owner.database,
        requireRootExecutionLifecycle(owner.database, parentRunId),
        runRow,
      )
      if (lifecycle.prepared === undefined || lifecycle.fence !== undefined)
        invalid('RUN_CHILD_PARENT_INACTIVE', 'native sessions require an active prepared root Run')
      if (now >= run.deadlineUnixMs)
        invalid('RUN_CHILD_PARENT_INACTIVE', 'native session parent deadline has elapsed')
      runFinalized(
        owner.database,
        'DELETE FROM native_sessions WHERE expires_at <= ?1 OR created_at > ?1',
        [now],
      )
      return operation(owner.database, now)
    })
    await coordinator.verify()
    await owner.finish()
    return result
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

function requireNativeSessionPath(nativeId: unknown, path: unknown): void {
  if (
    typeof nativeId !== 'string' ||
    !UUID.test(nativeId) ||
    typeof path !== 'string' ||
    !/^sessions\/[0-9]{4}\/[0-9]{2}\/[0-9]{2}\/rollout-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9a-f-]{36}\.jsonl$/.test(
      path,
    ) ||
    !path.endsWith(`-${nativeId}.jsonl`)
  )
    throw new TypeError('native session rollout path differs from its owned UUID')
}

function copyNativeSessionBytes(value: unknown): Uint8Array {
  if (
    !(value instanceof Uint8Array) ||
    value.byteLength === 0 ||
    value.byteLength > NATIVE_SESSION_BYTES
  )
    throw new TypeError('native session bytes exceed the 8 MiB retention bound')
  const bytes = Uint8Array.from(value)
  new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  return bytes
}

function nativeSessionContentDigest(bytes: Uint8Array): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`
}

function attemptProjectDigest(root: PrivateProjectRoot): string {
  return privateDomainDigest('JIG-Prepared-Attempt-Project/1', {
    device: root.information.dev.toString(),
    inode: root.information.ino.toString(),
  })
}

export async function preparePrivateAttempt(input: {
  readonly projectRoot: string
  readonly request: CanonicalRequest
  readonly captured: readonly PrivateCapturedAttachment[]
}): Promise<Prepared> {
  const request = privateAttemptRequest(input.request)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    await immediate(owner, async () =>
      retirePrivateAttempts(owner.database, await readPrivateAttemptClock()),
    )
    await immediate(owner, () => deletePrivateRetiredAttempts(owner.database))
    const prepared = await immediate(owner, async () => {
      const head = readAdmissionHead(owner.database, owner.root)
      if (head.revision === null) attemptRefuse('APPROVAL_CHANGED', 'No active approval.')
      const admission = loadAndCrossCheckAdmission(
        owner.database,
        requireAdmissionRow(owner.database, head.revision!),
        owner.root,
      )
      if (admission.admissionDigest !== request.expectedApproval)
        attemptRefuse('APPROVAL_CHANGED', 'Project approval differs from the requested approval.')
      return persistPrivatePreparedAttempt(
        owner.database,
        attemptProjectDigest(owner.root),
        await readPrivateAttemptClock(),
        request,
        input.captured,
      )
    })
    await owner.finish()
    return prepared
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

function observePrivateAttempt(
  owner: StateOwner,
  attempt: PrivateAuthenticatedAttempt,
  retention?: 'available' | 'expired' | 'unavailable',
): {
  observation: AttemptObservation
  run?: PrivateRootRunSnapshot
} {
  const observation = privateAttemptBaseObservation(attempt)
  if (!attempt.row?.run_id) return { observation }
  const run = loadRootRunSnapshot(
    owner.database,
    requireRootRunRow(owner.database, attempt.row.run_id),
    owner.root,
  )
  if (run.terminal !== undefined) {
    const terminal = run.terminal
    observation.dispatch =
      terminal.status === 'succeeded'
        ? 'confirmed'
        : findRootExecutionLifecycle(owner.database, run.runId) === null
          ? 'not-dispatched'
          : 'possible'
    if (
      terminal.status === 'succeeded' &&
      (!attempt.row.result_bytes ||
        attempt.row.result_digest !== privateAttemptResultDigest(attempt.row.result_bytes) ||
        !Buffer.from(attempt.row.result_bytes).equals(canonicalJson(terminal.result.output)))
    )
      observation.retained = 'unavailable'
    observation.execution = 'terminal'
    // Root terminals commit only after exact owner release, or empty preflight.
    // Lost execution evidence does not erase separately confirmed cleanup.
    observation.cleanup = 'confirmed'
    observation.terminal =
      terminal.status === 'succeeded'
        ? {
            status: 'succeeded',
            outcome: terminal.result.outcome,
            resultDigest: privateAttemptResultDigest(canonicalJson(terminal.result.output)),
            diagnostics: terminal.diagnostics,
          }
        : terminal
    if (observation.receipt)
      observation.receipt.artifactResults = retainedPrivateAttemptArtifacts(owner.database, attempt)
  }
  if (retention !== undefined && retention !== 'available') {
    observation.retained = retention
    if (observation.receipt)
      observation.receipt.artifactResults = observation.receipt.artifactResults.map((artifact) => ({
        ...artifact,
        availability: retention,
      }))
  }
  return { observation, run }
}

async function observePrivateAttemptRetention(
  owner: StateOwner,
  attempt: PrivateAuthenticatedAttempt,
): Promise<'available' | 'expired' | 'unavailable'> {
  let clock: PrivateAttemptClock | undefined
  try {
    clock = await readPrivateAttemptClock()
  } catch {
    // A clock fault cannot erase authenticated acceptance, terminal or cleanup.
  }
  return privateAttemptRetentionState(owner.database, attempt, clock)
}

/** Authenticated, read-only observation: no coordinator, recovery, GC or execution. */
export async function inspectPrivateAttempt(input: {
  readonly projectRoot: string
  readonly ticket: string
  readonly includeInputs?: boolean
}) {
  const owner = await openStateOwner(input.projectRoot, false, 'read-only')
  let failure: unknown
  try {
    const attempt = authenticatePrivateAttempt(
      owner.database,
      attemptProjectDigest(owner.root),
      input.ticket,
    )
    const result = {
      ...observePrivateAttempt(
        owner,
        attempt,
        await observePrivateAttemptRetention(owner, attempt),
      ),
      ...(attempt.request === undefined ? {} : { canonicalRequest: attempt.request }),
      captured: input.includeInputs ? readPrivateAttemptInputs(owner.database, attempt) : [],
    }
    await owner.finish()
    return result
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

export async function submitPrivateAttempt(input: {
  readonly projectRoot: string
  readonly ticket: string
  readonly request: CanonicalRequest
  readonly coordinator: PrivateProjectCoordinator
  readonly packageStoreRoot: PrivateFileLocation
  readonly target: RunTargetIdentity
  readonly files?: PrivateRunFileIdentity
  readonly identifyFiles?: (request: PrivateActivationRequest) => void
}): Promise<{ role: 'owner' | 'observer'; run: PrivateRootRunSnapshot; receipt: AttemptReceipt }> {
  const request = privateAttemptRequest(input.request)
  const expectedTarget =
    input.target.kind === 'binding' ? `binding:${input.target.id}` : flowSelector(input.target.path)
  if (request.target !== expectedTarget)
    attemptRefuse('REQUEST_CONFLICT', 'Target differs from the frozen request.')
  const actualAttachments = input.files?.attachments ?? []
  if (
    actualAttachments.length !== request.files.length ||
    actualAttachments.some((attachment) => {
      const expected = request.files.find((file) => file.port === attachment.name)
      return (
        !expected ||
        expected.bytes !== attachment.files.reduce((sum, file) => sum + file.bytes, 0) ||
        expected.manifestDigest !== privateAttemptManifestDigest(attachment.files)
      )
    })
  )
    attemptRefuse('REQUEST_CONFLICT', 'Execution input manifests differ from the frozen request.')
  if ((input.files?.output ?? false) !== request.outputIntent.packet)
    attemptRefuse('REQUEST_CONFLICT', 'Execution output intent differs from the frozen request.')
  const submitted = await submitPrivateRootRun({
    ...input,
    submissionId: 'host-prepared-attempt',
    expectedAdmissionDigest: request.expectedApproval,
    input: request.input,
    deadlineUnixMs: Date.now() + request.constraints.durationMs,
    preparedAttempt: { ticket: input.ticket, request },
  })
  const retained = await inspectPrivateAttempt(input)
  if (!retained.observation.receipt)
    attemptRefuse('IDENTITY_UNAVAILABLE', 'Accepted receipt is unavailable.')
  return {
    role: submitted.accepted ? 'owner' : 'observer',
    run: submitted.run,
    receipt: retained.observation.receipt,
  }
}

/** Revocation is durable and scoped to the original Run, not the observer process. */
export async function cancelPrivateAttempt(input: {
  readonly projectRoot: string
  readonly ticket: string
}) {
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    const result = await immediate(owner, () => {
      const attempt = authenticatePrivateAttempt(
        owner.database,
        attemptProjectDigest(owner.root),
        input.ticket,
      )
      if (!attempt.row) return { acknowledged: false, ...observePrivateAttempt(owner, attempt) }
      attemptWrite(
        owner.database,
        'UPDATE prepared_attempts SET revoked = 1, retired = CASE WHEN run_id IS NULL THEN 1 ELSE retired END WHERE nonce = ?1',
        [attempt.row.nonce],
      )
      return {
        acknowledged: true,
        ...observePrivateAttempt(
          owner,
          authenticatePrivateAttempt(
            owner.database,
            attemptProjectDigest(owner.root),
            input.ticket,
          ),
        ),
      }
    })
    await owner.finish()
    return { acknowledged: result.acknowledged, observation: result.observation }
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Explicit revocation only; boot-deadline owners classify elapsed or uncertain time. */
export async function isPrivateAttemptRunRevoked(input: {
  readonly projectRoot: string
  readonly runId: string
}): Promise<boolean> {
  const owner = await openStateOwner(input.projectRoot, false, 'read-only')
  let failure: unknown
  try {
    const row = attemptQuery<{ revoked: bigint }>(
      owner.database,
      'SELECT revoked FROM prepared_attempts WHERE run_id = ?1',
      [input.runId],
    )[0]
    await owner.finish()
    return row?.revoked === 1n
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Original acceptance budget for trusted native owners; observation never renews it. */
export async function privateAttemptRunDeadline(input: {
  readonly projectRoot: string
  readonly runId: string
}): Promise<import('./native-clock.js').PrivateBootDeadline | undefined> {
  const owner = await openStateOwner(input.projectRoot, false, 'read-only')
  let failure: unknown
  try {
    const row = attemptQuery<{ accepted_boot: string; deadline_monotonic_ms: bigint }>(
      owner.database,
      'SELECT accepted_boot, deadline_monotonic_ms FROM prepared_attempts WHERE run_id = ?1',
      [input.runId],
    )[0]
    const deadline = row
      ? normalizePrivateBootDeadline({
          bootId: row.accepted_boot,
          monotonicMs: Number(row.deadline_monotonic_ms),
        })
      : undefined
    await owner.finish()
    return deadline
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

export async function savePrivateAttemptRunCheckpoint(input: {
  readonly projectRoot: string
  readonly runId: string
  readonly epoch: number
  readonly operationPath: readonly string[]
  readonly identity: RunCheckpointIdentity
  readonly value: unknown
  readonly artifacts: Readonly<Record<string, PrivateCapturedOutput>>
}) {
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    const result = await immediate(owner, async () => {
      const scope = await requireActiveCheckpointInvocation(owner, input)
      if (input.identity.runId !== input.runId || input.identity.scope !== scope)
        attemptRefuse('REQUEST_CONFLICT', 'Checkpoint invocation identity differs.')
      return retainPrivateAttemptCheckpoint(
        owner.database,
        input.runId,
        input.identity,
        input.value,
        input.artifacts,
      )
    })
    await owner.finish()
    return result
  } catch (error) {
    failure = error
    if (error instanceof PrivateAttemptError && error.code !== 'UNAVAILABLE')
      throw new PrivateCheckpointRejected(
        'checkpoint replacement was rejected',
        error.code === 'RESOURCE_EXHAUSTED' ? 'RESOURCE_EXHAUSTED' : 'INVALID_INPUT',
      )
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Authenticate the complete producer/caller ancestry in the held transaction. */
async function requireActiveCheckpointInvocation(
  owner: StateOwner,
  input: {
    readonly runId: string
    readonly epoch: number
    readonly operationPath: readonly string[]
  },
): Promise<CheckpointScope> {
  const scope = privateRunCheckpointScope(input.runId, input.operationPath)
  const run = loadRootRunSnapshot(
    owner.database,
    requireRootRunRow(owner.database, input.runId),
    owner.root,
  )
  const lifecycle = requireRootExecutionLifecycle(owner.database, input.runId)
  if (
    run.state === 'terminal' ||
    run.coordinatorEpoch !== input.epoch ||
    lifecycle.sandbox_digest === null ||
    lifecycle.fence_digest !== null
  )
    attemptRefuse('UNAVAILABLE', 'Checkpoint Run owner is unavailable.')
  const attempt = attemptQuery<PrivateAttemptRow>(
    owner.database,
    'SELECT * FROM prepared_attempts WHERE run_id = ?1',
    [input.runId],
  )[0]
  if (!attempt || attempt.retired !== 0n || attempt.deadline_monotonic_ms === null)
    attemptRefuse('UNAVAILABLE', 'Checkpoint attempt is unavailable.')
  if (attempt.revoked !== 0n)
    throw new PrivateCheckpointRejected('Checkpoint Run was cancelled.', 'CANCELLED')
  const clock = await readPrivateAttemptClock()
  if (attempt.accepted_boot !== clock.bootId)
    attemptRefuse('UNAVAILABLE', 'Checkpoint Run clock is unavailable.')
  if (clock.monotonicMs >= Number(attempt.deadline_monotonic_ms))
    throw new PrivateCheckpointRejected('Checkpoint Run deadline elapsed.', 'DEADLINE_EXCEEDED')
  let parentOperationId: string | undefined
  for (const operationId of input.operationPath) {
    const row = findRootChildOwner(owner.database, input.runId, operationId, parentOperationId)
    if (
      row === null ||
      row.sandbox_digest === null ||
      row.fence_digest !== null ||
      row.cleanup_digest !== null ||
      !isPrivateChildFlowAllocation(loadRootChildOwner(row).allocation.value)
    )
      attemptRefuse('UNAVAILABLE', 'Checkpoint invocation owner is unavailable.')
    const allocation = loadRootChildOwner(row).allocation.value as Record<string, JsonValue>
    if (allocation.coordinatorEpoch !== input.epoch)
      attemptRefuse('UNAVAILABLE', 'Checkpoint invocation epoch is unavailable.')
    const deadline = normalizePrivateBootDeadline(allocation.effectiveBootDeadline)
    if (deadline.bootId !== clock.bootId)
      attemptRefuse('UNAVAILABLE', 'Checkpoint invocation clock is unavailable.')
    if (clock.monotonicMs >= deadline.monotonicMs)
      throw new PrivateCheckpointRejected(
        'Checkpoint invocation deadline elapsed.',
        'DEADLINE_EXCEEDED',
      )
    parentOperationId = operationId
  }
  return scope
}

/** The live dispatcher first proves this was its own conclusively settled child call. */
export async function readPrivateSettledChildCheckpoint(input: {
  readonly projectRoot: string
  readonly runId: string
  readonly epoch: number
  readonly callerOperationPath: readonly string[]
  readonly childOperationId: string
}) {
  const callerOperationPath = [...input.callerOperationPath]
  const childOperationId = input.childOperationId
  const scope = privateRunCheckpointScope(input.runId, [...callerOperationPath, childOperationId])
  const owner = await openStateOwner(input.projectRoot, false, 'read-only')
  let failure: unknown
  let checkpoint: ReturnType<typeof readPrivateAttemptCheckpointFiles>
  try {
    await requireActiveCheckpointInvocation(owner, {
      ...input,
      operationPath: callerOperationPath,
    })
    if (
      findRootChildOwner(
        owner.database,
        input.runId,
        childOperationId,
        callerOperationPath.at(-1),
      ) !== null
    )
      attemptRefuse('CLEANUP_UNRESOLVED', 'The child checkpoint is not settled.')
    checkpoint = readPrivateAttemptCheckpointFiles(owner.database, input.runId, scope)
    await owner.finish()
    return checkpoint
  } catch (error) {
    for (const file of checkpoint?.files ?? []) file.bytes.fill(0)
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure).catch((error) => {
      for (const file of checkpoint?.files ?? []) file.bytes.fill(0)
      throw error
    })
  }
}

export async function readPrivateAttemptRunCheckpoint(input: {
  readonly projectRoot: string
  readonly runId: string
  readonly scope?: CheckpointScope
}) {
  const owner = await openStateOwner(input.projectRoot, false, 'read-only')
  let failure: unknown
  try {
    const checkpoint = readPrivateAttemptCheckpoint(owner.database, input.runId, input.scope)
    await owner.finish()
    return checkpoint
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Public projection excludes private Run identity, opaque references and byte capabilities. */
function privateAttemptCheckpointSummary(
  owner: StateOwner,
  attempt: PrivateAuthenticatedAttempt,
  retention: 'available' | 'expired' | 'unavailable',
  scope: CheckpointScope,
): AttemptCheckpoint {
  const runId = attempt.row?.run_id
  const expired = retention === 'expired'
  let summary: AttemptCheckpoint = {
    scope,
    availability: expired ? 'expired' : 'unavailable',
    artifactResults: [],
  }
  if (runId && !expired) {
    try {
      const record = readPrivateAttemptCheckpoint(owner.database, runId, scope)
      if (record) {
        let availability: 'available' | 'unavailable' = 'unavailable'
        if (retention === 'available') {
          try {
            const captured = readPrivateAttemptCheckpointFiles(owner.database, runId, scope)
            if (captured) {
              availability = 'available'
              for (const file of captured.files) file.bytes.fill(0)
            }
          } catch {}
        }
        summary = {
          scope,
          sequence: record.sequence,
          digest: record.digest,
          evidence: record.evidence,
          files: record.files,
          availability,
          artifactResults: Object.entries(record.associations ?? {}).map(([name, value]) => {
            const association = value as { files: JsonValue; directories: JsonValue }
            return {
              name,
              availability,
              manifestDigest: privateAttemptResultDigest(
                canonicalJson({
                  files: association.files,
                  directories: association.directories,
                }),
              ),
            }
          }),
        }
      }
    } catch {
      // Availability never revises the separately authenticated execution terminal.
    }
  }
  return summary
}

export async function privateAttemptRunRetainedArtifactBytes(input: {
  readonly projectRoot: string
  readonly runId: string
}): Promise<number> {
  const owner = await openStateOwner(input.projectRoot, false, 'read-only')
  let failure: unknown
  try {
    const bytes = Number(
      attemptQuery<{ bytes: bigint }>(
        owner.database,
        `SELECT coalesce(sum(length(b.content)), 0) AS bytes FROM attempt_blobs b
       JOIN prepared_attempts p ON p.nonce = b.nonce
       WHERE p.run_id = ?1 AND b.purpose IN ('artifact', 'checkpoint')`,
        [input.runId],
      )[0]!.bytes,
    )
    await owner.finish()
    return bytes
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Original command publication owner; native fencing is still independently required. */
export async function acquirePrivateAttemptRunCheckpointExport(input: {
  readonly projectRoot: string
  readonly runId: string
}) {
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    const checkpoint = await immediate(owner, async () => {
      reconcilePrivateAttemptExportOwners(owner.database)
      const run = loadRootRunSnapshot(
        owner.database,
        requireRootRunRow(owner.database, input.runId),
        owner.root,
      )
      if (run.state !== 'terminal') attemptRefuse('UNAVAILABLE', 'Checkpoint Run is not settled.')
      const row = attemptQuery<{ nonce: string }>(
        owner.database,
        'SELECT nonce FROM prepared_attempts WHERE run_id = ?1 AND retired = 0',
        [input.runId],
      )[0]
      if (!row) return undefined
      const retained = readPrivateAttemptCheckpointFiles(owner.database, input.runId)
      if (!retained) return undefined
      const pins = attemptQuery<{ count: bigint }>(
        owner.database,
        'SELECT count(*) AS count FROM attempt_export_pins WHERE released = 0',
      )[0]!.count
      const runPins = attemptQuery<{ count: bigint }>(
        owner.database,
        'SELECT count(*) AS count FROM attempt_export_pins WHERE nonce = ?1 AND released = 0',
        [row.nonce],
      )[0]!.count
      if (pins >= 8n || runPins >= 2n)
        attemptRefuse('RESOURCE_EXHAUSTED', 'Checkpoint export capacity is exhausted.')
      const clock = await readPrivateAttemptClock()
      const pinId = randomUUID()
      reservePrivateAttemptExportMetadata(owner.database)
      attemptWrite(owner.database, 'INSERT INTO attempt_export_pins VALUES (?1, ?2, ?3, ?4, 0)', [
        pinId,
        row.nonce,
        clock.bootId,
        clock.monotonicMs + 300_000,
      ])
      attemptWrite(owner.database, 'INSERT INTO attempt_export_owners VALUES (?1, ?2)', [
        pinId,
        canonicalJson(privateAttemptExportOwner() as unknown as JsonValue),
      ])
      return { ...retained, pinId }
    })
    await owner.finish()
    return checkpoint
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

export async function privateAttemptRunConstraints(input: {
  readonly projectRoot: string
  readonly runId: string
}): Promise<AttemptConstraints | undefined> {
  const owner = await openStateOwner(input.projectRoot, false, 'read-only')
  let failure: unknown
  try {
    const row = attemptQuery<{ request_bytes: Uint8Array }>(
      owner.database,
      'SELECT request_bytes FROM prepared_attempts WHERE run_id = ?1',
      [input.runId],
    )[0]
    const constraints = row
      ? privateAttemptRequest(decodeJson1(row.request_bytes) as unknown as CanonicalRequest)
          .constraints
      : undefined
    await owner.finish()
    return constraints
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

export async function readPrivateAttemptResult(input: {
  readonly projectRoot: string
  readonly ticket: string
  readonly checkpointScope?: CheckpointScope
}) {
  const owner = await privateProfileSpan('result-open', () =>
    openStateOwner(input.projectRoot, false, 'read-only'),
  )
  let failure: unknown
  try {
    const attempt = privateProfileSyncSpan('result-authenticate', () =>
      authenticatePrivateAttempt(owner.database, attemptProjectDigest(owner.root), input.ticket),
    )
    const retention = await privateProfileSpan('result-retention', () =>
      observePrivateAttemptRetention(owner, attempt),
    )
    const retained = privateProfileSyncSpan('result-observe', () =>
      observePrivateAttempt(owner, attempt, retention),
    )
    const checkpoint = privateProfileSyncSpan('result-checkpoint', () =>
      privateAttemptCheckpointSummary(owner, attempt, retention, input.checkpointScope ?? 'root'),
    )
    const inventory = readPrivateAttemptCheckpointInventory(
      owner.database,
      attempt.row?.run_id ?? undefined,
      retention,
    )
    const output =
      retained.run?.terminal?.status === 'succeeded' &&
      retained.observation.retained === 'available'
        ? retained.run.terminal.result.output
        : undefined
    const result = {
      observation: retained.observation,
      ...(output === undefined ? {} : { output }),
      artifactResults: retained.observation.receipt?.artifactResults ?? [],
      ...inventory,
      checkpoint,
    }
    await privateProfileSpan('result-finish', () => owner.finish())
    return result
  } catch (error) {
    failure = error
    throw error
  } finally {
    await privateProfileSpan('result-dispose', () => disposeOperation(owner, undefined, failure))
  }
}

/** Administrative bounded maintenance; never called by observational lookup. */
export async function collectPrivateRetiredAttempts(input: {
  readonly projectRoot: string
}): Promise<void> {
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    await immediate(owner, async () =>
      retirePrivateAttempts(owner.database, await readPrivateAttemptClock()),
    )
    // The durable watermark must precede deletion, even across an ordinary process crash.
    await immediate(owner, () => deletePrivateRetiredAttempts(owner.database))
    await owner.finish()
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

export interface PrivateAttemptExportArtifact {
  readonly manifestDigest: string
  readonly files: readonly {
    readonly path: string
    readonly bytes: Buffer
    readonly digest: string
  }[]
  readonly directories: readonly string[]
}

export type PrivateRetainedExportSelection = {
  readonly projectRoot: string
  readonly source?: 'final' | 'checkpoint'
  readonly artifactResult?: string
  readonly checkpointScope?: CheckpointScope
} & (
  | { readonly ticket: string; readonly runId?: never }
  | { readonly runId: string; readonly ticket?: never }
)

function privateAttemptExportSelection(input: PrivateRetainedExportSelection): string {
  if (input.runId !== undefined) {
    requireDigest(input.runId, 'root Run')
    if (
      input.ticket !== undefined ||
      input.source === 'checkpoint' ||
      input.artifactResult !== undefined ||
      input.checkpointScope !== undefined
    )
      attemptRefuse('INVALID_REQUEST', 'A Run ID selects the complete final packet.')
  }
  if (input.source !== 'checkpoint') {
    if (input.checkpointScope !== undefined)
      attemptRefuse('INVALID_REQUEST', 'A checkpoint scope requires checkpoint export.')
    return input.artifactResult ?? ''
  }
  if (input.artifactResult !== undefined)
    attemptRefuse('INVALID_REQUEST', 'Checkpoint export selects the complete aggregate.')
  const scope = input.checkpointScope ?? 'root'
  if (!isPrivateCheckpointScope(scope))
    attemptRefuse('INVALID_REQUEST', 'Checkpoint scope is invalid.')
  return scope
}

function selectPrivateExportAttempt(
  owner: StateOwner,
  input: PrivateRetainedExportSelection,
): PrivateAuthenticatedAttempt {
  const project = attemptProjectDigest(owner.root)
  return input.runId === undefined
    ? authenticatePrivateAttempt(owner.database, project, input.ticket)
    : selectPrivatePacketAttempt(owner.database, project, input.runId)
}

/** One finite copier receives owned bytes; expiry does not silently release its pin. */
export async function acquirePrivateAttemptExport(
  input: PrivateRetainedExportSelection & {
    readonly destination?: string
  },
) {
  const selection = privateAttemptExportSelection(input)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    const result = await immediate(owner, async () => {
      const attempt = selectPrivateExportAttempt(owner, input)
      reconcilePrivateAttemptExportOwners(owner.database)
      const retained = observePrivateAttempt(owner, attempt)
      const checkpointSource = input.source === 'checkpoint'
      if (
        !attempt.row ||
        attempt.retired ||
        !retained.run?.terminal ||
        (!checkpointSource &&
          (retained.run.terminal.status !== 'succeeded' ||
            retained.observation.retained !== 'available'))
      )
        attemptRefuse('UNAVAILABLE', 'Attempt has no retained successful result.')
      const clock = await readPrivateAttemptClock()
      if (privateAttemptRetentionState(owner.database, attempt, clock) !== 'available')
        attemptRefuse('UNAVAILABLE', 'Attempt result retention is unavailable.')
      if (
        input.artifactResult !== undefined &&
        !attempt.request!.outputIntent.receive.includes(input.artifactResult)
      )
        attemptRefuse('INVALID_REQUEST', 'Artifact result is not declared by this attempt.')
      const globalPins = attemptQuery<{ count: bigint }>(
        owner.database,
        'SELECT count(*) AS count FROM attempt_export_pins WHERE released = 0',
      )[0]!.count
      const runPins = attemptQuery<{ count: bigint }>(
        owner.database,
        'SELECT count(*) AS count FROM attempt_export_pins WHERE nonce = ?1 AND released = 0',
        [attempt.row.nonce],
      )[0]!.count
      if (globalPins >= 8n || runPins >= 2n)
        attemptRefuse('RESOURCE_EXHAUSTED', 'Export pin capacity is exhausted.')
      const artifacts: Record<string, PrivateAttemptExportArtifact> = Object.create(null)
      const checkpoint = checkpointSource
        ? readPrivateAttemptCheckpointFiles(
            owner.database,
            attempt.row.run_id!,
            input.checkpointScope ?? 'root',
          )
        : undefined
      if (checkpointSource && !checkpoint)
        attemptRefuse('UNAVAILABLE', 'Checkpoint bytes are unavailable.')
      const names = checkpointSource
        ? []
        : input.artifactResult === undefined
          ? attempt.request!.outputIntent.receive
          : [input.artifactResult]
      const required = new Set<string>()
      if (input.runId !== undefined) {
        const run = retained.run
        if (
          run?.terminal?.status !== 'succeeded' ||
          !run.files.output ||
          run.origin.submissionId !== attempt.claims.ticketNonce ||
          run.admissionDigest !== attempt.request!.expectedApproval
        )
          attemptRefuse('UNAVAILABLE', 'The original Run has no settled final packet.')
        const candidate = loadCandidateRow(
          requireCandidateRow(owner.database, BigInt(run.candidateRevision)),
        )
        const target = findPrivateActivationCandidateTargetV5(candidate, run.target)
        if (target === undefined)
          attemptRefuse('IDENTITY_UNAVAILABLE', 'The original Run target is unavailable.')
        for (const [name, access] of Object.entries(target.request.attachments))
          if (access === 'read-write') required.add(name)
        for (const name of Object.keys(run.terminal.result.artifactResults ?? {}))
          required.add(name)
      }
      for (const name of names) {
        const manifestRow = attemptQuery<{ digest: string; content: Uint8Array }>(
          owner.database,
          'SELECT digest, content FROM attempt_blobs WHERE nonce = ?1 AND purpose = ?2 AND name = ?3 AND path = ?4',
          [attempt.row.nonce, 'manifest', name, ''],
        )[0]
        if (!manifestRow) {
          if (input.artifactResult !== undefined || required.has(name))
            attemptRefuse('UNAVAILABLE', 'Artifact bytes are unavailable.')
          continue
        }
        if (privateAttemptResultDigest(manifestRow.content) !== manifestRow.digest)
          attemptRefuse('IDENTITY_UNAVAILABLE', 'Retained artifact manifest is inconsistent.')
        const manifest = decodeJson1(manifestRow.content) as unknown as {
          files: { path: string; bytes: number; digest: string }[]
          directories: string[]
        }
        const files = manifest.files.map((file) => {
          const blob = attemptQuery<{ digest: string; content: Uint8Array }>(
            owner.database,
            'SELECT digest, content FROM attempt_blobs WHERE nonce = ?1 AND purpose = ?2 AND name = ?3 AND path = ?4',
            [attempt.row!.nonce, 'artifact', name, file.path],
          )[0]
          if (
            !blob ||
            file.digest !== blob.digest ||
            file.bytes !== blob.content.length ||
            privateAttemptResultDigest(blob.content) !== file.digest
          )
            attemptRefuse('IDENTITY_UNAVAILABLE', 'Retained artifact bytes are inconsistent.')
          return { path: file.path, bytes: Buffer.from(blob.content), digest: file.digest }
        })
        artifacts[name] = {
          manifestDigest: manifestRow.digest,
          files,
          directories: manifest.directories,
        }
      }
      if ([...required].some((name) => !Object.hasOwn(artifacts, name)))
        attemptRefuse('UNAVAILABLE', 'The original packet has unavailable artifact bytes.')
      const pinId = randomUUID()
      const deadlineMonotonicMs = clock.monotonicMs + 300_000
      if (input.destination !== undefined) {
        if (
          attemptQuery(
            owner.database,
            'SELECT delivery_id FROM attempt_export_deliveries WHERE nonce = ?1 AND destination = ?2 AND source = ?3 AND selection = ?4',
            [attempt.row.nonce, input.destination, input.source ?? 'final', selection],
          ).length
        )
          attemptRefuse('UNAVAILABLE', 'The original export delivery must be reconciled.')
      }
      reservePrivateAttemptExportMetadata(
        owner.database,
        input.destination === undefined
          ? undefined
          : {
              nonce: attempt.row.nonce,
              destination: input.destination,
              selection,
            },
      )
      attemptWrite(owner.database, 'INSERT INTO attempt_export_pins VALUES (?1, ?2, ?3, ?4, 0)', [
        pinId,
        attempt.row.nonce,
        clock.bootId,
        deadlineMonotonicMs,
      ])
      attemptWrite(owner.database, 'INSERT INTO attempt_export_owners VALUES (?1, ?2)', [
        pinId,
        canonicalJson(privateAttemptExportOwner() as unknown as JsonValue),
      ])
      if (input.destination !== undefined)
        attemptWrite(
          owner.database,
          "INSERT INTO attempt_export_deliveries VALUES (?1, ?2, ?3, ?4, ?5, ?1, 'active', NULL)",
          [pinId, attempt.row.nonce, input.destination, input.source ?? 'final', selection],
        )
      return {
        pinId,
        bootId: clock.bootId,
        deadlineMonotonicMs,
        artifacts,
        ...(checkpoint === undefined ? {} : { checkpoint }),
        observation: retained.observation,
        output:
          retained.run!.terminal!.status === 'succeeded'
            ? retained.run!.terminal!.result.output
            : undefined,
      }
    })
    await owner.finish()
    return result
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Authorizes every reconciliation from protected attempt state, never packet bytes. */
export async function reconcilePrivateAttemptExportDelivery(
  input: PrivateRetainedExportSelection & {
    readonly destination: string
  },
): Promise<import('../attempt-contract.js').AttemptResults['export'] | undefined> {
  const selection = privateAttemptExportSelection(input)
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    const result = await immediate(owner, () => {
      const attempt = selectPrivateExportAttempt(owner, input)
      reconcilePrivateAttemptExportOwners(owner.database)
      const row = attemptQuery<{ status: string; result_bytes: Uint8Array | null }>(
        owner.database,
        'SELECT status, result_bytes FROM attempt_export_deliveries WHERE nonce = ?1 AND destination = ?2 AND source = ?3 AND selection = ?4',
        [attempt.claims.ticketNonce, input.destination, input.source ?? 'final', selection],
      )[0]
      if (!row) return undefined
      if (row.status !== 'written' || row.result_bytes === null)
        attemptRefuse(
          'UNAVAILABLE',
          row.status === 'unknown'
            ? 'Original export publication is unknown. Select a new destination for a new delivery.'
            : row.status === 'active'
              ? 'Original export delivery is still owned.'
              : 'Original export delivery failed. Select a new destination for a new delivery.',
        )
      const result = decodeJson1(row.result_bytes)
      parseAttemptFrame('export', {
        protocolVersion: 1,
        operation: 'export',
        event: 'result',
        value: result,
      })
      return result as unknown as import('../attempt-contract.js').AttemptResults['export']
    })
    await owner.finish()
    return result
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Protected publication evidence commits before the independent command sends its ACK. */
export async function completePrivateAttemptExportDelivery(input: {
  readonly projectRoot: string
  readonly pinId: string
  readonly status: 'written' | 'failed' | 'unknown'
  readonly result?: import('../attempt-contract.js').AttemptResults['export']
}): Promise<void> {
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    await immediate(owner, () => {
      const pin = attemptQuery<{ owner_bytes: Uint8Array }>(
        owner.database,
        'SELECT owner_bytes FROM attempt_export_owners WHERE pin_id = ?1',
        [input.pinId],
      )[0]
      if (
        !pin ||
        Buffer.compare(
          Buffer.from(pin.owner_bytes),
          Buffer.from(canonicalJson(privateAttemptExportOwner() as unknown as JsonValue)),
        ) !== 0
      )
        attemptRefuse('IDENTITY_UNAVAILABLE', 'Export copier identity is unavailable.')
      const delivery = attemptQuery<{ destination: string; source: string; selection: string }>(
        owner.database,
        'SELECT destination, source, selection FROM attempt_export_deliveries WHERE pin_id = ?1',
        [input.pinId],
      )[0]
      if (!delivery) attemptRefuse('IDENTITY_UNAVAILABLE', 'Export delivery intent is unavailable.')
      if (input.result !== undefined) {
        parseAttemptFrame('export', {
          protocolVersion: 1,
          operation: 'export',
          event: 'result',
          value: input.result,
        })
        if (
          input.result.destination !== delivery.destination ||
          input.result.source !== delivery.source ||
          (input.result.source === 'checkpoint' &&
            input.result.checkpointScope !== delivery.selection)
        )
          attemptRefuse('INVALID_REQUEST', 'Export delivery evidence differs from its intent.')
      }
      const bytes =
        input.result === undefined ? null : canonicalJson(input.result as unknown as JsonValue)
      if ((input.status === 'written') !== (bytes !== null) || (bytes?.length ?? 0) > 1024 ** 2)
        attemptRefuse('INVALID_REQUEST', 'Export delivery evidence is invalid.')
      attemptWrite(
        owner.database,
        "UPDATE attempt_export_deliveries SET status = ?1, result_bytes = ?2 WHERE pin_id = ?3 AND status = 'active'",
        [input.status, bytes, input.pinId],
      )
    })
    await owner.finish()
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Caller must cancel/join its original copier and retire destination authority first. */
export async function releasePrivateAttemptExport(input: {
  readonly projectRoot: string
  readonly pinId: string
}): Promise<void> {
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    await immediate(owner, () =>
      attemptWrite(
        owner.database,
        'UPDATE attempt_export_pins SET released = 1 WHERE pin_id = ?1',
        [input.pinId],
      ),
    )
    await owner.finish()
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/**
 * Observe retained root facts without acquiring coordinator or execution authority.
 * The private snapshot is not a public response or evidence of current ownership.
 */
export async function readPrivateRootRun(input: {
  readonly projectRoot: string
  readonly runId: string
}): Promise<PrivateRootRunSnapshot> {
  requireDigest(input.runId, 'root Run')
  const owner = await openStateOwner(input.projectRoot, false, 'read-only')
  let failure: unknown
  try {
    const run = loadRootRunSnapshot(
      owner.database,
      requireRootRunRow(owner.database, input.runId),
      owner.root,
    )
    await owner.finish()
    return run
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

/** Reopen one durable root Run while proving affinity to a live coordinator. */
export async function loadPrivateRootRunForCoordinator(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly runId: string
}): Promise<PrivateRootRunSnapshot> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.runId, 'root Run')
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const run = loadRootRunSnapshot(
      owner.database,
      requireRootRunRow(owner.database, input.runId),
      owner.root,
    )
    await coordinator.verify()
    await owner.finish()
    return run
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

function requirePrivateProjectCoordinator(value: unknown): PrivateProjectCoordinator {
  if (value === null || typeof value !== 'object' || !authenticCoordinators.has(value)) {
    throw new TypeError('project coordinator was not produced by the private lease boundary')
  }
  return value as PrivateProjectCoordinator
}

function requireCoordinatorRoot(
  coordinator: PrivateProjectCoordinator,
  root: PrivateProjectRoot,
): void {
  const identity = authenticCoordinators.get(requirePrivateProjectCoordinator(coordinator))!
  if (identity.device !== root.information.dev || identity.inode !== root.information.ino) {
    invalid(
      'COORDINATOR_PROJECT_MISMATCH',
      'project coordinator belongs to a different project root',
    )
  }
}

/**
 * Durably converge the visible lock, then advance one activation admission
 * generation. The returned canonical record is the idempotent receipt.
 */
export async function applyPrivateActivationReviewPlan(input: {
  readonly allowAuthorityChanges?: boolean
  readonly projectRoot: string | PrivateProjectRoot
  readonly packageStoreRoot: PrivateFileLocation
  readonly planDigest: string
  readonly checkSource?: (
    root: PrivateProjectRoot,
    candidate: PrivateActivationCandidateArtifactV5,
  ) => Promise<void>
}): Promise<PrivateActivationApplyReceipt> {
  requireDigest(input.planDigest, 'review plan')
  const owner = await openStateOwner(input.projectRoot, false)
  let artifacts: ReacquiredArtifacts | undefined
  let failure: unknown
  try {
    const historical = loadAppliedPlanReceipt(owner.database, input.planDigest, owner.root)
    if (historical !== null) {
      if (input.checkSource !== undefined) stale('reviewed plan was already applied')
      await owner.finish()
      return historical
    }

    const initialPlanRow = requirePlanRow(owner.database, input.planDigest)
    const plan = loadPlanRow(initialPlanRow)
    const initialCandidateRow = requireCandidateRow(
      owner.database,
      initialPlanRow.candidate_revision,
    )
    const candidate = loadCandidateRow(initialCandidateRow)
    crossCheckPlanCandidate(plan, initialPlanRow, initialCandidateRow, candidate)
    requirePlanBase(owner.database, plan, owner.root)
    requireCandidateRoot(candidate, owner.root)
    requireDerivedPlanOperation(owner.database, plan, candidate, owner.root)
    if (
      !input.allowAuthorityChanges &&
      requiresAuthorityApproval(
        loadPlanBaseCandidate(owner.database, plan, owner.root)?.lock ?? null,
        candidate.lock,
      )
    )
      throw new ProjectAdministrationError(
        'AUTHORITY_APPROVAL_REQUIRED',
        'new or changed resource grants require explicit authority approval for this plan',
      )
    artifacts = await reacquireCandidateArtifacts(input.packageStoreRoot, candidate)

    const receipt = await immediate(owner, async () => {
      const raced = loadAppliedPlanReceipt(owner.database, input.planDigest, owner.root)
      if (raced !== null) {
        if (input.checkSource !== undefined) stale('reviewed plan was already applied')
        return raced
      }

      const currentPlanRow = requirePlanRow(owner.database, input.planDigest)
      const currentCandidateRow = requireCandidateRow(
        owner.database,
        initialPlanRow.candidate_revision,
      )
      requireSamePlanRow(initialPlanRow, currentPlanRow)
      requireSameCandidateRow(initialCandidateRow, currentCandidateRow)
      crossCheckPlanCandidate(plan, currentPlanRow, currentCandidateRow, candidate)
      requirePlanBase(owner.database, plan, owner.root)

      const candidateHead = readCandidateHead(owner.database, owner.root)
      if (
        plan.operation === 'admission' &&
        (candidateHead.revision !== currentCandidateRow.revision ||
          currentCandidateRow.candidate_digest !== plan.candidateDigest)
      )
        stale('reviewed candidate is no longer the candidate head')
      const admissionHead = readAdmissionHead(owner.database, owner.root)
      const currentBase =
        admissionHead.revision === null
          ? null
          : requireAdmissionRow(owner.database, admissionHead.revision).admission_digest
      if (currentBase !== plan.baseGeneration) stale('reviewed base generation is no longer active')
      await input.checkSource?.(owner.root, candidate)

      const proposedLock = encodePrivateProjectLocalLock(candidate.lock)
      if (plan.operation === 'lock-repair') {
        if (plan.baseGeneration === null || admissionHead.revision === null) {
          corrupt('lock-repair plan has no active admission base')
        }
        const activeRow = requireAdmissionRow(owner.database, admissionHead.revision)
        const active = loadAndCrossCheckAdmission(owner.database, activeRow, owner.root)
        if (active.admissionDigest !== plan.baseGeneration) {
          stale('reviewed lock-repair base is no longer active')
        }
        const activeCandidateRow = requireCandidateRow(
          owner.database,
          BigInt(active.admission.candidateRevision),
        )
        const activeCandidate = loadCandidateRow(activeCandidateRow)
        requireCandidateRoot(activeCandidate, owner.root)
        if (
          !sameCandidateMeaning(activeCandidate, candidate) ||
          activeCandidate.candidate.lockDigest !== plan.proposed.lockDigest ||
          !sameBytes(
            encodePrivateProjectLocalLock(activeCandidate.lock),
            encodePrivateProjectLocalLock(plan.proposed.lock),
          )
        )
          corrupt('reviewed lock repair differs from its protected active activation meaning')

        await convergeVisibleLock(owner, plan, proposedLock)

        const finalAdmissionHead = readAdmissionHead(owner.database, owner.root)
        if (finalAdmissionHead.revision !== admissionHead.revision) {
          stale('admission head changed during lock repair')
        }
        const finalPlanRow = requirePlanRow(owner.database, input.planDigest)
        const finalCandidateRow = requireCandidateRow(owner.database, currentCandidateRow.revision)
        requireSamePlanRow(currentPlanRow, finalPlanRow)
        requireSameCandidateRow(currentCandidateRow, finalCandidateRow)

        return Object.freeze({
          operation: 'lock-repair' as const,
          planDigest: input.planDigest,
          admissionDigest: active.admissionDigest,
        })
      }

      const admission = createPrivateActivationAdmission({
        baseGeneration: plan.baseGeneration,
        planDigest: input.planDigest,
        candidateRevision: safeRevision(currentCandidateRow.revision),
        candidateDigest: currentCandidateRow.candidate_digest,
        lockDigest: candidate.candidate.lockDigest,
      })
      const admissionBytes = encodePrivateActivationAdmission(admission)
      requireStoredSize(admissionBytes, 'activation admission')
      const admissionDigest = privateActivationAdmissionDigest(admission)
      const next = admissionHead.revision === null ? 1n : admissionHead.revision + 1n
      if (next > MAX_SAFE_REVISION) {
        unavailable(
          'ADMISSION_REVISION_EXHAUSTED',
          'private admission generation revision is exhausted',
        )
      }

      await convergeVisibleLock(owner, plan, proposedLock)

      const finalCandidateHead = readCandidateHead(owner.database, owner.root)
      if (finalCandidateHead.revision !== currentCandidateRow.revision) {
        stale('candidate head changed during lock publication')
      }
      const finalAdmissionHead = readAdmissionHead(owner.database, owner.root)
      if (finalAdmissionHead.revision !== admissionHead.revision) {
        stale('admission head changed during lock publication')
      }
      const finalPlanRow = requirePlanRow(owner.database, input.planDigest)
      const finalCandidateRow = requireCandidateRow(owner.database, currentCandidateRow.revision)
      requireSamePlanRow(currentPlanRow, finalPlanRow)
      requireSameCandidateRow(currentCandidateRow, finalCandidateRow)

      runFinalized(
        owner.database,
        'INSERT INTO admissions(revision, admission_digest, base_generation, plan_digest, admission_bytes) VALUES (?1, ?2, ?3, ?4, ?5)',
        [next, admissionDigest, plan.baseGeneration, input.planDigest, admissionBytes],
      )
      const changed = runFinalized(
        owner.database,
        'UPDATE admission_head SET revision = ?1 WHERE singleton = 1 AND revision IS ?2',
        [next, admissionHead.revision],
      ).changes
      if (changed !== 1) corrupt('admission head compare-and-set did not update exactly one row')
      const applied = requireAdmissionRow(owner.database, next)
      const stored = loadAndCrossCheckAdmission(owner.database, applied, owner.root)
      readAdmissionHead(owner.database, owner.root)
      return Object.freeze({ operation: 'admission' as const, ...stored })
    })
    await owner.finish()
    return receipt
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, artifacts, failure)
  }
}

function rootPreflightTerminal(
  candidate: PrivateActivationCandidateArtifactV5,
  request: PrivateRootRunRequest,
  artifacts: ReacquiredArtifacts,
): PrivateRootRunTerminal | undefined {
  const target = findPrivateActivationCandidateTargetV5(candidate, request.target)
  if (target === undefined) {
    return failedPrivateRootTerminal(
      'UNAVAILABLE',
      'the reviewed revision does not contain the requested target; choose a reviewed target or run jig review after editing project membership',
      {
        code: 'RUN_TARGET_NOT_FOUND',
        availableTargets: candidate.candidate.targets
          .slice(0, 16)
          .map(({ request }) =>
            request.target.kind === 'flow'
              ? flowSelector(request.target.path)
              : `binding:${request.target.id}`,
          ),
        remainingTargets: Math.max(0, candidate.candidate.targets.length - 16),
      },
    )
  }
  if (target.disposition.state === 'unavailable') {
    return failedPrivateRootTerminal(
      'UNAVAILABLE',
      `the admitted target is unavailable: ${target.disposition.code}`,
      {
        code: 'RUN_TARGET_UNAVAILABLE',
        availability: target.disposition as unknown as JsonValue,
        evidenceDigests: target.disposition.evidenceDigests,
      },
    )
  }
  try {
    artifacts
      .inspection(target.request.package.digest)
      .schemas.input?.validate(request.input, 'INVALID_INPUT')
  } catch (error) {
    if (!(error instanceof SchemaDiagnostic)) throw error
    return failedPrivateRootTerminal('INVALID_INPUT', error.message, {
      code: error.code,
      instancePointer: error.instancePointer,
      schemaPointer: error.schemaPointer,
      path: error.path,
      ...(error.keyword === undefined ? {} : { keyword: error.keyword }),
      ...(error.typeMismatch === undefined
        ? {}
        : {
            typeMismatch: {
              expected: [...error.typeMismatch.expected],
              received: error.typeMismatch.received,
            },
          }),
    })
  }
  return undefined
}

function findRootRunByOrigin(database: SqliteDatabase, originDigest: string): RootRunRow | null {
  const query = statement<RootRunRow>(
    database,
    [
      'SELECT run_id, origin_digest, origin_bytes, admission_digest, candidate_revision, coordinator_epoch, request_bytes',
      'FROM root_runs WHERE origin_digest = ?1',
    ].join(' '),
  ).safeIntegers(true)
  try {
    const row = query.get(originDigest)
    return row === null ? null : copiedRootRunRow(row)
  } finally {
    query.finalize()
  }
}

function requireRootRunRow(database: SqliteDatabase, runId: string): RootRunRow {
  const query = statement<RootRunRow>(
    database,
    [
      'SELECT run_id, origin_digest, origin_bytes, admission_digest, candidate_revision, coordinator_epoch, request_bytes',
      'FROM root_runs WHERE run_id = ?1',
    ].join(' '),
  ).safeIntegers(true)
  let row: RootRunRow | null
  try {
    const selected = query.get(runId)
    row = selected === null ? null : copiedRootRunRow(selected)
  } finally {
    query.finalize()
  }
  if (row === null) unavailable('RUN_MISSING', 'root Run does not exist')
  return row
}

function findRootSpawn(database: SqliteDatabase, runId: string): RootSpawnRow | null {
  const query = statement<RootSpawnRow>(
    database,
    'SELECT run_id, intent_digest, intent_bytes FROM root_spawn_intents WHERE run_id = ?1',
  )
  try {
    const row = query.get(runId)
    return row === null
      ? null
      : Object.freeze({
          run_id: row.run_id,
          intent_digest: row.intent_digest,
          intent_bytes: copiedBlob(row.intent_bytes, 'stored root spawn intent'),
        })
  } finally {
    query.finalize()
  }
}

function findRootExecutionLifecycle(
  database: SqliteDatabase,
  runId: string,
): RootExecutionLifecycleRow | null {
  const query = statement<RootExecutionLifecycleRow>(
    database,
    [
      'SELECT run_id, allocation_digest, allocation_bytes, plan_digest, plan_bytes,',
      'backing_digest, backing_bytes, sandbox_digest, sandbox_bytes, prepared_digest, prepared_bytes,',
      'provisional_digest, provisional_bytes, fence_digest, fence_bytes, release_digest, release_bytes, admitted_digest, admitted_bytes',
      'FROM root_execution_lifecycles WHERE run_id = ?1',
    ].join(' '),
  )
  try {
    const row = query.get(runId)
    return row === null ? null : copiedRootExecutionLifecycleRow(row)
  } finally {
    query.finalize()
  }
}

function requireRootExecutionLifecycle(
  database: SqliteDatabase,
  runId: string,
): RootExecutionLifecycleRow {
  const row = findRootExecutionLifecycle(database, runId)
  if (row === null)
    invalid('RUN_EXECUTION_UNALLOCATED', 'root Run has no durable execution allocation')
  return row
}

function phaseCheckpointDigest(
  row: RootChildOwnerRow,
  previous: string | null,
  entry: Omit<PrivateRootChildPhaseCheckpoint, 'digest'>,
): string {
  return privateDomainDigest('JIG-Private-Root-Child-Phase/1', {
    parentRunId: row.parent_run_id,
    parentOperationId: row.scope_operation_id,
    operationId: row.operation_id,
    allocationDigest: row.allocation_digest,
    previous,
    phase: entry.phase,
    checkpoint: entry.checkpoint,
    value: entry.value,
  })
}

function requireNextPhaseCheckpoint(
  history: readonly PrivateRootChildPhaseCheckpoint[],
  entry: Omit<PrivateRootChildPhaseCheckpoint, 'digest'>,
): void {
  const previous = history.at(-1)
  const phases = ['generate', 'compile', 'test']
  if (
    !phases.includes(entry.phase) ||
    !['plan', 'sandbox', 'fence', 'cleanup'].includes(entry.checkpoint) ||
    history.length >= 12
  ) {
    invalid('RUN_CHILD_OWNER_CONFLICT', 'invalid phase checkpoint')
  }
  if (previous === undefined || previous.phase !== entry.phase) {
    if (
      entry.checkpoint !== 'plan' ||
      (previous === undefined
        ? entry.phase === 'test'
        : previous.checkpoint !== 'cleanup' ||
          phases.indexOf(entry.phase) !== phases.indexOf(previous.phase) + 1)
    ) {
      invalid('RUN_CHILD_OWNER_CONFLICT', 'phase must follow complete predecessor cleanup')
    }
  } else if (
    !(
      (previous.checkpoint === 'plan' && ['sandbox', 'fence'].includes(entry.checkpoint)) ||
      (previous.checkpoint === 'sandbox' && entry.checkpoint === 'fence') ||
      (previous.checkpoint === 'fence' && entry.checkpoint === 'cleanup')
    )
  ) {
    invalid('RUN_CHILD_OWNER_CONFLICT', 'phase checkpoint is out of order')
  }
}

function loadRootChildPhases(row: RootChildOwnerRow): readonly PrivateRootChildPhaseCheckpoint[] {
  if (row.phase_history_digest === null && row.phase_history_bytes === null)
    return Object.freeze([])
  if (row.phase_history_digest === null || row.phase_history_bytes === null)
    corrupt('stored child phase pair is incomplete')
  let decoded: JsonValue
  try {
    decoded = decodeJson1(row.phase_history_bytes)
  } catch {
    corrupt('stored child phase history is invalid JSON')
  }
  if (
    !Array.isArray(decoded) ||
    decoded.length === 0 ||
    decoded.length > 12 ||
    !sameBytes(canonicalJson(decoded), row.phase_history_bytes)
  )
    corrupt('stored child phase history is invalid')
  const history: PrivateRootChildPhaseCheckpoint[] = []
  for (const value of decoded) {
    if (
      value === null ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== 'checkpoint,digest,phase,value'
    )
      corrupt('stored child phase checkpoint is invalid')
    const entry = value as unknown as PrivateRootChildPhaseCheckpoint
    try {
      requireNextPhaseCheckpoint(history, entry)
    } catch {
      corrupt('stored child phase history order is invalid')
    }
    const digest = phaseCheckpointDigest(row, history.at(-1)?.digest ?? null, entry)
    if (entry.digest !== digest) corrupt('stored child phase digest differs')
    history.push(Object.freeze({ ...entry }))
  }
  if (history.at(-1)!.digest !== row.phase_history_digest)
    corrupt('stored child phase history digest differs')
  if (row.fence_digest !== null && history.at(-1)!.checkpoint !== 'cleanup')
    corrupt('stored aggregate fence precedes child phase cleanup')
  return Object.freeze(history)
}

/** Inert custody evidence only; native owners authenticate their own receipts. */
export async function recordPrivateRootChildPhase(input: {
  readonly coordinator: PrivateProjectCoordinator
  readonly projectRoot: string
  readonly parentRunId: string
  readonly parentOperationId?: string
  readonly operationId: string
  readonly allocationDigest: string
  readonly phase: PrivateRootChildPhaseCheckpoint['phase']
  readonly checkpoint: PrivateRootChildPhaseCheckpoint['checkpoint']
  readonly value: JsonValue
}): Promise<PrivateRootChildOwnerLifecycle> {
  const coordinator = requirePrivateProjectCoordinator(input.coordinator)
  await coordinator.verify()
  requireDigest(input.parentRunId, 'parent root Run')
  requireWireId(input.operationId, 'child operation')
  if (input.parentOperationId !== undefined)
    requireWireId(input.parentOperationId, 'parent child operation')
  requireDigest(input.allocationDigest, 'child allocation')
  // Snapshot before awaiting storage; caller mutation cannot alter the commit.
  const valueBytes = canonicalJson(input.value)
  requireStoredSize(valueBytes, 'child phase checkpoint')
  const entry = { phase: input.phase, checkpoint: input.checkpoint, value: decodeJson1(valueBytes) }
  const owner = await openStateOwner(input.projectRoot, false)
  let failure: unknown
  try {
    requireCoordinatorRoot(coordinator, owner.root)
    const result = await immediate(owner, async () => {
      await coordinator.verify()
      const row = requireRootChildOwner(
        owner.database,
        input.parentRunId,
        input.operationId,
        input.parentOperationId,
      )
      if (row.allocation_digest !== input.allocationDigest)
        invalid('RUN_CHILD_OWNER_CONFLICT', 'phase names different allocation')
      const snapshot = loadRootChildOwner(row)
      const allocation = snapshot.allocation.value
      if (
        allocation === null ||
        typeof allocation !== 'object' ||
        Array.isArray(allocation) ||
        (allocation as Record<string, JsonValue>).kind !== 'private-contained-effect-owner/1' ||
        (allocation as Record<string, JsonValue>).effect !== 'project-evaluation'
      ) {
        invalid('RUN_CHILD_OWNER_CONFLICT', 'phase custody requires an evaluation owner')
      }
      const existing = snapshot.phaseHistory.find(
        (item) => item.phase === entry.phase && item.checkpoint === entry.checkpoint,
      )
      if (existing !== undefined) {
        if (!sameBytes(canonicalJson(existing.value), valueBytes))
          invalid('RUN_CHILD_OWNER_CONFLICT', 'phase checkpoint differs')
        return snapshot
      }
      if (row.fence_digest !== null || row.cleanup_digest !== null)
        invalid('RUN_CHILD_OWNER_CONFLICT', 'child owner is already fenced')
      const run = loadRootRunSnapshot(
        owner.database,
        requireRootRunRow(owner.database, input.parentRunId),
        owner.root,
      )
      if (run.state === 'terminal')
        invalid('RUN_ALREADY_TERMINAL', 'parent root Run is already terminal')
      if (entry.checkpoint === 'plan' || entry.checkpoint === 'sandbox') {
        if (run.coordinatorEpoch !== coordinator.epoch)
          invalid('RUN_OWNER_CHANGED', 'phase requires active parent coordinator')
        requireActiveChildScope(owner.database, input.parentRunId, input.parentOperationId)
      }
      requireNextPhaseCheckpoint(snapshot.phaseHistory, entry)
      const digest = phaseCheckpointDigest(row, row.phase_history_digest, entry)
      const bytes = canonicalJson([
        ...snapshot.phaseHistory.map((item) => ({ ...item })),
        { ...entry, digest },
      ])
      requireStoredSize(bytes, 'child phase history')
      consumePrivateAttemptControlReservation(
        owner.database,
        input.parentRunId,
        Math.max(0, bytes.byteLength - (row.phase_history_bytes?.byteLength ?? 0)) + 512,
        entry.checkpoint === 'fence' || entry.checkpoint === 'cleanup',
      )
      const changed = runFinalized(
        owner.database,
        'UPDATE root_child_owners SET phase_history_digest = ?1, phase_history_bytes = ?2 WHERE parent_run_id = ?3 AND operation_id = ?4 AND scope_operation_id = ?5 AND phase_history_digest IS ?6',
        [
          digest,
          bytes,
          input.parentRunId,
          input.operationId,
          input.parentOperationId ?? '',
          row.phase_history_digest,
        ],
      ).changes
      if (changed !== 1) corrupt('child phase compare-and-set failed')
      return loadRootChildOwner(
        requireRootChildOwner(
          owner.database,
          input.parentRunId,
          input.operationId,
          input.parentOperationId,
        ),
      )
    })
    await owner.finish()
    return result
  } catch (error) {
    failure = error
    throw error
  } finally {
    await disposeOperation(owner, undefined, failure)
  }
}

function requireSettledRootChildPhases(row: RootChildOwnerRow): void {
  const history = loadRootChildPhases(row)
  if (history.length !== 0 && history.at(-1)!.checkpoint !== 'cleanup')
    invalid('RUN_EXECUTION_INCOMPLETE', 'child phase cleanup is incomplete')
}

function findRootChildOwner(
  database: SqliteDatabase,
  parentRunId: string,
  operationId: string,
  parentOperationId?: string,
): RootChildOwnerRow | null {
  const query = statement<RootChildOwnerRow>(
    database,
    [
      'SELECT *',
      'FROM root_child_owners WHERE parent_run_id = ?1 AND operation_id = ?2 AND scope_operation_id = ?3',
    ].join(' '),
  )
  try {
    const row = query.get(parentRunId, operationId, parentOperationId ?? '')
    return row === null ? null : copiedRootChildOwnerRow(row)
  } finally {
    query.finalize()
  }
}

function requireRootChildOwner(
  database: SqliteDatabase,
  parentRunId: string,
  operationId: string,
  parentOperationId?: string,
): RootChildOwnerRow {
  const row = findRootChildOwner(database, parentRunId, operationId, parentOperationId)
  if (row === null)
    invalid('RUN_CHILD_OWNER_MISSING', 'child operation has no durable cleanup owner')
  return row
}

function copiedRootChildOwnerRow(row: RootChildOwnerRow): RootChildOwnerRow {
  return Object.freeze({
    parent_run_id: row.parent_run_id,
    scope_operation_id: row.scope_operation_id,
    operation_id: row.operation_id,
    allocation_digest: row.allocation_digest,
    allocation_bytes: copiedBlob(row.allocation_bytes, 'stored child owner allocation'),
    sandbox_digest: row.sandbox_digest,
    sandbox_bytes: copiedOptionalBlob(row.sandbox_bytes, 'stored child sandbox owner'),
    fence_digest: row.fence_digest,
    fence_bytes: copiedOptionalBlob(row.fence_bytes, 'stored child fence'),
    cleanup_digest: row.cleanup_digest,
    cleanup_bytes: copiedOptionalBlob(row.cleanup_bytes, 'stored child cleanup'),
    phase_history_digest: row.phase_history_digest,
    phase_history_bytes: copiedOptionalBlob(row.phase_history_bytes, 'stored child phases'),
  })
}

function loadRootChildOwner(row: RootChildOwnerRow): PrivateRootChildOwnerLifecycle {
  requireDigest(row.parent_run_id, 'stored child parent Run')
  if (row.scope_operation_id !== '')
    requireWireId(row.scope_operation_id, 'stored child parent operation')
  requireWireId(row.operation_id, 'stored child operation')
  requireProtectedDigest(row.allocation_digest, 'stored child allocation')
  const allocation = decodeCanonicalChildFact(
    row.allocation_bytes,
    row.allocation_digest,
    'JIG-Private-Root-Child-Owner-Allocation/1',
    'stored child owner allocation',
  )
  if ((row.sandbox_digest === null) !== (row.sandbox_bytes === null)) {
    corrupt('stored child sandbox owner pair is incomplete')
  }
  if (
    (row.fence_digest === null) !== (row.fence_bytes === null) ||
    (row.fence_digest !== null && row.sandbox_digest === null)
  ) {
    corrupt('stored child fence pair is incomplete')
  }
  if (
    (row.cleanup_digest === null) !== (row.cleanup_bytes === null) ||
    (row.cleanup_digest !== null && row.fence_digest === null)
  ) {
    corrupt('stored child cleanup pair is incomplete')
  }
  let sandbox: PrivateRootChildOwnerFact | undefined
  if (row.sandbox_digest !== null && row.sandbox_bytes !== null) {
    requireProtectedDigest(row.sandbox_digest, 'stored child sandbox')
    sandbox = Object.freeze({
      digest: row.sandbox_digest,
      value: decodeCanonicalChildFact(
        row.sandbox_bytes,
        row.sandbox_digest,
        'JIG-Private-Root-Child-Sandbox/1',
        'stored child sandbox owner',
      ),
    })
  }
  let fence: PrivateRootChildOwnerFact | undefined
  if (row.fence_digest !== null && row.fence_bytes !== null) {
    requireProtectedDigest(row.fence_digest, 'stored child fence')
    fence = Object.freeze({
      digest: row.fence_digest,
      value: decodeCanonicalChildFact(
        row.fence_bytes,
        row.fence_digest,
        'JIG-Private-Root-Child-Fence/1',
        'stored child fence',
      ),
    })
  }
  let cleanup: PrivateRootChildOwnerFact | undefined
  if (row.cleanup_digest !== null && row.cleanup_bytes !== null) {
    requireProtectedDigest(row.cleanup_digest, 'stored child cleanup')
    cleanup = Object.freeze({
      digest: row.cleanup_digest,
      value: decodeCanonicalChildFact(
        row.cleanup_bytes,
        row.cleanup_digest,
        'JIG-Private-Root-Child-Cleanup/1',
        'stored child cleanup',
      ),
    })
  }
  return Object.freeze({
    parentRunId: row.parent_run_id,
    ...(row.scope_operation_id === '' ? {} : { parentOperationId: row.scope_operation_id }),
    operationId: row.operation_id,
    allocation: Object.freeze({ digest: row.allocation_digest, value: allocation }),
    phaseHistory: loadRootChildPhases(row),
    phaseHistoryDigest: row.phase_history_digest,
    ...(sandbox === undefined ? {} : { sandbox }),
    ...(fence === undefined ? {} : { fence }),
    ...(cleanup === undefined ? {} : { cleanup }),
  })
}

function decodeCanonicalChildFact(
  bytesValue: Uint8Array,
  digestValue: string,
  domain: string,
  label: string,
): JsonValue {
  const bytes = copiedBlob(bytesValue, label)
  let value: JsonValue
  try {
    value = decodeJson1(bytes)
  } catch {
    corrupt(`${label} is invalid`)
  }
  if (
    !sameBytes(bytes, canonicalJson(value)) ||
    privateDomainDigest(domain, value) !== digestValue
  ) {
    corrupt(`${label} differs from its durable identity`)
  }
  return value
}

function copiedRootExecutionLifecycleRow(
  row: RootExecutionLifecycleRow,
): RootExecutionLifecycleRow {
  return Object.freeze({
    run_id: row.run_id,
    allocation_digest: row.allocation_digest,
    allocation_bytes: copiedBlob(row.allocation_bytes, 'stored root execution allocation'),
    plan_digest: row.plan_digest,
    plan_bytes: copiedOptionalBlob(row.plan_bytes, 'stored root execution plan'),
    backing_digest: row.backing_digest,
    backing_bytes: copiedOptionalBlob(row.backing_bytes, 'stored root execution backing'),
    sandbox_digest: row.sandbox_digest,
    sandbox_bytes: copiedOptionalBlob(row.sandbox_bytes, 'stored root execution sandbox'),
    prepared_digest: row.prepared_digest,
    prepared_bytes: copiedOptionalBlob(row.prepared_bytes, 'stored root execution preparation'),
    provisional_digest: row.provisional_digest,
    provisional_bytes: copiedOptionalBlob(
      row.provisional_bytes,
      'stored root execution provisional terminal',
    ),
    fence_digest: row.fence_digest,
    fence_bytes: copiedOptionalBlob(row.fence_bytes, 'stored root execution fence'),
    release_digest: row.release_digest,
    release_bytes: copiedOptionalBlob(row.release_bytes, 'stored root execution release'),
    admitted_digest: row.admitted_digest,
    admitted_bytes: copiedOptionalBlob(
      row.admitted_bytes,
      'stored root execution admitted terminal',
    ),
  })
}

function loadRootExecutionLifecycle(
  database: SqliteDatabase,
  row: RootExecutionLifecycleRow,
  run: RootRunRow,
): PrivateRootExecutionLifecycle {
  if (row.run_id !== run.run_id) corrupt('stored root execution lifecycle names a different Run')
  requireDigest(row.allocation_digest, 'stored root execution allocation')
  const allocationBytes = copiedBlob(row.allocation_bytes, 'stored root execution allocation')
  let allocation: ReturnType<typeof normalizeRootExecutionAllocation>
  try {
    allocation = normalizeRootExecutionAllocation(decodeJson1(allocationBytes))
  } catch {
    corrupt('stored root execution allocation is invalid')
  }
  if (
    !sameBytes(allocationBytes, canonicalJson(allocation)) ||
    rootExecutionAllocationDigest(allocation) !== row.allocation_digest ||
    allocation.runId !== run.run_id ||
    allocation.coordinatorEpoch !== safeRevision(run.coordinator_epoch)
  ) {
    corrupt('stored root execution allocation differs from its durable identity')
  }
  const spawn = findRootSpawn(database, run.run_id)
  if (spawn === null) corrupt('stored root execution lifecycle has no spawn intent')
  if (allocation.spawnIntentDigest !== privateRootSpawnIntentDigest(loadRootSpawnRow(spawn, run))) {
    corrupt('stored root execution allocation names a different spawn intent')
  }
  const result: PrivateRootExecutionLifecycle = {
    runId: run.run_id,
    allocation: Object.freeze({ digest: row.allocation_digest, value: allocation.value }),
    ...loadOptionalExecutionFact(row, 'plan', row.allocation_digest),
    ...loadOptionalExecutionFact(row, 'backing', row.allocation_digest),
    ...loadOptionalExecutionFact(row, 'sandbox', row.allocation_digest),
    ...loadOptionalExecutionFact(row, 'prepared', row.allocation_digest),
    ...loadOptionalExecutionFact(row, 'provisional', row.allocation_digest),
    ...loadOptionalExecutionFact(row, 'fence', row.allocation_digest),
    ...loadOptionalExecutionFact(row, 'release', row.allocation_digest),
    ...loadOptionalExecutionFact(row, 'admitted', row.allocation_digest),
  }
  validateLoadedLifecycle(result)
  return Object.freeze(result)
}

function loadOptionalExecutionFact(
  row: RootExecutionLifecycleRow,
  checkpoint: PrivateRootExecutionCheckpointName,
  allocationDigest: string,
): Partial<Record<PrivateRootExecutionCheckpointName, PrivateRootExecutionFact>> {
  const digest = checkpointDigest(row, checkpoint)
  const bytes = checkpointBytes(row, checkpoint)
  if ((digest === null) !== (bytes === null))
    corrupt(`stored root execution ${checkpoint} pair is incomplete`)
  if (digest === null || bytes === null) return {}
  requireDigest(digest, `stored root execution ${checkpoint}`)
  let envelope: ReturnType<typeof normalizeRootExecutionCheckpoint>
  try {
    envelope = normalizeRootExecutionCheckpoint(decodeJson1(bytes), checkpoint)
  } catch {
    corrupt(`stored root execution ${checkpoint} checkpoint is invalid`)
  }
  if (
    !sameBytes(bytes, canonicalJson(envelope)) ||
    rootExecutionCheckpointDigest(checkpoint, envelope) !== digest ||
    envelope.runId !== row.run_id ||
    envelope.allocationDigest !== allocationDigest
  ) {
    corrupt(`stored root execution ${checkpoint} differs from its durable identity`)
  }
  if (checkpoint === 'provisional' || checkpoint === 'admitted') {
    let terminal: PrivateRootRunTerminal
    try {
      terminal = normalizePrivateRootTerminal(envelope.value)
    } catch {
      corrupt(`stored root execution ${checkpoint} terminal is invalid`)
    }
    envelope = Object.freeze({ ...envelope, value: terminal as unknown as JsonValue })
  }
  return { [checkpoint]: Object.freeze({ digest, value: envelope.value }) }
}

function findRootTerminal(database: SqliteDatabase, runId: string): RootTerminalRow | null {
  const query = statement<RootTerminalRow>(
    database,
    'SELECT run_id, terminal_digest, terminal_bytes FROM root_terminals WHERE run_id = ?1',
  )
  try {
    const row = query.get(runId)
    return row === null
      ? null
      : Object.freeze({
          run_id: row.run_id,
          terminal_digest: row.terminal_digest,
          terminal_bytes: copiedBlob(row.terminal_bytes, 'stored root terminal'),
        })
  } finally {
    query.finalize()
  }
}

function copiedRootRunRow(row: RootRunRow): RootRunRow {
  return Object.freeze({
    run_id: row.run_id,
    origin_digest: row.origin_digest,
    origin_bytes: copiedBlob(row.origin_bytes, 'stored root Run origin'),
    admission_digest: row.admission_digest,
    candidate_revision: row.candidate_revision,
    coordinator_epoch: row.coordinator_epoch,
    request_bytes: copiedBlob(row.request_bytes, 'stored root Run request'),
  })
}

function loadRootRunSnapshot(
  database: SqliteDatabase,
  row: RootRunRow,
  root: PrivateProjectRoot,
): PrivateRootRunSnapshot {
  requireDigest(row.run_id, 'stored root Run')
  requireDigest(row.origin_digest, 'stored root Run origin')
  requireDigest(row.admission_digest, 'stored root admission')
  const coordinatorEpoch = safeRevision(row.coordinator_epoch)
  if (row.coordinator_epoch > readCoordinatorEpoch(database)) {
    corrupt('stored root Run names a future coordinator epoch')
  }
  const originBytes = copiedBlob(row.origin_bytes, 'stored root Run origin')
  let origin: PrivateRootRunOrigin
  try {
    origin = decodePrivateRootRunOrigin(originBytes)
  } catch {
    corrupt('stored root Run origin is invalid')
  }
  if (
    !sameBytes(originBytes, encodePrivateRootRunOrigin(origin)) ||
    privateRootRunOriginDigest(origin) !== row.origin_digest
  ) {
    corrupt('stored root Run origin differs from its durable identity')
  }
  let request: PrivateRootRunRequest
  try {
    request = decodePrivateRootRunRequest(copiedBlob(row.request_bytes, 'stored root Run request'))
  } catch {
    corrupt('stored root Run request is invalid')
  }
  const expectedRunId = privateRootRunIdentityDigest({
    project: {
      device: root.information.dev.toString(),
      inode: root.information.ino.toString(),
    },
    origin,
    requestDigest: privateRootRequestDigest(request),
    coordinatorEpoch,
  })
  if (row.run_id !== expectedRunId) corrupt('stored root Run ID differs from its origin identity')
  const admissionRow = requireAdmissionByDigest(database, row.admission_digest)
  const admission = loadAndCrossCheckAdmission(database, admissionRow, root)
  const candidateRevision = safeRevision(row.candidate_revision)
  if (admission.admission.candidateRevision !== candidateRevision) {
    corrupt('stored root Run candidate differs from its pinned admission')
  }
  const spawn = findRootSpawn(database, row.run_id)
  const terminalRow = findRootTerminal(database, row.run_id)
  if (spawn === null && terminalRow === null)
    corrupt('stored root Run has neither a spawn intent nor a terminal')
  if (spawn !== null && findRootExecutionLifecycle(database, row.run_id) === null) {
    corrupt('stored root spawn intent has no atomic execution lifecycle')
  }
  if (spawn !== null && loadRootSpawnRow(spawn, row).deadlineUnixMs !== request.deadlineUnixMs) {
    corrupt('stored root spawn intent deadline differs from its root request')
  }
  if (spawn !== null && terminalRow !== null) {
    const lifecycleRow = requireRootExecutionLifecycle(database, row.run_id)
    const lifecycle = loadRootExecutionLifecycle(database, lifecycleRow, row)
    requireExecutionClosable(lifecycle)
    const terminal = loadRootTerminalRow(terminalRow, row.run_id)
    const admitted = normalizePrivateRootTerminal(lifecycle.admitted!.value)
    if (!sameBytes(privateRootTerminalBytes(terminal), privateRootTerminalBytes(admitted))) {
      corrupt('root terminal differs from its admitted lifecycle terminal')
    }
  }
  const terminal = terminalRow === null ? undefined : loadRootTerminalRow(terminalRow, row.run_id)
  return Object.freeze({
    runId: row.run_id,
    origin,
    admissionDigest: row.admission_digest,
    candidateRevision,
    coordinatorEpoch,
    target: request.target,
    input: request.input,
    files: request.files,
    deadlineUnixMs: request.deadlineUnixMs,
    state: terminal === undefined ? ('spawn-intent' as const) : ('terminal' as const),
    ...(terminal === undefined ? {} : { terminal }),
  })
}

function requireSameExternalSubmission(
  run: PrivateRootRunSnapshot,
  submissionDigest: string,
): void {
  if (run.origin.kind !== 'private-root-external-submission-origin/1') {
    invalid('SUBMISSION_CONFLICT', 'root submission ID collides with a non-submission Run origin')
  }
  const durableRequest = createPrivateRootRunRequest({
    target: run.target,
    input: run.input,
    files: run.files,
    deadlineUnixMs: run.deadlineUnixMs,
  })
  if (privateRootSubmissionDigest(durableRequest) !== submissionDigest) {
    invalid('SUBMISSION_CONFLICT', 'root submission ID already names different immutable content')
  }
}

function reconcileRootRunsBeforeEpoch(
  database: SqliteDatabase,
  root: PrivateProjectRoot,
  epoch: bigint,
): readonly PrivateRootRunSnapshot[] {
  const future = statement<{ readonly count: bigint }>(
    database,
    'SELECT count(*) AS count FROM root_runs WHERE coordinator_epoch >= ?1',
  ).safeIntegers(true)
  let futureCount: bigint | undefined
  try {
    futureCount = future.get(epoch)?.count
  } finally {
    future.finalize()
  }
  if (futureCount !== 0n)
    corrupt('a root Run names the new or a future coordinator epoch before takeover')
  const query = statement<RootRunRow>(
    database,
    [
      'SELECT root_runs.run_id, root_runs.origin_digest, root_runs.origin_bytes,',
      'root_runs.admission_digest, root_runs.candidate_revision, root_runs.coordinator_epoch, root_runs.request_bytes',
      'FROM root_runs JOIN root_spawn_intents USING (run_id)',
      'LEFT JOIN root_terminals USING (run_id)',
      'WHERE root_terminals.run_id IS NULL AND root_runs.coordinator_epoch < ?1 ORDER BY root_runs.run_id',
    ].join(' '),
  ).safeIntegers(true)
  let rows: readonly RootRunRow[]
  try {
    rows = query.all(epoch).map(copiedRootRunRow)
  } finally {
    query.finalize()
  }
  const result: PrivateRootRunSnapshot[] = []
  for (const row of rows) {
    result.push(loadRootRunSnapshot(database, row, root))
  }
  return Object.freeze(result)
}

function loadRootSpawnRow(row: RootSpawnRow, run: RootRunRow): PrivateRootRunSpawnIntent {
  if (row.run_id !== run.run_id) corrupt('stored root spawn intent names a different Run')
  requireDigest(row.intent_digest, 'stored root spawn intent')
  const bytes = copiedBlob(row.intent_bytes, 'stored root spawn intent')
  let intent: PrivateRootRunSpawnIntent
  try {
    intent = normalizePrivateRootSpawnIntent(decodeJson1(bytes))
  } catch {
    corrupt('stored root spawn intent is invalid')
  }
  if (
    !sameBytes(bytes, canonicalJson(intent as unknown as JsonValue)) ||
    privateRootSpawnIntentDigest(intent) !== row.intent_digest ||
    intent.runId !== run.run_id ||
    intent.admissionDigest !== run.admission_digest ||
    intent.candidateRevision !== safeRevision(run.candidate_revision) ||
    intent.coordinatorEpoch !== safeRevision(run.coordinator_epoch)
  ) {
    corrupt('stored root spawn intent differs from its durable identity')
  }
  return intent
}

function persistRootTerminal(
  database: SqliteDatabase,
  runId: string,
  terminalValue: PrivateRootRunTerminal,
): void {
  const terminal = normalizePrivateRootTerminal(terminalValue)
  const bytes = privateRootTerminalBytes(terminal)
  requireStoredSize(bytes, 'root Run terminal')
  consumePrivateAttemptControlReservation(database, runId, bytes.length + 8192, true)
  consumePrivateAttemptReservation(database, runId)
  const attempt = attemptQuery<{ result_limit: bigint }>(
    database,
    'SELECT result_limit FROM prepared_attempts WHERE run_id = ?1',
    [runId],
  )[0]
  if (attempt && terminal.status === 'succeeded') {
    const result = canonicalJson(terminal.result.output)
    if (result.length > Number(attempt.result_limit))
      attemptRefuse('RESOURCE_EXHAUSTED', 'Result exceeds its reserved quota.')
    attemptWrite(
      database,
      'UPDATE prepared_attempts SET result_bytes = ?1, result_digest = ?2 WHERE run_id = ?3',
      [result, privateAttemptResultDigest(result), runId],
    )
  }
  // This shares the terminal transaction: failed state cleanup cannot publish completion.
  // Recovery takes the same path after fencing, including cancelled and lost roots.
  runFinalized(database, 'DELETE FROM native_sessions WHERE root_run_id = ?1', [runId])
  const digest = privateDomainDigest(
    'JIG-Private-Root-Terminal/1',
    terminal as unknown as JsonValue,
  )
  runFinalized(
    database,
    'INSERT INTO root_terminals(run_id, terminal_digest, terminal_bytes) VALUES (?1, ?2, ?3)',
    [runId, digest, bytes],
  )
}

function normalizeRootExecutionAllocation(value: unknown): Readonly<{
  readonly kind: 'private-root-execution-allocation/1'
  readonly runId: string
  readonly spawnIntentDigest: string
  readonly coordinatorEpoch: number
  readonly value: JsonValue
}> {
  const root = exactJsonObject(
    value,
    ['kind', 'runId', 'spawnIntentDigest', 'coordinatorEpoch', 'value'],
    'root execution allocation',
  )
  if (root.kind !== 'private-root-execution-allocation/1') {
    throw new TypeError('root execution allocation kind is invalid')
  }
  requireDigest(root.runId, 'root execution allocation Run')
  requireDigest(root.spawnIntentDigest, 'root execution allocation spawn intent')
  if (!Number.isSafeInteger(root.coordinatorEpoch) || (root.coordinatorEpoch as number) < 1) {
    throw new TypeError('root execution allocation coordinator epoch is invalid')
  }
  return Object.freeze({
    kind: 'private-root-execution-allocation/1',
    runId: root.runId,
    spawnIntentDigest: root.spawnIntentDigest,
    coordinatorEpoch: root.coordinatorEpoch as number,
    value: decodeJson1(canonicalJson(root.value as JsonValue)),
  })
}

function rootExecutionAllocationDigest(
  value: ReturnType<typeof normalizeRootExecutionAllocation>,
): string {
  return privateDomainDigest(
    'JIG-Private-Root-Execution-Allocation/1',
    value as unknown as JsonValue,
  )
}

function normalizeRootExecutionCheckpoint(
  value: unknown,
  checkpoint: PrivateRootExecutionCheckpointName,
): Readonly<{
  readonly kind: `private-root-execution-${PrivateRootExecutionCheckpointName}/1`
  readonly runId: string
  readonly allocationDigest: string
  readonly value: JsonValue
}> {
  const root = exactJsonObject(
    value,
    ['kind', 'runId', 'allocationDigest', 'value'],
    `root execution ${checkpoint}`,
  )
  const kind = `private-root-execution-${checkpoint}/1` as const
  if (root.kind !== kind) throw new TypeError(`root execution ${checkpoint} kind is invalid`)
  requireDigest(root.runId, `root execution ${checkpoint} Run`)
  requireDigest(root.allocationDigest, `root execution ${checkpoint} allocation`)
  return Object.freeze({
    kind,
    runId: root.runId,
    allocationDigest: root.allocationDigest,
    value: decodeJson1(canonicalJson(root.value as JsonValue)),
  })
}

function rootExecutionCheckpointDigest(
  checkpoint: PrivateRootExecutionCheckpointName,
  value: ReturnType<typeof normalizeRootExecutionCheckpoint>,
): string {
  return privateDomainDigest(
    `JIG-Private-Root-Execution-${checkpoint[0]!.toUpperCase()}${checkpoint.slice(1)}/1`,
    value as unknown as JsonValue,
  )
}

function checkpointColumns(checkpoint: PrivateRootExecutionCheckpointName): {
  readonly digest: string
  readonly bytes: string
} {
  return Object.freeze({ digest: `${checkpoint}_digest`, bytes: `${checkpoint}_bytes` })
}

function checkpointDigest(
  row: RootExecutionLifecycleRow,
  checkpoint: PrivateRootExecutionCheckpointName,
): string | null {
  return row[`${checkpoint}_digest` as keyof RootExecutionLifecycleRow] as string | null
}

function checkpointBytes(
  row: RootExecutionLifecycleRow,
  checkpoint: PrivateRootExecutionCheckpointName,
): Uint8Array | null {
  return row[`${checkpoint}_bytes` as keyof RootExecutionLifecycleRow] as Uint8Array | null
}

function executionFact(
  lifecycle: PrivateRootExecutionLifecycle,
  checkpoint: PrivateRootExecutionCheckpointName,
): PrivateRootExecutionFact | undefined {
  return lifecycle[checkpoint]
}

function requireRootExecutionCheckpointName(value: unknown): PrivateRootExecutionCheckpointName {
  if (
    value !== 'plan' &&
    value !== 'backing' &&
    value !== 'sandbox' &&
    value !== 'prepared' &&
    value !== 'provisional' &&
    value !== 'fence' &&
    value !== 'release' &&
    value !== 'admitted'
  ) {
    throw new TypeError('root execution checkpoint name is invalid')
  }
  return value
}

function requireCheckpointAuthority(
  run: PrivateRootRunSnapshot,
  coordinator: PrivateProjectCoordinator,
  checkpoint: PrivateRootExecutionCheckpointName,
  value: JsonValue,
): void {
  const advancesExecution =
    checkpoint === 'plan' ||
    checkpoint === 'backing' ||
    checkpoint === 'sandbox' ||
    checkpoint === 'prepared'
  const replacement = run.coordinatorEpoch < coordinator.epoch
  if (advancesExecution && replacement) {
    invalid(
      'RUN_COORDINATOR_STALE',
      'a recovery owner cannot advance an older root Run toward package admission',
    )
  }
  if (checkpoint === 'provisional' && replacement) {
    const terminal = normalizePrivateRootTerminal(value)
    if (terminal.status !== 'lost' || terminal.code !== 'COORDINATOR_LOST') {
      invalid(
        'RUN_COORDINATOR_STALE',
        'a recovery owner may create only a COORDINATOR_LOST provisional terminal',
      )
    }
  }
}

function requireCheckpointOrder(
  lifecycle: PrivateRootExecutionLifecycle,
  checkpoint: PrivateRootExecutionCheckpointName,
  value: JsonValue,
): void {
  const effectClosed =
    lifecycle.provisional !== undefined ||
    lifecycle.release !== undefined ||
    lifecycle.admitted !== undefined
  switch (checkpoint) {
    case 'plan':
      if (effectClosed)
        invalid('RUN_EXECUTION_ORDER', 'root execution cannot be planned after settlement began')
      return
    case 'backing':
      if (lifecycle.plan === undefined || effectClosed) {
        invalid('RUN_EXECUTION_ORDER', 'root execution backing requires an unsettled plan')
      }
      return
    case 'sandbox':
      if (lifecycle.backing === undefined || effectClosed) {
        invalid('RUN_EXECUTION_ORDER', 'root execution sandbox requires retained backing')
      }
      return
    case 'prepared':
      if (lifecycle.sandbox === undefined || lifecycle.fence !== undefined || effectClosed) {
        invalid('RUN_EXECUTION_ORDER', 'root execution preparation requires a sealed sandbox owner')
      }
      return
    case 'provisional':
      if (lifecycle.admitted !== undefined) {
        invalid(
          'RUN_EXECUTION_ORDER',
          'root execution observation cannot change after result admission',
        )
      }
      if (
        normalizePrivateRootTerminal(value).status === 'succeeded' &&
        lifecycle.prepared === undefined
      ) {
        invalid('RUN_EXECUTION_ORDER', 'successful root execution requires preparation evidence')
      }
      return
    case 'fence':
      if (
        lifecycle.sandbox === undefined ||
        lifecycle.release !== undefined ||
        lifecycle.admitted !== undefined
      ) {
        invalid('RUN_EXECUTION_ORDER', 'root execution fence requires an unreleased sandbox owner')
      }
      return
    case 'release':
      if (lifecycle.provisional === undefined || lifecycle.admitted !== undefined) {
        invalid(
          'RUN_EXECUTION_ORDER',
          'root execution release requires a provisional terminal before result admission',
        )
      }
      if (lifecycle.sandbox !== undefined && lifecycle.fence === undefined) {
        invalid(
          'RUN_EXECUTION_ORDER',
          'root execution backing cannot be released before its sandbox fence',
        )
      }
      return
    case 'admitted':
      if (lifecycle.provisional === undefined || lifecycle.release === undefined) {
        invalid(
          'RUN_EXECUTION_ORDER',
          'root execution result admission requires provisional and release evidence',
        )
      }
      if (lifecycle.sandbox !== undefined && lifecycle.fence === undefined) {
        invalid(
          'RUN_EXECUTION_ORDER',
          'root execution result admission requires a confirmed sandbox fence',
        )
      }
      requireFinalMatchesProvisional(
        lifecycle.provisional.value,
        normalizePrivateRootTerminal(value),
      )
      return
  }
}

function validateLoadedLifecycle(lifecycle: PrivateRootExecutionLifecycle): void {
  if (lifecycle.backing !== undefined && lifecycle.plan === undefined) {
    corrupt('stored root execution backing has no plan')
  }
  if (lifecycle.sandbox !== undefined && lifecycle.backing === undefined) {
    corrupt('stored root execution sandbox has no backing')
  }
  if (lifecycle.prepared !== undefined && lifecycle.sandbox === undefined) {
    corrupt('stored root execution preparation has no sandbox owner')
  }
  if (lifecycle.fence !== undefined && lifecycle.sandbox === undefined) {
    corrupt('stored root execution fence has no sandbox owner')
  }
  if (
    lifecycle.release !== undefined &&
    lifecycle.sandbox !== undefined &&
    lifecycle.fence === undefined
  ) {
    corrupt('stored root execution released backing before its sandbox fence')
  }
  if (lifecycle.admitted !== undefined) {
    if (lifecycle.provisional === undefined || lifecycle.release === undefined) {
      corrupt('stored root execution admitted a result before provisional and release evidence')
    }
    if (lifecycle.sandbox !== undefined && lifecycle.fence === undefined) {
      corrupt('stored root execution admitted a result before its sandbox fence')
    }
    try {
      requireFinalMatchesProvisional(
        lifecycle.provisional.value,
        normalizePrivateRootTerminal(lifecycle.admitted.value),
      )
    } catch {
      corrupt(
        'stored root execution admitted terminal is inconsistent with its provisional terminal',
      )
    }
  }
  if (
    lifecycle.provisional !== undefined &&
    normalizePrivateRootTerminal(lifecycle.provisional.value).status === 'succeeded' &&
    lifecycle.prepared === undefined
  ) {
    corrupt('stored successful root execution has no preparation evidence')
  }
}

function requireExecutionClosable(lifecycle: PrivateRootExecutionLifecycle): void {
  if (lifecycle.provisional === undefined) {
    invalid('RUN_EXECUTION_INCOMPLETE', 'root execution has no provisional terminal')
  }
  if (lifecycle.release === undefined) {
    invalid('RUN_EXECUTION_INCOMPLETE', 'root execution backing has not been released')
  }
  if (lifecycle.admitted === undefined) {
    invalid('RUN_EXECUTION_INCOMPLETE', 'root execution result has not been admitted')
  }
  if (lifecycle.sandbox !== undefined && lifecycle.fence === undefined) {
    invalid('RUN_EXECUTION_INCOMPLETE', 'root execution sandbox has not been fenced')
  }
}

function requireFinalMatchesProvisional(value: JsonValue, terminal: PrivateRootRunTerminal): void {
  const provisional = normalizePrivateRootTerminal(value)
  if (provisional.status !== 'succeeded') {
    if (!sameBytes(privateRootTerminalBytes(provisional), privateRootTerminalBytes(terminal))) {
      invalid('RUN_TERMINAL_CONFLICT', 'final terminal differs from its provisional failure')
    }
    return
  }
  if (terminal.status === 'succeeded') {
    if (!sameBytes(privateRootTerminalBytes(provisional), privateRootTerminalBytes(terminal))) {
      invalid('RUN_TERMINAL_CONFLICT', 'final success differs from its provisional result')
    }
    return
  }
  if (
    terminal.status !== 'failed' ||
    terminal.code !== 'INVALID_RESULT' ||
    !sameBytes(
      canonicalJson(provisional.diagnostics as unknown as JsonValue),
      canonicalJson(terminal.diagnostics as unknown as JsonValue),
    )
  ) {
    invalid('RUN_TERMINAL_CONFLICT', 'provisional success may change only to INVALID_RESULT')
  }
}

function exactJsonObject(
  value: unknown,
  keys: readonly string[],
  label: string,
): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`)
  }
  const actual = Object.keys(value).sort()
  const expected = [...keys].sort()
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw new TypeError(`${label} must contain exactly: ${expected.join(', ')}`)
  }
  return value as Record<string, unknown>
}

function runFinalized(
  database: SqliteDatabase,
  sql: string,
  bindings: readonly unknown[],
): SqliteRunResult {
  const query = statement<never>(database, sql)
  try {
    return query.run(...bindings)
  } finally {
    query.finalize()
  }
}

function loadRootTerminalRow(row: RootTerminalRow, runId: string): PrivateRootRunTerminal {
  if (row.run_id !== runId) corrupt('stored root terminal names a different Run')
  requireDigest(row.terminal_digest, 'stored root terminal')
  const bytes = copiedBlob(row.terminal_bytes, 'stored root terminal')
  let terminal: PrivateRootRunTerminal
  try {
    terminal = normalizePrivateRootTerminal(decodeJson1(bytes))
  } catch {
    corrupt('stored root terminal is invalid')
  }
  if (
    !sameBytes(bytes, privateRootTerminalBytes(terminal)) ||
    privateDomainDigest('JIG-Private-Root-Terminal/1', terminal as unknown as JsonValue) !==
      row.terminal_digest
  ) {
    corrupt('stored root terminal differs from its durable identity')
  }
  return terminal
}

async function openCoordinatorLock(owner: StateOwner): Promise<CoordinatorLock> {
  const databasePath = descriptorChild(owner.directory, COORDINATOR_DATABASE_NAME)
  const directoryInformation = await owner.directory.stat({ bigint: true })
  const databaseInformation = await ensureDatabaseFile(
    databasePath,
    owner.directory,
    directoryInformation.dev,
    true,
    COORDINATOR_DATABASE_NAME,
  )
  await validateSidecars(owner.directory, databaseInformation.dev, COORDINATOR_DATABASE_NAME)
  const visibleStatePath = join(await sqliteVisibleRoot(owner.root), STATE_DIRECTORY)
  const visibleDatabasePath = join(visibleStatePath, COORDINATOR_DATABASE_NAME)
  await verifyVisibleHierarchy(
    owner.root,
    visibleStatePath,
    directoryInformation,
    visibleDatabasePath,
    databaseInformation,
  )
  const sqlite = loadSqlite()
  const flags =
    sqliteFlag(sqlite, 'SQLITE_OPEN_READWRITE') | sqliteFlag(sqlite, 'SQLITE_OPEN_NOFOLLOW')
  const database = sqlite.Database.open(visibleDatabasePath, flags)
  try {
    configureConnection(database)
    initializeOrVerifyCoordinatorSchema(database)
    let disposed = false
    const lock: CoordinatorLock = Object.freeze({
      database,
      async verify(): Promise<void> {
        if (disposed)
          unavailable('COORDINATOR_CLOSED', 'project coordinator lock has been disposed')
        await owner.verify()
        await verifyPathIdentity(
          databasePath,
          databaseInformation,
          'coordinator database',
          (information) => requireDatabaseFile(information, directoryInformation.dev),
        )
        await verifyVisibleHierarchy(
          owner.root,
          visibleStatePath,
          directoryInformation,
          visibleDatabasePath,
          databaseInformation,
        )
        await validateSidecars(owner.directory, databaseInformation.dev, COORDINATOR_DATABASE_NAME)
      },
      async dispose(): Promise<void> {
        if (disposed) return
        disposed = true
        const failures: unknown[] = []
        if (database.inTransaction) {
          try {
            database.exec('ROLLBACK')
          } catch (error) {
            failures.push(error)
          }
        }
        try {
          database.close(true)
        } catch (error) {
          failures.push(error)
        }
        if (failures.length > 0)
          throw new AggregateError(failures, 'coordinator lock cleanup did not complete')
      },
    })
    await lock.verify()
    return lock
  } catch (error) {
    try {
      database.close(true)
    } catch {
      /* preserve the primary open failure */
    }
    if (isSqliteBusy(error))
      unavailable('COORDINATOR_BUSY', 'another coordinator owns this project')
    throw error
  }
}

function initializeOrVerifyCoordinatorSchema(database: SqliteDatabase): void {
  try {
    database.exec('BEGIN IMMEDIATE')
  } catch (error) {
    if (isSqliteBusy(error))
      unavailable('COORDINATOR_BUSY', 'another coordinator owns this project')
    throw error
  }
  try {
    const version = pragmaInteger(database, 'user_version')
    const application = pragmaInteger(database, 'application_id')
    const existing = schemaRows(database)
    if (version === 0n && application === 0n && existing.length === 0) {
      database.exec(CREATE_COORDINATOR_LOCK)
      database.exec('INSERT INTO coordinator_lock(singleton) VALUES (1)')
      database.exec(`PRAGMA application_id=${COORDINATOR_APPLICATION_ID}`)
      database.exec(`PRAGMA user_version=${COORDINATOR_SCHEMA_VERSION}`)
    } else if (
      version !== COORDINATOR_SCHEMA_VERSION ||
      application !== COORDINATOR_APPLICATION_ID
    ) {
      invalid(
        'COORDINATOR_SCHEMA_VERSION',
        'private coordinator database has an unsupported format identity',
      )
    }
    const rows = schemaRows(database)
    if (
      rows.length !== 1 ||
      rows[0]!.type !== 'table' ||
      rows[0]!.name !== 'coordinator_lock' ||
      rows[0]!.table !== 'coordinator_lock' ||
      rows[0]!.sql !== CREATE_COORDINATOR_LOCK
    ) {
      corrupt('private coordinator database schema differs from version 1')
    }
    const holderQuery = statement<{ readonly singleton: bigint }>(
      database,
      'SELECT singleton FROM coordinator_lock',
    ).safeIntegers(true)
    let holders: readonly { readonly singleton: bigint }[]
    try {
      holders = holderQuery.all()
    } finally {
      holderQuery.finalize()
    }
    if (holders.length !== 1 || holders[0]!.singleton !== 1n)
      corrupt('private coordinator lock row is invalid')
    database.exec('COMMIT')
  } catch (error) {
    rollback(database, error)
  }
}

export type PrivateInspectionState = 'environment-matches' | 'review-required' | 'unchecked'
export type PrivateInspectionEnvironmentCheck = (
  target: PrivateActivationCandidateTarget,
) => Promise<PrivateInspectionState>

function inspectionState(states: readonly PrivateInspectionState[]): PrivateInspectionState {
  return states.includes('review-required')
    ? 'review-required'
    : states.length === 0 || states.includes('unchecked')
      ? 'unchecked'
      : 'environment-matches'
}

/** Read the last approved snapshot, not visible source or a pending review.
 * No coordinator, runtime, recovery, resolution, or write transaction is acquired.
 */

export async function inspectPrivateApprovedProject(
  projectRoot: string,
  selector?: string,
  checkEnvironment?: PrivateInspectionEnvironmentCheck,
  describeTargets = false,
  onAdmission?: (digest: string, writableTargets: readonly string[]) => void,
  onCandidate?: (
    candidate: PrivateActivationCandidateArtifactV5,
    store: PrivateFileLocation,
    root: PrivateProjectRoot,
  ) => void | Promise<void>,
  flowContext?: FlowInspectionOptions & {
    onScope?: (scope: FlowContextOptions) => void
  },
): Promise<JsonValue> {
  const unreviewed = (): JsonValue => {
    if (flowContext?.pathOperand !== undefined || flowContext?.packagePath !== undefined)
      invalid('INSPECTION_PACKAGE_MISSING', 'The project has no approved revision to inspect.')
    if (flowContext?.target !== undefined)
      invalid('INSPECTION_TARGET_MISSING', 'The project has no approved revision to inspect.')
    return { state: 'unreviewed', targets: [] }
  }
  let owner: StateOwner
  try {
    owner = await openStateOwner(projectRoot, false, 'read-only')
  } catch (error) {
    if (hasCode(error, 'ENOENT') || hasCode(error, 'ADMISSION_STATE_MISSING')) return unreviewed()
    throw error
  }
  try {
    const head = readAdmissionHead(owner.database, owner.root)
    if (head.revision === null) {
      owner.database.exec('COMMIT')
      await owner.finish()
      return unreviewed()
    }
    const receipt = loadAndCrossCheckAdmission(
      owner.database,
      requireAdmissionRow(owner.database, head.revision),
      owner.root,
    )
    const candidate = loadCandidateRow(
      requireCandidateRow(owner.database, BigInt(receipt.admission.candidateRevision)),
    )
    requireCandidateRoot(candidate, owner.root)
    owner.database.exec('COMMIT')
    const targets = candidate.candidate.targets.map(({ request, disposition }) => ({
      target:
        request.target.kind === 'flow'
          ? flowSelector(request.target.path)
          : `binding:${request.target.id}`,
      package: request.packagePath,
      availability: disposition.state === 'ready' ? { state: 'ready' } : disposition,
    }))
    const targetIndexes = new Map(targets.map((item, index) => [item.target, index]))
    if (flowContext?.target !== undefined && !targetIndexes.has(flowContext.target))
      invalid('INSPECTION_TARGET_MISSING', 'target is not in the approved revision')
    if (
      flowContext?.packagePath !== undefined &&
      !Object.hasOwn(candidate.lock.packages, flowContext.packagePath)
    )
      invalid('INSPECTION_PACKAGE_MISSING', 'Flow package is absent from the approved revision.')
    const checkpointGraphs = new Map<number, boolean>()
    const hasCheckpoints = (index: number): boolean => {
      const existing = checkpointGraphs.get(index)
      if (existing !== undefined) return existing
      const available = Object.values(candidate.candidate.targets[index]!.request.slots).some(
        (route) => {
          if (route.kind === 'native') return route.native === 'run-checkpoint'
          if (route.kind !== 'flow') return false
          const child = route.target
          const childSelector =
            child.kind === 'flow' ? flowSelector(child.path) : `binding:${child.id}`
          const childIndex = targetIndexes.get(childSelector)
          if (childIndex === undefined) corrupt('approved checkpoint route is unavailable')
          return hasCheckpoints(childIndex)
        },
      )
      checkpointGraphs.set(index, available)
      return available
    }
    const selectedIndex = selector === undefined ? undefined : targetIndexes.get(selector)
    if (selector !== undefined && selectedIndex === undefined)
      invalid('INSPECTION_TARGET_MISSING', 'target is not in the approved revision')
    const checked = new Map<number, Promise<PrivateInspectionState>>()
    const check = (index: number): Promise<PrivateInspectionState> => {
      let pending = checked.get(index)
      if (pending === undefined) {
        pending = (async () => {
          try {
            return (await checkEnvironment?.(candidate.candidate.targets[index]!)) ?? 'unchecked'
          } catch {
            return 'unchecked'
          }
        })()
        checked.set(index, pending)
      }
      return pending
    }
    const checkedGraphs = new Map<number, Promise<PrivateInspectionState>>()
    const checkWithChildren = (index: number): Promise<PrivateInspectionState> => {
      let pending = checkedGraphs.get(index)
      if (pending === undefined) {
        pending = (async () => {
          const states = [await check(index)]
          for (const route of Object.values(candidate.candidate.targets[index]!.request.slots)) {
            if (route.kind !== 'flow') continue
            const child = route.target
            const childSelector =
              child.kind === 'flow' ? flowSelector(child.path) : `binding:${child.id}`
            const childIndex = targetIndexes.get(childSelector)
            states.push(
              childIndex === undefined ? 'unchecked' : await checkWithChildren(childIndex),
            )
          }
          return inspectionState(states)
        })()
        checkedGraphs.set(index, pending)
      }
      return pending
    }
    const listed: JsonValue[] = []
    const states: PrivateInspectionState[] = []
    const descriptions = new Map<string, string>()
    for (const index of selectedIndex === undefined ? targets.keys() : [selectedIndex]) {
      const state = await checkWithChildren(index)
      states.push(state)
      const request = candidate.candidate.targets[index]!.request
      if (describeTargets && !descriptions.has(request.packagePath)) {
        const captured = await captureStoredPackage(
          descriptorChild(owner.directory, PRIVATE_PACKAGE_STORE_DIRECTORY),
          request.package,
        )
        try {
          const inspected = await inspectCapturedPackage(captured)
          requirePackageProjection(
            request.packagePath,
            candidate.lock.packages[request.packagePath]!,
            inspected,
          )
          descriptions.set(request.packagePath, inspected.metadata.description ?? '')
        } finally {
          await captured.dispose()
        }
      }
      let flow: JsonValue | undefined
      if (flowContext !== undefined) {
        flow = {
          digest: request.package.digest,
          settings: request.settings,
          routes: Object.entries(request.slots).map(([slot, route]) =>
            route.kind === 'flow'
              ? {
                  slot,
                  target:
                    route.target.kind === 'binding'
                      ? 'binding:' + route.target.id
                      : flowSelector(route.target.path),
                }
              : { slot, resource: route.native },
          ),
        }
      }
      listed.push({
        ...targets[index]!,
        state,
        ...(flow === undefined ? {} : { flow }),
        ...(describeTargets ? { description: descriptions.get(request.packagePath)! } : {}),
      })
    }
    const state = inspectionState(states)
    onAdmission?.(
      receipt.admissionDigest,
      Object.freeze(
        targets.flatMap((target, index) =>
          Object.values(candidate.candidate.targets[index]!.request.attachments).includes(
            'read-write',
          ) || (candidate.candidate.targets[index]!.request.artifactResults?.length ?? 0) > 0
            ? [target.target]
            : [],
        ),
      ),
    )
    const entrypoint =
      candidate.lock.entrypoint === undefined ? {} : { entrypoint: candidate.lock.entrypoint }
    const agentOrigin =
      candidate.lock.agentOverride === undefined
        ? {}
        : { agentOverride: candidate.lock.agentOverride }
    let result: JsonValue = {
      state,
      revision: candidate.candidate.lockDigest,
      approval: receipt.admissionDigest,
      ...entrypoint,
      ...agentOrigin,
      targets: listed,
    }
    if (selector !== undefined) {
      const index = selectedIndex!
      const { request } = candidate.candidate.targets[index]!
      const captured = await captureStoredPackage(
        descriptorChild(owner.directory, PRIVATE_PACKAGE_STORE_DIRECTORY),
        request.package,
      )
      try {
        const inspected = await inspectCapturedPackage(captured)
        requirePackageProjection(
          request.packagePath,
          candidate.lock.packages[request.packagePath]!,
          inspected,
        )
        result = {
          state,
          revision: candidate.candidate.lockDigest,
          approval: receipt.admissionDigest,
          ...entrypoint,
          ...agentOrigin,
          target: selector,
          availability: targets[index]!.availability as unknown as JsonValue,
          package: request.packagePath,
          digest: request.package.digest,
          ...(inspected.metadata.name === undefined ? {} : { name: inspected.metadata.name }),
          ...(inspected.metadata.description === undefined
            ? {}
            : { description: inspected.metadata.description }),
          contract: (inspected.contract?.descriptor ?? null) as JsonValue,
          ...(inspected.schemas.settings === undefined
            ? {}
            : {
                settingsSchema: decodeJson1(await captured.read('settings.schema.json', 262_144)),
              }),
          settings: request.settings,
          slots: request.slots as unknown as JsonValue,
          checkpoints: hasCheckpoints(index),
          attachments: request.attachments,
          artifactResults: request.artifactResults ?? [],
          boundReadAttachments: Object.keys(request.boundAttachments ?? {}).sort(),
        }
      } finally {
        await captured.dispose()
      }
    }
    await owner.finish()
    // Supplemental presentation borrows only the directory descriptor after
    // the database and state turn have been released.
    if (flowContext?.pathOperand !== undefined) {
      const scope = await resolveFlowInspectionPath(
        flowContext.pathOperand,
        targets,
        (path) => Object.hasOwn(candidate.lock.packages, path),
        async (path, file) => {
          const captured = await captureStoredPackage(
            descriptorChild(owner.directory, PRIVATE_PACKAGE_STORE_DIRECTORY),
            normalizePackageArtifactRef({
              kind: 'flow-package/0',
              digest: candidate.lock.packages[path]!.digest,
            }),
          )
          try {
            return captured.files.some((entry) => entry.path === file)
          } finally {
            await captured.dispose()
          }
        },
        'approved revision',
      )
      flowContext.onScope?.(scope)
    }
    await onCandidate?.(
      candidate,
      descriptorChild(owner.directory, PRIVATE_PACKAGE_STORE_DIRECTORY),
      owner.root,
    )
    return result
  } finally {
    await owner.dispose()
  }
}

/** Snapshot the approval and check working inputs without opening the execution coordinator. */
export async function inspectPrivateRunApproval(
  directory: string,
  matches: (
    root: PrivateProjectRoot,
    candidate: PrivateActivationCandidateArtifactV5,
  ) => Promise<boolean>,
): Promise<{ readonly approval: string; readonly current: boolean } | undefined> {
  let approval: string | undefined
  let current = false
  await inspectPrivateApprovedProject(
    directory,
    undefined,
    undefined,
    false,
    (digest) => {
      approval = digest
    },
    async (candidate, _store, root) => {
      try {
        const lock = await observeVisibleLock(root)
        current =
          lock.state === 'present' &&
          lock.digest === candidate.candidate.lockDigest &&
          (await matches(root, candidate))
      } catch (error) {
        if (!(error instanceof CheckError)) throw error
        // The planner owns the actionable diagnostic for invalid working source.
      }
    },
  )
  return approval === undefined ? undefined : { approval, current }
}

async function openStateOwner(
  projectRoot: PrivateProjectRootSource,
  create: boolean,
  access: 'read-write' | 'read-only' = 'read-write',
): Promise<StateOwner> {
  if (create && access === 'read-only') throw new TypeError('read-only state cannot be created')
  const ownsRoot = typeof projectRoot === 'string'
  const root = ownsRoot
    ? await openPrivateProjectRoot(projectRoot)
    : requirePrivateProjectRoot(projectRoot)
  if (!ownsRoot) await root.verify()
  const releaseTurn = await acquireStateTurn(root)
  let directory: FileHandle | undefined
  let database: SqliteDatabase | undefined
  try {
    const statePath = descriptorChild(root.handle, STATE_DIRECTORY)
    if (create) {
      try {
        await mkdirPrivateFile(statePath)
        await root.handle.sync()
      } catch (error) {
        if (!hasCode(error, 'EEXIST')) throw error
      }
    }
    directory = await openCheckedDirectory(statePath, root.information.dev)
    const directoryInformation = await directory.stat({ bigint: true })
    if (create) await root.handle.sync()
    const databasePath = descriptorChild(directory, DATABASE_NAME)
    const databaseExists = await pathExists(databasePath)
    const databaseInformation = await ensureDatabaseFile(
      databasePath,
      directory,
      directoryInformation.dev,
      create && !databaseExists,
    )
    await validateSidecars(directory, databaseInformation.dev)
    const visibleStatePath = join(await sqliteVisibleRoot(root), STATE_DIRECTORY)
    const visibleDatabasePath = join(visibleStatePath, DATABASE_NAME)
    await verifyVisibleHierarchy(
      root,
      visibleStatePath,
      directoryInformation,
      visibleDatabasePath,
      databaseInformation,
    )
    const sqlite = loadSqlite()
    const flags =
      sqliteFlag(
        sqlite,
        access === 'read-only' ? 'SQLITE_OPEN_READONLY' : 'SQLITE_OPEN_READWRITE',
      ) | sqliteFlag(sqlite, 'SQLITE_OPEN_NOFOLLOW')
    database = sqlite.Database.open(visibleDatabasePath, flags)
    await verifyVisibleHierarchy(
      root,
      visibleStatePath,
      directoryInformation,
      visibleDatabasePath,
      databaseInformation,
    )
    configureConnection(database)
    if (access === 'read-only') {
      database.exec('PRAGMA query_only=ON; BEGIN')
      if (
        pragmaInteger(database, 'user_version') !== SCHEMA_VERSION ||
        pragmaInteger(database, 'application_id') !== APPLICATION_ID
      ) {
        invalid(
          'ADMISSION_SCHEMA_VERSION',
          'private admission database has an unsupported format identity',
        )
      }
      verifySchema(database, root)
    } else {
      initializeOrVerifySchema(database, root)
    }
    await verifyPathIdentity(
      databasePath,
      databaseInformation,
      'admission database',
      (information) => requireDatabaseFile(information, directoryInformation.dev),
    )
    await validateSidecars(directory, databaseInformation.dev)

    let databaseClosed = false
    let disposed = false
    const owner: StateOwner = Object.freeze({
      root,
      directory,
      database,
      async verify(): Promise<void> {
        if (disposed)
          unavailable('ADMISSION_STATE_CLOSED', 'admission state owner has been disposed')
        await root.verify()
        await verifyPathIdentity(
          statePath,
          directoryInformation,
          'admission state directory',
          (information) => requireStateDirectory(information, root.information.dev),
        )
        await verifyPathIdentity(
          databasePath,
          databaseInformation,
          'admission database',
          (information) => requireDatabaseFile(information, directoryInformation.dev),
        )
        await verifyVisibleHierarchy(
          root,
          visibleStatePath,
          directoryInformation,
          visibleDatabasePath,
          databaseInformation,
        )
        await validateSidecars(directory!, databaseInformation.dev)
      },
      async finish(): Promise<void> {
        if (disposed)
          unavailable('ADMISSION_STATE_CLOSED', 'admission state owner has been disposed')
        await owner.verify()
        database!.close(true)
        databaseClosed = true
        await owner.verify()
        releaseTurn()
      },
      async dispose(): Promise<void> {
        if (disposed) return
        disposed = true
        const failures: unknown[] = []
        if (!databaseClosed) {
          try {
            database!.close(true)
          } catch (error) {
            failures.push(error)
          }
          databaseClosed = true
        }
        try {
          await directory!.close()
        } catch (error) {
          failures.push(error)
        }
        if (ownsRoot) {
          try {
            await root.dispose()
          } catch (error) {
            failures.push(error)
          }
        }
        releaseTurn()
        if (failures.length > 0)
          throw new AggregateError(failures, 'admission state cleanup did not complete')
      },
    })
    return owner
  } catch (error) {
    const cleanup: unknown[] = []
    try {
      database?.close(true)
    } catch (failure) {
      cleanup.push(failure)
    }
    try {
      await directory?.close()
    } catch (failure) {
      cleanup.push(failure)
    }
    if (ownsRoot) {
      try {
        await root.dispose()
      } catch (failure) {
        cleanup.push(failure)
      }
    }
    releaseTurn()
    if (cleanup.length > 0)
      throw new AggregateError(
        [error, ...cleanup],
        'private admission opening and cleanup did not both complete',
      )
    if (isSqliteBusy(error)) busy()
    throw error
  }
}

/** Serialize only local protected-state I/O, never a worker or effect lifetime.
 * SQLite still arbitrates other processes. Waiting asynchronously here avoids
 * its synchronous busy wait starving our own transaction's filesystem awaits.
 */
async function acquireStateTurn(root: PrivateProjectRoot): Promise<() => void> {
  const key = `${root.information.dev}:${root.information.ino}`
  const previous = stateTurns.get(key)
  let resolve!: () => void
  const current = new Promise<void>((done) => {
    resolve = done
  })
  stateTurns.set(key, current)
  await previous
  let released = false
  return () => {
    if (released) return
    released = true
    if (stateTurns.get(key) === current) stateTurns.delete(key)
    resolve()
  }
}

async function openCheckedDirectory(
  path: PrivateFileLocation,
  projectDevice: bigint,
): Promise<FileHandle> {
  let observed: BigIntStats
  try {
    observed = await lstat(path)
  } catch (error) {
    if (hasCode(error, 'ENOENT'))
      unavailable('ADMISSION_STATE_MISSING', 'protected .jig admission state does not exist')
    throw error
  }
  requireStateDirectory(observed, projectDevice)
  const handle = await open(
    path,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  try {
    const information = await handle.stat({ bigint: true })
    requireStateDirectory(information, projectDevice)
    if (!sameIdentity(observed, information)) {
      invalid('ADMISSION_STATE_CHANGED', 'protected .jig admission state changed while opening')
    }
    return handle
  } catch (error) {
    await handle.close().catch(() => undefined)
    throw error
  }
}

function requireStateDirectory(information: BigIntStats, projectDevice: bigint): void {
  if (information.isSymbolicLink() || !information.isDirectory()) {
    invalid('ADMISSION_STATE_KIND', 'protected .jig admission state must be a real directory')
  }
  if (information.uid !== BigInt(currentEuid()) || (information.mode & 0o7777n) !== 0o700n) {
    invalid(
      'ADMISSION_STATE_PERMISSIONS',
      'protected .jig admission state must be owner-only mode 0700',
    )
  }
  if (information.dev !== projectDevice) {
    unavailable(
      'ADMISSION_STATE_FILESYSTEM',
      'protected .jig admission state must share the project filesystem',
    )
  }
}

async function ensureDatabaseFile(
  path: PrivateFileLocation,
  directory: FileHandle,
  expectedDevice: bigint,
  create: boolean,
  databaseName = DATABASE_NAME,
): Promise<BigIntStats> {
  if (create) {
    let handle: FileHandle | undefined
    try {
      handle = await open(
        path,
        constants.O_RDWR | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
        0o600,
      )
      await handle.sync()
      await handle.close()
      handle = undefined
      await directory.sync()
    } catch (error) {
      await handle?.close().catch(() => undefined)
      if (!hasCode(error, 'EEXIST')) throw error
    }
  }
  let observed: BigIntStats
  try {
    observed = await lstat(path)
  } catch (error) {
    if (hasCode(error, 'ENOENT'))
      unavailable('ADMISSION_STATE_MISSING', `${databaseName} does not exist`)
    throw error
  }
  requireDatabaseFile(observed, expectedDevice)
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const information = await handle.stat({ bigint: true })
    requireDatabaseFile(information, expectedDevice)
    if (!sameIdentity(observed, information))
      invalid(
        'ADMISSION_STATE_CHANGED',
        'private activation admission database changed while opening',
      )
    if (create) await handle.sync()
    return information
  } finally {
    await handle.close()
    if (create) await directory.sync()
  }
}

function requireDatabaseFile(information: BigIntStats, expectedDevice: bigint): void {
  if (
    information.isSymbolicLink() ||
    !information.isFile() ||
    information.nlink !== 1n ||
    information.uid !== BigInt(currentEuid()) ||
    (information.mode & 0o7777n) !== 0o600n ||
    information.dev !== expectedDevice
  ) {
    invalid(
      'ADMISSION_DATABASE_PERMISSIONS',
      'private activation admission database must be a single-link owner-only mode 0600 regular file',
    )
  }
}

async function validateSidecars(
  directory: FileHandle,
  expectedDevice: bigint,
  databaseName = DATABASE_NAME,
): Promise<void> {
  for (const suffix of ['-wal', '-shm'] as const) {
    if (await pathExists(descriptorChild(directory, `${databaseName}${suffix}`))) {
      invalid(
        'ADMISSION_SQLITE_SIDECAR',
        `private admission database must not use SQLite ${suffix.slice(1).toUpperCase()} state`,
      )
    }
  }
  const journalPath = descriptorChild(directory, `${databaseName}-journal`)
  let journal: BigIntStats
  try {
    journal = await lstat(journalPath)
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return
    throw error
  }
  if (
    journal.isSymbolicLink() ||
    !journal.isFile() ||
    journal.nlink !== 1n ||
    journal.uid !== BigInt(currentEuid()) ||
    (journal.mode & 0o7777n) !== 0o600n ||
    journal.dev !== expectedDevice
  ) {
    invalid(
      'ADMISSION_SQLITE_SIDECAR',
      'private admission rollback journal has unsafe filesystem identity',
    )
  }
}

function configureConnection(database: SqliteDatabase): void {
  database.exec(`PRAGMA busy_timeout=${BUSY_TIMEOUT_MS}`)
  const journal = statement<{ readonly journal_mode: string }>(
    database,
    'PRAGMA journal_mode',
  ).get()
  if (journal?.journal_mode !== 'delete')
    unavailable('ADMISSION_SQLITE_DURABILITY', 'SQLite DELETE rollback journaling is required')
  database.exec(
    ['PRAGMA synchronous=EXTRA', 'PRAGMA foreign_keys=ON', 'PRAGMA trusted_schema=OFF'].join(';'),
  )
  const busy = statement<{ readonly timeout: bigint }>(database, 'PRAGMA busy_timeout').get()
    ?.timeout
  if (
    pragmaInteger(database, 'synchronous') !== 3n ||
    pragmaInteger(database, 'foreign_keys') !== 1n ||
    pragmaInteger(database, 'trusted_schema') !== 0n ||
    busy !== BigInt(BUSY_TIMEOUT_MS)
  )
    unavailable(
      'ADMISSION_SQLITE_DURABILITY',
      'SQLite admission durability PRAGMAs were not enforced',
    )
}

function initializeOrVerifySchema(database: SqliteDatabase, root: PrivateProjectRoot): void {
  try {
    database.exec('BEGIN IMMEDIATE')
  } catch (error) {
    if (isSqliteBusy(error)) busy()
    throw error
  }
  try {
    const version = pragmaInteger(database, 'user_version')
    const application = pragmaInteger(database, 'application_id')
    const existing = schemaRows(database)
    if (version === 0n && application === 0n && existing.length === 0) {
      database.exec(CREATE_CANDIDATES)
      database.exec(CREATE_CANDIDATE_HEAD)
      database.exec(CREATE_REVIEW_PLANS)
      database.exec(CREATE_ADMISSIONS)
      database.exec(CREATE_ADMISSION_HEAD)
      database.exec(CREATE_COORDINATOR_HEAD)
      database.exec(CREATE_ROOT_RUNS)
      database.exec(CREATE_ROOT_SPAWN_INTENTS)
      database.exec(CREATE_ROOT_EXECUTION_LIFECYCLES)
      database.exec(CREATE_ROOT_CHILD_OWNERS)
      database.exec(CREATE_ROOT_TERMINALS)
      database.exec(CREATE_NATIVE_SESSIONS)
      for (const [, sql] of PRIVATE_ATTEMPT_SCHEMA) database.exec(sql)
      database.exec('INSERT INTO candidate_head(singleton, revision) VALUES (1, NULL)')
      database.exec('INSERT INTO admission_head(singleton, revision) VALUES (1, NULL)')
      database.exec('INSERT INTO coordinator_head(singleton, epoch) VALUES (1, 0)')
      database.exec(`PRAGMA application_id=${APPLICATION_ID}`)
      database.exec(`PRAGMA user_version=${SCHEMA_VERSION}`)
    } else if (version !== SCHEMA_VERSION || application !== APPLICATION_ID) {
      invalid(
        'ADMISSION_SCHEMA_VERSION',
        'private admission database has an unsupported format identity',
      )
    }
    verifySchema(database, root)
    database.exec('COMMIT')
  } catch (error) {
    rollback(database, error)
  }
}

function verifySchema(database: SqliteDatabase, root: PrivateProjectRoot): void {
  const actual = schemaRows(database)
  if (
    actual.length !== EXPECTED_SCHEMA.length ||
    actual.some((row, index) => {
      const expected = EXPECTED_SCHEMA[index]!
      return (
        row.type !== expected.type ||
        row.name !== expected.name ||
        row.table !== expected.table ||
        row.sql !== expected.sql
      )
    })
  )
    corrupt('private admission database schema differs from version 1')
  if (statement<Record<string, unknown>>(database, 'PRAGMA foreign_key_check').all().length !== 0) {
    corrupt('private admission database has broken foreign keys')
  }
  readCandidateHead(database, root)
  readAdmissionHead(database, root)
  readCoordinatorEpoch(database)
}

function schemaRows(database: SqliteDatabase): readonly {
  readonly type: string
  readonly name: string
  readonly table: string
  readonly sql: string
}[] {
  return statement<{
    readonly type: string
    readonly name: string
    readonly table: string
    readonly sql: string
  }>(
    database,
    "SELECT type, name, tbl_name AS 'table', sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name",
  ).all()
}

async function immediate<T>(owner: StateOwner, action: () => Promise<T> | T): Promise<T> {
  try {
    owner.database.exec('BEGIN IMMEDIATE')
  } catch (error) {
    if (isSqliteBusy(error)) busy()
    throw error
  }
  try {
    await owner.verify()
    const value = await action()
    await owner.verify()
    owner.database.exec('COMMIT')
    await owner.verify()
    return value
  } catch (error) {
    rollback(owner.database, error)
  }
}

function rollback(database: SqliteDatabase, cause: unknown): never {
  if (!database.inTransaction) throw cause
  try {
    database.exec('ROLLBACK')
  } catch (rollbackFailure) {
    throw new AggregateError([cause, rollbackFailure], 'admission transaction rollback failed')
  }
  if (isSqliteBusy(cause)) busy()
  throw cause
}

function readCandidateHead(database: SqliteDatabase, root: PrivateProjectRoot): CandidateHeadRow {
  const heads = statement<CandidateHeadRow>(
    database,
    'SELECT singleton, revision FROM candidate_head',
  ).all()
  if (heads.length !== 1 || heads[0]!.singleton !== 1n)
    corrupt('candidate head singleton is invalid')
  const head = heads[0]!
  const counts = statement<CandidateCountRow>(
    database,
    'SELECT count(*) AS count, min(revision) AS minimum, max(revision) AS maximum FROM candidates',
  ).all()
  if (counts.length !== 1) corrupt('candidate revision aggregate is invalid')
  const count = counts[0]!
  if (count.count === 0n) {
    if (head.revision !== null || count.minimum !== null || count.maximum !== null)
      corrupt('empty candidate store has a non-empty head')
    return head
  }
  if (
    head.revision === null ||
    count.minimum !== 1n ||
    count.maximum !== head.revision ||
    count.count !== head.revision ||
    head.revision > MAX_SAFE_REVISION
  )
    corrupt('candidate revisions are not one contiguous monotonic head')
  const candidate = loadCandidateRow(requireCandidateRow(database, head.revision))
  requireCandidateRoot(candidate, root)
  return head
}

function readAdmissionHead(database: SqliteDatabase, root: PrivateProjectRoot): AdmissionHeadRow {
  const heads = statement<AdmissionHeadRow>(
    database,
    'SELECT singleton, revision FROM admission_head',
  ).all()
  if (heads.length !== 1 || heads[0]!.singleton !== 1n)
    corrupt('admission head singleton is invalid')
  const head = heads[0]!
  const counts = statement<AdmissionCountRow>(
    database,
    'SELECT count(*) AS count, min(revision) AS minimum, max(revision) AS maximum, sum(CASE WHEN base_generation IS NULL THEN 1 ELSE 0 END) AS roots FROM admissions',
  ).all()
  if (counts.length !== 1) corrupt('admission revision aggregate is invalid')
  const count = counts[0]!
  if (count.count === 0n) {
    if (
      head.revision !== null ||
      count.minimum !== null ||
      count.maximum !== null ||
      (count.roots !== 0n && count.roots !== null)
    )
      corrupt('empty admission store has a non-empty head')
    return head
  }
  if (
    head.revision === null ||
    count.minimum !== 1n ||
    count.maximum !== head.revision ||
    count.count !== head.revision ||
    count.roots !== 1n ||
    head.revision > MAX_SAFE_REVISION
  )
    corrupt('admission revisions are not one contiguous linear head')
  return head
}

function readCoordinatorEpoch(database: SqliteDatabase): bigint {
  const query = statement<{ readonly singleton: bigint; readonly epoch: bigint }>(
    database,
    'SELECT singleton, epoch FROM coordinator_head',
  ).safeIntegers(true)
  let rows: readonly { readonly singleton: bigint; readonly epoch: bigint }[]
  try {
    rows = query.all()
  } finally {
    query.finalize()
  }
  if (
    rows.length !== 1 ||
    rows[0]!.singleton !== 1n ||
    rows[0]!.epoch < 0n ||
    rows[0]!.epoch > MAX_SAFE_REVISION
  ) {
    corrupt('coordinator head singleton is invalid')
  }
  return rows[0]!.epoch
}

function readBunPreparationOwner(database: SqliteDatabase): PrivateBunPreparationOwnerFact | null {
  const query = statement<{
    readonly singleton: bigint
    readonly preparation_owner_digest: string | null
    readonly preparation_owner_bytes: Uint8Array | null
  }>(
    database,
    'SELECT singleton, preparation_owner_digest, preparation_owner_bytes FROM coordinator_head',
  ).safeIntegers(true)
  let rows: readonly {
    readonly singleton: bigint
    readonly preparation_owner_digest: string | null
    readonly preparation_owner_bytes: Uint8Array | null
  }[]
  try {
    rows = query.all()
  } finally {
    query.finalize()
  }
  if (rows.length !== 1 || rows[0]!.singleton !== 1n)
    corrupt('coordinator head singleton is invalid')
  const row = rows[0]!
  if ((row.preparation_owner_digest === null) !== (row.preparation_owner_bytes === null)) {
    corrupt('Bun preparation cleanup owner pair is incomplete')
  }
  if (row.preparation_owner_digest === null) return null
  requireDigest(row.preparation_owner_digest, 'stored Bun preparation owner')
  const bytes = copiedBlob(row.preparation_owner_bytes!, 'stored Bun preparation owner')
  requireStoredSize(bytes, 'stored Bun preparation owner')
  let value: JsonValue
  try {
    value = decodeJson1(bytes)
  } catch {
    corrupt('stored Bun preparation owner is invalid')
  }
  if (
    !sameBytes(bytes, canonicalJson(value)) ||
    row.preparation_owner_digest !==
      privateDomainDigest('JIG-Private-Bun-Preparation-Owner/1', value)
  ) {
    corrupt('stored Bun preparation owner differs from its durable identity')
  }
  return Object.freeze({ digest: row.preparation_owner_digest, value })
}

function requireCandidateRow(database: SqliteDatabase, revision: bigint): CandidateRow {
  const query = statement<CandidateRow>(
    database,
    'SELECT revision, candidate_digest, candidate_bytes, lock_bytes FROM candidates WHERE revision = ?1',
  )
  let rows: readonly CandidateRow[]
  try {
    rows = query.all(revision).map(copiedCandidateRow)
  } finally {
    query.finalize()
  }
  if (rows.length !== 1) corrupt(`candidate revision ${revision} is missing or duplicated`)
  return rows[0]!
}

function requirePlanRow(database: SqliteDatabase, digest: string): PlanRow {
  const query = statement<PlanRow>(
    database,
    'SELECT plan_digest, candidate_revision, plan_bytes FROM review_plans WHERE plan_digest = ?1',
  )
  let rows: readonly PlanRow[]
  try {
    rows = query.all(digest).map(copiedPlanRow)
  } finally {
    query.finalize()
  }
  if (rows.length === 0)
    unavailable('ADMISSION_PLAN_MISSING', `review plan ${digest} does not exist`)
  if (rows.length !== 1) corrupt(`review plan ${digest} is duplicated`)
  return rows[0]!
}

function requireAdmissionRow(database: SqliteDatabase, revision: bigint): AdmissionRow {
  const query = statement<AdmissionRow>(
    database,
    'SELECT revision, admission_digest, base_generation, plan_digest, admission_bytes FROM admissions WHERE revision = ?1',
  )
  let rows: readonly AdmissionRow[]
  try {
    rows = query.all(revision).map(copiedAdmissionRow)
  } finally {
    query.finalize()
  }
  if (rows.length !== 1) corrupt(`admission revision ${revision} is missing or duplicated`)
  return rows[0]!
}

function findAdmissionByPlan(database: SqliteDatabase, planDigest: string): AdmissionRow | null {
  const query = statement<AdmissionRow>(
    database,
    'SELECT revision, admission_digest, base_generation, plan_digest, admission_bytes FROM admissions WHERE plan_digest = ?1',
  )
  let rows: readonly AdmissionRow[]
  try {
    rows = query.all(planDigest).map(copiedAdmissionRow)
  } finally {
    query.finalize()
  }
  if (rows.length > 1) corrupt(`plan ${planDigest} names multiple admissions`)
  return rows[0] ?? null
}

function requireAdmissionByDigest(database: SqliteDatabase, digest: string): AdmissionRow {
  const query = statement<AdmissionRow>(
    database,
    'SELECT revision, admission_digest, base_generation, plan_digest, admission_bytes FROM admissions WHERE admission_digest = ?1',
  )
  let rows: readonly AdmissionRow[]
  try {
    rows = query.all(digest).map(copiedAdmissionRow)
  } finally {
    query.finalize()
  }
  if (rows.length !== 1) corrupt(`base admission ${digest} is missing or duplicated`)
  return rows[0]!
}

function copiedCandidateRow(row: CandidateRow): CandidateRow {
  return Object.freeze({
    revision: row.revision,
    candidate_digest: row.candidate_digest,
    candidate_bytes: copiedBlob(row.candidate_bytes, 'stored candidate'),
    lock_bytes: copiedBlob(row.lock_bytes, 'stored candidate lock'),
  })
}

function copiedPlanRow(row: PlanRow): PlanRow {
  return Object.freeze({
    plan_digest: row.plan_digest,
    candidate_revision: row.candidate_revision,
    plan_bytes: copiedBlob(row.plan_bytes, 'stored review plan'),
  })
}

function copiedAdmissionRow(row: AdmissionRow): AdmissionRow {
  return Object.freeze({
    revision: row.revision,
    admission_digest: row.admission_digest,
    base_generation: row.base_generation,
    plan_digest: row.plan_digest,
    admission_bytes: copiedBlob(row.admission_bytes, 'stored admission'),
  })
}

function loadCandidateRow(row: CandidateRow): PrivateActivationCandidateArtifactV5 {
  safeRevision(row.revision)
  const candidate = copiedBlob(row.candidate_bytes, 'stored candidate')
  const lock = copiedBlob(row.lock_bytes, 'stored candidate lock')
  requireStoredSize(candidate, 'stored candidate')
  requireStoredSize(lock, 'stored candidate lock')
  const decoded = decodeProtectedRecord('stored candidate', () =>
    decodePrivateActivationCandidateV5({ candidate, lock }),
  )
  if (privateActivationCandidateDigestV5(decoded) !== row.candidate_digest)
    corrupt('stored candidate row digest does not match canonical bytes')
  return decoded
}

function loadPlanRow(row: PlanRow): PrivateActivationPlanV2 {
  safeRevision(row.candidate_revision)
  requireProtectedDigest(row.plan_digest, 'stored review plan')
  const bytes = copiedBlob(row.plan_bytes, 'stored review plan')
  requireStoredSize(bytes, 'stored review plan')
  const plan = decodeProtectedRecord('stored review plan', () =>
    decodePrivateActivationPlanV2(bytes),
  )
  if (privateActivationPlanDigestV2(plan) !== row.plan_digest)
    corrupt('stored review plan digest does not match canonical bytes')
  return plan
}

function loadAdmissionRow(row: AdmissionRow): PrivateActivationAdmission {
  safeRevision(row.revision)
  requireProtectedDigest(row.admission_digest, 'stored admission')
  if (row.base_generation !== null)
    requireProtectedDigest(row.base_generation, 'stored admission base')
  requireProtectedDigest(row.plan_digest, 'stored admission plan')
  const bytes = copiedBlob(row.admission_bytes, 'stored activation admission')
  requireStoredSize(bytes, 'stored activation admission')
  const admission = decodeProtectedRecord('stored activation admission', () =>
    decodePrivateActivationAdmission(bytes),
  )
  if (privateActivationAdmissionDigest(admission) !== row.admission_digest) {
    corrupt('stored admission row digest does not match canonical bytes')
  }
  return admission
}

function loadAppliedPlanReceipt(
  database: SqliteDatabase,
  planDigest: string,
  root: PrivateProjectRoot,
): PrivateActivationApplyReceipt | null {
  const admission = findAdmissionByPlan(database, planDigest)
  if (admission !== null) {
    return Object.freeze({
      operation: 'admission' as const,
      ...loadAndCrossCheckAdmission(database, admission, root),
    })
  }
  return null
}

function insertOrReuseCandidate(
  database: SqliteDatabase,
  root: PrivateProjectRoot,
  head: CandidateHeadRow,
  candidate: PrivateActivationCandidateArtifactV5,
  encoded: ReturnType<typeof encodePrivateActivationCandidateV5>,
  candidateDigest: string,
): { readonly row: CandidateRow; readonly inserted: boolean } {
  if (head.revision !== null) {
    const current = requireCandidateRow(database, head.revision)
    const prior = loadCandidateRow(current)
    requireCandidateRoot(prior, root)
    if (current.candidate_digest === candidateDigest) {
      const priorEncoding = encodePrivateActivationCandidateV5(prior)
      if (
        !sameBytes(priorEncoding.candidate, encoded.candidate) ||
        !sameBytes(priorEncoding.lock, encoded.lock)
      ) {
        corrupt('candidate digest names different canonical bytes')
      }
      return Object.freeze({ row: current, inserted: false })
    }
  }
  const revision = head.revision === null ? 1n : head.revision + 1n
  if (revision > MAX_SAFE_REVISION) {
    unavailable('ADMISSION_REVISION_EXHAUSTED', 'private admission candidate revision is exhausted')
  }
  if (privateActivationCandidateDigestV5(candidate) !== candidateDigest) {
    corrupt('candidate changed while its publication was prepared')
  }
  runFinalized(
    database,
    'INSERT INTO candidates(revision, candidate_digest, candidate_bytes, lock_bytes) VALUES (?1, ?2, ?3, ?4)',
    [revision, candidateDigest, encoded.candidate, encoded.lock],
  )
  return Object.freeze({ row: requireCandidateRow(database, revision), inserted: true })
}

function advanceCandidateHead(
  database: SqliteDatabase,
  previous: CandidateHeadRow,
  candidate: CandidateRow,
): void {
  const changed = runFinalized(
    database,
    'UPDATE candidate_head SET revision = ?1 WHERE singleton = 1 AND revision IS ?2',
    [candidate.revision, previous.revision],
  ).changes
  if (changed !== 1) corrupt('candidate head compare-and-set did not update exactly one row')
}

/**
 * The one classification path shared by current-head review and the
 * pre-capture-base atomic publication path. The caller owns the surrounding
 * immediate transaction and has already authenticated the proposed row.
 */
function sameCandidateMeaning(
  left: PrivateActivationCandidateArtifactV5,
  right: PrivateActivationCandidateArtifactV5,
): boolean {
  return (
    left.candidate.activationMeaningDigest === right.candidate.activationMeaningDigest &&
    left.candidate.declarationArtifact.package.digest ===
      right.candidate.declarationArtifact.package.digest &&
    left.candidate.mechanismDigest === right.candidate.mechanismDigest &&
    left.candidate.usedAgentPreference === right.candidate.usedAgentPreference &&
    sameBytes(
      canonicalJson((left.candidate.npmPreparation ?? null) as unknown as JsonValue),
      canonicalJson((right.candidate.npmPreparation ?? null) as unknown as JsonValue),
    )
  )
}

async function classifyAndPersistPrivateActivationReview(
  owner: StateOwner,
  candidateRow: CandidateRow,
  candidate: PrivateActivationCandidateArtifactV5,
  admissionHead: AdmissionHeadRow,
  lockMode: 'update' | 'locked',
  beforePersistApplicable?: (review: PrivateActivationReviewPlan) => void | Promise<void>,
): Promise<PrivateActivationPlanResult> {
  if (candidateRow.candidate_digest !== privateActivationCandidateDigestV5(candidate)) {
    corrupt('review classification candidate row differs from its proposed Candidate/5')
  }
  const observed = await observeVisibleLockForPlanning(owner.root)
  const proposed = encodePrivateProjectLocalLock(candidate.lock)
  const visibleExact = observed.state === 'present' && sameBytes(observed.bytes, proposed)
  if (lockMode === 'locked' && !visibleExact) {
    invalid('LOCK_MISMATCH', 'locked planning requires the exact proposed jig.lock bytes')
  }

  let baseGeneration: string | null = null
  let baseCandidate: PrivateActivationCandidateArtifactV5 | null = null
  let operation: 'admission' | 'lock-repair' | 'unchanged' = 'admission'
  if (admissionHead.revision !== null) {
    const activeRow = requireAdmissionRow(owner.database, admissionHead.revision)
    const active = loadAndCrossCheckAdmission(owner.database, activeRow, owner.root)
    baseGeneration = active.admissionDigest
    const activeCandidateRow = requireCandidateRow(
      owner.database,
      BigInt(active.admission.candidateRevision),
    )
    const activeCandidate = loadCandidateRow(activeCandidateRow)
    requireCandidateRoot(activeCandidate, owner.root)
    baseCandidate = activeCandidate
    const sameMeaning = sameCandidateMeaning(activeCandidate, candidate)
    const sameLock =
      activeCandidate.candidate.lockDigest === candidate.candidate.lockDigest &&
      sameBytes(
        encodePrivateProjectLocalLock(activeCandidate.lock),
        encodePrivateProjectLocalLock(candidate.lock),
      )
    if (sameMeaning && sameLock) operation = visibleExact ? 'unchanged' : 'lock-repair'
  }

  if (operation === 'unchanged') {
    if (baseGeneration === null) corrupt('unchanged plan requires an approval')
    return Object.freeze({ state: 'unchanged' as const, admissionDigest: baseGeneration })
  }
  const plan = createPrivateActivationPlanV2({
    candidate,
    candidateRevision: safeRevision(candidateRow.revision),
    baseGeneration,
    lockMode,
    observedLock:
      observed.state === 'absent' ? { state: 'absent' } : { state: 'present', lock: observed.lock },
    operation,
  })
  const planBytes = encodePrivateActivationPlanV2(plan)
  requireStoredSize(planBytes, 'review plan')
  const planDigest = privateActivationPlanDigestV2(plan)
  const applicable = Object.freeze({
    state: 'applicable' as const,
    plan,
    planBytes,
    planDigest,
    baseCandidate,
    candidate,
  })
  await beforePersistApplicable?.(applicable)
  persistReviewPlan(owner.database, {
    plan_digest: planDigest,
    candidate_revision: candidateRow.revision,
    plan_bytes: planBytes,
  })
  return applicable
}

function persistReviewPlan(database: SqliteDatabase, row: PlanRow): void {
  const query = statement<PlanRow>(
    database,
    'SELECT plan_digest, candidate_revision, plan_bytes FROM review_plans WHERE plan_digest = ?1',
  )
  let existing: PlanRow | null
  try {
    const selected = query.get(row.plan_digest)
    existing = selected === null ? null : copiedPlanRow(selected)
  } finally {
    query.finalize()
  }
  if (existing !== null) {
    requireSamePlanRow(existing, row)
    loadPlanRow(existing)
    return
  }
  runFinalized(
    database,
    'INSERT INTO review_plans(plan_digest, candidate_revision, plan_bytes) VALUES (?1, ?2, ?3)',
    [row.plan_digest, row.candidate_revision, row.plan_bytes],
  )
}

function crossCheckPlanCandidate(
  plan: PrivateActivationPlanV2,
  planRow: PlanRow,
  candidate: CandidateRow,
  artifact: PrivateActivationCandidateArtifactV5,
): void {
  if (
    plan.candidateRevision !== safeRevision(planRow.candidate_revision) ||
    planRow.candidate_revision !== candidate.revision ||
    plan.candidateDigest !== candidate.candidate_digest ||
    privateActivationCandidateDigestV5(artifact) !== candidate.candidate_digest ||
    plan.captureDigest !== artifact.candidate.captureDigest ||
    plan.resolutionInputDigest !== artifact.candidate.resolutionInputDigest ||
    plan.planningObservationDigest !== artifact.candidate.planningObservationDigest ||
    plan.observedSemanticDigest !== artifact.candidate.observedSemanticDigest ||
    plan.activationMeaningDigest !== artifact.candidate.activationMeaningDigest ||
    plan.proposed.lockDigest !== artifact.candidate.lockDigest ||
    !sameBytes(
      encodePrivateProjectLocalLock(plan.proposed.lock),
      encodePrivateProjectLocalLock(artifact.lock),
    ) ||
    !sameBytes(
      canonicalJson(plan.proposed.targets as unknown as JsonValue),
      canonicalJson(artifact.candidate.targets as unknown as JsonValue),
    )
  )
    corrupt('review plan does not name its stored candidate row and proposal exactly')
}

function requirePlanBase(
  database: SqliteDatabase,
  plan: PrivateActivationPlanV2,
  root: PrivateProjectRoot,
): void {
  if (plan.baseGeneration === null) return
  const base = requireAdmissionByDigest(database, plan.baseGeneration)
  loadAndCrossCheckAdmission(database, base, root)
}

function loadPlanBaseCandidate(
  database: SqliteDatabase,
  plan: PrivateActivationPlanV2,
  root: PrivateProjectRoot,
): PrivateActivationCandidateArtifactV5 | null {
  if (plan.baseGeneration === null) return null
  const baseRow = requireAdmissionByDigest(database, plan.baseGeneration)
  const base = loadAndCrossCheckAdmission(database, baseRow, root)
  const baseCandidateRow = requireCandidateRow(database, BigInt(base.admission.candidateRevision))
  const baseCandidate = loadCandidateRow(baseCandidateRow)
  requireCandidateRoot(baseCandidate, root)
  if (base.admission.candidateDigest !== baseCandidateRow.candidate_digest) {
    corrupt('review plan base admission does not match its activation candidate')
  }
  return baseCandidate
}

function requireDerivedPlanOperation(
  database: SqliteDatabase,
  plan: PrivateActivationPlanV2,
  proposed: PrivateActivationCandidateArtifactV5,
  root: PrivateProjectRoot,
): void {
  let expected: 'admission' | 'lock-repair' = 'admission'
  if (plan.baseGeneration !== null) {
    const baseRow = requireAdmissionByDigest(database, plan.baseGeneration)
    const base = loadAdmissionRow(baseRow)
    if (baseRow.admission_digest !== plan.baseGeneration) {
      corrupt('review plan base does not identify one exact admission')
    }
    const baseCandidateRow = requireCandidateRow(database, BigInt(base.candidateRevision))
    const baseCandidate = loadCandidateRow(baseCandidateRow)
    requireCandidateRoot(baseCandidate, root)
    if (
      base.candidateDigest !== baseCandidateRow.candidate_digest ||
      base.lockDigest !== baseCandidate.candidate.lockDigest
    )
      corrupt('review plan base admission does not match its activation candidate')
    const sameMeaning = sameCandidateMeaning(baseCandidate, proposed)
    const sameLock =
      baseCandidate.candidate.lockDigest === proposed.candidate.lockDigest &&
      sameBytes(
        encodePrivateProjectLocalLock(baseCandidate.lock),
        encodePrivateProjectLocalLock(proposed.lock),
      )
    if (sameMeaning && sameLock) {
      const observedExact =
        plan.observedLock.state === 'present' &&
        sameBytes(
          encodePrivateProjectLocalLock(plan.observedLock.lock),
          encodePrivateProjectLocalLock(plan.proposed.lock),
        )
      if (observedExact) {
        corrupt('review plan persisted a normalized unchanged proposal')
      }
      expected = 'lock-repair'
    }
  }
  if (plan.operation !== expected) {
    corrupt(`review plan operation is ${plan.operation}, but protected state derives ${expected}`)
  }
}

function loadAndCrossCheckAdmission(
  database: SqliteDatabase,
  row: AdmissionRow,
  root: PrivateProjectRoot,
): PrivateActivationAdmissionReceipt {
  const admission = loadAdmissionRow(row)
  const planRow = requirePlanRow(database, row.plan_digest)
  const plan = loadPlanRow(planRow)
  const candidateRow = requireCandidateRow(database, planRow.candidate_revision)
  const candidate = loadCandidateRow(candidateRow)
  requireCandidateRoot(candidate, root)
  crossCheckPlanCandidate(plan, planRow, candidateRow, candidate)
  if (plan.operation !== 'admission') {
    corrupt('stored admission refers to a non-admission review plan')
  }
  if (
    admission.baseGeneration !== row.base_generation ||
    admission.baseGeneration !== plan.baseGeneration ||
    admission.planDigest !== row.plan_digest ||
    admission.candidateRevision !== safeRevision(planRow.candidate_revision) ||
    admission.candidateRevision !== plan.candidateRevision ||
    admission.candidateDigest !== candidateRow.candidate_digest ||
    admission.candidateDigest !== plan.candidateDigest ||
    admission.lockDigest !== candidate.candidate.lockDigest
  )
    corrupt('stored admission does not match its plan and candidate closure')
  requireDerivedPlanOperation(database, plan, candidate, root)
  if (row.revision === 1n) {
    if (admission.baseGeneration !== null) corrupt('first admission has a non-null base generation')
  } else {
    if (admission.baseGeneration === null) corrupt('later admission has a null base generation')
    const prior = requireAdmissionRow(database, row.revision - 1n)
    if (prior.admission_digest !== admission.baseGeneration) {
      corrupt('admission base is not the immediately preceding generation')
    }
  }
  return Object.freeze({
    admission,
    admissionBytes: copiedBlob(row.admission_bytes, 'stored activation admission'),
    admissionDigest: row.admission_digest,
  })
}

function requireSameCandidateRow(left: CandidateRow, right: CandidateRow): void {
  if (
    left.revision !== right.revision ||
    left.candidate_digest !== right.candidate_digest ||
    !sameBytes(
      copiedBlob(left.candidate_bytes, 'candidate'),
      copiedBlob(right.candidate_bytes, 'candidate'),
    ) ||
    !sameBytes(
      copiedBlob(left.lock_bytes, 'candidate lock'),
      copiedBlob(right.lock_bytes, 'candidate lock'),
    )
  )
    corrupt('one candidate revision changed its immutable persisted row')
}

function requireSamePlanRow(left: PlanRow, right: PlanRow): void {
  if (
    left.plan_digest !== right.plan_digest ||
    left.candidate_revision !== right.candidate_revision ||
    !sameBytes(
      copiedBlob(left.plan_bytes, 'review plan'),
      copiedBlob(right.plan_bytes, 'review plan'),
    )
  )
    corrupt('one review-plan identity names different persisted bytes')
}

function requireSameAdmissionRow(left: AdmissionRow, right: AdmissionRow): void {
  if (
    left.revision !== right.revision ||
    left.admission_digest !== right.admission_digest ||
    left.base_generation !== right.base_generation ||
    left.plan_digest !== right.plan_digest ||
    !sameBytes(
      copiedBlob(left.admission_bytes, 'activation admission'),
      copiedBlob(right.admission_bytes, 'activation admission'),
    )
  )
    corrupt('one admission revision changed its immutable persisted row')
}

async function observeVisibleLock(root: PrivateProjectRoot): Promise<
  | { readonly state: 'absent' }
  | {
      readonly state: 'present'
      readonly digest: string
      readonly lock: PrivateProjectLocalLock
      readonly bytes: Uint8Array
    }
> {
  const path = descriptorChild(root.handle, LOCK_NAME)
  let handle: FileHandle
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return Object.freeze({ state: 'absent' as const })
    if (hasCode(error, 'ELOOP')) invalid('LOCK_KIND', 'jig.lock must not be a symlink')
    throw error
  }
  try {
    const before = await handle.stat({ bigint: true })
    if (!before.isFile() || before.nlink !== 1n || before.dev !== root.information.dev) {
      invalid('LOCK_KIND', 'jig.lock must be a single-link regular file on the project filesystem')
    }
    if (before.size > BigInt(JSON_1_LIMITS.bytes))
      invalid('LOCK_INVALID', 'jig.lock exceeds the private lock byte ceiling')
    const bytes = await readBounded(handle, Number(before.size), JSON_1_LIMITS.bytes)
    const after = await handle.stat({ bigint: true })
    const pathInformation = await lstat(path)
    if (!sameSnapshot(before, after) || !sameSnapshot(after, pathInformation)) {
      invalid('LOCK_CHANGED', 'jig.lock changed while it was being observed')
    }
    let lock: PrivateProjectLocalLock
    try {
      lock = decodePrivateProjectLocalLock(bytes)
    } catch (error) {
      if (error instanceof Json1Error || error instanceof TypeError) {
        invalid('LOCK_INVALID', 'jig.lock is not a canonical private lock value')
      }
      throw error
    }
    return Object.freeze({
      state: 'present' as const,
      digest: privateProjectLocalLockDigest(lock),
      lock,
      bytes,
    })
  } finally {
    await handle.close()
  }
}

async function observeVisibleLockForPlanning(
  root: PrivateProjectRoot,
): Promise<Awaited<ReturnType<typeof observeVisibleLock>>> {
  try {
    return await observeVisibleLock(root)
  } catch (error) {
    if (isExpectedLockObservationFailure(error)) {
      invalid(
        'LOCK_MISMATCH',
        'jig.lock is not an exact bounded canonical private lock observation',
      )
    }
    throw error
  }
}

async function convergeVisibleLock(
  owner: StateOwner,
  plan: PrivateActivationPlanV2,
  proposed: Uint8Array,
): Promise<void> {
  try {
    await convergeVisibleLockUnchecked(owner, plan, proposed)
  } catch (error) {
    if (isExpectedLockObservationFailure(error)) {
      stale('jig.lock is no longer the exact reviewed bounded canonical lock state')
    }
    throw error
  }
}

async function convergeVisibleLockUnchecked(
  owner: StateOwner,
  plan: PrivateActivationPlanV2,
  proposed: Uint8Array,
): Promise<void> {
  const observed = await observeVisibleLock(owner.root)
  const exact = observed.state === 'present' && sameBytes(observed.bytes, proposed)
  if (plan.lockMode === 'locked') {
    if (!exact) stale('locked apply no longer sees the exact reviewed jig.lock bytes')
    await clearSafeLockStage(owner)
    await synchronizeExactVisibleLock(owner, proposed)
    return
  }
  if (exact) {
    await clearSafeLockStage(owner)
    await synchronizeExactVisibleLock(owner, proposed)
    return
  }
  if (!matchesObservedLock(plan, observed)) {
    stale('jig.lock changed after the review plan was created')
  }
  await publishVisibleLock(owner, plan, proposed)
}

function isExpectedLockObservationFailure(error: unknown): boolean {
  return (
    (error instanceof CheckError &&
      (error.code === 'LOCK_KIND' ||
        error.code === 'LOCK_INVALID' ||
        error.code === 'LOCK_CHANGED')) ||
    hasCode(error, 'EACCES') ||
    hasCode(error, 'EPERM') ||
    hasCode(error, 'ENXIO')
  )
}

function matchesObservedLock(
  plan: PrivateActivationPlanV2,
  observed: Awaited<ReturnType<typeof observeVisibleLock>>,
): boolean {
  if (plan.observedLock.state === 'absent') return observed.state === 'absent'
  return (
    observed.state === 'present' &&
    observed.digest === plan.observedLock.digest &&
    sameBytes(observed.bytes, encodePrivateProjectLocalLock(plan.observedLock.lock))
  )
}

async function synchronizeExactVisibleLock(owner: StateOwner, proposed: Uint8Array): Promise<void> {
  const path = descriptorChild(owner.root.handle, LOCK_NAME)
  let handle: FileHandle
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  } catch (error) {
    if (hasCode(error, 'ENOENT')) stale('jig.lock disappeared before admission')
    throw error
  }
  try {
    const before = await handle.stat({ bigint: true })
    requireVisibleLockFile(before, owner.root.information.dev)
    const bytes = await readBounded(handle, Number(before.size), JSON_1_LIMITS.bytes)
    if (!sameBytes(bytes, proposed)) stale('jig.lock differs from the exact proposed bytes')
    await handle.sync()
    const after = await handle.stat({ bigint: true })
    const visible = await lstat(path)
    if (!sameSnapshot(before, after) || !sameSnapshot(after, visible)) {
      stale('jig.lock changed while it was synchronized')
    }
    await owner.root.handle.sync()
  } finally {
    await handle.close()
  }
  const final = await observeVisibleLock(owner.root)
  if (final.state !== 'present' || !sameBytes(final.bytes, proposed)) {
    stale('jig.lock changed after it was synchronized')
  }
}

async function publishVisibleLock(
  owner: StateOwner,
  plan: PrivateActivationPlanV2,
  proposed: Uint8Array,
): Promise<void> {
  await clearSafeLockStage(owner)
  const stagePath = descriptorChild(owner.directory, LOCK_STAGE_NAME)
  const lockPath = descriptorChild(owner.root.handle, LOCK_NAME)
  const handle = await open(
    stagePath,
    constants.O_RDWR |
      constants.O_CREAT |
      constants.O_EXCL |
      constants.O_NOFOLLOW |
      constants.O_NONBLOCK,
    0o600,
  )
  let failure: unknown
  try {
    const opened = await handle.stat({ bigint: true })
    requireCreatingLockStage(opened, owner.root.information.dev)
    await handle.writeFile(proposed)
    await handle.chmod(0o644)
    await handle.sync()
    const prepared = await handle.stat({ bigint: true })
    requirePreparedLockStage(prepared, owner.root.information.dev, proposed.byteLength)
    const preparedPath = await lstat(stagePath)
    if (!sameSnapshot(prepared, preparedPath)) {
      invalid('ADMISSION_LOCK_STAGE_CHANGED', 'reserved lock stage changed while it was prepared')
    }
    const preparedBytes = await readBounded(handle, Number(prepared.size), JSON_1_LIMITS.bytes)
    if (!sameBytes(preparedBytes, proposed)) {
      invalid(
        'ADMISSION_LOCK_STAGE_CHANGED',
        'reserved lock stage bytes changed while they were prepared',
      )
    }
    await owner.directory.sync()

    const destination = await observeVisibleLock(owner.root)
    if (destination.state === 'present' && sameBytes(destination.bytes, proposed)) {
      await clearOwnedStage(owner, stagePath, prepared)
      await synchronizeExactVisibleLock(owner, proposed)
      return
    }
    if (!matchesObservedLock(plan, destination)) {
      stale('jig.lock changed before atomic publication')
    }

    await rename(stagePath, lockPath)
    const renamed = await handle.stat({ bigint: true })
    requirePreparedLockStage(renamed, owner.root.information.dev, proposed.byteLength)
    const visible = await lstat(lockPath)
    if (!sameSnapshot(renamed, visible)) {
      invalid('LOCK_CHANGED', 'published jig.lock path differs from its staged inode')
    }
    const visibleBytes = await readBounded(handle, Number(renamed.size), JSON_1_LIMITS.bytes)
    if (!sameBytes(visibleBytes, proposed))
      invalid('LOCK_CHANGED', 'published jig.lock bytes changed')
    await handle.sync()
    await owner.root.handle.sync()
    await owner.directory.sync()
    const final = await observeVisibleLock(owner.root)
    if (final.state !== 'present' || !sameBytes(final.bytes, proposed)) {
      stale('jig.lock changed after atomic publication')
    }
  } catch (error) {
    failure = error
    throw error
  } finally {
    const cleanup: unknown[] = []
    if (failure !== undefined) {
      try {
        const information = await handle.stat({ bigint: true })
        await clearOwnedStage(owner, stagePath, information)
      } catch (error) {
        cleanup.push(error)
      }
    }
    try {
      await handle.close()
    } catch (error) {
      cleanup.push(error)
    }
    if (cleanup.length > 0) {
      if (failure !== undefined) cleanup.unshift(failure)
      // biome-ignore lint/correctness/noUnsafeFinally: Failed cleanup prevents success; include the original failure above.
      throw new AggregateError(cleanup, 'lock publication and stage cleanup did not both complete')
    }
  }
}

async function clearSafeLockStage(owner: StateOwner): Promise<void> {
  const path = descriptorChild(owner.directory, LOCK_STAGE_NAME)
  let information: BigIntStats
  try {
    information = await lstat(path)
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return
    throw error
  }
  requireAbandonedLockStage(information, owner.root.information.dev)
  await unlink(path)
  await owner.directory.sync()
}

async function clearOwnedStage(
  owner: StateOwner,
  path: PrivateFileLocation,
  expected: BigIntStats,
): Promise<void> {
  let current: BigIntStats
  try {
    current = await lstat(path)
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return
    throw error
  }
  requireAbandonedLockStage(current, owner.root.information.dev)
  if (!sameIdentity(current, expected)) {
    invalid('ADMISSION_LOCK_STAGE_CHANGED', 'reserved lock stage changed before cleanup')
  }
  await unlink(path)
  await owner.directory.sync()
}

function requireCreatingLockStage(information: BigIntStats, expectedDevice: bigint): void {
  const mode = information.mode & 0o7777n
  if (
    !information.isFile() ||
    information.nlink !== 1n ||
    information.uid !== BigInt(currentEuid()) ||
    information.dev !== expectedDevice ||
    ![0o000n, 0o200n, 0o400n, 0o600n].includes(mode)
  )
    invalid('ADMISSION_LOCK_STAGE_UNSAFE', 'new reserved lock stage has unsafe filesystem identity')
}

function requirePreparedLockStage(
  information: BigIntStats,
  expectedDevice: bigint,
  expectedSize: number,
): void {
  if (
    !information.isFile() ||
    information.nlink !== 1n ||
    information.uid !== BigInt(currentEuid()) ||
    information.dev !== expectedDevice ||
    (information.mode & 0o7777n) !== 0o644n ||
    information.size !== BigInt(expectedSize)
  )
    invalid('ADMISSION_LOCK_STAGE_UNSAFE', 'prepared lock stage has unsafe filesystem identity')
}

function requireAbandonedLockStage(information: BigIntStats, expectedDevice: bigint): void {
  const mode = information.mode & 0o7777n
  if (
    !information.isFile() ||
    information.nlink !== 1n ||
    information.uid !== BigInt(currentEuid()) ||
    information.dev !== expectedDevice ||
    ![0o000n, 0o200n, 0o400n, 0o600n, 0o644n].includes(mode)
  )
    invalid('ADMISSION_LOCK_STAGE_UNSAFE', 'reserved lock stage requires operator repair')
}

function requireVisibleLockFile(information: BigIntStats, expectedDevice: bigint): void {
  if (!information.isFile() || information.nlink !== 1n || information.dev !== expectedDevice) {
    invalid('LOCK_KIND', 'jig.lock must be a single-link regular file on the project filesystem')
  }
  if (information.size > BigInt(JSON_1_LIMITS.bytes))
    invalid('LOCK_INVALID', 'jig.lock exceeds the private lock byte ceiling')
}

async function reacquireCandidateArtifacts(
  packageStoreRoot: PrivateFileLocation,
  candidate: PrivateActivationCandidateArtifactV5,
): Promise<ReacquiredArtifacts> {
  const captures = new Map<string, Awaited<ReturnType<typeof captureStoredPackage>>>()
  const inspections = new Map<string, InspectedPackage>()
  let failure: unknown
  try {
    const snapshotDigests = new Set([
      ...Object.values(candidate.lock.packages).map((entry) => entry.digest),
      ...Object.values(candidate.lock.bindings).flatMap((entry) =>
        Object.values(entry.attachments ?? {}).map((item) => item.digest),
      ),
      ...candidate.candidate.targets.flatMap(({ request }) =>
        Object.values(request.slots).flatMap((route) =>
          route.kind === 'native' &&
          route.native === 'project-evaluation' &&
          route.evaluation !== undefined
            ? [route.evaluation.recipe.digest, route.evaluation.dependencies.digest]
            : [],
        ),
      ),
    ])
    const digests = new Set([
      ...snapshotDigests,
      candidate.candidate.declarationArtifact.package.digest,
      ...Object.values(candidate.candidate.dependencySources ?? {}).map(({ digest }) => digest),
      ...(candidate.candidate.npmPreparation === undefined
        ? []
        : [
            candidate.candidate.npmPreparation.package.digest,
            candidate.candidate.npmPreparation.preparation!.package.digest,
          ]),
      ...candidate.candidate.targets.flatMap((target) =>
        target.disposition.state === 'ready'
          ? [
              target.disposition.execution.package.digest,
              ...(target.disposition.execution.preparation === undefined
                ? []
                : [target.disposition.execution.preparation.package.digest]),
            ]
          : [],
      ),
    ])
    for (const digest of [...digests].sort()) {
      const reference = normalizePackageArtifactRef({ kind: 'flow-package/0', digest })
      if (snapshotDigests.has(digest))
        captures.set(digest, await captureStoredPackage(packageStoreRoot, reference))
      else await inspectStoredPackageFiles(packageStoreRoot, reference)
    }
    for (const [path, expected] of Object.entries(candidate.lock.packages)) {
      const captured = captures.get(expected.digest)
      if (captured === undefined) corrupt(`stored package ${path} was not reacquired`)
      let inspected = inspections.get(expected.digest)
      if (inspected === undefined) {
        inspected = await inspectCapturedPackage(captured)
        inspections.set(expected.digest, inspected)
      }
      requirePackageProjection(path, expected, inspected)
    }
    const verifiedEvaluations = new Set<string>()
    for (const { request, disposition } of candidate.candidate.targets) {
      const inspected = inspections.get(request.package.digest)!
      if (
        !sameBytes(
          canonicalJson(request.attachments),
          canonicalJson(inspected.invocation?.attachments ?? {}),
        ) ||
        !sameBytes(
          canonicalJson(request.artifactResults ?? []),
          canonicalJson(inspected.invocation?.artifactResults ?? []),
        )
      )
        invalid(
          'ADMISSION_ARTIFACT_MISMATCH',
          `stored Package/0 ${request.packagePath} no longer matches its candidate file interface`,
        )
      for (const route of Object.values(request.slots)) {
        if (route.kind !== 'native' || route.native !== 'project-evaluation') continue
        if (route.evaluation === undefined) {
          if (disposition.state === 'ready')
            invalid(
              'ADMISSION_ARTIFACT_MISMATCH',
              'ready evaluation authority lacks its reviewed environment',
            )
          continue
        }
        if (route.grant?.kind !== 'evaluation')
          invalid('ADMISSION_ARTIFACT_MISMATCH', 'reviewed evaluation authority is missing')
        const key = privateDomainDigest('JIG-Retained-Evaluation-Verification/1', {
          evaluation: route.evaluation,
          grant: route.grant,
        } as unknown as JsonValue)
        if (verifiedEvaluations.has(key)) continue
        const recipe = captures.get(route.evaluation.recipe.digest)
        const dependencies = captures.get(route.evaluation.dependencies.digest)
        if (recipe === undefined || dependencies === undefined)
          corrupt('reviewed evaluation operands were not reacquired')
        await verifyPrivateRetainedProjectEvaluation(
          route.evaluation,
          route.grant,
          recipe,
          dependencies,
        )
        verifiedEvaluations.add(key)
      }
    }
    for (const binding of Object.values(candidate.lock.bindings)) {
      for (const expected of Object.values(binding.attachments ?? {}))
        await verifyBoundAttachment(captures.get(expected.digest)!, expected)
    }
  } catch (error) {
    failure = error
  }
  if (failure !== undefined) {
    const cleanup = await disposeCaptures([...captures.values()])
    if (cleanup !== undefined)
      throw new AggregateError([failure, cleanup], 'artifact verification cleanup failed')
    throw failure
  }
  let disposed = false
  return Object.freeze({
    inspection(digest: string): InspectedPackage {
      const inspected = inspections.get(digest)
      if (inspected === undefined) corrupt(`stored package ${digest} has no verified inspection`)
      return inspected
    },
    async dispose(): Promise<void> {
      if (disposed) return
      disposed = true
      const cleanup = await disposeCaptures([...captures.values()])
      if (cleanup !== undefined) throw cleanup
    },
  })
}

function requirePackageProjection(
  path: string,
  expected: PrivateLockPackage,
  inspected: InspectedPackage,
): void {
  let uses: PrivateLockPackage['uses']
  try {
    uses = projectInvocationRequirements(inspected, path)
    // Routing is retained project policy, not a fact derivable from package
    // bytes alone. Revalidate admitted eligibility against those exact routes;
    // an ineligible automatic target may remain inert and be configured by a
    // separate Binding. Never reread project defaults during reacquisition.
    if (
      expected.directRun &&
      !isDirectRunEligible(
        inspected,
        expected.slots === undefined ? undefined : resolveInvocationSlots(uses, expected.slots),
      )
    )
      throw new TypeError('retained direct target no longer qualifies')
  } catch {
    invalid(
      'ADMISSION_ARTIFACT_MISMATCH',
      `stored Package/0 ${path} no longer matches its candidate lock`,
    )
  }
  const observed = {
    digest: inspected.digest,
    directRun: expected.directRun,
    uses,
    ...(inspected.metadata.supports === undefined ? {} : { supports: inspected.metadata.supports }),
    ...(expected.slots === undefined ? {} : { slots: expected.slots }),
  } as unknown as JsonValue
  if (!sameBytes(canonicalJson(observed), canonicalJson(expected as unknown as JsonValue))) {
    invalid(
      'ADMISSION_ARTIFACT_MISMATCH',
      `stored Package/0 ${path} no longer matches its candidate lock`,
    )
  }
}

async function disposeCaptures(
  captures: readonly Awaited<ReturnType<typeof captureStoredPackage>>[],
): Promise<unknown> {
  const failures: unknown[] = []
  for (const captured of [...captures].reverse()) {
    try {
      await captured.dispose()
    } catch (error) {
      failures.push(error)
    }
  }
  return failures.length === 0
    ? undefined
    : new AggregateError(failures, 'Package/0 captures did not all close')
}

function requireCandidateRoot(
  candidate: PrivateActivationCandidateArtifactV5,
  root: PrivateProjectRoot,
): void {
  const expected = candidate.candidate.projectRoot
  if (
    root.information.dev.toString() !== expected.device ||
    root.information.ino.toString() !== expected.inode
  ) {
    invalid('ADMISSION_PROJECT_CHANGED', 'activation candidate belongs to a different project root')
  }
}

async function verifyPathIdentity(
  path: PrivateFileLocation,
  expected: BigIntStats,
  label: string,
  validate?: (information: BigIntStats) => void,
): Promise<void> {
  let current: BigIntStats
  try {
    current = await lstat(path)
  } catch {
    invalid('ADMISSION_STATE_CHANGED', `${label} disappeared during the operation`)
  }
  if (!sameIdentity(current, expected))
    invalid('ADMISSION_STATE_CHANGED', `${label} changed during the operation`)
  validate?.(current)
}

// Apple's system SQLite rejects even the OS /var -> /private/var ancestor alias.
// SQLite still opens a visible pathname with NOFOLLOW; every hierarchy check
// compares it with the held root/state/database and also verifies the requested root.
async function sqliteVisibleRoot(root: PrivateProjectRoot): Promise<string> {
  return process.platform === 'darwin' ? realpath(root.requestedPath) : root.requestedPath
}

async function verifyVisibleHierarchy(
  root: PrivateProjectRoot,
  statePath: string,
  stateInformation: BigIntStats,
  databasePath: string,
  databaseInformation: BigIntStats,
): Promise<void> {
  await root.verify()
  await verifyPathIdentity(
    statePath,
    stateInformation,
    'visible admission state directory',
    (information) => requireStateDirectory(information, root.information.dev),
  )
  await verifyPathIdentity(
    databasePath,
    databaseInformation,
    'visible admission database',
    (information) => requireDatabaseFile(information, stateInformation.dev),
  )
}

async function disposeOperation(
  owner: StateOwner,
  artifacts: ReacquiredArtifacts | readonly ReacquiredArtifacts[] | undefined,
  failure: unknown,
): Promise<void> {
  const cleanup: unknown[] = []
  const owned = artifacts === undefined ? [] : Array.isArray(artifacts) ? artifacts : [artifacts]
  for (const artifact of [...owned].reverse()) {
    try {
      await artifact.dispose()
    } catch (error) {
      cleanup.push(error)
    }
  }
  try {
    await owner.dispose()
  } catch (error) {
    cleanup.push(error)
  }
  if (cleanup.length === 0) return
  if (failure !== undefined) cleanup.unshift(failure)
  throw new AggregateError(cleanup, 'private admission operation and cleanup did not both complete')
}

function requirePrivateActivationPlanningBase(value: unknown): PrivateActivationPlanningSnapshot {
  if (value === null || typeof value !== 'object') {
    throw new TypeError('activation planning base was not captured by protected storage')
  }
  const snapshot = authenticPlanningBases.get(value)
  if (snapshot === undefined) {
    throw new TypeError('activation planning base was not captured by protected storage')
  }
  return snapshot
}

function requirePlanningBaseRoot(
  base: PrivateActivationPlanningSnapshot,
  root: PrivateProjectRoot,
): void {
  if (
    base.projectRoot.device !== root.information.dev.toString() ||
    base.projectRoot.inode !== root.information.ino.toString()
  ) {
    projectBusy('planning base belongs to a different project root')
  }
}

function requirePlanningBaseHeads(
  database: SqliteDatabase,
  base: PrivateActivationPlanningSnapshot,
  candidate: CandidateHeadRow,
  admission: AdmissionHeadRow,
): void {
  const candidateRevision = candidate.revision === null ? null : safeRevision(candidate.revision)
  const candidateDigest =
    candidate.revision === null
      ? null
      : requireCandidateRow(database, candidate.revision).candidate_digest
  const admissionRevision = admission.revision === null ? null : safeRevision(admission.revision)
  const admissionDigest =
    admission.revision === null
      ? null
      : requireAdmissionRow(database, admission.revision).admission_digest
  if (
    candidateRevision !== base.candidate.revision ||
    candidateDigest !== base.candidate.digest ||
    admissionRevision !== base.admission.revision ||
    admissionDigest !== base.admission.digest
  ) {
    projectBusy('activation heads changed while project meaning was acquired')
  }
}

function statement<Row>(database: SqliteDatabase, sql: string): SqliteStatement<Row> {
  return database.query<Row>(sql).safeIntegers(true)
}

function loadSqlite(): SqliteModule {
  try {
    return createRequire(import.meta.url)('bun:sqlite') as SqliteModule
  } catch {
    unavailable('ADMISSION_SQLITE_UNAVAILABLE', "Bun's built-in SQLite module is unavailable")
  }
}

function sqliteFlag(sqlite: SqliteModule, name: string): number {
  const value = sqlite.constants[name]
  if (typeof value !== 'number' || !Number.isSafeInteger(value))
    unavailable('ADMISSION_SQLITE_UNAVAILABLE', `Bun SQLite omitted ${name}`)
  return value
}

function pragmaInteger(database: SqliteDatabase, name: string): bigint | undefined {
  return statement<Record<string, bigint>>(database, `PRAGMA ${name}`).get()?.[name]
}

function safeRevision(value: number | bigint): number {
  const revision = typeof value === 'bigint' ? value : BigInt(value)
  if (revision < 1n || revision > MAX_SAFE_REVISION)
    unavailable('ADMISSION_REVISION_EXHAUSTED', 'private admission candidate revision is exhausted')
  return Number(revision)
}

function requireStoredSize(bytes: Uint8Array, label: string): void {
  if (bytes.byteLength < 1 || bytes.byteLength > MAX_STORED_BYTES) {
    invalid('ADMISSION_RECORD_SIZE', `${label} is outside the private SQLite record byte ceiling`)
  }
}

function copiedBlob(value: unknown, label: string): Uint8Array {
  if (!(value instanceof Uint8Array)) corrupt(`${label} is not a SQLite BLOB`)
  return Uint8Array.from(value)
}

function copiedOptionalBlob(value: unknown, label: string): Uint8Array | null {
  return value === null ? null : copiedBlob(value, label)
}

function requireDigest(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || !DIGEST.test(value))
    throw new TypeError(
      `${label} digest must be sha256: followed by 64 lowercase hexadecimal digits`,
    )
}

function requireWireId(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || value.length > 128 || !WIRE_ID.test(value)) {
    throw new TypeError(`${label} ID is invalid`)
  }
}

function requireProtectedDigest(value: unknown, label: string): asserts value is string {
  try {
    requireDigest(value, label)
  } catch (error) {
    if (error instanceof TypeError) corrupt(`${label} digest is invalid protected state`)
    throw error
  }
}

function requireLockMode(value: unknown): asserts value is 'update' | 'locked' {
  if (value !== 'update' && value !== 'locked')
    throw new TypeError('private activation plan lock mode must be update or locked')
}

async function readBounded(
  handle: FileHandle,
  initialSize: number,
  limit: number,
): Promise<Uint8Array> {
  const capacity = Math.min(limit + 1, initialSize + 1)
  const buffer = new Uint8Array(capacity)
  let offset = 0
  while (offset < capacity) {
    const { bytesRead } = await handle.read(buffer, offset, capacity - offset, offset)
    if (bytesRead === 0) break
    offset += bytesRead
  }
  if (offset > limit || offset !== initialSize)
    invalid('LOCK_CHANGED', 'jig.lock changed size while being read')
  return buffer.subarray(0, offset)
}

function sameIdentity(
  left: { readonly dev: bigint; readonly ino: bigint },
  right: { readonly dev: bigint; readonly ino: bigint },
): boolean {
  return left.dev === right.dev && left.ino === right.ino
}

function sameSnapshot(left: BigIntStats, right: BigIntStats): boolean {
  return (
    sameIdentity(left, right) &&
    left.size === right.size &&
    left.mode === right.mode &&
    left.nlink === right.nlink &&
    left.mtimeNs === right.mtimeNs &&
    left.ctimeNs === right.ctimeNs
  )
}

function decodeProtectedRecord<Value>(label: string, decode: () => Value): Value {
  try {
    return decode()
  } catch (error) {
    if (error instanceof Json1Error || error instanceof TypeError) {
      corrupt(`${label} is not a valid canonical protected value`)
    }
    throw error
  }
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.byteLength === right.byteLength && left.every((byte, index) => byte === right[index])
}

async function pathExists(path: PrivateFileLocation): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return false
    throw error
  }
}

function currentEuid(): number {
  if (process.geteuid === undefined)
    unavailable(
      'ADMISSION_STATE_UNAVAILABLE',
      'private admission requires a POSIX effective owner identity',
    )
  return process.geteuid()
}

function isSqliteBusy(error: unknown): boolean {
  let sqlite: SqliteModule
  try {
    sqlite = loadSqlite()
  } catch {
    return false
  }
  if (!(error instanceof sqlite.SQLiteError)) return false
  const errno = (error as { readonly errno?: number }).errno
  return errno !== undefined && (errno & 0xff) === 5
}

function busy(): never {
  unavailable(
    'ADMISSION_STATE_BUSY',
    'private admission state is busy. Retry the complete operation',
  )
}
function projectBusy(message: string): never {
  unavailable('PROJECT_BUSY', message)
}
function stale(message: string): never {
  unavailable('STALE_PLAN', message)
}
function corrupt(message: string): never {
  invalid('ADMISSION_STATE_CORRUPT', message)
}
function hasCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { readonly code?: unknown }).code === code
  )
}
