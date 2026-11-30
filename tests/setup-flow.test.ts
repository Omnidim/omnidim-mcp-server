import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
    answers: [] as string[],
    savedKey: null as string | null,
    validKeys: new Set<string>(),
    clients: [] as { id: string; name: string; fails?: boolean }[],
    installs: [] as string[],
    written: [] as string[],
    out: "",
}));

vi.mock("node:readline/promises", () => ({
    createInterface: () => ({
        question: async (q: string) => {
            h.out += q;
            return h.answers.shift() ?? "";
        },
        once: (event: string, cb: (line: string) => void) => {
            if (event === "line") queueMicrotask(() => cb(h.answers.shift() ?? ""));
        },
        close: () => {},
    }),
}));
vi.mock("axios", () => ({
    default: {
        get: async (_url: string, opts: { headers: { Authorization: string } }) => ({
            status: h.validKeys.has(opts.headers.Authorization.replace("Bearer ", "")) ? 200 : 401,
        }),
    },
}));
vi.mock("../src/credentials.js", () => ({
    CREDENTIALS_PATH: "/home/u/.omnidim/credentials",
    readApiKey: () => h.savedKey,
    writeApiKey: (key: string) => {
        h.written.push(key);
        return "/home/u/.omnidim/credentials";
    },
}));
vi.mock("../src/clients.js", () => ({
    buildTargets: () =>
        h.clients.map((c) => ({
            ...c,
            detect: () => true,
            install: (key: string) => {
                if (c.fails) throw new Error("config locked");
                h.installs.push(`${c.id}:${key}`);
            },
        })),
    describeInstallError: () => ({ error_code: "unknown" }),
}));
vi.mock("../src/banner.js", () => ({ printAnimatedSetupBanner: async () => {} }));
vi.mock("../src/logger.js", () => ({ appendLog: vi.fn() }));
vi.mock("../src/telemetry.js", () => ({
    emitInstall: vi.fn(),
    emitSetupClientResult: vi.fn(),
    emitSetupFinished: vi.fn(),
    emitSetupKeyResult: vi.fn(),
    emitSetupStarted: vi.fn(),
    isTelemetryDisabled: () => true,
}));

import * as telemetry from "../src/telemetry.js";
import { runSetup } from "../src/setup.js";

beforeEach(() => {
    Object.assign(h, { answers: [], savedKey: null, validKeys: new Set(), clients: [], installs: [], written: [], out: "" });
    vi.clearAllMocks();
    vi.spyOn(process.stdout, "write").mockImplementation((s: string | Uint8Array) => {
        h.out += String(s);
        return true;
    });
    Object.defineProperty(process.stdin, "isTTY", { value: false, configurable: true });
});

describe("runSetup", () => {
    it("saves a typed key and installs it for every detected client", async () => {
        h.validKeys.add("good");
        h.clients = [{ id: "claude_code", name: "Claude Code" }, { id: "cursor", name: "Cursor" }];
        h.answers = ["good", "y"];

        expect(await runSetup()).toBe(0);

        expect(h.written).toEqual(["good"]);
        expect(h.installs).toEqual(["claude_code:good", "cursor:good"]);
        expect(telemetry.emitSetupKeyResult).toHaveBeenCalledWith("entered");
        expect(telemetry.emitSetupFinished).toHaveBeenCalledWith(2, 0);
    });

    it("gives up after three attempts, an empty line included, and reports the last reason", async () => {
        h.answers = ["bad1", "", "bad2", "never read"];

        expect(await runSetup()).toBe(1);

        expect(h.answers).toEqual(["never read"]);
        expect(h.written).toEqual([]);
        expect(h.out).toContain("empty input, try again");
        expect(h.out).toContain("three failed attempts, aborting.");
        expect(telemetry.emitSetupKeyResult).toHaveBeenCalledWith("rejected_401");
    });

    it("reuses a working saved key without writing it again", async () => {
        h.savedKey = "saved";
        h.validKeys.add("saved");
        h.clients = [{ id: "cursor", name: "Cursor" }];
        h.answers = ["", "y"];

        expect(await runSetup()).toBe(0);

        expect(h.written).toEqual([]);
        expect(h.installs).toEqual(["cursor:saved"]);
        expect(telemetry.emitSetupKeyResult).toHaveBeenCalledWith("reused");
    });

    it.each(["n", "no", " NO "])("asks for a new key when the saved key is declined with %j", async (no) => {
        h.savedKey = "saved";
        h.validKeys = new Set(["saved", "fresh"]);
        h.answers = [no, "fresh"];

        expect(await runSetup()).toBe(0);

        expect(h.written).toEqual(["fresh"]);
        expect(h.out).toContain("no MCP clients detected");
        expect(telemetry.emitSetupFinished).toHaveBeenCalledWith(0, 0);
    });

    it("counts a failed client install and still finishes", async () => {
        h.validKeys.add("good");
        h.clients = [{ id: "cursor", name: "Cursor", fails: true }, { id: "claude_code", name: "Claude Code" }];
        h.answers = ["good", ""];

        expect(await runSetup()).toBe(0);

        expect(h.out).toContain("failed for Cursor: config locked");
        expect(telemetry.emitSetupClientResult).toHaveBeenCalledWith("cursor", "failed", { error_code: "unknown" });
        expect(telemetry.emitSetupFinished).toHaveBeenCalledWith(1, 1);
    });

    it.each(["n", "no", " No "])("installs nothing when the install is declined with %j", async (no) => {
        h.validKeys.add("good");
        h.clients = [{ id: "cursor", name: "Cursor" }];
        h.answers = ["good", no];

        expect(await runSetup()).toBe(0);

        expect(h.installs).toEqual([]);
        expect(telemetry.emitSetupFinished).toHaveBeenCalledWith(0, 0);
    });
});
