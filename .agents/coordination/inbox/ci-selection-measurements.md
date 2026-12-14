# Measure CI selection before finer optimizations

Start with the existing **CI performance observations** report. It compares
passing PR groups with full and omitted host scope. Its JSON keeps runner wait,
runner time, candidate freeze, host setup, and scope and plan time.
Use `affected-report.json` from both host checks to identify the verified source and change class.
Check the source against CI's combined execution evidence. Match workflow run IDs and attempt numbers before comparing timings.

Use the complete display-package PRs as a baseline for evaluating narrower native checks.
For each proposed exclusion, compare a selective diagnostic with a fresh complete audit of the same PR merge.
Record both outcomes, PR latency, runner wait, runner minutes, candidate freeze, host setup, and audit overhead.
Include failures and incomplete samples in the record. Require reviewed input ownership and fresh full audits before enabling an exclusion.
The affected checks must still require the appropriate observed execution.

After measuring remaining cost, triage integrity-verified download reuse,
same-profile preparation reuse, or finer presentation/build isolation. Preserve
ordinary workspace builds, cold installed consumers, native execution and residue
checks. Observed per-test dependencies, passing-result caches and a build-system
migration require separate evidence of complete inputs and worthwhile savings.

This records deferred investigation, not authorization or a release requirement.
