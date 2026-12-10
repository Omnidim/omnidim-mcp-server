import { TOOL_MARKS } from "./tool-marks.js";

export interface ToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

const HAND_MARKS: Record<string, ToolAnnotations> = {
  showWorkflow: { title: "Show workflow canvas", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  searchDocs: { title: "Search the docs", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  readDoc: { title: "Read a docs page", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  readGuide: { title: "Read a playbook or guide", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  connectPhoneNumber: { title: "Connect your own number", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  connectIntegration: { title: "Connect an app that needs sign-in", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  readPart: { title: "Read part of a reply in full", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

export function toolAnnotations(def: { name: string; method: string }): ToolAnnotations {
  return { ...(TOOL_MARKS[def.name] ?? HAND_MARKS[def.name]) };
}

export function readOnlyMode(env: Record<string, string | undefined> = process.env): boolean {
  return ["1", "true", "on", "yes"].includes((env.OMNIDIM_READONLY ?? "").toLowerCase());
}

export function keepReadOnlyTools(map: Map<string, { name: string; method: string }>): void {
  for (const def of map.values()) {
    if (!toolAnnotations(def).readOnlyHint) map.delete(def.name);
  }
}
