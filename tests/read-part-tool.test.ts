import { describe, expect, it } from "vitest";

import { addConnectTool } from "../src/connect-tool.js";
import { foldMergedTools } from "../src/merged-tools.js";
import { addReadPartTool, planReadPart } from "../src/read-part-tool.js";
import type { ToolDef } from "../src/tool-def.js";

function apiTool(name: string, method: string): ToolDef {
    return {
        name,
        description: name,
        inputSchema: { type: "object", properties: { agent_id: { type: "integer" } } },
        method,
        pathTemplate: "/agents/{agent_id}",
        executionParameters: [{ name: "agent_id", in: "path" }],
        securityRequirements: [],
    };
}

function tools(): Map<string, ToolDef> {
    const map = new Map<string, ToolDef>([
        ["getAgent", apiTool("getAgent", "get")],
        ["deleteAgent", apiTool("deleteAgent", "delete")],
        ["updateAgent", apiTool("updateAgent", "put")],
    ]);
    addConnectTool(map);
    addReadPartTool(map);
    foldMergedTools(map);
    return map;
}

describe("planReadPart", () => {
    it("runs a read tool with its own arguments and the part", () => {
        const plan = planReadPart({ tool: "getAgent", arguments: { agent_id: 7 }, part: "/context" }, tools());
        expect(plan).toMatchObject({ kind: "run", tool: "getAgent", args: { agent_id: 7 }, read: { part: "/context", offset: 0 } });
    });

    it.each(["deleteAgent", "updateAgent"])("refuses %s, which changes data", (tool) => {
        const plan = planReadPart({ tool, arguments: { agent_id: 7 }, part: "" }, tools());
        expect(plan.kind === "refused" && plan.error).toContain("fetch with GET");
    });

    it.each(["connectPhoneNumber", "readPart", "noSuchTool"])("refuses %s, which is not an API read tool", (tool) => {
        expect(planReadPart({ tool, part: "" }, tools()).kind).toBe("refused");
    });

    it("refuses a write tool that read-only mode took out of the map", () => {
        const map = tools();
        map.delete("updateAgent");
        expect(planReadPart({ tool: "updateAgent", part: "" }, map).kind).toBe("refused");
    });

    it.each([
        [{ tool: "getAgent" }, "JSON Pointer"],
        [{ tool: "getAgent", part: "context" }, "JSON Pointer"],
        [{ tool: "getAgent", part: "", offset: -1 }, "whole number"],
        [{ tool: "getAgent", part: "", arguments: [1] }, "object"],
    ])("refuses malformed input %o", (args, says) => {
        const plan = planReadPart(args, tools());
        expect(plan.kind).toBe("refused");
        expect(plan.kind === "refused" && plan.error).toContain(says);
    });
});
