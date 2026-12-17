import { fold, pointer } from "./reply-parts.js";

export const MAX_LIST_CHARS = 25000;

const STATUS_LINE_ROOM = "API Response (Status: 200):\n".length;
const BUDGET = MAX_LIST_CHARS - STATUS_LINE_ROOM;

function fits(text: string, note: string): boolean {
    return text.length + note.length + 2 <= BUDGET;
}

export const LIST_KEYS = [
    "bots",
    "call_log_data",
    "records",
    "files",
    "phone_numbers",
    "llms",
    "voices",
    "stt",
    "tts",
    "services",
    "organizations",
    "data",
    "results",
    "items",
];

const CARRIER_FIELDS = new Set(["number_provider", "call_service"]);

export function redactSensitive(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(redactSensitive);
    if (value && typeof value === "object") {
        const label = "carrier_label" in value ? value.carrier_label : null;
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value)) {
            const shown = label && CARRIER_FIELDS.has(k) ? label : v;
            out[k] = k === "api_key" ? "[redacted]" : redactSensitive(shown);
        }
        return out;
    }
    return value;
}

export function findList(data: unknown): { arr: unknown[]; key: string | null } | null {
    if (Array.isArray(data)) return { arr: data, key: null };
    if (!data || typeof data !== "object") return null;
    const obj = data as Record<string, unknown>;
    for (const k of LIST_KEYS) {
        const candidate = obj[k];
        if (Array.isArray(candidate)) return { arr: candidate, key: k };
    }
    return null;
}

function turnsPart(data: unknown): string {
    const list = findList(data);
    if (!list) return "/interactions";
    return list.key ? `${pointer("", list.key)}/<row>/interactions` : "/<row>/interactions";
}

function withoutTurnDetail(data: unknown): unknown | null {
    const list = findList(data);
    const rows = list ? list.arr : [data];
    if (!rows.some((r) => r && typeof r === "object" && "interactions" in r)) return null;
    const slim = rows.map((r) => {
        if (!r || typeof r !== "object") return r;
        const { interactions: _dropped, ...rest } = r as Record<string, unknown>;
        return rest;
    });
    if (!list) return slim[0];
    return list.key ? { ...(data as Record<string, unknown>), [list.key]: slim } : slim;
}

export function trimLargeResponse(data: unknown, tool?: string): { text: string; note?: string } {
    let redacted = redactSensitive(data);
    let full = JSON.stringify(redacted, null, 2);
    if (full.length <= MAX_LIST_CHARS) return { text: full };
    const fullChars = full.length;

    const slim = withoutTurnDetail(redacted);
    const turns = turnsPart(redacted);
    const dropNote = slim !== null ? ` Left out per-turn detail (interactions): read a call's turns with readPart, part ${turns}.` : "";
    if (slim !== null) {
        const slimText = JSON.stringify(slim, null, 2);
        const slimNote = `[Left out per-turn detail (interactions) to fit. call_conversation has the transcript, and readPart reads the turns, part ${turns}.]`;
        if (fits(slimText, slimNote)) return { text: slimText, note: slimNote };
        redacted = slim;
        full = slimText;
    }

    const list = findList(redacted);
    if (!list) return { text: full };

    const { arr, key } = list;
    const { next_cursor: _cursor, has_more: _more, ...rest } = (key ? redacted : {}) as Record<string, unknown>;
    let kept = arr.length;
    while (kept > 1) {
        const trimmed = arr.slice(0, kept);
        const candidate = key ? JSON.stringify({ ...rest, [key]: trimmed }, null, 2) : JSON.stringify(trimmed, null, 2);
        const rowsNote = `[Showing ${kept} of ${arr.length} items.${dropNote} The rest were cut to fit, and the next page would skip them: ask again with pagesize ${kept} to read every row, filter, or fetch a specific item by ID for full detail.]`;
        if (fits(candidate, rowsNote)) return { text: candidate, note: rowsNote };
        kept = Math.max(1, Math.floor(kept * 0.6));
    }

    const rowsPtr = key ? pointer("", key) : "";
    const one = key ? { ...rest, [key]: arr.slice(0, 1) } : arr.slice(0, 1);
    const shown = arr.length > 1 ? ` Showing 1 of ${arr.length} items: ask again with pagesize 1.` : "";
    const via = tool ? `tool ${tool}` : "the same tool";
    const note =
        `[Long values were left out whole to fit (full reply: ${fullChars.toLocaleString("en-US")} chars).${shown}${dropNote} ` +
        `Each placeholder names its part: read it with readPart (${via}, the same arguments, and that part).]`;
    const text = fold(one, (work) => `${JSON.stringify(work, null, 2)}\n\n${note}`, {
        keep: new Set([rowsPtr, pointer(rowsPtr, 0)]),
        budget: BUDGET,
    });
    if (text !== null) return { text: text.slice(0, -note.length - 2), note };
    return {
        text: "{}",
        note: `[Result too large to return whole (${fullChars.toLocaleString("en-US")} chars). Read it in parts with readPart (${via}, the same arguments, part "").]`,
    };
}
