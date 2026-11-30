import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const CREDENTIALS_DIR = join(homedir(), ".config", "omnidim");
export const CREDENTIALS_PATH = join(CREDENTIALS_DIR, "credentials");

export function readApiKey(): string | null {
    try {
        const raw = readFileSync(CREDENTIALS_PATH, "utf8").trim();
        return raw || null;
    } catch {
        return null;
    }
}

export function writeApiKey(apiKey: string): string {
    mkdirSync(dirname(CREDENTIALS_PATH), { recursive: true, mode: 0o700 });
    writeFileSync(CREDENTIALS_PATH, apiKey + "\n", { mode: 0o600 });
    return CREDENTIALS_PATH;
}

