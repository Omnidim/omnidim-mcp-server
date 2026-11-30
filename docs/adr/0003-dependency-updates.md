# 0003. Dependabot batches weekly and auto-merges only non-major bumps

## Context

One PR per package per week buries reviewers. Packages that must move together fail when split. CI passing does not mean a major upgrade is wanted: TypeScript 7 compiled and still refused to emit without an explicit `rootDir`.

## Decision

- Dependabot opens one grouped PR per week per ecosystem. Majors are grouped separately, so one major cannot hold back the routine bumps.
- `dependabot-auto-merge.yml` auto-merges non-major groups only. `fetch-metadata` reports the highest bump in a group, so a group with one major waits for a person.
- Auto-merge waits on the required checks and never overrides a red one.
- Two majors are held:
  - **zod 4** renames `.errors` to `.issues` and reshapes error types, and the affected code is generated. It moves when the generator emits zod 4 output.
  - **TypeScript 6** drops the automatic Node types. The fix is small, but the upgrade gains nothing yet.

## Consequences

- Routine bumps land without a person. Majors always get a review.
- Branch protection with required checks is what makes this safe, not the workflow.
