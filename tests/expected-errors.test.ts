import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isNetworkError, unlessFsError } from "../src/expected-errors.js";

describe("unlessFsError", () => {
    it("returns the fallback when the file system refuses", () => {
        expect(unlessFsError(() => readFileSync("/no/such/omnidim/file", "utf8"), "fallback")).toBe("fallback");
    });

    it("rethrows anything that is not a file system error", () => {
        expect(() => unlessFsError(() => JSON.parse("{"), "fallback")).toThrow(SyntaxError);
    });
});

describe("isNetworkError", () => {
    it("treats a failed fetch and an abort as network errors", () => {
        expect(isNetworkError(new TypeError("fetch failed"))).toBe(true);
        expect(isNetworkError(Object.assign(new Error("aborted"), { name: "AbortError" }))).toBe(true);
    });

    it("does not treat a parse error as a network error", () => {
        expect(isNetworkError(new SyntaxError("bad json"))).toBe(false);
    });
});
