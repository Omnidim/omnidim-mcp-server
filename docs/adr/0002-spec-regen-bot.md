# 0002. The spec regen bot opens a PR and never adds a tool on its own

## Context

The tool registry is generated from the published OpenAPI spec. A new operation in the spec becomes a tool every agent can call. Adding a capability to an agent surface is a decision, not a refresh.

## Decision

- The spec repo dispatches `spec-regen.yml` on merge. `spec-drift.yml` runs weekly as a backstop, because GitHub disables a scheduled workflow after 60 days without repo activity. The drift check stays out of `ci.yml`, so PR runs stay offline.
- The regen opens a pull request and stops. It has no test step: the PR runs `ci.yml` on every supported platform, so a regen that breaks something arrives as a red PR, not as no PR.
- The PR is opened by the bot app, not `GITHUB_TOKEN`, because a PR opened with `GITHUB_TOKEN` runs no checks.
- Before regenerating, it records which tools exist, so the PR says what changed in capability rather than diff size.
- If the regen adds or removes an operation, the PR title says `EXPOSURE CHANGE` and the PR stays open for a person. Otherwise it sets itself to auto-merge, which still waits on the required checks.
- A regen that fails before opening a PR opens one issue and reuses it until it is closed. A red run nobody watches is how the spec drifted before.

## Consequences

- No agent gains or loses a capability without a person merging it.
- Branch protection with required checks is what makes the auto-merge safe. Removing the required checks removes that safety.
