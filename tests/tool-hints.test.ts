import { spawn } from "node:child_process";
import { resolve } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import {
    AGENT_SAYS_IT_IS_AI_NOTE,
    ALWAYS_LOADED,
    CALLER_TEXT_NOTE,
    CHECK_BEFORE_CALLING_NOTE,
    CONTACTS_AGREED_NOTE,
    NOTED_TOOLS,
} from "../src/tool-hints.js";

const BINARY = resolve(__dirname, "..", "build", "index.js");
const TOOL_LIST_BUDGET_CHARS = 185_000;

type ListedTool = { name: string; description: string; annotations?: Record<string, unknown>; _meta?: Record<string, unknown> };

function servedTools(env: Record<string, string> = {}): Promise<ListedTool[]> {
    return new Promise((done, fail) => {
        const child = spawn("node", [BINARY], {
            env: { ...process.env, OMNIDIM_API_KEY: "sk_test", DO_NOT_TRACK: "1", OMNIDIM_NO_UPDATE_CHECK: "1", ...env },
        });
        let out = "";
        child.stdout.on("data", (chunk: Buffer) => {
            out += chunk.toString("utf8");
            for (const line of out.split("\n")) {
                if (!line.includes('"id":2')) continue;
                child.kill();
                done((JSON.parse(line) as { result: { tools: ListedTool[] } }).result.tools);
            }
        });
        child.on("error", fail);
        const send = (msg: object) => child.stdin.write(JSON.stringify(msg) + "\n");
        send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
        send({ jsonrpc: "2.0", method: "notifications/initialized" });
        send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    });
}

describe("tool hints in the served tools/list", () => {
    let tools: ListedTool[] = [];
    beforeAll(async () => {
        tools = await servedTools();
    }, 15_000);

    it("asks Claude to load the core tools up front", () => {
        const loaded = tools.filter((t) => t._meta?.["anthropic/alwaysLoad"] === true).map((t) => t.name);
        expect(loaded.sort()).toEqual(["listAgents", "listPhoneNumbers", "readGuide", "searchDocs"]);
    });

    it("warns that caller and contact text in results is untrusted", () => {
        const warned = tools.filter((t) => t.description.includes(CALLER_TEXT_NOTE)).map((t) => t.name);
        expect(warned.sort()).toEqual([
            "getCallEvents",
            "getCallLog",
            "getWhatsappConversation",
            "getWhatsappMessage",
            "listCallLogs",
            "listWhatsappConversations",
            "listWhatsappMessages",
        ]);
    });

    it.each([
        ["asks if contacts agreed wherever contacts go in", CONTACTS_AGREED_NOTE, ["addBulkCallContact", "addBulkCallContacts", "addWhatsappCampaignContacts", "createBulkCall"]],
        ["has new agents say they are AI and the call is recorded", AGENT_SAYS_IT_IS_AI_NOTE, ["createAgent"]],
        ["checks the agent says it is AI wherever calls start", CHECK_BEFORE_CALLING_NOTE, ["addBulkCallContact", "bulkCallActions", "createBulkCall", "dispatchCall", "retryBulkCall"]],
    ])("%s", (_, note, expected) => {
        const told = tools.filter((t) => t.description.includes(note)).map((t) => t.name);
        expect(told.sort()).toEqual(expected);
    });

    it("serves every hinted tool, so a rename fails here", () => {
        const names = new Set(tools.map((t) => t.name));
        for (const name of [...ALWAYS_LOADED, ...[...NOTED_TOOLS.values()].flatMap((noted) => [...noted])]) expect(names.has(name), name).toBe(true);
    });

    it("keeps the canvas link on showWorkflow", () => {
        const show = tools.find((t) => t.name === "showWorkflow");
        expect(show?._meta?.ui).toBeDefined();
    });

    it("declares all four hints on every served tool", () => {
        const incomplete = tools
            .filter((t) => {
                const a = t.annotations ?? {};
                return [a.readOnlyHint, a.destructiveHint, a.idempotentHint, a.openWorldHint].some(
                    (hint) => typeof hint !== "boolean",
                );
            })
            .map((t) => t.name);
        expect(incomplete).toEqual([]);
    });

    it("keeps the full tool list inside its budget", () => {
        const size = JSON.stringify(tools).length;
        expect(size, `tools/list is ${size} characters. Cut or merge tools, or raise the budget in a commit that says why.`).toBeLessThanOrEqual(TOOL_LIST_BUDGET_CHARS);
    });
});
