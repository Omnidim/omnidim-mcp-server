import { describe, expect, it } from "vitest";

import { annotationsFor, applyBriefs, mcpMarks, mergePlan, strictPagination } from "../scripts/x-mcp.mjs";

describe("x-mcp marks", () => {
  it("fails an operation with no block", () => {
    expect(() => mcpMarks("newThing", "post", {})).toThrow("newThing has no x-mcp block");
  });

  it.each([
    [{ title: "T", effect: "maybe" }],
    [{ effect: "read" }],
    [{ title: "T", effect: "read", "open-world": true }],
    [{ title: "T", effect: "write", colour: "red" }],
    [{ hidden: "" }],
    [{ hidden: "why", title: "T" }],
    [{ title: 5, effect: "write" }],
    [{ hidden: null }],
    [{ hidden: false }],
    [{ title: "T", effect: "write", "hide-params": "user_id" }],
    [{ title: "T", effect: "write", "hide-params": [1] }],
    [{ title: "T", effect: "write", "open-world": 1 }],
    [{ title: "T", effect: ["write"] }],
  ])("fails a malformed block %j", (block) => {
    expect(() => mcpMarks("op", "post", { "x-mcp": block })).toThrow("bad x-mcp on op");
  });

  it("fails a GET that is not a read", () => {
    expect(() => mcpMarks("op", "get", { "x-mcp": { title: "T", effect: "write" } })).toThrow(
      "bad x-mcp on op",
    );
  });

  it("passes a hidden block through", () => {
    expect(mcpMarks("op", "post", { "x-mcp": { hidden: "Admin only." } })).toEqual({
      hidden: "Admin only.",
    });
  });

  it.each([
    [
      { title: "List things", effect: "read" },
      { title: "List things", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    ],
    [
      { title: "Save thing", effect: "write" },
      { title: "Save thing", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    ],
    [
      { title: "Call someone", effect: "destructive", "open-world": true },
      { title: "Call someone", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    ],
  ])("maps %j to hints", (block, expected) => {
    expect(annotationsFor(block)).toEqual(expected);
  });
});

describe("x-mcp-brief", () => {
    const BRIEF = "Post-call actions. Add them with addPostCallAction.";
    const spec = (brief: unknown) => ({
        components: {
            schemas: {
                Big: {
                    type: "object",
                    "x-mcp-brief": brief,
                    properties: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`f${i}`, { type: "string" }])),
                },
                Small: { type: "object", properties: { a: { type: "string" } } },
            },
        },
    });

    it("swaps a briefed schema for one free-form line and leaves others alone", () => {
        const s = spec(BRIEF);
        expect(applyBriefs(s)).toBe(1);
        expect(s.components.schemas.Big).toEqual({ type: "object", additionalProperties: true, description: BRIEF });
        expect(s.components.schemas.Small).toEqual({ type: "object", properties: { a: { type: "string" } } });
    });

    it.each(["", "  ", 3, "two\nlines", "x".repeat(401)])("fails a bad brief %j", (brief) => {
        expect(() => applyBriefs(spec(brief))).toThrow("bad x-mcp-brief on Big");
    });
});

describe("x-mcp merge", () => {
    const groups = {
        workflowActions: { title: "Turn workflow on or off", description: "Turn it." },
    };
    const member = (opId: string, action: unknown, effect = "destructive", extra = {}) => ({
        opId,
        marks: { title: opId, effect, merge: { tool: "workflowActions", action }, ...extra },
    });

    it.each([
        [{ tool: "workflowActions" }],
        [{ tool: "workflowActions", action: "" }],
        [{ tool: "workflowActions", action: "Turn On" }],
        [{ tool: 5, action: "on" }],
        [{ tool: "workflowActions", action: [] }],
    ])("fails a bad merge mark %j", (merge) => {
        expect(() => mcpMarks("op", "post", { "x-mcp": { title: "T", effect: "write", merge } })).toThrow(
            "bad x-mcp on op: merge takes",
        );
    });

    it("plans one tool per group, with every action routed to its operation", () => {
        const plan = mergePlan(groups, [member("activateWorkflow", "activate"), member("deactivateWorkflow", "deactivate")]);
        expect(plan.groups).toEqual({ workflowActions: { description: "Turn it.", field: "action" } });
        expect(plan.members).toEqual({
            activateWorkflow: { tool: "workflowActions", actions: ["activate"], passes: false },
            deactivateWorkflow: { tool: "workflowActions", actions: ["deactivate"], passes: false },
        });
    });

    it("asks before the merged tool's strongest action", () => {
        const plan = mergePlan(groups, [
            member("activateWorkflow", "activate", "write", { "open-world": true }),
            member("deactivateWorkflow", "deactivate", "destructive"),
        ]);
        expect(plan.marks.workflowActions).toEqual({
            title: "Turn workflow on or off",
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: true,
        });
    });

    it("marks a listed action as passed through to the body", () => {
        const plan = mergePlan(groups, [member("start", "start"), member("control", ["pause", "resume"])]);
        expect(plan.members.control).toEqual({ tool: "workflowActions", actions: ["pause", "resume"], passes: true });
    });

    it("fails a merge into an undeclared tool", () => {
        expect(() => mergePlan({}, [member("a", "on"), member("b", "off")])).toThrow(
            "workflowActions is not declared under x-mcp-tools",
        );
    });

    it("fails a merged tool with one operation", () => {
        expect(() => mergePlan(groups, [member("a", "on")])).toThrow("workflowActions folds one operation");
    });

    it("fails two operations claiming one action", () => {
        expect(() => mergePlan(groups, [member("a", "on"), member("b", "on")])).toThrow(
            "workflowActions: action on names two operations",
        );
    });
});

describe("strictPagination", () => {
  it("makes pagination integer >= 1", () => {
    expect(strictPagination('"pageno":{"type":"number","default":1}')).toBe('"pageno":{"type":"integer","minimum":1,"default":1}');
  });
  it("reads the fields in any order", () => {
    expect(strictPagination('"pageno":{"default":1,"description":"Page number.","type":"number"}'))
      .toBe('"pageno":{"type":"integer","minimum":1,"default":1,"description":"Page number."}');
  });
  it("leaves another type alone", () => {
    expect(strictPagination('"page":{"type":"string"}')).toBe('"page":{"type":"string"}');
  });
  it("keeps a minimum the spec already set, so tsc sees one key", () => {
    const out = strictPagination('"pagesize":{"type":"number","minimum":1,"default":30,"maximum":150}');
    expect(out).toBe('"pagesize":{"type":"integer","minimum":1,"default":30,"maximum":150}');
    expect(out.match(/"minimum"/g)).toHaveLength(1);
  });
});
