# 07 · Final checks and audit

**Problem:** the whole test suite has not passed in a single run on the final code, and the final `crit` audit was not run.

**State**

- The last full run, before the fixes, passed 1,677 of 1,711 tests. The 34 failures were in six files: 28 from a missing test stub, 4 from wording that had been replaced, and 2 timeouts on a busy computer.
- After the test fixes, each of those six files passed completely on its own.
- The gap 01 code came later. Its own tests and `workflow-usability` (33 tests) pass, as do the type check, the translation check (884 messages) and lint of the changed areas. No other test files were rerun after it.

## To do

1. Close other heavy programs; timeouts came from a computer with under 1 GB of free memory.
2. Run `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run test:architecture`, `pnpm run check:translations` and `node scripts/generate-tokens.mjs --check`.
3. If a test times out, rerun that file alone with `--testTimeout=400000` before treating it as a bug.
4. Run `/crit` once on the interruption and Do Not Disturb changes.
5. Update the "Automated" row in `docs/live-interruptions-2026-12-14.md`. It still describes the earlier run.

**Done when:** one complete run passes on the final code and the audit has no open findings.
