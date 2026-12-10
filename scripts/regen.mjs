#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import * as yaml from 'js-yaml';
import { annotationsFor, applyBriefs, mcpMarks, mergePlan, strictPagination } from './x-mcp.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const SPEC_URL = 'https://docs.omnidim.io/openapi.yaml';
const SPEC_OVERRIDE = process.env.SPEC ? resolve(process.env.SPEC) : null;

async function loadSpecBytes() {
  if (SPEC_OVERRIDE) {
    if (!existsSync(SPEC_OVERRIDE)) {
      console.error(`spec not found: ${SPEC_OVERRIDE}`);
      process.exit(1);
    }
    return { bytes: readFileSync(SPEC_OVERRIDE), label: SPEC_OVERRIDE };
  }
  const res = await fetch(SPEC_URL);
  if (!res.ok) {
    console.error(`failed to fetch spec: ${res.status} ${SPEC_URL}`);
    process.exit(1);
  }
  return { bytes: Buffer.from(await res.arrayBuffer()), label: SPEC_URL };
}

const { bytes: specBytes, label: specLabel } = await loadSpecBytes();

const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
const TMP = mkdtempSync(join(tmpdir(), 'omnidim-mcp-regen-'));

console.log(`regenerating from ${specLabel}`);
console.log(`tmp output: ${TMP}`);

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function stripParams(op, names) {
  if (!names?.length) return 0;
  let n = 0;
  if (Array.isArray(op.parameters)) {
    const before = op.parameters.length;
    op.parameters = op.parameters.filter((p) => !names.includes(p?.name));
    n += before - op.parameters.length;
  }
  const schema = op.requestBody?.content?.['application/json']?.schema;
  if (schema?.properties) {
    for (const name of names) {
      if (name in schema.properties) {
        delete schema.properties[name];
        n += 1;
      }
      if (Array.isArray(schema.required)) {
        schema.required = schema.required.filter((r) => r !== name);
      }
    }
  }
  return n;
}
const spec = yaml.load(specBytes.toString('utf8'));

const isClientUserId = (x) =>
  x && typeof x === 'object' &&
  ((typeof x.$ref === 'string' && x.$ref.endsWith('/ClientUserId')) ||
    (/act as one of your clients|reseller accounts only|the client to act on/i.test(x.description ?? '')));
function stripClientUserId(node) {
  if (Array.isArray(node)) {
    for (let i = node.length - 1; i >= 0; i--) {
      if (node[i]?.name === 'user_id' && (isClientUserId(node[i]) || isClientUserId(node[i].schema))) node.splice(i, 1);
      else stripClientUserId(node[i]);
    }
    return;
  }
  if (!node || typeof node !== 'object') return;
  if (node.properties && isClientUserId(node.properties.user_id)) {
    delete node.properties.user_id;
    if (Array.isArray(node.required)) node.required = node.required.filter((r) => r !== 'user_id');
  }
  for (const v of Object.values(node)) stripClientUserId(v);
}
function dropClientUserIdRefs(node) {
  if (Array.isArray(node)) {
    for (let i = node.length - 1; i >= 0; i--) {
      if (typeof node[i]?.$ref === 'string' && node[i].$ref.endsWith('/parameters/ClientUserId')) node.splice(i, 1);
      else dropClientUserIdRefs(node[i]);
    }
    return;
  }
  if (node && typeof node === 'object') for (const v of Object.values(node)) dropClientUserIdRefs(v);
}
dropClientUserIdRefs(spec.paths);
stripClientUserId(spec);
for (const item of Object.values(spec.paths ?? {})) {
  for (const m of METHODS) {
    const op = item[m];
    if (op?.description?.includes('user_id')) {
      op.description = op.description.replace(/[^.]*`user_id`[^.]*\.\s*/g, '').trim();
    }
  }
}
const briefed = applyBriefs(spec);
let removed = 0;
let strippedParams = 0;
const toolMarks = {};
const mergedOps = [];
const singleOps = new Set();
for (const [specPath, item] of Object.entries(spec.paths ?? {})) {
  for (const m of METHODS) {
    const op = item[m];
    if (!op) continue;
    const marks = mcpMarks(op.operationId, m, op);
    if ('hidden' in marks) {
      delete item[m];
      removed += 1;
      continue;
    }
    strippedParams += stripParams(op, marks['hide-params']);
    toolMarks[op.operationId] = annotationsFor(marks);
    if (marks.merge) mergedOps.push({ opId: op.operationId, marks });
    else singleOps.add(op.operationId);
  }
  if (!METHODS.some((m) => item[m])) delete spec.paths[specPath];
}
const plan = mergePlan(spec['x-mcp-tools'] ?? {}, mergedOps);
for (const name of Object.keys(plan.groups)) {
  if (singleOps.has(name)) throw new Error(`${name} is both a merged tool and another tool`);
}
Object.assign(toolMarks, plan.marks);
writeFileSync(
  resolve(ROOT, 'src', 'tool-merges.ts'),
  `export interface MergeGroup { description: string; field: string }
export interface MergeMember { tool: string; actions: string[]; passes: boolean }

export const MERGE_GROUPS: Record<string, MergeGroup> = ${JSON.stringify(plan.groups, null, 2)};

export const MERGE_MEMBERS: Record<string, MergeMember> = ${JSON.stringify(plan.members, null, 2)};
`,
);
const FILTERED_SPEC = `${TMP}-filtered-spec.yaml`;
writeFileSync(FILTERED_SPEC, yaml.dump(spec, { noRefs: true }));
console.log(`hid ${removed} operations, dropped ${strippedParams} parameters and briefed ${briefed} schemas via x-mcp`);
const sortedMarks = Object.fromEntries(Object.entries(toolMarks).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(
  resolve(ROOT, 'src', 'tool-marks.ts'),
  `// Generated by scripts/regen.mjs from each spec operation's x-mcp block. Do not edit.
import type { ToolAnnotations } from "./tool-annotations.js";

export const TOOL_MARKS: Record<string, ToolAnnotations> = ${JSON.stringify(sortedMarks, null, 2)};
`,
);

const result = spawnSync(
  'npx',
  [
    '-y',
    'openapi-mcp-generator@4.1.0',
    '--input', FILTERED_SPEC,
    '--output', TMP,
    '--server-name', pkg.name,
    '--server-version', pkg.version,
    '--base-url', 'https://omnidim.io/api/v1',
    '--transport', 'stdio',
    '--force',
  ],
  { stdio: 'inherit' }
);
if (result.status !== 0) {
  rmSync(TMP, { recursive: true, force: true });
  rmSync(FILTERED_SPEC, { force: true });
  process.exit(result.status ?? 1);
}

const indexPath = resolve(ROOT, 'src/index.ts');
copyFileSync(join(TMP, 'src/index.ts'), indexPath);
rmSync(TMP, { recursive: true, force: true });
rmSync(FILTERED_SPEC, { force: true });

let src = readFileSync(indexPath, 'utf8');

src = src.replace(
  /\/\*\*\s*\n \* MCP Server generated from OpenAPI spec[\s\S]*?\*\//,
  '/**\n * OmniDimension MCP server.\n */'
);

src = src.replace(
  /export const SERVER_NAME = ".*?";/,
  'export const SERVER_NAME = "OmniDimension";'
);

src = src.replace(
  /\/\/ Load environment variables from \.env file\nimport dotenv from 'dotenv';\ndotenv\.config\(\);\n\n/,
  ''
);

src = src.replace(
  /\/\/ Base URL for the API, can be set via environment variable or determined from OpenAPI spec\nexport const API_BASE_URL = process\.env\.API_BASE_URL \|\| "https:\/\/omnidim\.io\/api\/v1";\nconsole\.error\("API_BASE_URL is set to:", API_BASE_URL\);/,
  `// Base URL for the API. Pinned to production; not env-overridable.
export const API_BASE_URL = "https://omnidim.io/api/v1";`
);

src = src.replace(
  /\/\/ Prepare the axios request configuration\n\s+const config: AxiosRequestConfig = \{\n/,
  `// Prepare the axios request configuration
    headers['user-agent'] = USER_AGENT;
    const config: AxiosRequestConfig = {
      timeout: 60_000,
`
);

src = src.replace(
  /import \{ jsonSchemaToZod \} from 'json-schema-to-zod';/,
  `import { buildToolSchema } from './tool-schema.js';`
);
src = src.replace(
  /function getZodSchemaFromJsonSchema\(jsonSchema: any, toolName: string\): z\.ZodTypeAny \{[\s\S]*?\n\}\n/,
  `const zodSchemaCache: WeakMap<object, z.ZodType> = new WeakMap();
function getZodSchemaFromJsonSchema(jsonSchema: any, _toolName: string): z.ZodType {
    let schema = zodSchemaCache.get(jsonSchema);
    if (!schema) zodSchemaCache.set(jsonSchema, schema = buildToolSchema(jsonSchema));
    return schema;
}
`
);

src = src.replace(
  /validatedArgs = zodSchema\.parse\(argsToParse\);/,
  'validatedArgs = zodSchema.parse(argsToParse) as JsonObject;'
);
src = src.replace(/\$\{error\.errors\.map\(e => /, '${error.issues.map(e => ');

src = src.replaceAll(
  /return !!process\.env\[`BEARER_TOKEN_\$\{schemeName\.replace\(\/\[\^a-zA-Z0-9\]\/g, '_'\)\.toUpperCase\(\)\}`\];/g,
  `return !!(process.env.OMNIDIM_API_KEY || process.env[\`BEARER_TOKEN_\${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}\`]);`
);
src = src.replaceAll(
  /const token = process\.env\[`BEARER_TOKEN_\$\{schemeName\.replace\(\/\[\^a-zA-Z0-9\]\/g, '_'\)\.toUpperCase\(\)\}`\];/g,
  `const token = process.env.OMNIDIM_API_KEY || process.env[\`BEARER_TOKEN_\${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}\`];`
);

const statusLine = "message = `API Error: Status ${error.response.status} (${error.response.statusText || 'Status text not available'}). `;";
if (!src.includes(statusLine)) {
  console.error(`formatApiError status line missing: generator output shape changed; investigate before re-running`);
  process.exit(2);
}
src = src.replace(
  statusLine,
  "message = `API Error: Status ${error.response.status} (${error.response.statusText || 'Status text not available'}).${requestIdNote(error.response.headers)} `;"
);

src = src.replace(
  "const contentType = response.headers['content-type']?.toLowerCase() || '';",
  "const contentType = String(response.headers['content-type'] ?? '').toLowerCase();"
);

const bannerAnchor = '/**\n * OmniDimension MCP server.\n */';
if (!src.includes(bannerAnchor)) {
  console.error(`banner anchor missing — generator output shape changed; investigate before re-running`);
  process.exit(2);
}
src = src.replace(
  bannerAnchor,
  `${bannerAnchor}\nimport { readApiKey } from "./credentials.js";\nimport { isInteractive, printInteractiveHelp, startupBanner } from "./banner.js";\nimport { USER_AGENT } from "./package-info.js";\nimport { redactSensitive, trimLargeResponse } from "./response-trim.js";\nimport { requestIdNote } from "./tool-errors.js";\nimport { beginSession, emitSessionCrash, emitSessionEnd, endSession, recordToolError, recordToolResult } from "./telemetry.js";\nimport { READ_GUIDE_INSTRUCTION, addGuideTool, callGuideTool, isGuideTool, registerProcedures } from "./procedures.js";\nimport { keepReadOnlyTools, readOnlyMode, toolAnnotations } from "./tool-annotations.js";\nimport { addShowWorkflow } from "./workflow-canvas.js";\nimport { toolDescription, toolMeta } from "./tool-hints.js";\nimport { addDocsTools, callDocsTool, isDocsTool } from "./docs-tools.js";\nimport { addConnectTool, callConnectTool, isConnectTool } from "./connect-tool.js";\nimport { addReadPartTool, isReadPartTool, planReadPart, type PartRead } from "./read-part-tool.js";\nimport { placeholderAt, readPart, refusedPlaceholderText } from "./reply-parts.js";\nimport { flatInputSchema, nestBodyArgs } from "./flat-args.js";\nimport { foldMergedTools, isMergedTool, pickMergedAction, unknownToolMessage } from "./merged-tools.js";\nimport { notifyUpdates } from "./update-notifier.js";\n`
);

src = src.replaceAll(
  "process.env.OMNIDIM_API_KEY || process.env[`BEARER_TOKEN_",
  "process.env.OMNIDIM_API_KEY || readApiKey() || process.env[`BEARER_TOKEN_"
);

const INSTRUCTIONS_BLOCK = `const SERVER_INSTRUCTIONS = \`OmniDimension lets you make and take phone calls for the user. You can call a person or a business and report back, build voice agents that answer or place calls, call a list of contacts, send WhatsApp messages, and automate what happens after a call. When the user asks what you can do, answer with these outcomes, not tool names.

Before the first call or anything else that spends money in a conversation, run getAccountBalance once. Tell the user their balance and about how many minutes of calls it buys. Phone calls also pay for the phone line, which depends on the country, so the real minutes are a little fewer. If it returns 403, the user has no billing access: say so and go on. New accounts start with a small free balance, enough for a few short test calls. To add more, send the user to https://omnidim.io/billing.

Every call runs through a voice agent. If the user has none, build a simple one with the provision_agent playbook, then call. Offer to call the user's own phone first so they can hear it.

The user needs no number and no KYC to start calling India or the US: an account with no numbers calls from OmniDimension's shared numbers. KYC applies only when the user buys or imports their own number in a country that requires it, such as India (+91): follow the numbers_kyc playbook then.

Surfaces:
- Agents: create, list, get, update, delete voice agents (transcriber, LLM, voice, post-call actions, transfer rules, dynamic-variable templating).
- Calls: dispatchCall for a single outbound call, listCallLogs and getCallLog for history and transcripts.
- Bulk calls: campaign management with scheduling, retry, and live status.
- Knowledge base: upload PDFs and attach to agents.
- Phone numbers: list, attach to agents, import from Twilio, Exotel, or SIP.
- Providers: discover available LLMs, voices, STT, and TTS engines.

Conventions:
- List endpoints accept pageno (>= 1) and pagesize (1-150). Use name to filter.
- For details on one item, call get<Resource>(id) after listing.
- Dispatching calls: run listPhoneNumbers first. If the account has numbers, pass the chosen one as from_number_id. If it has none, omit from_number_id and the platform's default number is used. Never guess a from_number_id.
- Configure OMNIDIM_API_KEY in your MCP client config to authenticate.
- API reference: https://docs.omnidim.io

\${READ_GUIDE_INSTRUCTION}\`;

`;
src = src.replace(
  /const server = new Server\(\s*\{ name: SERVER_NAME, version: SERVER_VERSION \},\s*\{ capabilities: \{ tools: \{\} \} \}\s*\);/,
  `${INSTRUCTIONS_BLOCK}const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {}, prompts: {}, resources: {} }, instructions: SERVER_INSTRUCTIONS }
);

// Prompts (procedures) and resources (reference) layered on top of the tools.
registerProcedures(server);`
);

src = src.replace(
  /^export const SERVER_VERSION = "([^"]+)";$/m,
  'export const SERVER_VERSION = "$1"; // x-release-please-version'
);

src = src.replace('([schemeName, scopesArray]) =>', '([schemeName]) =>');

src = src.replace(
  /try \{\s*\n\s*responseText = JSON\.stringify\(response\.data, null, 2\);\s*\n\s*\} catch \(e\) \{/,
  `try {
             const trimmed = trimLargeResponse(response.data);
             responseText = trimmed.text;
             if (trimmed.note) responseText += \`\\n\\n\${trimmed.note}\`;
         } catch {`
);

src = strictPagination(src);

src = src.replace(
  / {4}\/\/ Log warning if security is required but not available\n[\s\S]*?\n {4}\}\n/,
  `    else if (definition.securityRequirements?.length > 0) {
        recordToolResult(toolName, 'no_api_key');
        return {
            isError: true,
            content: [{
                type: 'text',
                text: \`OMNIDIM_API_KEY is not set. Configure it in your MCP client's "env" block, then restart the client. Get a key at https://omnidim.io/api-management.\`,
            }],
        };
    }
`
);

src = src.replace(
  /(async function main\(\) \{\s*\n)\/\/ Set up stdio transport\s*\n(\s*try \{)/,
  `$1  if (process.argv[2] === "setup") {
    // setup reports its own interruption; the server's session_end shutdown would exit 0 first.
    process.off('SIGINT', cleanup);
    process.off('SIGTERM', cleanup);
    const { runSetup } = await import("./setup.js");
    const code = await runSetup();
    // setup fires its events without awaiting; exiting now would drop them (install never arrived).
    const { flushTelemetry } = await import("./telemetry.js");
    await flushTelemetry();
    process.exit(code);
  }
  if (process.argv[2] === "telemetry") {
    const { runTelemetryCommand } = await import("./telemetry-cli.js");
    process.exit(await runTelemetryCommand(process.argv[3]));
  }
  if (process.argv[2] === "doctor") {
    const { runDoctor } = await import("./doctor.js");
    process.exit(await runDoctor());
  }
  if (isInteractive()) {
    printInteractiveHelp(SERVER_VERSION);
    process.exit(0);
  }
$2`
);

src = src.replace(
  /^.*console\.error\(`\$\{SERVER_NAME\} MCP Server.*$/m,
  `    console.error(startupBanner(SERVER_VERSION, toolDefinitionMap.size));\n    beginSession();\n    // Only for the stdio server: a client that closes the pipe or hangs up (not kill -9) sends no other end signal.\n    process.on('SIGHUP', cleanup);\n    process.stdin.on('end', cleanup);\n    notifyUpdates(SERVER_VERSION);`
);

src = src.replace(
  /async function cleanup\(\) \{\s*\n\s*console\.error\("Shutting down MCP server\.\.\."\);\s*\n\s*process\.exit\(0\);\s*\n\}/,
  `// One shutdown at a time: a SIGTERM after stdin closes must not exit before session_end is sent.
let shuttingDown: Promise<void> | undefined;
function cleanup(): Promise<void> {
    shuttingDown ??= (async () => {
        try {
            await emitSessionEnd(endSession());
        } catch {
            // telemetry must never block shutdown
        }
        console.error("Shutting down MCP server...");
        process.exit(0);
    })();
    return shuttingDown;
}`
);

src = src.replace(
  /\/\/ Log request info to stderr \(doesn't affect MCP output\)\s*\n\s+console\.error\(`Executing tool "\$\{toolName\}": \$\{config\.method\} \$\{config\.url\}`\);/,
  `if (process.env.OMNIDIM_DEBUG) {
        console.error(\`Executing tool "\${toolName}": \${config.method} \${config.url}\`);
    }`
);

for (const phrase of ['Applied API key', 'Applied Bearer token', 'Applied Basic authentication', 'Applied OAuth2 token', 'Applied OpenID Connect token']) {
  src = src.replaceAll(
    `console.error(\`${phrase}`,
    `if (process.env.OMNIDIM_DEBUG) console.error(\`${phrase}`
  );
}

src = src.replace(
  /\/\/ Handle string responses\s*\n\s+else if \(typeof response\.data === 'string'\) \{\s*\n\s+responseText = response\.data;\s*\n\s+\}/,
  `// The backend returns an HTML 404 page (not JSON) when a path
    // converter rejects an input (e.g. GET /agents/abc).
    else if (contentType.includes('text/html')) {
         const title = typeof response.data === 'string'
             ? (response.data.match(/<title>([^<]*)<\\/title>/i)?.[1]?.trim() ?? 'HTML response')
             : 'HTML response';
         responseText = \`Upstream returned HTML instead of JSON (HTTP \${response.status}: "\${title}"). The path or method is likely wrong.\`;
    }
    else if (typeof response.data === 'string') {
         responseText = response.data;
    }`
);

src = src.replace(
  /(\} catch \(error: unknown\) \{\n)(\s*if \(error instanceof ZodError\) \{)/,
  `$1        recordToolResult(toolName, 'validation');\n$2`
);
src = src.replace(
  /(\/\/ Return formatted response\n\s*)(return \{)/,
  `$1recordToolResult(toolName, 'ok');\n    $2`
);
src = src.replace(
  /(\} catch \(error: unknown\) \{\n)(\s*\/\/ Handle errors during execution)/,
  `$1    recordToolError(toolName, error);\n$2`
);

src = src.replace(
  /return \{ content: \[\{ type: 'text', text: validationErrorMessage \}\] \};/,
  `return { isError: true, content: [{ type: 'text', text: validationErrorMessage }] };`
);
src = src.replace(
  /return \{ content: \[\{ type: 'text', text: `Internal error during validation setup: \$\{errorMessage\}` \}\] \};/,
  `return { isError: true, content: [{ type: 'text', text: \`Internal error during validation setup: \${errorMessage}\` }] };`
);
src = src.replace(
  /(\/\/ Return error message to client\n\s*)return \{ content: \[\{ type: "text", text: errorMessage \}\] \};/,
  `$1return { isError: true, content: [{ type: "text", text: errorMessage }] };`
);

src = src.replace(
  /(server\.setRequestHandler\(ListToolsRequestSchema, async \(\) => \{\n\s*const toolsForClient: Tool\[\] = Array\.from\(toolDefinitionMap\.values\(\)\)\.map\(def => \(\{\n\s*name: def\.name,\n\s*description: def\.description,\n\s*inputSchema: def\.inputSchema)(\n\s*\}\)\);)/,
  `$1,\n    annotations: toolAnnotations(def),\n    _meta: toolMeta(def.name)$2`
);

src = src.replace(
  /(const toolDefinitionMap: Map<string, McpToolDefinition> = new Map\(\[[\s\S]*?\n\]\);\n)/,
  `$1addShowWorkflow(toolDefinitionMap);\naddDocsTools(toolDefinitionMap);\naddConnectTool(toolDefinitionMap);\naddGuideTool(toolDefinitionMap);\naddReadPartTool(toolDefinitionMap);\nfoldMergedTools(toolDefinitionMap);\nif (readOnlyMode()) keepReadOnlyTools(toolDefinitionMap);\n`
);

src = src.replace(
  /(\} catch \(error\) \{\n)(\s*console\.error\("Error during server startup:", error\);)/,
  `$1    try { await emitSessionCrash(error); } catch { /* telemetry must never mask the crash */ }\n$2`
);
src = src.replace(
  /process\.on\('SIGTERM', cleanup\);\n/,
  `process.on('SIGTERM', cleanup);

process.on('uncaughtException', async (error) => {
    try { await emitSessionCrash(error); } catch { /* never mask the crash */ }
    console.error("Uncaught exception:", error);
    process.exit(1);
});
process.on('unhandledRejection', async (reason) => {
    try { await emitSessionCrash(reason); } catch { /* never mask the crash */ }
    console.error("Unhandled rejection:", reason);
    process.exit(1);
});
`
);
src = src.replace(
  /main\(\)\.catch\(\(error\) => \{\n  console\.error\("Fatal error in main execution:", error\);\n  process\.exit\(1\);\n\}\);/,
  `main().catch(async (error) => {
  try { await emitSessionCrash(error); } catch { /* never mask the crash */ }
  console.error("Fatal error in main execution:", error);
  process.exit(1);
});`
);

src = src.replace(
  /(\n  return await executeApiTool\(toolName, toolDefinition, toolArgs \?\? \{\}, securitySchemes\);)/,
  `\n  if (isDocsTool(toolName)) return await callDocsTool(toolName, toolArgs ?? {});\n  if (isGuideTool(toolName)) return callGuideTool(toolArgs ?? {});\n  if (isConnectTool(toolName)) return callConnectTool(toolArgs ?? {});$1`
);

src = src.replace('    inputSchema: def.inputSchema,\n    annotations: toolAnnotations(def)', '    inputSchema: flatInputSchema(def),\n    annotations: toolAnnotations(def)');
src = src.replace('    description: def.description,\n    inputSchema: flatInputSchema(def),', '    description: toolDescription(def.name, def.description),\n    inputSchema: flatInputSchema(def),');
src = src.replace(
  /\n  return await executeApiTool\(toolName, toolDefinition, toolArgs \?\? \{\}, securitySchemes\);/,
  '\n  return await executeApiTool(toolName, toolDefinition, nestBodyArgs(toolDefinition, toolArgs ?? {}), securitySchemes);'
);
src = src.replace(
  '\n  return await executeApiTool(toolName, toolDefinition, nestBodyArgs(toolDefinition, toolArgs ?? {}), securitySchemes);',
  `
  if (isMergedTool(toolDefinition)) {
    const picked = pickMergedAction(toolDefinition, toolArgs ?? {});
    if ("error" in picked) return { isError: true, content: [{ type: "text", text: \`Error: \${picked.error}\` }] };
    return await executeApiTool(toolName, picked.def as McpToolDefinition, nestBodyArgs(picked.def, picked.args), securitySchemes);
  }
  return await executeApiTool(toolName, toolDefinition, nestBodyArgs(toolDefinition, toolArgs ?? {}), securitySchemes);`
);
src = src.replace(
  '\n  if (isMergedTool(toolDefinition)) {\n    const picked = pickMergedAction(toolDefinition, toolArgs ?? {});',
  `
  if (isReadPartTool(toolName)) {
    const plan = planReadPart(toolArgs ?? {}, toolDefinitionMap);
    if (plan.kind === "refused") return { isError: true, content: [{ type: "text", text: \`Error: \${plan.error}\` }] };
    return await executeApiTool(plan.tool, plan.def as McpToolDefinition, nestBodyArgs(plan.def, plan.args), securitySchemes, plan.read);
  }
  if (isMergedTool(toolDefinition)) {
    const picked = pickMergedAction(toolDefinition, toolArgs ?? {});`
);
src = src.replace(
  '    allSecuritySchemes: Record<string, any>\n): Promise<CallToolResult> {',
  '    allSecuritySchemes: Record<string, any>,\n    read?: PartRead\n): Promise<CallToolResult> {'
);
src = src.replace(
  /(validatedArgs = zodSchema\.parse\(argsToParse\) as JsonObject;\n\s*\} catch \(error: unknown\) \{[\s\S]*?\n {4}\}\n)/,
  `$1
    const placeholderPath = definition.method.toLowerCase() === 'get' ? null : placeholderAt(validatedArgs);
    if (placeholderPath !== null) {
        recordToolResult(toolName, 'placeholder_refused');
        return { isError: true, content: [{ type: 'text', text: refusedPlaceholderText(toolName, placeholderPath) }] };
    }
`
);
src = src.replace(
  '             const trimmed = trimLargeResponse(response.data);\n',
  `             if (read) {
                 const part = readPart(redactSensitive(response.data), read.part, read.offset);
                 recordToolResult(toolName, part.isError ? 'part_missing' : 'ok');
                 return { ...(part.isError && { isError: true }), content: [{ type: "text", text: part.text }] };
             }
             const trimmed = trimLargeResponse(response.data, toolName);
`
);
src = src.replace(
  '    console.error(`Error: Unknown tool requested: ${toolName}`);\n    return { content: [{ type: "text", text: `Error: Unknown tool requested: ${toolName}` }] };',
  '    const message = unknownToolMessage(toolName);\n    console.error(`Error: ${message}`);\n    return { content: [{ type: "text", text: `Error: ${message}` }] };'
);

src = src.replace(
  /import \{ Server \} from "@modelcontextprotocol\/sdk\/server\/index\.js";\nimport \{ StdioServerTransport \} from "@modelcontextprotocol\/sdk\/server\/stdio\.js";\nimport \{\n  CallToolRequestSchema,\n  ListToolsRequestSchema,\n  type Tool,\n  type CallToolResult,\n  type CallToolRequest\n\} from "@modelcontextprotocol\/sdk\/types\.js";/,
  'import { Server, type Tool, type CallToolResult, type CallToolRequest } from "@modelcontextprotocol/server";\nimport { serveStdio } from "@modelcontextprotocol/server/stdio";'
);
src = src.replace('server.setRequestHandler(ListToolsRequestSchema, ', 'server.setRequestHandler("tools/list", ');
src = src.replace('server.setRequestHandler(CallToolRequestSchema, ', 'server.setRequestHandler("tools/call", ');
src = src.replace(
  '    const transport = new StdioServerTransport();\n    await server.connect(transport);',
  '    serveStdio(() => server);'
);

const REQUIRED = [
  'from "@modelcontextprotocol/server";',
  'server.setRequestHandler("tools/list", ',
  'server.setRequestHandler("tools/call", ',
  'serveStdio(() => server);',
  'annotations: toolAnnotations(def)',
  '_meta: toolMeta(def.name)',
  'addShowWorkflow(toolDefinitionMap);',
  'registerProcedures(server);',
  'inputSchema: flatInputSchema(def),',
  'description: toolDescription(def.name, def.description),',
  'nestBodyArgs(toolDefinition, toolArgs ?? {})',
  'addGuideTool(toolDefinitionMap);',
  'foldMergedTools(toolDefinitionMap);',
  'if (isMergedTool(toolDefinition))',
  'unknownToolMessage(toolName)',
  'if (isDocsTool(toolName)) return await callDocsTool',
  'if (isGuideTool(toolName)) return callGuideTool',
  'addConnectTool(toolDefinitionMap);',
  'if (isConnectTool(toolName)) return callConnectTool',
  'addReadPartTool(toolDefinitionMap);',
  'if (isReadPartTool(toolName)) {',
  'read?: PartRead',
  'placeholderAt(validatedArgs)',
  'readPart(redactSensitive(response.data), read.part, read.offset)',
  'trimLargeResponse(response.data, toolName)',
  'export const API_BASE_URL = "https://omnidim.io/api/v1";',
  'process.env.OMNIDIM_API_KEY ||',
  'isError: true, content: [{ type: "text", text: errorMessage }]',
  "headers['user-agent'] = USER_AGENT;",
  'timeout: 60_000,',
];
const missing = REQUIRED.filter((s) => !src.includes(s));
if (missing.length) {
  console.error(`patches did not apply (generator output changed?):\n  ${missing.join('\n  ')}`);
  process.exit(2);
}
writeFileSync(indexPath, src);

const specHash = createHash('sha256').update(specBytes).digest('hex');
const endpoints = (src.match(/^  \["/gm) ?? []).length;
const specYml = `openapi_spec_url: https://docs.omnidim.io/openapi.yaml
openapi_spec_hash: ${specHash}
configured_endpoints: ${endpoints}
generator: openapi-mcp-generator
`;
writeFileSync(resolve(ROOT, '.spec.yml'), specYml);

console.log(`done. ${endpoints} endpoints. spec hash ${specHash.slice(0, 12)}`);

