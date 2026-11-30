import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { unlessFsError } from "./expected-errors.js";

const LOG_DIR = join(homedir(), ".config", "omnidim", "logs");
export const LOG_PATH = join(LOG_DIR, "mcp.log");
const MAX_BYTES = 256 * 1024;

export function scrubSecrets(s: string): string {
    return s
        .replace(/sk_[A-Za-z0-9_-]{6,}/g, "sk_[redacted]")
        .replace(/(bearer\s+)[A-Za-z0-9._-]{8,}/gi, "$1[redacted]")
        .replace(
            /("?(?:api[_-]?key|authorization|token)"?\s*[:=]\s*"?)[A-Za-z0-9._-]{8,}/gi,
            "$1[redacted]",
        );
}

export interface LogFields {
    kind: "tool_error" | "setup" | "crash" | "telemetry" | "update_check";
    [key: string]: unknown;
}

export function appendLog(fields: LogFields): void {
    unlessFsError(() => {
        mkdirSync(LOG_DIR, { recursive: true });
        const line = scrubSecrets(JSON.stringify({ ts: new Date().toISOString(), ...fields }));
        appendFileSync(LOG_PATH, line + "\n", { mode: 0o600 });
        trimIfLarge();
    }, undefined);
}

function trimIfLarge(): void {
    const data = readFileSync(LOG_PATH, "utf8");
    if (Buffer.byteLength(data) <= MAX_BYTES) return;
    const lines = data.split("\n");
    writeFileSync(LOG_PATH, lines.slice(Math.floor(lines.length / 2)).join("\n"), { mode: 0o600 });
}

export function readLogTail(maxLines = 25): string[] {
    try {
        return readFileSync(LOG_PATH, "utf8").trimEnd().split("\n").filter(Boolean).slice(-maxLines);
    } catch {
        return [];
    }
}
