import { CheckError } from '../diagnostics.js'
import { type CapturedPackage, createCapturedPackage } from '../package/capture.js'
import type { DependencyPreparationOutputLimits } from '../project/limits.js'
import {
  assertPrivateBunExecutionLayoutFiles,
  type PrivateBunExecutionArtifact,
  privateBunExecutionArtifact,
} from './bun-execution-layout.js'
import type {
  PrivatePreparedBunPackage,
  preparePrivateBunPackage,
} from './bun-native-preparation.js'
import type { PrivateBunPreparationBudget } from './bun-native-preparation-budget.js'
import {
  type PrivateBunPackageInput,
  requirePrivateBunResolutionPermission,
} from './bun-package-input.js'
import {
  assemblePrivateBunExecution,
  assertPrivateBunReusedOutputLimits,
  capturePrivateBunDependencies,
  privateBunPreparationInputs,
  requirePrivateBunDependencyFiles,
} from './bun-preparation-evidence.js'
import type { PrivateBunWorkspace } from './bun-workspace-capture.js'
import type { PrivateFileLocation } from './descriptor-files.js'
import {
  captureStoredPackage,
  inspectStoredPackageFiles,
  publishCapturedPackage,
} from './package-artifact-store.js'
import { privateProfileInstant, privateProfileSpan } from './private-profile.js'

interface PrivateReviewedBunPreparation extends PrivatePreparedBunPackage {
  readonly execution: PrivateBunExecutionArtifact
  readonly fresh: boolean
}

/** Reuse installation bytes only after fresh capture and current support checks. */
export async function reviewPrivateBunPreparation(input: {
  readonly source: CapturedPackage
  readonly workspace: PrivateBunWorkspace | undefined
  readonly classification: Exclude<PrivateBunPackageInput, { state: 'direct' }>
  readonly supportDigest: string
  readonly previous: PrivateBunExecutionArtifact | undefined
  readonly store: PrivateFileLocation
  readonly limits: DependencyPreparationOutputLimits
  readonly maxPreparations: number
  readonly budget: PrivateBunPreparationBudget
  readonly path: string
  readonly allowResolutionNetwork: () => boolean | Promise<boolean>
  readonly prepare: (allowResolutionNetwork: boolean) => ReturnType<typeof preparePrivateBunPackage>
  readonly beforePrepare: (unlocked: boolean) => void | Promise<void>
  readonly validate?: (
    captured: CapturedPackage,
    layout: PrivatePreparedBunPackage['layout'],
  ) => Promise<void>
}): Promise<PrivateReviewedBunPreparation> {
  const { source, workspace, previous, store, budget, limits } = input
  budget.signal.throwIfAborted()
  const inputs = await privateBunPreparationInputs({
    captured: source,
    ...(workspace === undefined ? {} : { workspace }),
    supportDigest: input.supportDigest,
  })
  const evidence = previous?.preparation
  if (previous !== undefined && evidence?.inputDigest === inputs.digest) {
    // Both durable operands must still exist and verify, even when no assembly is needed.
    const layout = previous.layout
    if (evidence.sourceDigest === source.digest) {
      requirePrivateBunDependencyFiles(
        await verifyRetained(() => inspectStoredPackageFiles(store, evidence.package)),
      )
      const captured = await verifyRetained(() => captureStoredPackage(store, previous.package))
      try {
        budget.signal.throwIfAborted()
        assertPrivateBunExecutionLayoutFiles(layout, captured.files)
        assertPrivateBunReusedOutputLimits(captured.files, layout, limits)
        privateProfileInstant('dependency-reuse')
        return { captured, layout, execution: previous, fresh: false }
      } catch (error) {
        await captured.dispose()
        throw error
      }
    }

    await verifyRetained(() => inspectStoredPackageFiles(store, previous.package))
    const dependencies = await verifyRetained(() => captureStoredPackage(store, evidence.package))
    let assembled: CapturedPackage | undefined
    let retained = false
    try {
      const output = await privateProfileSpan('dependency-assembly', () =>
        assemblePrivateBunExecution({
          source,
          dependencyLimits: limits,
          sourcePaths: inputs.sourcePaths,
          dependencies,
          layout,
        }),
      )
      assembled = output
      budget.signal.throwIfAborted()
      await input.validate?.(output, layout)
      const execution = privateBunExecutionArtifact(
        await publishCapturedPackage(store, output),
        layout,
        { ...evidence, sourceDigest: source.digest },
      )
      const captured = createCapturedPackage(
        'fresh Bun execution image',
        output.files,
        output.digest,
        {
          stream: (path, maximum) => output.stream(path, maximum),
          async dispose() {
            try {
              await output.dispose()
            } finally {
              await dependencies.dispose()
            }
          },
        },
      )
      privateProfileInstant('dependency-reuse')
      retained = true
      return { captured, layout, execution, fresh: false }
    } finally {
      if (!retained) {
        try {
          await assembled?.dispose()
        } finally {
          await dependencies.dispose()
        }
      }
    }
  }

  const unlocked = input.classification.state === 'unlocked'
  const allowed = unlocked && (await input.allowResolutionNetwork())
  budget.signal.throwIfAborted()
  requirePrivateBunResolutionPermission(input.classification, allowed)
  budget.reserve(source.digest, input.path, input.maxPreparations)
  await input.beforePrepare(unlocked)
  budget.signal.throwIfAborted()
  const prepared = await privateProfileSpan('dependency-preparation', () => input.prepare(allowed))
  try {
    await input.validate?.(prepared.captured, prepared.layout)
    budget.retain(prepared.captured, Buffer.byteLength(JSON.stringify(prepared.layout)))
    const dependencies = await capturePrivateBunDependencies(prepared.captured, inputs.sourcePaths)
    try {
      const execution = privateBunExecutionArtifact(
        await publishCapturedPackage(store, prepared.captured),
        prepared.layout,
        {
          inputDigest: inputs.digest,
          sourceDigest: source.digest,
          package: await publishCapturedPackage(store, dependencies),
        },
      )
      return { ...prepared, execution, fresh: true }
    } finally {
      await dependencies.dispose()
    }
  } catch (error) {
    await prepared.captured.dispose()
    throw error
  }
}

async function verifyRetained<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  } catch (error) {
    if (
      error instanceof CheckError &&
      ['PACKAGE_ARTIFACT_MISSING', 'PACKAGE_ARTIFACT_CORRUPT'].includes(error.code)
    )
      throw new CheckError(
        'unavailable',
        'PACKAGE_BUN_APPROVED_PREPARATION_DAMAGED',
        'approved dependency preparation is missing or damaged',
        'package.json',
      )
    throw error
  }
}
