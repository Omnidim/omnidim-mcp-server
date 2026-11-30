# 0006. How setup, logs, updates and telemetry behave on a user's machine

## Context

The server runs on the user's machine, on any OS, inside clients we do not control. Its stdout is the JSON-RPC channel, and users paste its logs into public issues.

## Decision

- **Setup detects an app by its directory or binary, not its config file**, because a fresh install has no config yet. An empty or non-object config file is treated as a new one.
- **Host paths are injected**, so tests simulate every OS without touching the real machine.
- **VS Code gets `servers` with a `type` field.** Its config schema differs from the other clients.
- **`claude mcp add` gets the server name before `-e`**, because the variadic `-e` option would swallow it.
- **Claude Desktop is not offered on Linux**, because there is no official Linux build.
- **The wordmark is pre-rendered**, so the package ships no figlet dependency.
- **Logs redact token-shaped strings before writing.** When the log grows too large, the newest half is kept. Files are read once, never checked then read, which would race.
- **The update check only prints a notice, once a day.** It never relaunches: `npx` picks up the newest version on the next start. `OMNIDIM_NO_UPDATE_CHECK` turns it off.
- **Telemetry never blocks shutdown and never masks a crash.** The server flushes on `SIGHUP` and on stdin end too, because clients that hang up send no other signal.

## Consequences

- Setup works the same on Linux, macOS and Windows, and CI proves it on all three.
- `TELEMETRY.md` lists every field sent. A new field needs a line there and a test.
