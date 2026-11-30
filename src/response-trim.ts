export const MAX_LIST_CHARS = 25000;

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

export function redactSensitive(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(redactSensitive);
    if (value && typeof value === "object") {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value)) {
            out[k] = k === "api_key" ? "[redacted]" : redactSensitive(v);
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

export function trimLargeResponse(data: unknown): { text: string; note?: string } {
    let redacted = redactSensitive(data);
    let full = JSON.stringify(redacted, null, 2);
    if (full.length <= MAX_LIST_CHARS) return { text: full };

    const slim = withoutTurnDetail(redacted);
    const dropNote = slim !== null ? " Left out per-turn detail (interactions)." : "";
    if (slim !== null) {
        const slimText = JSON.stringify(slim, null, 2);
        if (slimText.length <= MAX_LIST_CHARS) {
            return {
                text: slimText,
                note: "[Left out per-turn detail (interactions) to fit. call_conversation has the transcript.]",
            };
        }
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
        if (candidate.length <= MAX_LIST_CHARS) {
            return {
                text: candidate,
                note: `[Showing ${kept} of ${arr.length} items.${dropNote} The rest were cut to fit, and the next page would skip them: ask again with pagesize ${kept} to read every row, filter, or fetch a specific item by ID for full detail.]`,
            };
        }
        kept = Math.max(1, Math.floor(kept * 0.6));
    }

    return {
        text: full.slice(0, MAX_LIST_CHARS),
        note: `[Response truncated. Full size: ${full.length} chars.${dropNote}]`,
    };
}
