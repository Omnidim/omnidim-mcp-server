# 0002. The spec regen bot opens a PR that merges itself once its checks pass

## Context

The tool registry is generated from the published OpenAPI spec. A new operation in the spec becomes a tool every agent can call. Adding a capability to an agent surface is a decision, not a refresh.

## Decision

- The spec repo dispatches `spec-regen.yml` on merge. `spec-drift.yml` runs weekly as a backstop, because GitHub disables a scheduled workflow after 60 days without repo activity. The drift check stays out of `ci.yml`, so PR runs stay offline.
- The regen opens a pull request and stops. It has no test step: the PR runs `ci.yml` on every supported platform, so a regen that breaks something arrives as a red PR, not as no PR.
- The PR is opened by the bot app, not `GITHUB_TOKEN`, because a PR opened with `GITHUB_TOKEN` runs no checks.
- Before regenerating, it records which tools exist, so the PR says what changed in capability rather than diff size.
- Every regen PR sets itself to auto-merge, which still waits on the required checks. If the regen adds or removes an operation, the PR title says `EXPOSURE CHANGE` and the run opens an `exposure-change` issue that names the tools. Changed 2026-12-21 (Alok): the API only grows, by the rule that no change breaks a current API user, so a person holding each new tool only kept agents behind the API.
- A regen that fails before opening a PR opens one issue and reuses it until it is closed. A red run nobody watches is how the spec drifted before.

## Consequences

- Agents gain a new capability as soon as its spec change is published, with no person merging it. Each change leaves an issue, so a person sees what agents got. To keep an operation off, set `x-mcp: {hidden: "<reason>"}` on it in the spec source.
- Branch protection with required checks is what makes the auto-merge safe. Removing the required checks removes that safety.
