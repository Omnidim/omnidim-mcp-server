import { isMergedTool, pickMergedAction } from "./merged-tools.js";
import type { JsonSchema, ToolDef } from "./tool-def.js";

const NAME = "readPart";

export type PartRead = { part: string; offset: number };

export type ReadPartPlan =
    | { kind: "run"; tool: string; def: ToolDef; args: Record<string, unknown>; read: PartRead }
    | { kind: "refused"; error: string };

const INPUT_SCHEMA: JsonSchema = {
    type: "object",
    properties: {
        tool: { type: "string", description: "The read tool whose reply holds the value, such as getAgent." },
        arguments: { type: "object", description: "The same arguments you called that tool with." },
        part: {
            type: "string",
            description:
                'Where the value sits in that reply, as a JSON Pointer such as "/context_breakdown/4/context_body". ' +
                'A left-out placeholder names it. "" is the whole reply.',
        },
        offset: {
            type: "integer",
            minimum: 0,
            description: "Where to start in long text or a long list: the next_offset of the previous readPart reply.",
        },
    },
    required: ["tool", "part"],
};

export function isReadPartTool(name: string): boolean {
    return name === NAME;
}

export function addReadPartTool(map: Map<string, ToolDef>): void {
    map.set(NAME, {
        name: "readPart",
        description:
            "Read one value from a read tool's reply in full. Use it when a reply says a value was left out to fit, " +
            "or to read only the part you need, such as one prompt section or one call's turns. Give the read tool, " +
            "the same arguments you called it with, and the part. A value too long for one reply comes in ranges: " +
            "call again with next_offset until there is none. It runs read tools only.\n\n(Tags: Long replies)",
        inputSchema: INPUT_SCHEMA,
        method: "get",
        pathTemplate: "",
        executionParameters: [],
        securityRequirements: [],
    });
}

function refused(error: string): ReadPartPlan {
    return { kind: "refused", error };
}

export function planReadPart(args: Record<string, unknown>, tools: ReadonlyMap<string, ToolDef>): ReadPartPlan {
    const { tool, part, offset = 0 } = args;
    const inner = args.arguments ?? {};
    if (typeof tool !== "string" || tool === "") return refused("readPart needs tool: the name of a read tool, such as getAgent.");
    if (typeof inner !== "object" || inner === null || Array.isArray(inner)) {
        return refused("readPart arguments must be an object: the read tool's arguments.");
    }
    if (typeof part !== "string" || (part !== "" && !part.startsWith("/"))) {
        return refused('readPart part must be a JSON Pointer such as "/context", or "".');
    }
    if (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0) {
        return refused("readPart offset must be a whole number from 0.");
    }
    const found = tools.get(tool);
    if (!found || found.pathTemplate === "") return refused(`readPart reads API tools only, and ${tool} is not one.`);
    let def: ToolDef = found;
    let callArgs = inner as Record<string, unknown>;
    if (isMergedTool(found)) {
        const picked = pickMergedAction(found, callArgs);
        if ("error" in picked) return refused(picked.error);
        def = picked.def;
        callArgs = picked.args;
    }
    if (def.method.toLowerCase() !== "get") {
        return refused(`readPart runs only tools that fetch with GET, and ${tool} sends ${def.method.toUpperCase()}.`);
    }
    return { kind: "run", tool, def, args: callArgs, read: { part, offset } };
}
