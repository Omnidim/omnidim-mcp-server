import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
    answers: [] as string[],
    savedKey: null as string | null,
    validKeys: new Set<string>(),
    clients: [] as { id: string; name: string; fails?: boolean }[],
    installs: [] as string[],
    written: [] as string[],
    out: "",
    telemetryOff: true,
    silentStdin: false,
}));

vi.mock("node:readline/promises", () => ({
    createInterface: () => ({
        question: (q: string) => {
            h.out += q;
            const answer = h.answers.shift();
            if (answer === undefined && h.silentStdin) return new Promise<string>(() => {});
            return Promise.resolve(answer ?? "");
        },
        once: (event: string, cb: (line: string) => void) => {
            if (event === "line" && !(h.silentStdin && h.answers.length === 0))
                queueMicrotask(() => cb(h.answers.shift() ?? ""));
        },
        on: () => {},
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
    flushTelemetry: vi.fn(async () => {}),
    isTelemetryDisabled: () => h.telemetryOff,
}));

import * as telemetry from "../src/telemetry.js";
import { runSetup } from "../src/setup.js";

beforeEach(() => {
    Object.assign(h, { answers: [], savedKey: null, validKeys: new Set(), clients: [], installs: [], written: [], out: "", telemetryOff: true, silentStdin: false });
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

    it("trims a typed key and tells the user how to add a client by hand when an install fails", async () => {
        h.validKeys.add("good");
        h.clients = [{ id: "cursor", name: "Cursor", fails: true }];
        h.answers = ["  good  ", "y"];

        expect(await runSetup()).toBe(0);

        expect(h.written).toEqual(["good"]);
        expect(h.out).toContain("add manually: claude mcp add omnidim -- npx -y @omnidim-ai/mcp-server");
    });

    it("asks for a new key when the saved key is rejected, without offering to reuse it", async () => {
        h.savedKey = "stale";
        h.validKeys.add("fresh");
        h.answers = ["fresh"];

        expect(await runSetup()).toBe(0);

        expect(h.out).toContain("saved key: Uh oh! Key rejected");
        expect(h.out).not.toContain("Reuse this key?");
        expect(h.written).toEqual(["fresh"]);
        expect(telemetry.emitSetupKeyResult).not.toHaveBeenCalledWith("reused");
    });

    it("reports the install and says how to turn telemetry off when telemetry is on", async () => {
        h.telemetryOff = false;
        h.validKeys.add("good");
        h.clients = [{ id: "cursor", name: "Cursor" }];
        h.answers = ["good", "y"];

        expect(await runSetup()).toBe(0);

        expect(telemetry.emitInstall).toHaveBeenCalledTimes(1);
        expect(h.out).toContain("Disable: npx -y @omnidim-ai/mcp-server telemetry disable");
    });
});

describe("runSetup when it is stopped or nothing is typed", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("stops with no_tty and prints the manual command when nothing is piped in", async () => {
        vi.useFakeTimers();
        h.silentStdin = true;

        const result = runSetup();
        await vi.advanceTimersByTimeAsync(5000);

        expect(await result).toBe(1);
        expect(telemetry.emitSetupKeyResult).toHaveBeenCalledWith("no_tty");
        expect(h.out).toContain("claude mcp add omnidim -- npx -y @omnidim-ai/mcp-server");
    });

    it("reports interrupted and exits 130 on SIGINT at the key prompt", async () => {
        const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
        h.silentStdin = true;

        void runSetup();
        await vi.waitFor(() => expect(h.out).toContain("API key: "));
        process.emit("SIGINT");

        await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(130));
        expect(telemetry.emitSetupKeyResult).toHaveBeenCalledWith("interrupted");
        expect(telemetry.flushTelemetry).toHaveBeenCalled();
    });

    it("reports the client_confirm phase and exits 143 on SIGTERM at the install question", async () => {
        const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
        h.silentStdin = true;
        h.validKeys.add("good");
        h.clients = [{ id: "cursor", name: "Cursor" }];
        h.answers = ["good"];

        void runSetup();
        await vi.waitFor(() => expect(h.out).toContain("Install for all?"));
        process.emit("SIGTERM");

        await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(143));
        expect(telemetry.emitSetupFinished).toHaveBeenCalledWith(0, 0, { outcome: "interrupted", phase: "client_confirm" });
    });

    it("removes its signal handlers when setup ends", async () => {
        const before = process.listenerCount("SIGINT");
        h.validKeys.add("good");
        h.answers = ["good"];

        expect(await runSetup()).toBe(0);

        expect(process.listenerCount("SIGINT")).toBe(before);
    });
});

describe("runSetup in a terminal", () => {
    const keys: string[] = [];
    let raw: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        keys.length = 0;
        Object.defineProperty(process.stdin, "isTTY", { value: true, configurable: true });
        raw = vi.fn((on: boolean) => {
            if (on) queueMicrotask(() => process.stdin.emit("data", Buffer.from(keys.shift() ?? "\r")));
            return process.stdin;
        });
        Object.defineProperty(process.stdin, "setRawMode", { value: raw, configurable: true });
        vi.spyOn(process.stdin, "resume").mockImplementation(() => process.stdin);
        vi.spyOn(process.stdin, "pause").mockImplementation(() => process.stdin);
    });

    it("masks each key, applies backspace and delete, and ignores other control keys", async () => {
        h.validKeys.add("de");
        keys.push("ab\x7fc\x08\x08\x08d\x01e\r");

        expect(await runSetup()).toBe(0);

        expect(h.written).toEqual(["de"]);
        expect(h.out.split("\b \b").length - 1).toBe(3);
        expect(h.out.split("*").length - 1).toBe(5);
        expect(raw).toHaveBeenLastCalledWith(false);
    });

    it("restores the terminal and exits 130 on Ctrl+C", async () => {
        const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
        keys.push("x\x03");

        void runSetup();

        await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(130));
        expect(telemetry.emitSetupKeyResult).toHaveBeenCalledWith("interrupted");
        expect(raw).toHaveBeenLastCalledWith(false);
        expect(h.written).toEqual([]);
    });
});
