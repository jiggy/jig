import { ProjectAdministrationError } from '../administration/project.js'
import { CheckError } from '../diagnostics.js'
import type { CapturedPackage } from '../package/capture.js'
import { captureOpenedAuthorClosure } from '../project/author-module.js'
import { captureDeclarationSource } from '../project/declaration-source.js'
import { inspectFlowSource } from '../project/flow-source.js'
import { captureGrantSource } from '../project/grant-source.js'
import { captureProjectJigRequirement } from '../project/jig-version.js'
import { captureAuthorSource } from '../project/retained-author-closure.js'
import type { PrivateProjectRoot } from '../project/root.js'
import type { PrivateActivationCandidateArtifactV5 } from './activation-admission.js'
import { captureBoundAttachments } from './bound-attachments.js'
import { capturePrivateBunWorkspace } from './bun-workspace-capture.js'
import { captureDependencyFlowMetadata } from './dependency-flows.js'

export async function requireReviewedProjectSource(
  root: PrivateProjectRoot,
  candidate: PrivateActivationCandidateArtifactV5,
  signal: AbortSignal,
  sourceRoots?: readonly string[],
): Promise<void> {
  try {
    if (await reviewedProjectSourceMatches(root, candidate, signal, sourceRoots)) return
  } catch (error) {
    if (
      !(error instanceof CheckError) ||
      (error.kind !== 'invalid' &&
        error.code !== 'PROJECT_SOURCE_CHANGED' &&
        error.code !== 'PACKAGE_SOURCE_CHANGED')
    )
      throw error
  }
  throw new ProjectAdministrationError('STALE_PLAN', 'working source changed after capture')
}

/** Reobserve input to the retained review without evaluating, resolving or writing. */
export async function reviewedProjectSourceMatches(
  root: PrivateProjectRoot,
  { candidate, lock }: PrivateActivationCandidateArtifactV5,
  signal: AbortSignal,
  sourceRoots?: readonly string[],
): Promise<boolean> {
  const requirement = await captureProjectJigRequirement(root)
  const bindings = await captureDeclarationSource(root, candidate.source.bindings)
  const grants = await captureGrantSource(root, candidate.source.grants)
  const closure = await captureOpenedAuthorClosure(root, [
    'jig.ts',
    ...bindings.members.map(({ projectPath }) => projectPath),
  ])
  try {
    if (closure.closureDigest !== candidate.declarationArtifact.closureDigest) return false
    const declarations = await captureAuthorSource(closure, grants.contents)
    try {
      if (declarations.digest !== candidate.declarationArtifact.package.digest) return false
    } finally {
      await declarations.dispose()
    }
  } finally {
    closure.dispose()
  }
  signal.throwIfAborted()

  const expectedFlows = new Set(Object.keys(candidate.flowFingerprints))
  const prepared = new Map(
    candidate.targets.flatMap(({ request, disposition }) =>
      disposition.state === 'ready' && disposition.execution.preparation !== undefined
        ? [[request.packagePath, disposition.execution.preparation.sourceDigest] as const]
        : [],
    ),
  )
  const configured = candidate.source.flows
  let matches = true
  await inspectFlowSource(
    root,
    configured?.kind === 'members'
      ? { kind: 'members', paths: configured.paths.filter((path) => !path.startsWith('npm:')) }
      : configured,
    async (path, fingerprint, capture) => {
      signal.throwIfAborted()
      if (!expectedFlows.delete(path)) matches = false
      const dependencySource = prepared.get(path)
      if (
        !matches ||
        (fingerprint === candidate.flowFingerprints[path] && dependencySource === undefined)
      )
        return
      const standalone =
        fingerprint === candidate.flowFingerprints[path] &&
        dependencySource === lock.packages[path]!.digest &&
        candidate.dependencySources?.[path] === undefined
      // When the reviewed standalone package is unchanged, only the manifest
      // is needed to rule out newly selected ancestor workspace membership.
      const source = await capture(standalone)
      try {
        matches =
          (standalone || source.digest === lock.packages[path]!.digest) &&
          (dependencySource === undefined ||
            (await matchesPreparation(path, source, dependencySource, standalone)))
      } finally {
        await source.dispose()
      }
    },
  )
  if (!matches || expectedFlows.size !== 0) return false
  if (candidate.npmPreparation !== undefined) {
    const metadata = await captureDependencyFlowMetadata(root)
    try {
      if (
        !(await matchesPreparation(
          '',
          metadata,
          candidate.npmPreparation.preparation!.sourceDigest,
        ))
      )
        return false
    } finally {
      await metadata.dispose()
    }
  }

  const attachments = new Map<string, string>()
  for (const { request } of candidate.targets) {
    for (const attachment of Object.values(request.boundAttachments ?? {}))
      attachments.set(attachment.source, attachment.digest)
    for (const route of Object.values(request.slots))
      if (route.kind === 'native' && route.grant?.kind === 'evaluation' && route.evaluation)
        attachments.set(route.grant.recipe, route.evaluation.recipe.digest)
  }
  for (const [source, digest] of attachments) {
    signal.throwIfAborted()
    if ((await captureBoundAttachments(root, { source })).source!.digest !== digest) return false
  }
  await bindings.verify()
  await grants.verify()
  await requirement.verify()
  await root.verify()
  signal.throwIfAborted()
  return true

  async function matchesPreparation(
    path: string,
    captured: CapturedPackage,
    digest: string,
    standalone = false,
  ) {
    const workspace = await capturePrivateBunWorkspace({
      projectRoot: root,
      packagePath: path,
      captured,
      signal,
      ...(sourceRoots === undefined ? {} : { sourceRoots }),
    })
    try {
      return standalone
        ? workspace === undefined
        : (workspace?.captured ?? captured).digest === digest
    } finally {
      await workspace?.captured.dispose()
    }
  }
}
