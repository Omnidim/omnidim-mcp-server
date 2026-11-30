# 0001. Merging the release PR publishes to npm and the MCP Registry

## Context

A published version must come from a tested commit on `main`, with no long-lived publish token in the repo.

## Decision

- PRs are squash-merged, so the PR title becomes the commit. release-please writes the changelog from those commits, so `pr-title.yml` requires a conventional-commit title.
- release-please keeps one release PR open. Merging it makes `ci.yml` tag the version and create the GitHub release, which unlocks the `publish` job.
- `publish` uses npm trusted publishing: the job's OIDC identity authenticates, so no npm token exists. That needs Node 22.14 or later and npm 11.5.1 or later.
- After npm, `registry-publish.yml` publishes `server.json` to the MCP Registry. The registry checks the npm package's `mcpName` and refuses a version npm does not list yet, so the job waits until npm lists it. The `io.github.Omnidim` namespace is proven by the repo's OIDC identity, so no stored token expires. The job can also run by hand to republish the version on `main`.
- CI runs on Linux, macOS and Windows, because setup writes a different client config path on each.

## Consequences

- Only a release PR merge publishes. The maintainers team approves it.
- A registry failure never blocks the npm release, and the registry job can be rerun alone.
