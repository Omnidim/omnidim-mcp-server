import { describe, expect, it } from "vitest";

import { addConnectTool, callConnectTool, isConnectTool } from "../src/connect-tool.js";
import type { ToolDef } from "../src/tool-def.js";
import { toolAnnotations } from "../src/tool-annotations.js";

const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content[0].text ?? "";

describe("connectPhoneNumber", () => {
    it("is added to the tool map and marked read-only", () => {
        const map = new Map<string, ToolDef>();
        addConnectTool(map);
        expect([...map.keys()]).toEqual(["connectPhoneNumber"]);
        expect(isConnectTool("connectPhoneNumber")).toBe(true);
        expect(toolAnnotations({ name: "connectPhoneNumber", method: "get" }).readOnlyHint).toBe(true);
    });

    it.each([
        ["twilio", "https://omnidim.io/phone-numbers?import=twilio", "listPhoneNumbers"],
        ["exotel", "https://omnidim.io/phone-numbers?import=exotel", "listPhoneNumbers"],
        ["sip_trunk", "https://omnidim.io/phone-numbers?import=sip_trunk", "listPhoneNumbers"],
        ["whatsapp", "https://omnidim.io/whatsapp/connect", "listWhatsappNumbers"],
    ])("gives the %s link and the list tool to call next", (provider, url, listTool) => {
        const result = callConnectTool({ provider });
        expect(result.isError).toBeUndefined();
        expect(text(result)).toContain(url);
        expect(text(result)).toContain(`\`${listTool}\``);
    });

    it("refuses an unknown provider", () => {
        const result = callConnectTool({ provider: "plivo" });
        expect(result.isError).toBe(true);
        expect(text(result)).toContain("twilio");
    });
});
