import type { NativeAcpClient } from '../project/grants.js'
import { DEPENDENCY_PREPARATION_LIMIT_POLICY } from '../project/limits.js'
import {
  inspectPrivateRunApproval,
  type PrivateInspectionEnvironmentCheck,
} from './activation-admission-store.js'
import { privateActivationTargetKey } from './activation-planning.js'
import { inspectPrivateBunDirectIdentity } from './bun-direct-run.js'
import { PRIVATE_BUN_HTTPS_PROXY_ENV } from './bun-native-preparation-protocol.js'
import {
  inspectPrivateExecutionBackendSupport,
  type PrivateExecutionBackend,
} from './execution-backend.js'
import { openPrivateHttpGrants } from './http-grants.js'
import { excludePrivateVerificationProject } from './installation-verification.js'
import {
  openPrivateInstalledBunSupport,
  type PrivateInstalledBunLocation,
} from './installed-bun-support.js'
import { PrivateLinuxCgroupBackend } from './linux-rootless-backend.js'
import { PrivateMacosBackend } from './macos-native-backend.js'
import { openPrivateAcpResources } from './private-acp-resources.js'
import {
  privateDetectedAgentAlternatives,
  qualifyPrivateProjectAcpResources,
} from './project-resource-qualification.js'
import type { PrivateProjectSessionHost } from './project-session-controller.js'
import { PRIVATE_AGENT_PREFERENCE_ENV } from './review-agent-setup.js'
import { reviewedProjectSourceMatches } from './reviewed-project-source.js'
import { PRIVATE_DEFAULT_ROOT_RUN_TIMEOUT_MS } from './root-run-timeout-policy.js'

export async function inspectPrivateInstalledRunApproval(
  location: PrivateInstalledBunLocation,
  environment: Readonly<Record<string, string | undefined>>,
  directory: string,
  signal: AbortSignal,
) {
  return inspectPrivateRunApproval(directory, async (root, artifact) => {
    const { candidate, lock } = artifact
    if (
      candidate.usedAgentPreference &&
      environment[PRIVATE_AGENT_PREFERENCE_ENV] !== lock.agentOverride
    )
      return false
    if (!(await reviewedProjectSourceMatches(root, artifact, signal))) return false
    const host = await openPrivateInstalledBunHost(location, environment, directory)
    const support = await inspectPrivateExecutionBackendSupport(host.backend)
    if (support.digest !== candidate.mechanismDigest) return false
    const needsQualification = candidate.targets.some(
      ({ disposition }) =>
        disposition.state === 'unavailable' && disposition.code === 'RUNTIME_UNAVAILABLE',
    )
    const failures = needsQualification
      ? await qualifyPrivateProjectAcpResources({
          requests: candidate.targets.map(({ request }) => request),
          resources: host.acpResources,
          installedSupport: host.installedBunSupport,
          featureFailures: new Map(
            candidate.targets.flatMap(({ request, disposition }) =>
              disposition.state === 'unavailable' && disposition.code === 'FEATURE_UNAVAILABLE'
                ? [
                    [
                      privateActivationTargetKey(request.target),
                      disposition.evidenceDigests[0]!,
                    ] as const,
                  ]
                : [],
            ),
          ),
          signal,
        })
      : undefined
    for (const { request, disposition } of candidate.targets) {
      signal.throwIfAborted()
      const observed = failures?.get(privateActivationTargetKey(request.target))
      if (disposition.state === 'unavailable') {
        if (
          disposition.code === 'RUNTIME_UNAVAILABLE' &&
          observed?.evidenceDigests[0] !== disposition.evidenceDigests[0]
        )
          return false
        continue
      }
      if (observed !== undefined) return false
      const identity = await inspectPrivateBunDirectIdentity(
        {
          request,
          execution: disposition.execution,
          installedSupport: host.installedBunSupport,
          httpGrants: host.httpGrants,
          acpResources: host.acpResources,
        },
        support,
      )
      if (
        identity.digest !== disposition.recipeDigest ||
        identity.observationDigest !== disposition.observationDigest
      )
        return false
    }
    return true
  })
}

/** Read-only comparison against the same resource-aware identity used by planning. */
export function privateInstalledEnvironmentCheck(
  location: PrivateInstalledBunLocation,
  environment: Readonly<Record<string, string | undefined>>,
  projectDirectory: string,
): PrivateInspectionEnvironmentCheck {
  const operatorEnvironment = Object.freeze({ ...environment })
  let evidence:
    | Promise<{
        host: PrivateProjectSessionHost
        support: Awaited<ReturnType<typeof inspectPrivateExecutionBackendSupport>>
      }>
    | undefined
  return async (target) => {
    if (target.disposition.state !== 'ready') return 'unchecked'
    evidence ??= (async () => {
      const host = await openPrivateInstalledBunHost(
        location,
        operatorEnvironment,
        projectDirectory,
      )
      return { host, support: await inspectPrivateExecutionBackendSupport(host.backend) }
    })()
    const { host, support } = await evidence
    const identity = await inspectPrivateBunDirectIdentity(
      {
        request: target.request,
        execution: target.disposition.execution,
        installedSupport: host.installedBunSupport,
        httpGrants: host.httpGrants,
        acpResources: host.acpResources,
      },
      support,
    )
    return identity.digest === target.disposition.recipeDigest &&
      identity.observationDigest === target.disposition.observationDigest
      ? 'environment-matches'
      : 'review-required'
  }
}
/** Open the one fixed installed alpha host. This is not a public host SPI. */
export async function openPrivateInstalledBunHost(
  location: PrivateInstalledBunLocation,
  environment: Readonly<Record<string, string | undefined>> = process.env,
  projectDirectory: string = process.cwd(),
  onStage?: (stage: string) => void,
): Promise<PrivateProjectSessionHost> {
  const operatorEnvironment = Object.freeze({ ...environment })
  const { backend, installedSupport: installedBunSupport } =
    await openPrivateInstalledDeclarationEvaluator(location, projectDirectory)
  onStage?.('Preparing operator resource configuration')
  return Object.freeze({
    backend,
    installedBunSupport,
    dependencyHttpsProxy: operatorEnvironment[PRIVATE_BUN_HTTPS_PROXY_ENV],
    dependencyLimitEnvironment: Object.freeze(
      Object.fromEntries(
        Object.values(DEPENDENCY_PREPARATION_LIMIT_POLICY.environment).map((name) => [
          name,
          operatorEnvironment[name],
        ]),
      ),
    ),
    runTimeoutMs: PRIVATE_DEFAULT_ROOT_RUN_TIMEOUT_MS,
    readAgentPreference: () => operatorEnvironment[PRIVATE_AGENT_PREFERENCE_ENV],
    detectAgentAlternatives: (selected: readonly NativeAcpClient[]) =>
      privateDetectedAgentAlternatives(operatorEnvironment, projectDirectory, selected),
    acpResources: openPrivateAcpResources(
      installedBunSupport,
      operatorEnvironment,
      projectDirectory,
    ),
    httpGrants: (() => {
      try {
        return openPrivateHttpGrants(operatorEnvironment)
      } catch {
        return undefined
      }
    })(),
  })
}

/** Fixed contained evaluator only; no provider/client configuration or project state. */
export async function openPrivateInstalledDeclarationEvaluator(
  location: PrivateInstalledBunLocation,
  projectDirectory: string,
) {
  await excludePrivateVerificationProject(projectDirectory)
  const installedBunSupport = await openPrivateInstalledBunSupport(location)
  let backend: PrivateExecutionBackend
  if (installedBunSupport.platform === 'linux-x64-glibc') {
    backend = new PrivateLinuxCgroupBackend({
      bunPath: installedBunSupport.executablePath,
      bunHostLibraryPath: installedBunSupport.hostLibraryDirectory,
      supervisorPath: installedBunSupport.supervisorPath,
    })
  } else {
    if (installedBunSupport.launcherPath === null)
      throw new Error('installed macOS execution launcher is unavailable')
    backend = new PrivateMacosBackend({
      bunPath: installedBunSupport.executablePath,
      supervisorPath: installedBunSupport.supervisorPath,
      launcherPath: installedBunSupport.launcherPath,
    })
  }
  return { backend, installedSupport: installedBunSupport }
}
