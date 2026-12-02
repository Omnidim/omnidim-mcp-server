import type { JsonSchema, ToolDef } from "./tool-def.js";

const DASHBOARD_ORIGIN = "https://omnidim.io";

const CONNECT_PATHS: Record<string, { label: string; path: string; listTool: string }> = {
    twilio: { label: "Twilio", path: "/phone-numbers?import=twilio", listTool: "listPhoneNumbers" },
    exotel: { label: "Exotel", path: "/phone-numbers?import=exotel", listTool: "listPhoneNumbers" },
    sip_trunk: { label: "SIP trunk", path: "/phone-numbers?import=sip_trunk", listTool: "listPhoneNumbers" },
    whatsapp: { label: "WhatsApp", path: "/whatsapp/connect", listTool: "listWhatsappNumbers" },
};

const NAME = "connectPhoneNumber";

const INPUT_SCHEMA: JsonSchema = {
    type: "object",
    properties: {
        provider: {
            type: "string",
            enum: Object.keys(CONNECT_PATHS),
            description: "Where the number lives now.",
        },
    },
    required: ["provider"],
};

export function isConnectTool(name: string): boolean {
    return name === NAME;
}

export function addConnectTool(map: Map<string, ToolDef>): void {
    map.set(NAME, {
        name: "connectPhoneNumber",
        description:
            "Get the link where the user connects a number they already own: Twilio, Exotel, a SIP trunk, " +
            "or WhatsApp. The user signs in to that provider or enters its credentials on omnidim.io, so no " +
            "password, token or API key ever goes through the chat. Never ask the user to paste one here. " +
            "Give the user the link, wait until they say it is done, then find the new number with the list " +
            "tool this tool names. To get a new number instead, use `searchPhoneNumbers` and " +
            "`purchasePhoneNumber`.\n\n(Tags: Phone numbers)",
        inputSchema: INPUT_SCHEMA,
        method: "get",
        pathTemplate: "",
        executionParameters: [],
        securityRequirements: [],
    });
}

export function callConnectTool(args: Record<string, unknown>): {
    content: { type: "text"; text: string }[];
    isError?: boolean;
} {
    const provider = typeof args.provider === "string" ? args.provider : "";
    const found = Object.hasOwn(CONNECT_PATHS, provider) ? CONNECT_PATHS[provider] : undefined;
    if (!found) {
        const names = Object.keys(CONNECT_PATHS).join(", ");
        return { content: [{ type: "text", text: `${NAME} needs a provider from: ${names}` }], isError: true };
    }
    const url = `${DASHBOARD_ORIGIN}${found.path}`;
    const text =
        `Send the user this link to connect their ${found.label} number: ${url}\n` +
        `They finish there, signed in to their OmniDimension account. Do not ask for the ${found.label} ` +
        `credentials in the chat. When the user says it is done, call \`${found.listTool}\` to find the new number.`;
    return { content: [{ type: "text", text }] };
}
