import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

const BINARY = resolve(__dirname, "..", "build", "index.js");
const PRELOAD = pathToFileURL(resolve(__dirname, "fixtures", "mock-axios.mjs")).href;
const AGENT = readFileSync(resolve(__dirname, "fixtures", "large-agent.json"), "utf8");

type Reply = { isError?: boolean; content: { text: string }[] };

async function withServer(
    calls: [string, Record<string, unknown>][],
    options: { reply?: string; env?: Record<string, string> } = {},
): Promise<{ replies: Reply[]; sent: string[] }> {
    const dir = mkdtempSync(join(tmpdir(), "omnidim-readpart-"));
    const log = join(dir, "api.log");
    writeFileSync(log, "");
    const child = spawn("node", ["--import", PRELOAD, BINARY], {
        env: {
            ...process.env,
            HOME: dir,
            USERPROFILE: dir,
            OMNIDIM_API_KEY: "sk_test",
            OMNIDIM_TELEMETRY: "off",
            API_LOG: log,
            API_REPLY: options.reply ?? resolve(__dirname, "fixtures", "large-agent.json"),
            ...options.env,
        },
        stdio: ["pipe", "pipe", "ignore"],
    });
    const waiting = new Map<number, (m: { result: Reply }) => void>();
    let buffer = "";
    child.stdout.on("data", (chunk: Buffer) => {
        buffer += chunk.toString();
        for (let i = buffer.indexOf("\n"); i >= 0; i = buffer.indexOf("\n")) {
            const line = buffer.slice(0, i);
            buffer = buffer.slice(i + 1);
            const message = JSON.parse(line) as { id: number; result: Reply };
            waiting.get(message.id)?.(message);
        }
    });
    let id = 0;
    const rpc = (method: string, params: unknown) =>
        new Promise<{ result: Reply }>((done) => {
            id += 1;
            waiting.set(id, done);
            child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
        });
    try {
        await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } });
        const replies: Reply[] = [];
        for (const [name, args] of calls) replies.push((await rpc("tools/call", { name, arguments: args })).result);
        return { replies, sent: readFileSync(log, "utf8").split("\n").filter(Boolean) };
    } finally {
        child.kill();
        rmSync(dir, { recursive: true, force: true });
    }
}

describe("readPart on the built server", () => {
    it("returns one section in full through the read tool", async () => {
        const { replies, sent } = await withServer([
            ["readPart", { tool: "getAgent", arguments: { agent_id: 291893 }, part: "/context_breakdown/4/context_body" }],
        ]);
        const sections = (JSON.parse(AGENT) as { context_breakdown: { context_body: string }[] }).context_breakdown;
        expect(JSON.parse(replies[0].content[0].text).value).toBe(sections[4].context_body);
        expect(sent).toEqual(["GET https://omnidim.io/api/v1/agents/291893"]);
    }, 15_000);

    it("refuses a tool that changes data, and sends nothing", async () => {
        const { replies, sent } = await withServer([["readPart", { tool: "deleteAgent", arguments: { agent_id: 1 }, part: "" }]]);
        expect(replies[0].isError).toBe(true);
        expect(replies[0].content[0].text).toContain("fetch with GET");
        expect(sent).toEqual([]);
    }, 15_000);
});

describe("a write holding a placeholder", () => {
    it("is refused before it reaches the API", async () => {
        const { replies, sent } = await withServer([
            [
                "updateAgent",
                {
                    agent_id: 1,
                    context_breakdown: [
                        { title: "Rules", body: '[left out: 4,815 chars. Read it with readPart, part "/context_breakdown/4/context_body"]' },
                    ],
                },
            ],
        ]);
        expect(replies[0].isError).toBe(true);
        expect(replies[0].content[0].text).toContain("readPart");
        expect(sent).toEqual([]);
    }, 15_000);
});

describe("readPart and the guard, more cases", () => {
    it("never shows a secret in the part it reads", async () => {
        const dir = mkdtempSync(join(tmpdir(), "omnidim-secret-"));
        const reply = join(dir, "reply.json");
        writeFileSync(reply, JSON.stringify({ id: 1, integrations: [{ name: "crm", api_key: "sk_live_123" }] }));
        const { replies } = await withServer([["readPart", { tool: "getAgent", arguments: { agent_id: 1 }, part: "/integrations/0" }]], { reply });
        rmSync(dir, { recursive: true, force: true });
        expect(replies[0].content[0].text).not.toContain("sk_live_123");
    }, 15_000);

    it("refuses a merged action that changes data, and sends nothing", async () => {
        const { replies, sent } = await withServer([
            ["readPart", { tool: "agentVersionActions", arguments: { action: "delete", agent_id: 1, version_number: 2 }, part: "" }],
        ]);
        expect(replies[0].isError).toBe(true);
        expect(sent).toEqual([]);
    }, 15_000);

    it("refuses a write tool in read-only mode, and sends nothing", async () => {
        const { replies, sent } = await withServer(
            [["readPart", { tool: "updateAgent", arguments: { agent_id: 1 }, part: "" }]],
            { env: { OMNIDIM_READONLY: "1" } },
        );
        expect(replies[0].isError).toBe(true);
        expect(sent).toEqual([]);
    }, 15_000);

    it("still runs a read whose arguments mention a placeholder", async () => {
        const { sent } = await withServer([["listAgents", { name: '[left out: 9 chars. Read it with readPart, part "/name"]' }]]);
        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatch(/^GET /);
    }, 15_000);
});
