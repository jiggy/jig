# ---------------------------------------------------------------------------- #
#                                   MODULES                                    #
# ---------------------------------------------------------------------------- #

mod agent "packages/agent-method/justfile"
mod acp "packages/agent-acp/justfile"
mod reporting "packages/reporting/justfile"
mod python_reporting "packages/jiggy-reporting/justfile"
mod display_model "packages/display-model/justfile"
mod display_web "packages/display-web/justfile"
mod display_tui "packages/display-tui/justfile"
mod jig "packages/jig/justfile"
mod site "site/justfile"

# ---------------------------------------------------------------------------- #
#                                   COMMANDS                                   #
# ---------------------------------------------------------------------------- #

# Show repository and package tasks (Just 1.43.1 or newer)
@default:
    just --list --list-submodules

# Build the TypeScript packages
build: jig::build

# Format only the requested paths, or the repository when omitted
[positional-arguments]
@format *paths:
    bun x --no-install biome format --write --files-ignore-unknown=true --no-errors-on-unmatched "$@"

# Synchronize committed installable-skill references from canonical documentation
@sync-skills:
    node scripts/sync-skills.mjs

# Record package release intent without editing numeric versions
[positional-arguments]
@changeset *args:
    node node_modules/@changesets/cli/bin.js "$@"

# Preview pending package versions and their dependency closure
@release-plan:
    node scripts/release/cli.mjs plan

# Generate versions, changelogs and derived pins for the maintained release PR
@release-version:
    node scripts/release/cli.mjs version

# ---------------------------------------------------------------------------- #
#                                    CHECKS                                    #
# ---------------------------------------------------------------------------- #

# Check formatting, lint, and imports without writing
[positional-arguments]
@biome-check *paths:
    bun x --no-install biome check --files-ignore-unknown=true --no-errors-on-unmatched "$@"

# Lint without writing
[positional-arguments]
@lint *paths:
    bun x --no-install biome lint --files-ignore-unknown=true --no-errors-on-unmatched "$@"

# Check installable-skill references without writing
@check-skills:
    node scripts/sync-skills.mjs --check

# Validate release coverage against an explicit Git baseline
[positional-arguments]
@release-check base:
    node scripts/release/cli.mjs check --base "$1"

# Run named local test files, or the complete portable and protocol suites
[positional-arguments]
@test *files:
    bun --no-env-file scripts/preflight.ts tests "$@"

# Check every example's source against the current frozen package archives
@test-example-source:
    bun --no-env-file scripts/preflight.ts source --targets source-applications

# Run every original example end to end on a qualified Linux host with frozen archives
@test-examples:
    bun test packages/jig/test/linux-host/example-smoke.test.ts

# Run the installed operational baseline with its documented host prerequisites
@test-baseline:
    bun scripts/test-operational-baseline.ts

# Run development, host-coverage, and release-automation checks
@test-tooling:
    node --test scripts/ci/*.test.mjs scripts/release/*.test.mjs scripts/experiments/visual-flows/*.test.mjs
    bun test scripts/development-shell.test.ts scripts/new-worktree.test.ts scripts/justfile.test.ts scripts/preflight.test.ts scripts/example-dependency-versions.test.ts scripts/check-example-project.test.ts scripts/agent-candidate.test.ts scripts/operational-baseline-checks.test.ts scripts/test-release-applications.test.ts

# Fast preflight check for runtime qualification (~20 seconds)
@qualify-check:
    just check-skills
    node --test scripts/ci/build-candidates.test.mjs scripts/ci/npm-candidate-preflight.test.mjs
    bun test --timeout 15000 packages/jig/test/portable/installed-launcher.test.ts packages/jig/test/portable/jig-development-build.test.ts

# Build and check locally, including native regression tests on supported Macs
@preflight:
    bun scripts/preflight.ts

# Run selected complete CI source stages with resolved local tools and no native host allocation
[positional-arguments]
@test-source *args:
    bun --no-env-file scripts/preflight.ts source "$@"

# Exercise real npm publication and retries against an isolated disposable registry
@test-release-rehearsal:
    node scripts/release/rehearse.mjs

# Freeze and qualify an ordinary Agent package from clean Git source
[positional-arguments]
@agent-candidate kind destination:
    bun scripts/build-agent-candidate.ts "$1" "$2"
