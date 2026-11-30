import { describe, expect, it } from "vitest";

import { classifyToolError, requestIdNote } from "../src/tool-errors.js";

describe("classifyToolError", () => {
    it("maps known HTTP statuses to their own code", () => {
        expect(classifyToolError({ isAxiosError: true, response: { status: 401 } })).toBe("http_401");
        expect(classifyToolError({ isAxiosError: true, response: { status: 404 } })).toBe("http_404");
        expect(classifyToolError({ isAxiosError: true, response: { status: 500 } })).toBe("http_500");
    });

    it("buckets uncommon statuses by class", () => {
        expect(classifyToolError({ isAxiosError: true, response: { status: 418 } })).toBe("http_4xx");
        expect(classifyToolError({ isAxiosError: true, response: { status: 504 } })).toBe("http_5xx");
    });

    it("separates timeout from generic network errors", () => {
        expect(classifyToolError({ isAxiosError: true, code: "ECONNABORTED" })).toBe("timeout");
        expect(classifyToolError({ isAxiosError: true, code: "ECONNREFUSED" })).toBe("network");
    });

    it("recognizes zod validation and falls back to unknown", () => {
        expect(classifyToolError({ name: "ZodError" })).toBe("validation");
        expect(classifyToolError(new Error("boom"))).toBe("unknown");
    });
});

describe("requestIdNote", () => {
    it("names the server's request id so a user can quote it to support", () => {
        expect(requestIdNote({ "x-request-id": "4bf92f3577b34da6a3ce929d0e0e4736" }))
            .toBe(" Request id: 4bf92f3577b34da6a3ce929d0e0e4736.");
    });

    it("reads axios header objects, whatever the case of the name", () => {
        const headers = { get: (name: string) => (name.toLowerCase() === "x-request-id" ? "abc123" : undefined) };
        expect(requestIdNote(headers)).toBe(" Request id: abc123.");
    });

    it("adds nothing when the server sent no id", () => {
        expect(requestIdNote({})).toBe("");
        expect(requestIdNote(undefined)).toBe("");
    });
});
