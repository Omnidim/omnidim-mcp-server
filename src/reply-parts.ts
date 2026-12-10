export const MAX_REPLY_CHARS = 25000;

const FOLD_MIN_CHARS = 200;

export const PLACEHOLDER_RE =
    /\[left out: [\d,]+ (?:chars|items|keys)\. Read it with readPart, part \\*"|\.\.\.\[truncated \d+ chars\]\s*$|^\s*\.\.\.\[truncated \d+ more items\]\s*$/;

type Container = Record<string, unknown> | unknown[];

function isContainer(value: unknown): value is Container {
    return typeof value === "object" && value !== null;
}

function children(value: unknown): [string, unknown][] {
    if (Array.isArray(value)) return value.map((v, i) => [String(i), v]);
    if (isContainer(value)) return Object.entries(value);
    return [];
}

export function pointer(parent: string, key: string | number): string {
    return `${parent}/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`;
}

function tokens(part: string): string[] {
    if (part === "") return [];
    return part
        .split("/")
        .slice(1)
        .map((t) => t.replaceAll("~1", "/").replaceAll("~0", "~"));
}

export function resolvePart(data: unknown, part: string): { found: true; value: unknown } | { found: false } {
    let value = data;
    for (const token of tokens(part)) {
        if (Array.isArray(value)) {
            if (!/^\d+$/.test(token) || Number(token) >= value.length) return { found: false };
            value = value[Number(token)];
        } else if (isContainer(value) && Object.hasOwn(value, token)) {
            value = (value as Record<string, unknown>)[token];
        } else {
            return { found: false };
        }
    }
    return { found: true, value };
}

function assign(data: unknown, part: string, replacement: unknown): void {
    const all = tokens(part);
    const last = all.pop();
    const parent = resolvePart(data, all.map((t) => pointer("", t)).join(""));
    if (last === undefined || !parent.found || !isContainer(parent.value)) return;
    if (Array.isArray(parent.value)) parent.value[Number(last)] = replacement;
    else parent.value[last] = replacement;
}

function size(value: unknown): number {
    return JSON.stringify(value)?.length ?? 0;
}

export function placeholder(value: unknown, part: string): string {
    const n = (count: number) => count.toLocaleString("en-US");
    let count: string;
    if (typeof value === "string") count = `${n(value.length)} chars`;
    else if (Array.isArray(value)) count = `${n(value.length)} items`;
    else count = `${n(isContainer(value) ? Object.keys(value).length : 0)} keys`;
    return `[left out: ${count}. Read it with readPart, part ${JSON.stringify(part)}]`;
}

type Candidate = { kind: 0 | 1; size: number; ptr: string };

function foldCandidates(value: unknown, ptr: string, keep: ReadonlySet<string>): Candidate[] {
    const found: Candidate[] = [];
    for (const [key, child] of children(value)) {
        const childPtr = pointer(ptr, key);
        if (isContainer(child)) {
            found.push(...foldCandidates(child, childPtr, keep));
            if (!keep.has(childPtr)) found.push({ kind: 1, size: size(child), ptr: childPtr });
        } else if (typeof child === "string" && child.length >= FOLD_MIN_CHARS) {
            found.push({ kind: 0, size: size(child), ptr: childPtr });
        }
    }
    return found;
}

export function fold(
    data: unknown,
    render: (work: unknown) => string,
    options: { base?: string; keep?: ReadonlySet<string>; budget?: number } = {},
): string | null {
    const base = options.base ?? "";
    const budget = options.budget ?? MAX_REPLY_CHARS;
    const work: unknown = structuredClone(data);
    const candidates = foldCandidates(work, "", options.keep ?? new Set()).sort(
        (a, b) => a.kind - b.kind || b.size - a.size,
    );
    let estimate = render(work).length;
    const folded: string[] = [];
    for (const { size: was, ptr } of candidates) {
        if (estimate <= budget) {
            const text = render(work);
            if (text.length <= budget) return text;
            estimate = text.length;
        }
        if (folded.some((done) => ptr.startsWith(`${done}/`))) continue;
        const current = resolvePart(work, ptr);
        if (!current.found) continue;
        const marker = placeholder(current.value, `${base}${ptr}`);
        assign(work, ptr, marker);
        folded.push(ptr);
        estimate -= was - size(marker);
    }
    const text = render(work);
    return text.length <= budget ? text : null;
}

function decoded(text: string): unknown {
    if (!/^\s*[[{"]/.test(text)) return undefined;
    try {
        return JSON.parse(text) as unknown;
    } catch (error) {
        if (error instanceof SyntaxError) return undefined;
        throw error;
    }
}

export function placeholderAt(value: unknown, ptr = ""): string | null {
    if (typeof value === "string") {
        if (PLACEHOLDER_RE.test(value)) return ptr;
        const inner = decoded(value);
        return inner === undefined ? null : placeholderAt(inner, ptr);
    }
    for (const [key, child] of children(value)) {
        const hit = placeholderAt(child, pointer(ptr, key));
        if (hit !== null) return hit;
    }
    return null;
}

export function refusedPlaceholderText(tool: string, where: string): string {
    return JSON.stringify({
        error:
            `${tool} was not sent: ${where || "an argument"} holds a placeholder from a shortened reply, not the ` +
        "real text. Read the full value with readPart, put it in place of the placeholder, then send again. " +
        "If the saved text itself ends with ...[truncated N chars], an earlier edit cut it: rewrite that part in full.",
    });
}

const INSIDE_NOTE = "Long values inside were left out whole. Read each with readPart and its part.";

function partReply(part: string, value: unknown, extra: Record<string, unknown> = {}): string {
    return JSON.stringify({ part, value, ...extra }, null, 2);
}

function rangeExtra(offset: number, end: number, total: number): Record<string, unknown> {
    return {
        range: { from: offset, to: end, total },
        ...(end < total ? { next_offset: end } : {}),
    };
}

function safeEnd(value: string, end: number): number {
    const code = value.charCodeAt(end - 1);
    return end < value.length && code >= 0xd800 && code <= 0xdbff ? end - 1 : end;
}

function textRange(part: string, value: string, offset: number): string {
    let end = safeEnd(value, Math.min(value.length, offset + MAX_REPLY_CHARS));
    for (;;) {
        const text = partReply(part, value.slice(offset, end), rangeExtra(offset, end, value.length));
        if (text.length <= MAX_REPLY_CHARS || end - offset <= 2) return text;
        const shrunk = Math.floor(((end - offset) * MAX_REPLY_CHARS) / text.length * 0.95);
        end = safeEnd(value, offset + Math.max(2, shrunk));
    }
}

type Entries = [string | number, unknown][];

function entries(value: Container): Entries {
    return Array.isArray(value) ? value.map((v, i): [number, unknown] => [i, v]) : Object.entries(value);
}

function shaped(value: Container, pairs: Entries): unknown {
    return Array.isArray(value) ? pairs.map(([, v]) => v) : Object.fromEntries(pairs);
}

function entryRange(part: string, value: Container, offset: number): string {
    const pairs = entries(value);
    let end = offset;
    let used = 0;
    while (end < pairs.length && used + size(pairs[end][1]) <= MAX_REPLY_CHARS) {
        used += size(pairs[end][1]);
        end += 1;
    }
    end = Math.max(end, offset + 1);
    for (;;) {
        const text = partReply(part, shaped(value, pairs.slice(offset, end)), rangeExtra(offset, end, pairs.length));
        if (text.length <= MAX_REPLY_CHARS) return text;
        if (end - offset === 1) break;
        end = offset + Math.max(1, Math.floor(((end - offset) * MAX_REPLY_CHARS) / text.length * 0.95));
    }
    const [key, item] = pairs[offset];
    const itemPtr = pointer(part, key);
    const extra = { ...rangeExtra(offset, end, pairs.length), _note: INSIDE_NOTE };
    const folded = isContainer(item)
        ? fold(item, (work) => partReply(part, shaped(value, [[key, work]]), extra), { base: itemPtr })
        : null;
    if (folded !== null) return folded;
    const marked = partReply(part, shaped(value, [[key, placeholder(item, itemPtr)]]), extra);
    if (marked.length <= MAX_REPLY_CHARS) return marked;
    const tooLong = `Entry ${offset} has a key of ${String(key).length.toLocaleString("en-US")} chars, too long to show.`;
    return partReply(part, shaped(value, []), { ...extra, _note: tooLong });
}

export type PartResult = { text: string; isError: boolean };

function partError(message: string): PartResult {
    return { text: JSON.stringify({ error: message }), isError: true };
}

export function readPart(data: unknown, part: string, offset: number): PartResult {
    const resolved = resolvePart(data, part);
    if (!resolved.found) {
        const keys = isContainer(data) && !Array.isArray(data) ? Object.keys(data).slice(0, 40).join(", ") : "a list";
        return partError(`No part ${JSON.stringify(part)} in this reply. Its top level holds: ${keys}.`);
    }
    const value = resolved.value;
    const ranged = typeof value === "string" || isContainer(value);
    if (offset < 0 || (offset > 0 && !ranged)) return partError("offset applies only to text, lists and objects, from 0.");
    const length = typeof value === "string" ? value.length : isContainer(value) ? entries(value).length : 0;
    if (offset > 0 && offset >= length) return partError(`offset ${offset} is past the end: this part holds ${length}.`);
    const whole = partReply(part, value);
    if (offset === 0 && whole.length <= MAX_REPLY_CHARS) return { text: whole, isError: false };
    if (typeof value === "string") return { text: textRange(part, value, offset), isError: false };
    if (!isContainer(value)) return { text: whole, isError: false };
    if (!Array.isArray(value) && offset === 0) {
        const folded = fold(value, (work) => partReply(part, work, { _note: INSIDE_NOTE }), { base: part });
        if (folded !== null) return { text: folded, isError: false };
    }
    return { text: entryRange(part, value, offset), isError: false };
}
