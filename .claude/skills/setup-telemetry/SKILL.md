---
name: setup-telemetry
description: How `npx @omnidim-ai/mcp-server setup` reports where people stop (setup funnel telemetry). Use when the setup funnel looks wrong in Grafana, when setup_started is high but setup_key_result is low, when adding or renaming a setup event or outcome, when setup hangs in a non-interactive shell or AI agent, or when a Ctrl+C / SIGINT / SIGTERM during setup exits with the wrong code.
---

# Setup funnel telemetry

`src/setup.ts` runs the wizard; `src/telemetry.ts` sends the events to `https://mcp.omnidim.io/api/telemetry/event`
(receiver: omnidim-mcp-cloud `app/routes/telemetry.py`, which accepts only the event names in its `TelemetryEvent.event`
list; `outcome` (32 chars) and `phase` (16 chars) are free strings on any event, so new values need no server change).

## Behaviour

| Where setup stops | Event sent | Exit code |
|---|---|---|
| Start | `setup_started` | |
| Saved key reused / new key accepted | `setup_key_result` `reused` / `entered` | |
| Three empty or rejected tries | `setup_key_result` `rejected_401`, `network_error`, `server_error` or `aborted` | 1 |
| Ctrl+C (raw terminal), SIGINT or SIGTERM at the key prompt | `setup_key_result` `interrupted` | 130 / 143 |
| stdin is not a terminal and no line arrives in 5 s (an AI agent's shell, CI) | `setup_key_result` `no_tty`, prints the manual `claude mcp add` command | 1 |
| SIGINT/SIGTERM at "Install for all?" | `setup_finished` `outcome: interrupted`, `phase: client_confirm` | 130 / 143 |
| Per client install | `setup_client_result` | |
| Done | `setup_finished` counts, then `install` | 0 |

On an interruption the event is flushed for at most 1.5 s before exiting. The setup branch in `src/index.ts`
(generated; patch lives in `scripts/regen.mjs`) removes the MCP server's own SIGINT/SIGTERM `cleanup` handler first,
otherwise it would send `session_end` and exit 0 during setup. A piped key (`echo $KEY | npx ... setup`) still works.

## Operate

- Change: edit `src/setup.ts`; for the `src/index.ts` setup branch edit the template in `scripts/regen.mjs` and the
  generated file the same way. Tests: `tests/setup-flow.test.ts` (flow, mocks), `tests/session-exit.test.ts`
  (built binary exit codes). Run `npm run build && npx vitest run tests/setup-flow.test.ts tests/session-exit.test.ts`.
- Verify in prod (Grafana, Loki): `{service="omni-mcp-cloud"} | json | event=~"setup_.*"`; funnel by outcome:
  `sum by (event, outcome, phase) (count_over_time({service="omni-mcp-cloud"} |~ "setup_" | json | event=~"setup_.*" [7d]))`.
  Before this change: 638 installs sent `setup_started` in 30 days and 1 sent `setup_key_result`.
- Revert: revert the PR; the receiver needs no change either way.
