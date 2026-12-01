import { createInterface } from "node:readline/promises";

import axios from "axios";

import { buildTargets, describeInstallError, type ClientTarget } from "./clients.js";
import { CREDENTIALS_PATH, readApiKey, writeApiKey } from "./credentials.js";
import { printAnimatedSetupBanner } from "./banner.js";
import { appendLog } from "./logger.js";
import {
    emitInstall,
    emitSetupClientResult,
    emitSetupFinished,
    emitSetupKeyResult,
    emitSetupStarted,
    flushTelemetry,
    isTelemetryDisabled,
    type SetupKeyOutcome,
} from "./telemetry.js";

const PROD_API = "https://omnidim.io/api/v1";
const MANUAL_ADD = "claude mcp add omnidim -- npx -y @omnidim-ai/mcp-server";

const dim = (s: string): string => `\x1b[2m${s}\x1b[0m`;
const italicDim = (s: string): string => `\x1b[2;3m${s}\x1b[0m`;
const teal = (s: string): string => `\x1b[38;5;30m${s}\x1b[0m`;
const red = (s: string): string => `\x1b[31m${s}\x1b[0m`;

const CLOSING_LINES = [
    "happy voice AI building",
    "let your agents do the talking",
    "time to ship some voice AI",
    "you're set. time to build.",
    "setup done. ready to ship your first voice AI agent?",
];

export function pickClosingLine(): string {
    return CLOSING_LINES[Math.floor(Math.random() * CLOSING_LINES.length)];
}

const PIPED_KEY_WAIT_MS = 5000;
const ABORT_FLUSH_MS = 1500;

type SetupPhase = "key_prompt" | "client_confirm";
let setupPhase: SetupPhase = "key_prompt";

async function abortSetup(exitCode: number): Promise<void> {
    void (setupPhase === "key_prompt"
        ? emitSetupKeyResult("interrupted")
        : emitSetupFinished(0, 0, { outcome: "interrupted", phase: setupPhase }));
    await Promise.race([
        flushTelemetry(),
        new Promise((resolve) => setTimeout(resolve, ABORT_FLUSH_MS).unref()),
    ]);
    process.exit(exitCode);
}

const onSigint = (): void => void abortSetup(130);
const onSigterm = (): void => void abortSetup(143);

function readPipedLine(stdin: NodeJS.ReadStream): Promise<string | null> {
    const rl = createInterface({ input: stdin, output: process.stdout, terminal: false });
    return new Promise((resolve) => {
        let settled = false;
        const done = (line: string | null) => {
            if (settled) return;
            settled = true;
            clearTimeout(nothingPiped);
            rl.close();
            resolve(line);
        };
        const nothingPiped = setTimeout(() => done(null), PIPED_KEY_WAIT_MS);
        rl.once("line", done);
        rl.once("close", () => done(""));
    });
}

function erase(buf: string): string {
    if (!buf) return buf;
    process.stdout.write("\b \b");
    return buf.slice(0, -1);
}

function readMaskedKeys(stdin: NodeJS.ReadStream): Promise<string> {
    return new Promise((resolve) => {
        let buf = "";
        const cleanup = () => {
            stdin.removeListener("data", onData);
            stdin.setRawMode(false);
            stdin.pause();
        };
        const onData = (chunk: Buffer) => {
            for (const ch of chunk.toString("utf8")) {
                const code = ch.charCodeAt(0);
                if (ch === "\r" || ch === "\n") {
                    cleanup();
                    process.stdout.write("\n");
                    resolve(buf);
                    return;
                }
                if (code === 3) {
                    cleanup();
                    process.stdout.write("\n");
                    void abortSetup(130);
                    return;
                }
                if (code === 127 || code === 8) {
                    buf = erase(buf);
                    continue;
                }
                if (code < 32) continue;
                buf += ch;
                process.stdout.write("*");
            }
        };
        stdin.setRawMode(true);
        stdin.resume();
        stdin.on("data", onData);
    });
}

function readMaskedLine(prompt: string): Promise<string | null> {
    process.stdout.write(prompt);
    return process.stdin.isTTY === true ? readMaskedKeys(process.stdin) : readPipedLine(process.stdin);
}

async function ask(question: string): Promise<string> {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.on("SIGINT", onSigint);
    try {
        return (await rl.question(question)).trim().toLowerCase();
    } finally {
        rl.close();
    }
}

function declined(answer: string): boolean {
    return answer === "n" || answer === "no";
}

type KeyFailureReason = "rejected_401" | "network_error" | "unexpected";

type KeyCheck = { ok: true } | { ok: false; reason: KeyFailureReason; message: string };

export function keyOutcomeFromReason(reason: KeyFailureReason | null): SetupKeyOutcome {
    switch (reason) {
        case "rejected_401":
            return "rejected_401";
        case "network_error":
            return "network_error";
        case "unexpected":
            return "server_error";
        default:
            return "aborted";
    }
}

async function validateApiKey(apiKey: string): Promise<KeyCheck> {
    try {
        const res = await axios.get(`${PROD_API}/agents`, {
            params: { pagesize: 1 },
            headers: { Authorization: `Bearer ${apiKey}` },
            timeout: 10_000,
            validateStatus: () => true,
        });
        if (res.status === 200) return { ok: true };
        if (res.status === 401) return { ok: false, reason: "rejected_401", message: "Uh oh! Key rejected" };
        return { ok: false, reason: "unexpected", message: `unexpected status ${res.status}` };
    } catch (e) {
        return { ok: false, reason: "network_error", message: e instanceof Error ? e.message : "network error" };
    }
}

async function reuseSavedKey(): Promise<string | null> {
    const saved = readApiKey();
    if (!saved) return null;
    process.stdout.write(`  Saved key found at ${dim(CREDENTIALS_PATH)}\n`);
    process.stdout.write(`  ${dim("checking...")}\n`);
    const check = await validateApiKey(saved);
    if (!check.ok) {
        process.stdout.write(red(`  saved key: ${check.message}\n`));
        return null;
    }
    if (declined(await ask("  Reuse this key? [Y/n] "))) return null;
    void emitSetupKeyResult("reused");
    process.stdout.write(`  ${teal("●")} using saved key\n\n`);
    return saved;
}

async function enterNewKey(): Promise<string | null> {
    process.stdout.write(`  Get a key at ${dim("omnidim.io/api-management")}\n`);
    let lastReason: KeyFailureReason | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
        const line = await readMaskedLine("  API key: ");
        if (line === null) {
            void emitSetupKeyResult("no_tty");
            process.stdout.write(red("\n  no key typed: this is not a terminal.\n"));
            process.stdout.write(`  ${dim("Run setup in a terminal, or add it by hand:")}\n    ${MANUAL_ADD}\n\n`);
            return null;
        }
        const input = line.trim();
        if (!input) {
            process.stdout.write(red("  empty input, try again\n"));
            continue;
        }
        process.stdout.write(`  ${dim("checking...")}\n`);
        const check = await validateApiKey(input);
        if (check.ok) {
            void emitSetupKeyResult("entered");
            const path = writeApiKey(input);
            process.stdout.write(`  ${teal("●")} key saved to ${dim(path)}\n\n`);
            return input;
        }
        lastReason = check.reason;
        process.stdout.write(red(`  ${check.message}, try again\n`));
    }
    void emitSetupKeyResult(keyOutcomeFromReason(lastReason));
    process.stdout.write(red("\n  three failed attempts, aborting.\n"));
    return null;
}

function installForClients(targets: ClientTarget[], apiKey: string): { installed: number; failed: number } {
    let installed = 0;
    let failed = 0;
    for (const t of targets) {
        try {
            t.install(apiKey);
            installed++;
            void emitSetupClientResult(t.id, "installed");
            process.stdout.write(`  ${teal("●")} installed for ${t.name}\n`);
        } catch (e) {
            failed++;
            const detail = describeInstallError(e);
            void emitSetupClientResult(t.id, "failed", detail);
            const msg = e instanceof Error ? e.message : String(e);
            appendLog({ kind: "setup", step: "client_install", client: t.id, code: detail.error_code, message: msg });
            process.stdout.write(red(`  failed for ${t.name}: ${msg}\n`));
            process.stdout.write(dim(`    add manually: ${MANUAL_ADD}\n`));
        }
    }
    return { installed, failed };
}

function printTelemetryNote(): void {
    if (isTelemetryDisabled()) {
        process.stdout.write(`\n  ${dim("Telemetry off")}\n`);
        return;
    }
    process.stdout.write(`\n  ${dim("Anonymous usage data helps us improve the package.")}\n`);
    process.stdout.write(
        `  ${dim("Disable: npx -y @omnidim-ai/mcp-server telemetry disable")} ${dim("·")} ${dim("omnidim.io/privacy-policy#telemetry")}\n`,
    );
    void emitInstall();
}

export async function runSetup(): Promise<number> {
    setupPhase = "key_prompt";
    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);
    try {
        return await runSetupSteps();
    } finally {
        process.off("SIGINT", onSigint);
        process.off("SIGTERM", onSigterm);
    }
}

async function runSetupSteps(): Promise<number> {
    await printAnimatedSetupBanner();
    void emitSetupStarted();

    const apiKey = (await reuseSavedKey()) ?? (await enterNewKey());
    if (!apiKey) return 1;

    const detected = buildTargets().filter((t) => t.detect());
    if (detected.length === 0) {
        void emitSetupFinished(0, 0);
        process.stdout.write(`  ${dim("no MCP clients detected. Add manually:")}\n`);
        process.stdout.write(`    ${MANUAL_ADD}\n\n`);
        return 0;
    }

    process.stdout.write("  Detected:\n");
    for (const t of detected) process.stdout.write(`    ${dim("•")} ${t.name}\n`);
    setupPhase = "client_confirm";
    if (declined(await ask("\n  Install for all? [Y/n] "))) {
        void emitSetupFinished(0, 0);
        return 0;
    }

    const { installed, failed } = installForClients(detected, apiKey);
    void emitSetupFinished(installed, failed);
    printTelemetryNote();
    process.stdout.write(`\n     ${italicDim(pickClosingLine())}\n\n`);
    return 0;
}
