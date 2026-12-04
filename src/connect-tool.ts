import type { JsonSchema, ToolDef } from "./tool-def.js";

const DASHBOARD_ORIGIN = "https://omnidim.io";

const CONNECT_PATHS: Record<string, { label: string; path: string; listTool: string }> = {
    twilio: { label: "Twilio", path: "/phone-numbers?import=twilio", listTool: "listPhoneNumbers" },
    exotel: { label: "Exotel", path: "/phone-numbers?import=exotel", listTool: "listPhoneNumbers" },
    sip_trunk: { label: "SIP trunk", path: "/phone-numbers?import=sip_trunk", listTool: "listPhoneNumbers" },
    whatsapp: { label: "WhatsApp", path: "/whatsapp/connect", listTool: "listWhatsappNumbers" },
};

const NAME = "connectPhoneNumber";
const INTEGRATION_NAME = "connectIntegration";

const CONNECT_INTEGRATION_TYPES: Record<string, string> = {
    calendly: "Calendly",
    google_sheets: "Google Sheets (after each call)",
    google_sheets_during_call: "Google Sheets (during the call)",
    google_calendar: "Google Calendar",
    hubspot: "HubSpot",
    salesforce: "Salesforce",
    zoho_bigin: "Zoho Bigin",
    slack: "Slack",
};

const INTEGRATION_INPUT_SCHEMA: JsonSchema = {
    type: "object",
    properties: {
        integration_type: {
            type: "string",
            enum: Object.keys(CONNECT_INTEGRATION_TYPES),
            description: "The app to connect.",
        },
    },
    required: ["integration_type"],
};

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

export function isConnectIntegrationTool(name: string): boolean {
    return name === INTEGRATION_NAME;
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
    map.set(INTEGRATION_NAME, {
        name: "connectIntegration",
        description:
            "Get the link where the user connects an app that needs their own sign-in: Calendly, Google Sheets, " +
            "Google Calendar, HubSpot, Salesforce, Zoho Bigin or Slack. The link opens that app's connect dialog " +
            "on omnidim.io, where the user signs in, so no password or token goes through the chat. Give the user " +
            "the link, wait until they say it is done, then find the new integration with `listIntegrations` " +
            "(`integration_type` set, `order: newest`) and attach it with `agentIntegrationActions`." +
            "\n\n(Tags: Integrations)",
        inputSchema: INTEGRATION_INPUT_SCHEMA,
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

export function callConnectIntegrationTool(args: Record<string, unknown>): {
    content: { type: "text"; text: string }[];
    isError?: boolean;
} {
    const type = typeof args.integration_type === "string" ? args.integration_type : "";
    const label = Object.hasOwn(CONNECT_INTEGRATION_TYPES, type) ? CONNECT_INTEGRATION_TYPES[type] : undefined;
    if (!label) {
        const names = Object.keys(CONNECT_INTEGRATION_TYPES).join(", ");
        return {
            content: [{ type: "text", text: `${INTEGRATION_NAME} needs an integration_type from: ${names}` }],
            isError: true,
        };
    }
    const url = `${DASHBOARD_ORIGIN}/integration?connect=${type}`;
    const text =
        `Send the user this link to connect ${label}: ${url}\n` +
        `It opens the ${label} connect dialog. They sign in there, on their OmniDimension account. Do not ask ` +
        `for a password or token in the chat. When the user says it is done, call \`listIntegrations\` with ` +
        `integration_type \`${type}\` and order \`newest\` to find the new integration, then attach it to the ` +
        `agent with \`agentIntegrationActions\`.`;
    return { content: [{ type: "text", text }] };
}
