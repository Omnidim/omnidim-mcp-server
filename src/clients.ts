import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { sanitizeError, type SanitizedError } from "./telemetry.js";

const PKG = "@omnidim-ai/mcp-server";
const NPX_ARGS = ["-y", PKG];

export interface HostEnv {
    platform: NodeJS.Platform;
    home: string;
    appData: string;
    xdgConfig: string;
}

export function currentHostEnv(): HostEnv {
    const home = homedir();
    return {
        platform: process.platform,
        home,
        appData: process.env.APPDATA || join(home, "AppData", "Roaming"),
        xdgConfig: process.env.XDG_CONFIG_HOME || join(home, ".config"),
    };
}

export interface ClientTarget {
    name: string;
    id: string;
    detect: () => boolean;
    install: (apiKey: string) => void;
}

class ClientInstallError extends Error {
    readonly errorCode: string;
    readonly errorClass: string;
    readonly exitCode?: number;
    constructor(message: string, errorCode: string, errorClass: string, exitCode?: number) {
        super(message);
        this.name = "ClientInstallError";
        this.errorCode = errorCode;
        this.errorClass = errorClass;
        this.exitCode = exitCode;
    }
}

export function describeInstallError(e: unknown): SanitizedError & { exit_code?: number } {
    if (e instanceof ClientInstallError) {
        return { error_class: e.errorClass, error_code: e.errorCode, exit_code: e.exitCode };
    }
    return sanitizeError(e);
}

function mcpServersEntry(apiKey: string): Record<string, unknown> {
    return { command: "npx", args: NPX_ARGS, env: { OMNIDIM_API_KEY: apiKey } };
}
function vscodeEntry(apiKey: string): Record<string, unknown> {
    return { type: "stdio", command: "npx", args: NPX_ARGS, env: { OMNIDIM_API_KEY: apiKey } };
}

const FS_ERROR_CODES: Record<string, string> = {
    EACCES: "config_permission_denied",
    EPERM: "config_permission_denied",
    EROFS: "config_readonly_fs",
    ENOSPC: "config_no_space",
};

function fsError(e: unknown, fallback: string): ClientInstallError {
    const code = (e as { code?: string }).code;
    const errorCode = (typeof code === "string" && FS_ERROR_CODES[code]) || fallback;
    return new ClientInstallError(
        e instanceof Error ? e.message : String(e),
        errorCode,
        e instanceof Error ? e.name : "Error",
    );
}

function readConfig(configPath: string): Record<string, unknown> {
    if (!existsSync(configPath)) return {};
    let raw: string;
    try {
        raw = readFileSync(configPath, "utf8");
    } catch (e) {
        throw fsError(e, "config_read_error");
    }
    if (!raw.trim()) return {};
    try {
        const parsed = JSON.parse(raw) as unknown;
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {};
    } catch (e) {
        throw new ClientInstallError(
            e instanceof Error ? e.message : String(e),
            "config_invalid_json",
            e instanceof Error ? e.name : "Error",
        );
    }
}

function upsertConfig(configPath: string, topKey: string, entry: Record<string, unknown>): void {
    const config = readConfig(configPath);
    const servers = ((config[topKey] as Record<string, unknown>) ?? {}) as Record<string, unknown>;
    servers.omnidim = entry;
    config[topKey] = servers;
    try {
        mkdirSync(dirname(configPath), { recursive: true });
        writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n");
    } catch (e) {
        throw fsError(e, "config_write_error");
    }
}

function installClaudeCode(apiKey: string): void {
    spawnSync("claude", ["mcp", "remove", "omnidim", "--scope", "user"], { stdio: "ignore" });
    try {
        execFileSync(
            "claude",
            [
                "mcp", "add", "omnidim",
                "--scope", "user",
                "-e", `OMNIDIM_API_KEY=${apiKey}`,
                "--", "npx", "-y", PKG,
            ],
            { stdio: ["ignore", "pipe", "pipe"] },
        );
    } catch (e) {
        const err = e as { stderr?: Buffer; stdout?: Buffer; message: string; code?: string; status?: number };
        const detail = (err.stderr ?? err.stdout ?? Buffer.from("")).toString().trim();
        if (err.code === "ENOENT") {
            throw new ClientInstallError("Claude Code CLI not found on PATH", "claude_cli_not_found", "Error");
        }
        const exitCode = typeof err.status === "number" ? err.status : undefined;
        throw new ClientInstallError(detail || err.message, "claude_cli_error", "Error", exitCode);
    }
}

function hasClaudeCli(env: HostEnv): boolean {
    if (existsSync(join(env.home, ".claude.json"))) return true;
    try {
        execFileSync("claude", ["--version"], { stdio: "ignore" });
        return true;
    } catch {
        return false;
    }
}

function claudeDesktopDir(env: HostEnv): string | null {
    if (env.platform === "darwin") {
        return join(env.home, "Library", "Application Support", "Claude");
    }
    if (env.platform === "win32") {
        return join(env.appData, "Claude");
    }
    return null;
}

function vscodeUserDir(env: HostEnv): string {
    if (env.platform === "darwin") {
        return join(env.home, "Library", "Application Support", "Code", "User");
    }
    if (env.platform === "win32") {
        return join(env.appData, "Code", "User");
    }
    return join(env.xdgConfig, "Code", "User");
}

export function buildTargets(env: HostEnv = currentHostEnv()): ClientTarget[] {
    const targets: ClientTarget[] = [
        {
            name: "Claude Code",
            id: "claude_code",
            detect: () => hasClaudeCli(env),
            install: installClaudeCode,
        },
    ];

    const claudeDir = claudeDesktopDir(env);
    if (claudeDir) {
        const configPath = join(claudeDir, "claude_desktop_config.json");
        targets.push({
            name: "Claude Desktop",
            id: "claude_desktop",
            detect: () => existsSync(claudeDir),
            install: (key) => upsertConfig(configPath, "mcpServers", mcpServersEntry(key)),
        });
    }

    const cursorDir = join(env.home, ".cursor");
    targets.push({
        name: "Grok Build",
        id: "cursor",
        detect: () => existsSync(cursorDir),
        install: (key) => upsertConfig(join(cursorDir, "mcp.json"), "mcpServers", mcpServersEntry(key)),
    });

    const windsurfDir = join(env.home, ".codeium", "windsurf");
    targets.push({
        name: "Windsurf",
        id: "windsurf",
        detect: () => existsSync(windsurfDir),
        install: (key) =>
            upsertConfig(join(windsurfDir, "mcp_config.json"), "mcpServers", mcpServersEntry(key)),
    });

    const codeUserDir = vscodeUserDir(env);
    targets.push({
        name: "VS Code",
        id: "vscode",
        detect: () => existsSync(dirname(codeUserDir)),
        install: (key) => upsertConfig(join(codeUserDir, "mcp.json"), "servers", vscodeEntry(key)),
    });

    return targets;
}
