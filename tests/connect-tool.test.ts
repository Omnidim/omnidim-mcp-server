import { describe, expect, it } from "vitest";

import {
    addConnectTool,
    callConnectIntegrationTool,
    callConnectTool,
    isConnectIntegrationTool,
    isConnectTool,
} from "../src/connect-tool.js";
import type { ToolDef } from "../src/tool-def.js";
import { toolAnnotations } from "../src/tool-annotations.js";

const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content[0].text ?? "";

describe("connectPhoneNumber", () => {
    it("is added to the tool map and marked read-only", () => {
        const map = new Map<string, ToolDef>();
        addConnectTool(map);
        expect([...map.keys()]).toEqual(["connectPhoneNumber", "connectIntegration"]);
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

describe("connectIntegration", () => {
    it("is routed and marked read-only", () => {
        expect(isConnectIntegrationTool("connectIntegration")).toBe(true);
        expect(isConnectTool("connectIntegration")).toBe(false);
        expect(toolAnnotations({ name: "connectIntegration", method: "get" }).readOnlyHint).toBe(true);
    });

    it.each(["calendly", "google_sheets", "hubspot"])("gives the %s connect dialog link", (type) => {
        const result = callConnectIntegrationTool({ integration_type: type });
        expect(result.isError).toBeUndefined();
        expect(text(result)).toContain(`https://omnidim.io/integration?connect=${type}`);
        expect(text(result)).toContain("`listIntegrations`");
    });

    it("refuses a type that needs no sign-in", () => {
        const result = callConnectIntegrationTool({ integration_type: "custom_api" });
        expect(result.isError).toBe(true);
        expect(text(result)).toContain("calendly");
    });
});
