import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const src = readFileSync(resolve(__dirname, "../src/index.ts"), "utf8");

describe("API base URL", () => {
    it("is pinned to the production API at omnidim.io", () => {
        expect(src).toContain(
            'export const API_BASE_URL = "https://omnidim.io/api/v1";',
        );
    });

    it("is not overridable via environment variable", () => {
        expect(src).not.toContain("process.env.API_BASE_URL");
    });
});
