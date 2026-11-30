# AGENTS.md: omnidim-mcp-server

Rules for anyone changing this repo, people and coding agents alike.

## What this repo is

`@omnidim-ai/mcp-server`, the npm MCP server for OmniDimension. Users run it with `npx @omnidim-ai/mcp-server` over stdio. It calls `https://omnidim.io/api/v1` with the key in `OMNIDIM_API_KEY`.

[omnidim-mcp-cloud](https://github.com/Omnidim/omnidim-mcp-cloud) is the hosted variant at `mcp.omnidim.io`. Both serve the same tools from the same spec, so a tool rule changed here changes there too.

## Run the checks

```bash
npm ci
npm run typecheck && npm run lint && npm test
OMNIDIM_API_KEY=sk_... npm run inspect
```

CI runs typecheck, lint and the tests on Linux, macOS and Windows. `npm run test:canvas` drives the workflow canvas in a local Chrome.

## Where the tools come from

- `src/index.ts` is generated from the [published OpenAPI spec](https://docs.omnidim.io/openapi.yaml) by `npm run regen`. Never edit it by hand. Each change to the generated code is a named patch in `scripts/regen.mjs`, and each patch has a test.
- Each operation's `x-mcp` block sets its tool title, hints and visibility. Operations that share `merge: {tool, action}` become one tool with an `action` field.
- `src/playbooks.generated.ts` is generated from [Omnidim/skills](https://github.com/Omnidim/skills). Edit the playbooks there.

## Code

- Every behavior change ships with a test.
- No `any`. Parse outside data from `unknown` into a type where it enters.
- No comments. Put the why in a name, a test, an ADR in `docs/adr/` or the commit message. A lint directive names its rule.
- User-facing strings (README, errors, `.env.example`) carry no marketing words and no em dashes. Every URL in them must exist: API keys are at `https://omnidim.io/api-management`, authentication docs at `https://docs.omnidim.io/docs/get-started/authentication`.

## Pull requests and releases

- PRs are squash-merged, so the PR title becomes the commit and the changelog line. Write it as a conventional commit a user can read: `feat:` lands under Added, `fix:` under Fixed, `perf:` under Changed. `ci`, `test`, `build`, `docs`, `chore` and `refactor` stay out of the changelog. The `pr-title` check refuses other formats.
- Never edit `CHANGELOG.md` or a version number by hand. release-please writes both.
- Merging the release PR publishes to npm and the MCP Registry. The flow is in `docs/adr/0001-release-flow.md`.
