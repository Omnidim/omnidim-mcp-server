import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const src = readFileSync(resolve(__dirname, "../src/index.ts"), "utf8");

interface Schema {
    type?: string;
    description?: string;
    required?: string[];
    properties?: Record<string, Schema>;
    items?: Schema;
    allOf?: Schema[];
}

function inputSchemaOf(tool: string): Schema {
    const entry = src.slice(src.indexOf(`["${tool}", {`));
    const line = /^ +inputSchema: (\{.*\}),$/m.exec(entry);
    if (!line) throw new Error(`${tool} has no input schema`);
    return JSON.parse(line[1]);
}

function propertyNamed(schema: Schema, name: string): Schema | undefined {
    const own = schema.properties?.[name];
    if (own) return own;
    const nested = [...Object.values(schema.properties ?? {}), ...(schema.allOf ?? [])];
    return nested.map((child) => propertyNamed(child, name)).find(Boolean);
}

const EXCLUDED_TOOLS = [
    "listSimulations",
    "createSimulation",
    "getSimulation",
    "updateSimulation",
    "deleteSimulation",
    "startSimulation",
    "stopSimulation",
    "enhancePrompt",
    "createClonedVoice",
    "listChildOrganizations",
    "addUser",
    "setUserAccessControl",
    "setUserExpiry",
    "setChildConcurrency",
    "calculateCreditOperation",
    "transferCreditsToChild",
    "revertCreditsFromChild",
    "getResellerCreditLogs",
    "getResellerKycStatus",
    "getResellerKycRequirements",
    "submitResellerKycStep",
];

describe("generated tool catalogue", () => {
    it("does not expose excluded tools", () => {
        for (const name of EXCLUDED_TOOLS) {
            expect(src, `tool ${name} should be excluded`).not.toContain(`["${name}"`);
        }
    });

    it("keeps the core agent and call tools", () => {
        for (const name of ["createAgent", "updateAgent", "dispatchCall", "listPhoneNumbers"]) {
            expect(src).toContain(`["${name}"`);
        }
    });

    it("exposes the bulk-call parity tools", () => {
        for (const name of [
            "startBulkCall", "addBulkCallContacts", "retryBulkCall",
            "setBulkCallConcurrency", "setBulkCallDailyTimeControl",
            "listBulkCallLines", "listBulkCallNumbers",
            "addBulkCallNumber", "setBulkCallNumberActive",
        ]) {
            expect(src).toContain(`["${name}"`);
        }
    });

    it("documents createBulkCall's draft, filtering, and rotation fields", () => {
        for (const field of ['"bot_id"', '"save_as_draft"', '"call_conditions"', '"rotation"']) {
            expect(src).toContain(field);
        }
    });

    it("exposes the phone number search, purchase, and release tools", () => {
        for (const name of ["searchPhoneNumbers", "purchasePhoneNumber", "releasePhoneNumber"]) {
            expect(src).toContain(`["${name}"`);
        }
    });

    it("documents createAgent's structured fields", () => {
        const schema = inputSchemaOf("createAgent");
        const sections = propertyNamed(schema, "context_breakdown");
        expect(sections?.type).toBe("array");
        expect(sections?.items?.required).toEqual(expect.arrayContaining(["title", "body"]));
        const timezone = propertyNamed(schema, "timezone");
        expect(timezone?.type).toBe("string");
        expect(timezone?.description).toMatch(/^IANA timezone/);
    });

    it("keeps every declared version in step with the package version", () => {
        const pkg = JSON.parse(readFileSync(resolve(__dirname, "../package.json"), "utf8"));
        const manifest = JSON.parse(readFileSync(resolve(__dirname, "../server.json"), "utf8"));
        expect(manifest.version).toBe(pkg.version);
        for (const entry of manifest.packages) {
            expect(entry.version, entry.identifier).toBe(pkg.version);
        }
        expect(src).toContain(`export const SERVER_VERSION = "${pkg.version}"; // x-release-please-version`);
    });

    it("fits the registry listing inside the registry's limits", () => {
        const manifest = JSON.parse(readFileSync(resolve(__dirname, "../server.json"), "utf8"));
        expect(manifest.title).toBe("OmniDimension");
        expect(manifest.description.length).toBeLessThanOrEqual(100);
        expect(manifest.icons[0]).toMatchObject({ mimeType: "image/png", sizes: ["512x512"] });
    });

    it("keeps the instructions in sync with the exposed surface", () => {
        expect(src).toContain("Dispatching calls: run listPhoneNumbers first.");
        for (const phrase of [
            "getAccountBalance",
            "how many minutes",
            "https://omnidim.io/billing",
            "provision_agent playbook",
            "no number and no KYC to start calling India or the US",
            "numbers_kyc",
        ]) expect(src).toContain(phrase);
        expect(src).not.toContain("Simulations: run scripted test scenarios");
    });
});
