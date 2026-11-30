import { readFileSync } from "node:fs";

export const PACKAGE_NAME = "@omnidim-ai/mcp-server";

export function packageVersion(): string {
    try {
        const pkg = JSON.parse(
            readFileSync(new URL("../package.json", import.meta.url), "utf8"),
        ) as { version?: string };
        return pkg.version ?? "unknown";
    } catch {
        return "unknown";
    }
}

export const USER_AGENT = `omnidim-mcp-server/${packageVersion()}`;
