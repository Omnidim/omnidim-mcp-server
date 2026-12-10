import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { MAX_REPLY_CHARS, placeholderAt, readPart, resolvePart } from "../src/reply-parts.js";
import { trimLargeResponse } from "../src/response-trim.js";

const PLACEHOLDER = /^\[left out: [\d,]+ (?:chars|items|keys)\. Read it with readPart, part "(?<part>[^"]*)"\]$/;

function largeAgent(): Record<string, unknown> {
    return JSON.parse(readFileSync(resolve(__dirname, "fixtures", "large-agent.json"), "utf8"));
}

function strings(value: unknown, ptr = ""): [string, string][] {
    if (typeof value === "string") return [[ptr, value]];
    if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, `${ptr}/${i}`));
    if (value && typeof value === "object") {
        return Object.entries(value).flatMap(([k, v]) => strings(v, `${ptr}/${k.replaceAll("~", "~0").replaceAll("/", "~1")}`));
    }
    return [];
}

function at(data: unknown, part: string): unknown {
    const found = resolvePart(data, part);
    if (!found.found) throw new Error(`no part ${part}`);
    return found.value;
}

function readWhole(data: unknown, part: string): unknown {
    let offset = 0;
    const pieces: unknown[] = [];
    for (;;) {
        const reply = readPart(data, part, offset);
        expect(reply.isError).toBe(false);
        expect(reply.text.length).toBeLessThanOrEqual(MAX_REPLY_CHARS);
        const parsed = JSON.parse(reply.text) as { value: unknown; next_offset?: number };
        pieces.push(restore(data, parsed.value));
        if (parsed.next_offset === undefined) break;
        offset = parsed.next_offset;
    }
    if (pieces.length === 1) return pieces[0];
    if (typeof pieces[0] === "string") return pieces.join("");
    if (Array.isArray(pieces[0])) return pieces.flatMap((p) => p as unknown[]);
    return Object.assign({}, ...pieces);
}

function restore(data: unknown, value: unknown): unknown {
    if (typeof value === "string") {
        const m = PLACEHOLDER.exec(value);
        return m?.groups ? readWhole(data, m.groups.part) : value;
    }
    if (Array.isArray(value)) return value.map((v) => restore(data, v));
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, restore(data, v)]));
    }
    return value;
}

describe("a reply over the size limit", () => {
    const payload = { bots: [largeAgent()], total_records: 1 };
    const trimmed = trimLargeResponse(payload, "listAgents");
    const reply = JSON.parse(trimmed.text) as Record<string, unknown>;

    it("fits and stays valid JSON, with no text cut inside", () => {
        expect(`${trimmed.text}\n\n${trimmed.note}`.length).toBeLessThanOrEqual(MAX_REPLY_CHARS);
        for (const [ptr, text] of strings(reply)) {
            if (!PLACEHOLDER.test(text)) expect(text).toBe(at(payload, ptr));
        }
        expect(trimmed.note).toContain("readPart");
    });

    it("leaves values out whole, and each reads back identical", () => {
        const parts = strings(reply).flatMap(([, s]) => PLACEHOLDER.exec(s)?.groups?.part ?? []);
        expect(parts.length).toBeGreaterThan(0);
        for (const part of parts) expect(readWhole(payload, part)).toEqual(at(payload, part));
    });
});

describe("readPart", () => {
    const agent = largeAgent();

    it.each([
        ["a long text item", { values: ["x".repeat(80_000), "second"] }],
        ["an object of many small values", { values: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`k${i}`, "x".repeat(100)])) }],
        ["an item of many small values", { values: [Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`k${i}`, "x".repeat(100)]))] }],
    ])("reads back %s too big for one reply", (_name, data) => {
        expect(readWhole(data, "/values")).toEqual(data.values);
    });

    it("reads back keys holding a slash or a tilde", () => {
        const data = { bots: [{ vars: { "a/b": "x".repeat(30_000), "c~d": "y".repeat(30_000) } }] };
        const reply = JSON.parse(trimLargeResponse(data).text) as unknown;
        const parts = strings(reply).flatMap(([, s]) => PLACEHOLDER.exec(s)?.groups?.part ?? []);
        expect(parts.sort()).toEqual(["/bots/0/vars/a~1b", "/bots/0/vars/c~0d"]);
        for (const part of parts) expect(readWhole(data, part)).toEqual(at(data, part));
    });

    it("reads long text in ranges that join back whole", () => {
        const data = { context: "ab\u{1F600}".repeat(30_000) };
        expect(readWhole(data, "/context")).toBe(data.context);
    });

    it("reads a long list in whole items", () => {
        const turns = Array.from({ length: 600 }, (_, i) => ({ role: "user", text: `turn ${i} ${"w".repeat(120)}` }));
        expect(readWhole({ transcript: turns }, "/transcript")).toEqual(turns);
    });

    it("reads one section in full", () => {
        const sections = agent.context_breakdown as { context_body: string }[];
        const reply = readPart(agent, "/context_breakdown/4/context_body", 0);
        expect(JSON.parse(reply.text).value).toBe(sections[4].context_body);
    });

    it("says what the reply holds when the part is missing", () => {
        const reply = readPart(agent, "/no_such_field", 0);
        expect(reply.isError).toBe(true);
        expect(reply.text).toContain("context_breakdown");
    });

    it("keeps an entry with a huge key within the limit", () => {
        expect(readPart({ vars: { ["k".repeat(13_000)]: "v".repeat(13_000) } }, "/vars", 0).text.length).toBeLessThanOrEqual(MAX_REPLY_CHARS);
    });

    it("refuses an offset past the end", () => {
        expect(readPart({ context: "short" }, "/context", 99).isError).toBe(true);
    });
});

describe("every shortened reply", () => {
    it("fits in 25,000 chars with its status line and note", () => {
        const status = "API Response (Status: 200):\n".length;
        for (let size = 100; size < 3000; size += 7) {
            const rows = { items: Array.from({ length: 40 }, (_, i) => ({ id: i, t: "x".repeat(size) })) };
            const calls = { records: Array.from({ length: 3 }, (_, i) => ({ id: i, t: "y".repeat(size * 3), interactions: ["z".repeat(size * 20)] })) };
            for (const data of [rows, calls]) {
                const reply = trimLargeResponse(data, "listX");
                expect(status + reply.text.length + (reply.note ? reply.note.length + 2 : 0)).toBeLessThanOrEqual(MAX_REPLY_CHARS);
            }
        }
    });
});

describe("the turn-detail hint", () => {
    it.each([
        [{ records: [{ id: 1, interactions: ["t".repeat(30_000)] }] }, "/records/<row>/interactions"],
        [[{ id: 1, interactions: ["t".repeat(30_000)] }], "/<row>/interactions"],
    ])("names the real part", (data, part) => {
        expect(trimLargeResponse(data).note).toContain(`part ${part}`);
    });
});

describe("a reply that fits", () => {
    it("is unchanged", () => {
        const small = { bots: [{ id: 1, name: "x", context: "y".repeat(5000) }] };
        expect(trimLargeResponse(small)).toEqual({ text: JSON.stringify(small, null, 2) });
    });
});

describe("placeholderAt", () => {
    it.each([
        '[left out: 4,815 chars. Read it with readPart, part "/context_breakdown/4/context_body"]',
        "Hello ...[truncated 2044 chars]",
        "...[truncated 12 more items]",
    ])("finds %s inside the arguments", (text) => {
        expect(placeholderAt({ agent_id: 1, context_breakdown: [{ context_body: text }] })).toBe(
            "/context_breakdown/0/context_body",
        );
    });

    it("passes text that only mentions truncation", () => {
        expect(placeholderAt({ context: "If the line was [truncated], say sorry. Never leave anything out." })).toBeNull();
        expect(placeholderAt({ context: "Old notes said ...[truncated 5 chars] in the docs, so check them." })).toBeNull();
    });

    it("finds a placeholder encoded twice, and the old marker before a newline", () => {
        const body = '[left out: 80,000 chars. Read it with readPart, part "/context"]';
        expect(placeholderAt({ b: JSON.stringify(JSON.stringify({ k: body })) })).toBe("/b");
        expect(placeholderAt({ b: "Greet the caller...[truncated 2044 chars]\n" })).toBe("/b");
    });

    it("finds a marker inside JSON text, and a placeholder with an escaped bracket", () => {
        expect(placeholderAt({ b: JSON.stringify({ body: "hello...[truncated 23 chars]" }) })).toBe("/b/body");
        const escaped = JSON.stringify({ body: '[left out: 80,000 chars. Read it with readPart, part "/context"]' }).replaceAll("[", "\\u005b");
        expect(placeholderAt({ b: escaped })).toBe("/b/body");
    });

    it("finds a placeholder inside JSON-encoded text", () => {
        const body = '[left out: 80,000 chars. Read it with readPart, part "/context"]';
        expect(placeholderAt({ context_breakdown: JSON.stringify([{ body }]) })).toBe("/context_breakdown");
    });
});
