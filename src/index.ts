#!/usr/bin/env node
/**
 * OmniDimension MCP server.
 */
import { readApiKey } from "./credentials.js";
import { isInteractive, printInteractiveHelp, startupBanner } from "./banner.js";
import { USER_AGENT } from "./package-info.js";
import { redactSensitive, trimLargeResponse } from "./response-trim.js";
import { requestIdNote } from "./tool-errors.js";
import { beginSession, emitSessionCrash, emitSessionEnd, endSession, recordToolError, recordToolResult } from "./telemetry.js";
import { READ_GUIDE_INSTRUCTION, addGuideTool, callGuideTool, isGuideTool, registerProcedures } from "./procedures.js";
import { keepReadOnlyTools, readOnlyMode, toolAnnotations } from "./tool-annotations.js";
import { addShowWorkflow } from "./workflow-canvas.js";
import { toolDescription, toolMeta } from "./tool-hints.js";
import { addDocsTools, callDocsTool, isDocsTool } from "./docs-tools.js";
import { addConnectTool, callConnectTool, isConnectTool } from "./connect-tool.js";
import { addReadPartTool, isReadPartTool, planReadPart, type PartRead } from "./read-part-tool.js";
import { placeholderAt, readPart, refusedPlaceholderText } from "./reply-parts.js";
import { flatInputSchema, nestBodyArgs } from "./flat-args.js";
import { foldMergedTools, isMergedTool, pickMergedAction, unknownToolMessage } from "./merged-tools.js";
import { notifyUpdates } from "./update-notifier.js";


import { Server, type Tool, type CallToolResult, type CallToolRequest } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";

import { z, ZodError } from 'zod';
import { buildToolSchema } from './tool-schema.js';
import axios, { type AxiosRequestConfig, type AxiosError } from 'axios';

/**
 * Type definition for JSON objects
 */
type JsonObject = Record<string, any>;

/**
 * Interface for MCP Tool Definition
 */
interface McpToolDefinition {
    name: string;
    description: string;
    inputSchema: any;
    method: string;
    pathTemplate: string;
    executionParameters: { name: string, in: string }[];
    requestBodyContentType?: string;
    securityRequirements: any[];
    tags?: string[];
    deprecated?: boolean;
}

/**
 * Server configuration
 */
export const SERVER_NAME = "OmniDimension";
export const SERVER_VERSION = "0.38.3"; // x-release-please-version
// Base URL for the API. Pinned to production; not env-overridable.
export const API_BASE_URL = "https://omnidim.io/api/v1";

/**
 * MCP Server instance
 */
const SERVER_INSTRUCTIONS = `OmniDimension lets you make and take phone calls for the user. You can call a person or a business and report back, build voice agents that answer or place calls, call a list of contacts, send WhatsApp messages, and automate what happens after a call. When the user asks what you can do, answer with these outcomes, not tool names.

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

${READ_GUIDE_INSTRUCTION}`;

const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {}, prompts: {}, resources: {} }, instructions: SERVER_INSTRUCTIONS }
);

// Prompts (procedures) and resources (reference) layered on top of the tools.
registerProcedures(server);

/**
 * Map of tool definitions by name
 */
const toolDefinitionMap: Map<string, McpToolDefinition> = new Map([

  ["createSession", {
    name: "createSession",
    description: `Create a short-lived voice session and get a \`ws_url\` for one conversation.

This is step 1 of 2. Creating the session starts no audio. The client then
connects to \`ws_url\` over WebSocket to talk.

Call this endpoint from your server with your API key. Return only \`ws_url\`
to your client, and never the API key. The \`ws_url\` is single-use and
expires, so it is safe to hand to your client. For how to connect and talk,
see "Connect the client and talk" below the request details.

(Tags: Sessions)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"agent_id":{"description":"ID of the agent the session talks to.","type":"number"},"type":{"default":"voice","description":"The session type. Only `voice` is supported.","enum":["voice"],"type":"string"},"custom_variables":{"additionalProperties":true,"properties":{"__languages":{"description":"Languages this session runs in, replacing the agent's\nconfigured list. The first entry is the language the\nvisitor is greeted in. Send an array, or a pipe-separated\nstring such as `Hindi|English`.\n","oneOf":[{"items":{"type":"string"},"type":"array"},{"type":"string"}]},"__post_call_actions":{"allOf":[{"type":"object","additionalProperties":true,"description":"Post-call actions: email, webhook, Omni CRM, WhatsApp, workflow, Google Sheets, Slack, Salesforce, HubSpot or Zoho Bigin. On an agent, add them one at a time with addPostCallAction instead. Full shape: https://docs.omnidim.io/docs/per-call-post-call-actions"}],"description":"Post-call actions for this session only, in the same shape\nas `post_call_actions` on agent create. Email and webhook\nonly. They replace the agent's own post-call actions for\nthis session. Items that cannot be used are skipped and\nlisted in `post_call_actions_ignored`.\n"}},"type":"object","description":"Per-session variables that personalize the conversation.\nSet server-side, so visitors cannot tamper with them.\nTwo reserved keys are read as instructions for this session\nand never reach the agent: `__languages` and\n`__post_call_actions`.\n"},"metadata":{"additionalProperties":true,"description":"Key-value pairs stored on the session for your own\ntracking (e.g. CRM or lead IDs). Not shared with the\nagent; echoed back as `metadata` in the post-call\nwebhook so you can correlate results with your records.\n","type":"object"}},"required":["agent_id","type"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/sessions/create",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Sessions"],
    deprecated: false
  }],
  ["createChatSession", {
    name: "createChatSession",
    description: `Open a text chat with an agent and get its greeting. Then send messages
with Send chat message, and call End chat session when you are done.
A session with no message for 30 minutes ends on its own.

Call this from your server: your API key must never reach a browser
or app. [Add a chat agent to any website or app](/docs/chat-api)
walks through the whole flow.

A \`live\` chat is for your customers:

- talks to the agent as you last published it;
- runs the agent's tools for real (\`tool_results\` is refused). Its end
  call and transfer tools end the chat; a transfer reports the number
  in \`transferred_to\` and connects nobody, so route the customer
  yourself;
- is listed under the \`API-Chat\` channel in Call Logs;
- runs post-call analysis and the agent's post-call actions
  (webhooks, email, connected apps), as a call does.

A \`test\` chat (the default) is for checking an agent:

- talks to the agent as you last edited it, so you can fix the agent
  and test again before you publish;
- never runs the agent's tools. Each tool returns what you set in
  \`tool_results\`, or \`{"status": "ok", "data": {}}\` when you set
  nothing. The end call and transfer tools still run, so you see the
  agent end or transfer the chat;
- is listed under the \`MCP-Test\` channel, apart from your real chats;
- runs post-call analysis to extract variables, and sends nothing to
  your webhooks, email or connected apps;

Each agent reply is billed as a chat message, paid from your balance
before the agent answers (see [Chat API](/docs/chat-api#cost)). A
balance too low for one more reply is refused with
\`insufficient_balance\`. A session ends after 100 agent replies.

A test chat's response also has a \`briefing\`: the agent's tools with
their exact names and parameters (key \`tool_results\` by these names),
and the dynamic variables its prompt expects, with the ones you did not
pass in \`custom_variables\`.

To test an agent well, play one caller goal per chat. Judge the agent
on the tools it called and their arguments (\`tool_calls\`) and on the
final record, not only on what it said.

(Tags: Chat Sessions)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"agent_id":{"description":"ID of the agent to chat with.","type":"number"},"mode":{"default":"test","description":"`live` for your customers (real tools and post-call actions), `test` to check the agent (scripted tools, nothing delivered).","enum":["live","test"],"type":"string"},"custom_variables":{"additionalProperties":true,"description":"Variables that personalize the conversation, as on a call.","type":"object"},"tool_results":{"additionalProperties":true,"description":"Test chats only. What each of the agent's tools returns, keyed by\ntool name. The agent sees the value as the tool's result. Script a\nfailure as `{\"status\": \"error\", \"error\": \"<short_code>\"}`. A tool you\nleave out returns `{\"status\": \"ok\", \"data\": {}}`.\n","type":"object"}},"required":["agent_id"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/chat/sessions/create",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Chat Sessions"],
    deprecated: false
  }],
  ["sendChatMessage", {
    name: "sendChatMessage",
    description: `Send one message as the customer and get the agent's reply, plus the
tools it called on this turn with their arguments and results.

The agent can close the chat itself, as on a call: with its end call
tool (\`end_call\`) when the conversation is done, or its transfer tool
(\`transfer_call\`) when the customer must go to a person, in which case
it tells them the number. The response then has \`status: ended\`,
\`ended_by\`, \`transferred_to\` and the whole \`transcript\`. The chat is
already saved: show the reply and stop. Both tools follow the agent's
own end call and transfer settings.

In a test chat, \`tool_results\` here applies to this turn only, on top
of the ones set when the session was created; use it to make a tool
fail on one turn. A live chat refuses \`tool_results\`.

(Tags: Chat Sessions)`,
    inputSchema: {"type":"object","properties":{"session_id":{"type":"number","description":"The `session_id` from Create chat session."},"requestBody":{"properties":{"message":{"description":"What the caller says.","type":"string"},"tool_results":{"additionalProperties":true,"description":"Test chats only. What each of the agent's tools returns, keyed by\ntool name. The agent sees the value as the tool's result. Script a\nfailure as `{\"status\": \"error\", \"error\": \"<short_code>\"}`. A tool you\nleave out returns `{\"status\": \"ok\", \"data\": {}}`.\n","type":"object"}},"required":["message"],"type":"object","description":"The JSON request body."}},"required":["session_id","requestBody"]},
    method: "post",
    pathTemplate: "/chat/sessions/{session_id}/message",
    executionParameters: [{"name":"session_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Chat Sessions"],
    deprecated: false
  }],
  ["endChatSession", {
    name: "endChatSession",
    description: `Save the chat and start post-call analysis (and, in a live chat, the
agent's post-call actions). Ending a chat twice is harmless. A session
with no message for 30 minutes is ended for you. Then call Get chat session until \`analysis_status\` is
\`done\` to read the full record.

(Tags: Chat Sessions)`,
    inputSchema: {"type":"object","properties":{"session_id":{"type":"number","description":"The `session_id` from Create chat session."}},"required":["session_id"]},
    method: "post",
    pathTemplate: "/chat/sessions/{session_id}/end",
    executionParameters: [{"name":"session_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Chat Sessions"],
    deprecated: false
  }],
  ["getChatSession", {
    name: "getChatSession",
    description: `The session's state and, once it has ended, its full record in the
same shape as Get call log: transcript, per-turn tool calls and
timings, extracted variables, summary and sentiment. Analysis takes a
few seconds after the end; poll until \`analysis_status\` is \`done\`.

(Tags: Chat Sessions)`,
    inputSchema: {"type":"object","properties":{"session_id":{"type":"number","description":"The `session_id` from Create chat session."}},"required":["session_id"]},
    method: "get",
    pathTemplate: "/chat/sessions/{session_id}",
    executionParameters: [{"name":"session_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Chat Sessions"],
    deprecated: false
  }],
  ["listAgents", {
    name: "listAgents",
    description: `Retrieve all agents for the authenticated user with pagination support.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"pageno":{"type":"integer","minimum":1,"default":1,"description":"Page number for pagination."},"pagesize":{"type":"integer","minimum":1,"default":30,"maximum":150,"description":"Number of items per page (max 150)."},"name":{"type":"string","description":"Filter agents whose name matches this substring (case-insensitive)."}}},
    method: "get",
    pathTemplate: "/agents",
    executionParameters: [{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"},{"name":"name","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["createAgent", {
    name: "createAgent",
    description: `Create an agent from a name and a context. Every other setting is optional.

Optional settings: transcriber, model, voice, web search, transfer,
end-call conditions, post-call actions (email, webhook, Omni CRM, Cloud
WhatsApp, or a workflow), ambient background track, initial ringing
sound and multilingual support.

Leave out \`model\`, \`transcriber\` and \`voice\` to get your organization's
defaults, which always work. To pick one, use the LLM, STT or TTS provider
list: it shows only the models your organization can use. Any other model is
refused, and the error names the default to use.

> **Voicemail detection is turned on per account.** If it is off for yours, ask OmniDimension support to turn it on before you configure the \`voicemail\` object.

(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"Idempotency-Key":{"type":"string","maxLength":255,"description":"Your own unique key for this agent, for example a fresh UUID.\nSend the same key when you retry. If the first request already\ncreated the agent, you get that agent back instead of a second\none, so a request that timed out is safe to repeat. The same key\nwith a different request body is refused. Keys are kept for 24\nhours.\n"},"requestBody":{"description":"Agent configuration.","properties":{"name":{"description":"Name for the agent.","type":"string"},"welcome_message":{"description":"Initial message the agent will say when answering a call.","type":"string"},"is_welcome_message_dynamic":{"description":"When true, the welcome message is treated as a directive the agent uses to generate a tailored greeting for each call, rather than being spoken word for word. When false, the welcome message is spoken exactly as written.","type":"boolean"},"is_welcome_message_interruption":{"description":"Allow the caller to interrupt the welcome message. When false, the agent finishes speaking the welcome before listening.","type":"boolean"},"is_interruption_allowed":{"description":"Global toggle for whether the caller can interrupt the agent mid-sentence at any point in the call.","type":"boolean"},"dynamic_variables":{"additionalProperties":{"type":"string"},"description":"Key/value map used to substitute placeholders in the agent's\nprompt and welcome message at call time. Reference a variable\nin your prompt with `{{variable_name}}`. Useful for\npersonalising the same agent across many calls.\n","type":"object"},"context_breakdown":{"description":"The agent's prompt sections, each with `title`, `body` and optional `is_enabled`. Sending them replaces the whole list and rebuilds the prompt from the enabled sections in order: each `title` becomes a `# title` heading on its own line, with its `body` below it, the same layout the dashboard uses. A save without `context_breakdown` leaves the prompt unchanged.","items":{"properties":{"title":{"description":"Title of the breakdown.","type":"string"},"body":{"description":"Body of the breakdown, the detailed prompt content.","type":"string"},"is_enabled":{"default":true,"description":"Whether this section is included in the prompt.","type":"boolean"}},"required":["title","body"],"type":"object"},"type":"array"},"call_type":{"description":"`Incoming` for an agent that answers calls, `Outgoing` for one that places them, spelled exactly so. Any other value, `incoming` included, saves as `Outgoing` and the response lists it in `warnings`.","enum":["Incoming","Outgoing"],"type":"string"},"timezone":{"description":"IANA timezone for this agent, for example `Asia/Kolkata`. Sets the local date and time the agent works with during calls. If not set, the account timezone is used as fallback. Pass an empty string to clear it.","type":"string"},"transcriber":{"properties":{"provider":{"description":"The speech-to-text provider to use: a `name` from the STT providers list, which returns the ones your organization can use. Leave it out to use your organization's default transcriber.","type":"string"},"model":{"description":"Transcription model for the selected provider. For\n`deepgram_stream` this is `nova-3` or `nova-2`. Saved only\nfor `deepgram_stream`, `cartesia` and `sarvam`, and only\nwhen `provider` is in the same request.\n","type":"string"},"language":{"description":"Language code for the transcriber. Format and supported\nvalues depend on the provider (e.g. `en-US` for Deepgram,\n`hi-IN` for Sarvam). `soniox` takes a list of codes, such as\n`[\"en\", \"hi\"]`, and an empty list detects the language. Saved only when `provider` is in the\nsame request and is `deepgram_stream`, `cartesia`, `sarvam`\nor `soniox`.\n","items":{"type":"string"},"type":["string","array"]},"silence_timeout_ms":{"description":"Silence timeout in milliseconds.","type":"number"},"should_apply_noise_reduction":{"description":"Reduce background noise on the inbound audio stream before transcription.","type":"boolean"},"noise_reduction_mode":{"description":"How noise reduction works when it is on. `standard` removes background noise and keeps every voice on the call. `advanced` also removes other voices to focus on one primary speaker, which helps in noisy places but can cut out some words. New agents start on `standard`.","enum":["standard","advanced"],"type":"string"},"interruption_min_words":{"description":"Minimum number of words the caller must say before their speech is treated as an interruption. New agents start at 3.","minimum":1,"type":"number"},"max_call_duration_in_sec":{"description":"Hard upper bound on call length in seconds. The agent will end the call once this is reached.","minimum":1,"type":"number"},"first_ideal_message":{"description":"First nudge spoken when the caller goes silent past the\nidle threshold. Set `is_first_ideal_message_dynamic` to\n`true` to have the LLM regenerate this each time.\n","type":"string"},"is_first_ideal_message_dynamic":{"description":"When true, `first_ideal_message` is treated as a prompt and the LLM generates a fresh nudge each call.","type":"boolean"},"second_ideal_message":{"description":"Second nudge spoken if silence continues after the first.","type":"string"},"is_second_ideal_message_dynamic":{"description":"When true, `second_ideal_message` is treated as a prompt and the LLM generates a fresh nudge each call.","type":"boolean"},"numerals":{"description":"Convert numbers from words to digits.","type":"boolean"},"punctuate":{"description":"Add punctuation to the transcript.","type":"boolean"},"smart_format":{"description":"Apply smart formatting to the transcript.","type":"boolean"},"diarize":{"description":"Identify different speakers in the transcript.","type":"boolean"}},"type":"object","description":"Configuration for the speech-to-text transcriber."},"model":{"properties":{"model":{"description":"The language model to use: a `name` from the LLM providers list, which returns exactly the models your organization can use. Leave it out to use your organization's default model.","type":"string"},"temperature":{"description":"Controls randomness in the model's output (0.0 to 1.0).","maximum":1,"minimum":0,"type":"number"}},"type":"object","description":"Configuration for the language model."},"voice":{"dependentRequired":{"provider":["voice_id"]},"properties":{"provider":{"description":"The voice provider to use: the `service` of a voice from the voices list, which returns only voices your organization can use. Send `voice_id` alongside it. `provider=featured` lists OmniDimension voices. An agent created without `voice` gets the platform default, a Cartesia voice, which every account can use.","type":"string"},"voice_id":{"description":"The provider's voice identifier, returned in the `name` field of the voices list (not the numeric `id`). Takes effect when `provider` is sent alongside it.","type":"string"},"speech_speed":{"default":1,"description":"Playback speed multiplier for the agent's voice. 1.0 is normal speed.","maximum":2,"minimum":0.5,"type":"number"}},"type":"object","description":"Configuration for the text-to-speech voice. `provider` and `voice_id` identify the voice together, so send both to change it. `provider` on its own is not accepted, and a `voice_id` on its own leaves the voice as it was. The other fields here apply independently. Leave out `provider` and `voice_id` to use your organization's default voice."},"web_search":{"properties":{"enabled":{"description":"Enable or disable web search functionality.","type":"boolean"},"provider":{"description":"The search provider to use.","enum":["DuckDuckGo","openAI"],"type":"string"}},"type":"object","description":"Configuration for web search capabilities."},"post_call_actions":{"type":"object","additionalProperties":true,"description":"Post-call actions: email, webhook, Omni CRM, WhatsApp, workflow, Google Sheets, Slack, Salesforce, HubSpot or Zoho Bigin. On an agent, add them one at a time with addPostCallAction instead. Full shape: https://docs.omnidim.io/docs/per-call-post-call-actions"},"transfer":{"properties":{"enabled":{"type":"boolean"},"custom_api_enabled":{"description":"Transfer through your Custom API integration.","type":"boolean"},"transfer_options":{"description":"Where to transfer the call and under what condition. The first matching condition wins. In an agent update, sending this list replaces all saved options. Omit it to keep them unchanged, or send an empty array to clear them.","items":{"properties":{"number":{"description":"Primary phone number to transfer to. Include country code with leading `+`.","type":"string"},"type":{"default":"static","description":"`static` transfers to `number`. `dynamic` lets the agent\npick a number at runtime based on the conversation.\n","enum":["static","dynamic"],"type":"string"},"backup_numbers":{"description":"Backup numbers for when the primary does not answer.\nWhether they are tried depends on the carrier: some\nnumbers bought through OmniDimension in India take one\ntransfer number only, so only `number` is dialed. Check\n`transfer.dialed` on the call log to see what was dialed.\n","items":{"type":"string"},"type":"array"},"transfer_condition":{"description":"Natural-language condition that triggers this transfer option.","type":"string"},"transfer_message":{"description":"Message the agent says to the caller before executing the transfer.","type":"string"}},"required":["number","transfer_condition","transfer_message"],"type":"object"},"type":"array"}},"type":"object","description":"Conditional call transfer to a human agent or another number."},"end_call":{"properties":{"enabled":{"description":"Turn ending the call on or off. Leave it out to keep the current setting. `false` also clears `condition` and `message`.","type":"boolean"},"condition":{"description":"Natural-language condition that triggers ending the call. Only evaluated when `enabled` is true.","type":"string"},"message":{"description":"What the agent says before hanging up.","type":"string"},"message_type":{"description":"`static` speaks `message` verbatim. `prompt` treats\n`message_prompt` as an LLM instruction and generates a\nfresh closing line each call (useful for matching the\ncaller's language and tone).\n","enum":["static","prompt"],"type":"string"},"message_prompt":{"description":"LLM prompt used to generate the closing line when `message_type` is `prompt`.","type":"string"}},"type":"object","description":"Hang up automatically when a condition is met."},"background_track":{"properties":{"enabled":{"description":"Whether to mix the ambient track under the agent's audio.","type":"boolean"},"name":{"description":"Ambient track to mix under the agent.","enum":["call_center","filler","office","office_1","restaurant"],"type":"string"},"volume":{"default":0.2,"description":"Volume level on a 0–1 scale. Default 0.2.","maximum":1,"minimum":0,"type":"number"},"tts_volume_reduction":{"description":"Amount to drop the agent's TTS volume while the ambient track plays, on a 0–1 scale. Helps the voice cut through without raising the overall mix.","maximum":1,"minimum":0,"type":"number"}},"type":"object","description":"Ambient background noise that plays under the agent's voice."},"initial_ringing_sound_enabled":{"description":"Plays a ringing tone after the call is picked up, until the agent starts speaking.","type":"boolean"},"voicemail":{"properties":{"enabled":{"description":"Detect voicemail and leave your message instead of speaking to a machine.","type":"boolean"},"message":{"description":"Message to leave when voicemail is detected.","type":"string"}},"type":"object","description":"Voicemail / answering-machine handling for outbound calls. Set this with the nested object shown here; the agent object returns these values as the flat fields `voicemail_enabled` and `voicemail_message`. Voicemail detection is turned on per account. If it is off for yours, ask OmniDimension support to turn it on."},"languages":{"description":"Languages the agent should support. Pass each language as a display-name string exactly as it appears in the dashboard's language picker. Unrecognized names are skipped, and the request is refused when none is recognized. The order is not kept.","items":{"type":"string"},"type":"array"},"language_switch_strategy":{"description":"With 2+ languages: `follow_user` (default) follows the caller, `ask_once_allow_request` asks once and switches on request, `ask_once` never switches.","enum":["follow_user","ask_once_allow_request","ask_once"],"type":"string"},"language_tone_selections":{"additionalProperties":{"type":["integer","null"]},"description":"Accent per language, `{\"<language id>\": <tone id or null>}`. Get Agent lists the tones.","type":"object"},"screening_detection_enabled":{"description":"Wait out a phone's call screener on outbound calls.","type":"boolean"},"memory_pool_id":{"description":"Caller-memory pool id; `null` turns memory off.","type":["integer","null"]},"pre_call":{"properties":{"integration_id":{"description":"A Custom API that finds a customer by phone number. Required to turn it on. Runs on every incoming call, so it must only read data.","type":"integer"},"inputs":{"additionalProperties":{"additionalProperties":true,"type":"object"},"description":"What each API input gets: `{\"from\": \"caller\"}` (their number), `{\"from\": \"called\"}` or `{\"value\": \"text\"}`. Inputs named like a phone number get the caller's number anyway.","type":"object"},"variables":{"additionalProperties":{"type":"string"},"description":"Variable to reply path: `{\"name\": \"customer.name\"}` fills `{{name}}`. Skip it when the names match.","type":"object"},"unknown_caller_welcome":{"description":"Said instead of `welcome_message` when one of its variables has no value. Use no variables here.","type":["string","null"]}},"type":["object","null"],"description":"Looks up an incoming caller in your API before the agent speaks, to fill `{{variables}}` in its welcome and instructions. An update keeps keys you leave out; `null` removes it all. On Jump Starter, Growth and Reseller plans. See [Set up with code](/docs/agent/call-behavior/pre-call-api/set-up-with-code)."}},"required":["name","context_breakdown"],"type":"object"}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/agents/create",
    executionParameters: [{"name":"Idempotency-Key","in":"header"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["getAgent", {
    name: "getAgent",
    description: `Get one agent by ID.

The response includes \`can_publish\`: whether [version
history](/docs/api-reference/agents/listAgentVersions) is on for the agent's
organization.

The response uses stored field names, such as \`context_title\` and
\`voice_external_id\`. \`updateAgent\` takes the names in its own request
body instead, such as \`context_breakdown[].title\` and \`voice.voice_id\`.

(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."}},"required":["agent_id"]},
    method: "get",
    pathTemplate: "/agents/{agent_id}",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["updateAgent", {
    name: "updateAgent",
    description: `Update an agent. Send only the fields you want to change.

\`post_call_actions\` replaces the agent's email, webhook, Omni CRM, Cloud WhatsApp and workflow actions as one set, but only if you send at least one of those types. Google Sheets, Slack, Salesforce, HubSpot and Zoho Bigin actions are replaced only when you send their key. Other actions are kept. If a sent action gives a variable key a new prompt, kept actions with the same key take that prompt too. To change one action alone, use \`/agents/{agent_id}/post-call-actions\`.

> **Voicemail detection is turned on per account.** If it is off for yours, ask OmniDimension support to turn it on before you configure the \`voicemail\` object.

(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"requestBody":{"description":"Agent configuration.","properties":{"name":{"description":"Name for the agent.","type":"string"},"welcome_message":{"description":"Initial message the agent will say when answering a call.","type":"string"},"is_welcome_message_dynamic":{"description":"When true, the welcome message is treated as a directive the agent uses to generate a tailored greeting for each call, rather than being spoken word for word. When false, the welcome message is spoken exactly as written.","type":"boolean"},"is_welcome_message_interruption":{"description":"Allow the caller to interrupt the welcome message. When false, the agent finishes speaking the welcome before listening.","type":"boolean"},"is_interruption_allowed":{"description":"Global toggle for whether the caller can interrupt the agent mid-sentence at any point in the call.","type":"boolean"},"dynamic_variables":{"additionalProperties":{"type":"string"},"description":"Key/value map used to substitute placeholders in the agent's\nprompt and welcome message at call time. Reference a variable\nin your prompt with `{{variable_name}}`. Useful for\npersonalising the same agent across many calls.\n","type":"object"},"context_breakdown":{"description":"The agent's prompt sections, each with `title`, `body` and optional `is_enabled`. Sending them replaces the whole list and rebuilds the prompt from the enabled sections in order: each `title` becomes a `# title` heading on its own line, with its `body` below it, the same layout the dashboard uses. A save without `context_breakdown` leaves the prompt unchanged.","items":{"properties":{"title":{"description":"Title of the breakdown.","type":"string"},"body":{"description":"Body of the breakdown, the detailed prompt content.","type":"string"},"is_enabled":{"default":true,"description":"Whether this section is included in the prompt.","type":"boolean"}},"required":["title","body"],"type":"object"},"type":"array"},"call_type":{"description":"`Incoming` for an agent that answers calls, `Outgoing` for one that places them, spelled exactly so. Any other value, `incoming` included, saves as `Outgoing` and the response lists it in `warnings`.","enum":["Incoming","Outgoing"],"type":"string"},"timezone":{"description":"IANA timezone for this agent, for example `Asia/Kolkata`. Sets the local date and time the agent works with during calls. If not set, the account timezone is used as fallback. Pass an empty string to clear it.","type":"string"},"transcriber":{"properties":{"provider":{"description":"The speech-to-text provider to use: a `name` from the STT providers list, which returns the ones your organization can use. Leave it out to use your organization's default transcriber.","type":"string"},"model":{"description":"Transcription model for the selected provider. For\n`deepgram_stream` this is `nova-3` or `nova-2`. Saved only\nfor `deepgram_stream`, `cartesia` and `sarvam`, and only\nwhen `provider` is in the same request.\n","type":"string"},"language":{"description":"Language code for the transcriber. Format and supported\nvalues depend on the provider (e.g. `en-US` for Deepgram,\n`hi-IN` for Sarvam). `soniox` takes a list of codes, such as\n`[\"en\", \"hi\"]`, and an empty list detects the language. Saved only when `provider` is in the\nsame request and is `deepgram_stream`, `cartesia`, `sarvam`\nor `soniox`.\n","items":{"type":"string"},"type":["string","array"]},"silence_timeout_ms":{"description":"Silence timeout in milliseconds.","type":"number"},"should_apply_noise_reduction":{"description":"Reduce background noise on the inbound audio stream before transcription.","type":"boolean"},"noise_reduction_mode":{"description":"How noise reduction works when it is on. `standard` removes background noise and keeps every voice on the call. `advanced` also removes other voices to focus on one primary speaker, which helps in noisy places but can cut out some words. New agents start on `standard`.","enum":["standard","advanced"],"type":"string"},"interruption_min_words":{"description":"Minimum number of words the caller must say before their speech is treated as an interruption. New agents start at 3.","minimum":1,"type":"number"},"max_call_duration_in_sec":{"description":"Hard upper bound on call length in seconds. The agent will end the call once this is reached.","minimum":1,"type":"number"},"first_ideal_message":{"description":"First nudge spoken when the caller goes silent past the\nidle threshold. Set `is_first_ideal_message_dynamic` to\n`true` to have the LLM regenerate this each time.\n","type":"string"},"is_first_ideal_message_dynamic":{"description":"When true, `first_ideal_message` is treated as a prompt and the LLM generates a fresh nudge each call.","type":"boolean"},"second_ideal_message":{"description":"Second nudge spoken if silence continues after the first.","type":"string"},"is_second_ideal_message_dynamic":{"description":"When true, `second_ideal_message` is treated as a prompt and the LLM generates a fresh nudge each call.","type":"boolean"},"numerals":{"description":"Convert numbers from words to digits.","type":"boolean"},"punctuate":{"description":"Add punctuation to the transcript.","type":"boolean"},"smart_format":{"description":"Apply smart formatting to the transcript.","type":"boolean"},"diarize":{"description":"Identify different speakers in the transcript.","type":"boolean"}},"type":"object","description":"Configuration for the speech-to-text transcriber."},"model":{"properties":{"model":{"description":"The language model to use: a `name` from the LLM providers list, which returns exactly the models your organization can use. Leave it out to use your organization's default model.","type":"string"},"temperature":{"description":"Controls randomness in the model's output (0.0 to 1.0).","maximum":1,"minimum":0,"type":"number"}},"type":"object","description":"Configuration for the language model."},"voice":{"dependentRequired":{"provider":["voice_id"]},"properties":{"provider":{"description":"The voice provider to use: the `service` of a voice from the voices list, which returns only voices your organization can use. Send `voice_id` alongside it. `provider=featured` lists OmniDimension voices. An agent created without `voice` gets the platform default, a Cartesia voice, which every account can use.","type":"string"},"voice_id":{"description":"The provider's voice identifier, returned in the `name` field of the voices list (not the numeric `id`). Takes effect when `provider` is sent alongside it.","type":"string"},"speech_speed":{"default":1,"description":"Playback speed multiplier for the agent's voice. 1.0 is normal speed.","maximum":2,"minimum":0.5,"type":"number"}},"type":"object","description":"Configuration for the text-to-speech voice. `provider` and `voice_id` identify the voice together, so send both to change it. `provider` on its own is not accepted, and a `voice_id` on its own leaves the voice as it was. The other fields here apply independently. Leave out `provider` and `voice_id` to use your organization's default voice."},"web_search":{"properties":{"enabled":{"description":"Enable or disable web search functionality.","type":"boolean"},"provider":{"description":"The search provider to use.","enum":["DuckDuckGo","openAI"],"type":"string"}},"type":"object","description":"Configuration for web search capabilities."},"post_call_actions":{"type":"object","additionalProperties":true,"description":"Post-call actions: email, webhook, Omni CRM, WhatsApp, workflow, Google Sheets, Slack, Salesforce, HubSpot or Zoho Bigin. On an agent, add them one at a time with addPostCallAction instead. Full shape: https://docs.omnidim.io/docs/per-call-post-call-actions"},"transfer":{"properties":{"enabled":{"type":"boolean"},"custom_api_enabled":{"description":"Transfer through your Custom API integration.","type":"boolean"},"transfer_options":{"description":"Where to transfer the call and under what condition. The first matching condition wins. In an agent update, sending this list replaces all saved options. Omit it to keep them unchanged, or send an empty array to clear them.","items":{"properties":{"number":{"description":"Primary phone number to transfer to. Include country code with leading `+`.","type":"string"},"type":{"default":"static","description":"`static` transfers to `number`. `dynamic` lets the agent\npick a number at runtime based on the conversation.\n","enum":["static","dynamic"],"type":"string"},"backup_numbers":{"description":"Backup numbers for when the primary does not answer.\nWhether they are tried depends on the carrier: some\nnumbers bought through OmniDimension in India take one\ntransfer number only, so only `number` is dialed. Check\n`transfer.dialed` on the call log to see what was dialed.\n","items":{"type":"string"},"type":"array"},"transfer_condition":{"description":"Natural-language condition that triggers this transfer option.","type":"string"},"transfer_message":{"description":"Message the agent says to the caller before executing the transfer.","type":"string"}},"required":["number","transfer_condition","transfer_message"],"type":"object"},"type":"array"}},"type":"object","description":"Conditional call transfer to a human agent or another number."},"end_call":{"properties":{"enabled":{"description":"Turn ending the call on or off. Leave it out to keep the current setting. `false` also clears `condition` and `message`.","type":"boolean"},"condition":{"description":"Natural-language condition that triggers ending the call. Only evaluated when `enabled` is true.","type":"string"},"message":{"description":"What the agent says before hanging up.","type":"string"},"message_type":{"description":"`static` speaks `message` verbatim. `prompt` treats\n`message_prompt` as an LLM instruction and generates a\nfresh closing line each call (useful for matching the\ncaller's language and tone).\n","enum":["static","prompt"],"type":"string"},"message_prompt":{"description":"LLM prompt used to generate the closing line when `message_type` is `prompt`.","type":"string"}},"type":"object","description":"Hang up automatically when a condition is met."},"background_track":{"properties":{"enabled":{"description":"Whether to mix the ambient track under the agent's audio.","type":"boolean"},"name":{"description":"Ambient track to mix under the agent.","enum":["call_center","filler","office","office_1","restaurant"],"type":"string"},"volume":{"default":0.2,"description":"Volume level on a 0–1 scale. Default 0.2.","maximum":1,"minimum":0,"type":"number"},"tts_volume_reduction":{"description":"Amount to drop the agent's TTS volume while the ambient track plays, on a 0–1 scale. Helps the voice cut through without raising the overall mix.","maximum":1,"minimum":0,"type":"number"}},"type":"object","description":"Ambient background noise that plays under the agent's voice."},"initial_ringing_sound_enabled":{"description":"Plays a ringing tone after the call is picked up, until the agent starts speaking.","type":"boolean"},"voicemail":{"properties":{"enabled":{"description":"Detect voicemail and leave your message instead of speaking to a machine.","type":"boolean"},"message":{"description":"Message to leave when voicemail is detected.","type":"string"}},"type":"object","description":"Voicemail / answering-machine handling for outbound calls. Set this with the nested object shown here; the agent object returns these values as the flat fields `voicemail_enabled` and `voicemail_message`. Voicemail detection is turned on per account. If it is off for yours, ask OmniDimension support to turn it on."},"languages":{"description":"Languages the agent should support. Pass each language as a display-name string exactly as it appears in the dashboard's language picker. Unrecognized names are skipped, and the request is refused when none is recognized. The order is not kept.","items":{"type":"string"},"type":"array"},"language_switch_strategy":{"description":"With 2+ languages: `follow_user` (default) follows the caller, `ask_once_allow_request` asks once and switches on request, `ask_once` never switches.","enum":["follow_user","ask_once_allow_request","ask_once"],"type":"string"},"language_tone_selections":{"additionalProperties":{"type":["integer","null"]},"description":"Accent per language, `{\"<language id>\": <tone id or null>}`. Get Agent lists the tones.","type":"object"},"screening_detection_enabled":{"description":"Wait out a phone's call screener on outbound calls.","type":"boolean"},"memory_pool_id":{"description":"Caller-memory pool id; `null` turns memory off.","type":["integer","null"]},"pre_call":{"properties":{"integration_id":{"description":"A Custom API that finds a customer by phone number. Required to turn it on. Runs on every incoming call, so it must only read data.","type":"integer"},"inputs":{"additionalProperties":{"additionalProperties":true,"type":"object"},"description":"What each API input gets: `{\"from\": \"caller\"}` (their number), `{\"from\": \"called\"}` or `{\"value\": \"text\"}`. Inputs named like a phone number get the caller's number anyway.","type":"object"},"variables":{"additionalProperties":{"type":"string"},"description":"Variable to reply path: `{\"name\": \"customer.name\"}` fills `{{name}}`. Skip it when the names match.","type":"object"},"unknown_caller_welcome":{"description":"Said instead of `welcome_message` when one of its variables has no value. Use no variables here.","type":["string","null"]}},"type":["object","null"],"description":"Looks up an incoming caller in your API before the agent speaks, to fill `{{variables}}` in its welcome and instructions. An update keeps keys you leave out; `null` removes it all. On Jump Starter, Growth and Reseller plans. See [Set up with code](/docs/agent/call-behavior/pre-call-api/set-up-with-code)."}},"type":"object"}},"required":["agent_id","requestBody"]},
    method: "put",
    pathTemplate: "/agents/{agent_id}",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["deleteAgent", {
    name: "deleteAgent",
    description: `Permanently delete an agent.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."}},"required":["agent_id"]},
    method: "delete",
    pathTemplate: "/agents/{agent_id}",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["listPostCallActions", {
    name: "listPostCallActions",
    description: `List every post-call action on the agent, each with its own \`id\`.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."}},"required":["agent_id"]},
    method: "get",
    pathTemplate: "/agents/{agent_id}/post-call-actions",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["addPostCallAction", {
    name: "addPostCallAction",
    description: `Add one post-call action to an agent.

The agent's other actions stay as they are. Send an \`Idempotency-Key\` header
to retry safely: the same key and body return the action the first request
added.

(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"Idempotency-Key":{"type":"string","description":"Any unique string. A retry with the same key and body adds nothing new."},"requestBody":{"description":"One post-call action. `type` picks the channel; send the fields of\nthat channel plus any of the shared ones. `type` is required when\nadding an action; an update sends only the fields it changes.\n","properties":{"type":{"description":"The channel. It cannot change after the action is created:\ndelete it and add a new one. `google_sheets`, `slack`,\n`salesforce`, `hubspot` and `zoho_bigin` deliver through an\naccount connected in the dashboard: pass its id as\n`integration_id` (see List integrations).\n","enum":["email","webhook","omni_crm","cloud_whatsapp","workflow","google_sheets","slack","salesforce","hubspot","zoho_bigin"],"type":"string"},"integration_id":{"description":"`google_sheets`, `slack`, `salesforce`, `hubspot`, `zoho_bigin`\nonly, required: the id of your integration of that type.\n","type":"number"},"spreadsheet_id":{"description":"`google_sheets` only, required: the id in the sheet's URL, the\npart after `/d/`.\n","type":"string"},"spreadsheet_name":{"description":"`google_sheets` only: the sheet's name, for display.","type":"string"},"worksheet_name":{"description":"`google_sheets` only: the tab to append to. Defaults to `Sheet1`.","type":"string"},"channel_id":{"description":"`slack` only: the channel id. Send this or `channel_name`.","type":"string"},"channel_name":{"description":"`slack` only: the channel name. Send this or `channel_id`.","type":"string"},"object_name":{"description":"`salesforce`: `Lead` (default), `Contact`, `Account`,\n`Opportunity`, `Case`, `Task` or `Product`. `hubspot`, required:\n`contact`, `company`, `deal` or `ticket`. Both send a fixed set of\nfields for the chosen object, so they take no `extracted_variables`.\n","type":"string"},"create_call_log":{"description":"`zoho_bigin` only: log the call in Zoho Bigin. Defaults to true.","type":"boolean"},"update_contact":{"description":"`zoho_bigin` only: update a matching contact with what the call captured. Defaults to true.","type":"boolean"},"create_contact":{"description":"`zoho_bigin` only: create a contact when no contact matches. Defaults to true.","type":"boolean"},"action":{"description":"`salesforce` only: `upsert` finds the record by the caller's number\nand updates it or creates it. `create` creates a new record every\ncall. Defaults to `create`.\n","enum":["create","upsert"],"type":"string"},"match_field":{"description":"`salesforce` only, with `upsert`: the phone field the caller's number is looked up in. Defaults to `Phone`.","type":"string"},"log_call":{"description":"`salesforce` only: log the call on the record, with the summary and recording link. Defaults to false.","type":"boolean"},"add_note":{"description":"`salesforce` only: add the call summary as a note on the record. Defaults to false.","type":"boolean"},"recipients":{"description":"`email` only, required: the addresses to notify.","items":{"format":"email","type":"string"},"type":"array"},"url":{"description":"`webhook` only, required: the endpoint that receives a POST with the call payload.","format":"uri","type":"string"},"phone_number_id":{"description":"`cloud_whatsapp` only, required: your Cloud WhatsApp number the message is sent from. Also send `template_id` or `templates`, or nothing is sent.","type":"number"},"template_id":{"description":"`cloud_whatsapp` only: an approved template on that number.","type":"number"},"template_variables":{"description":"`cloud_whatsapp` only: which extracted variable fills each template placeholder.","items":{"properties":{"index":{"description":"The placeholder number, as a string.","type":"string"},"extracted_var":{"description":"The key of the extracted variable whose value fills this placeholder.","type":"string"}},"type":"object"},"type":"array"},"templates":{"description":"`cloud_whatsapp` only: one or more templates to send.","items":{"description":"One Cloud WhatsApp template to send after the call.","properties":{"template_id":{"description":"An approved template on the chosen number.","type":"number"},"usage_description":{"description":"When this template should be sent. After the call, the model reads\nthese descriptions to choose which templates fit the conversation.\n","type":"string"},"always_send":{"description":"Send this template after every call, whichever templates the model chooses.","type":"boolean"},"variable_mappings":{"description":"How to fill each template placeholder.","items":{"properties":{"index":{"description":"The placeholder number, as a string.","type":"string"},"extracted_var":{"description":"The extracted variable whose value fills this placeholder.","type":"string"},"static_value":{"description":"A fixed value for this placeholder. When set, it is used\ninstead of the extracted variable.\n","type":"string"},"mode":{"description":"Which input the dashboard shows for this placeholder. It\ndoes not change the value sent: a `static_value` is used\nfirst, then the extracted variable, then `fallback_value`.\n","enum":["variable","static"],"type":"string"},"fallback_value":{"description":"The value to use when the variable is not extracted.","type":"string"}},"type":"object"},"type":"array"}},"type":"object"},"type":"array"},"workflow_id":{"description":"`workflow` only, required: the workflow to run. It must have a published version, or the action is skipped.","type":"number"},"include":{"description":"Which sections to include.","items":{"enum":["summary","extracted_variables","fullConversation","sentiment"],"type":"string"},"type":"array"},"extracted_variables":{"description":"Variables the model should pull out of the conversation. A key\nalready used by another action on this agent must have the same\nprompt, or the request is refused with `400`. Other actions are\nnever changed to match.\n","items":{"properties":{"key":{"description":"Unique identifier for the variable in the post-call payload.","type":"string"},"prompt":{"description":"Instruction for the model on what to pull out of the conversation.","type":"string"}},"required":["key","prompt"],"type":"object"},"type":"array"},"trigger_call_statuses":{"description":"Call outcomes that fire this action. Omit to use the default\n(`completed`, `voicemail_detected`).\n","items":{"enum":["completed","voicemail_detected","failed","no-answer","busy","canceled"],"type":"string"},"type":"array"}},"required":["type"],"type":"object"}},"required":["agent_id","requestBody"]},
    method: "post",
    pathTemplate: "/agents/{agent_id}/post-call-actions",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"Idempotency-Key","in":"header"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["deletePostCallAction", {
    name: "deletePostCallAction",
    description: `Remove one post-call action from the agent. The agent's other actions are not changed.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"action_id":{"type":"number","description":"The ID of the post-call action."}},"required":["agent_id","action_id"]},
    method: "delete",
    pathTemplate: "/agents/{agent_id}/post-call-actions/{action_id}",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"action_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["updatePostCallAction", {
    name: "updatePostCallAction",
    description: `Change fields of one post-call action. Fields you don't send keep their value. The \`type\` cannot change.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"action_id":{"type":"number","description":"The ID of the post-call action."},"requestBody":{"description":"One post-call action. `type` picks the channel; send the fields of\nthat channel plus any of the shared ones. `type` is required when\nadding an action; an update sends only the fields it changes.\n","properties":{"type":{"description":"The channel. It cannot change after the action is created:\ndelete it and add a new one. `google_sheets`, `slack`,\n`salesforce`, `hubspot` and `zoho_bigin` deliver through an\naccount connected in the dashboard: pass its id as\n`integration_id` (see List integrations).\n","enum":["email","webhook","omni_crm","cloud_whatsapp","workflow","google_sheets","slack","salesforce","hubspot","zoho_bigin"],"type":"string"},"integration_id":{"description":"`google_sheets`, `slack`, `salesforce`, `hubspot`, `zoho_bigin`\nonly, required: the id of your integration of that type.\n","type":"number"},"spreadsheet_id":{"description":"`google_sheets` only, required: the id in the sheet's URL, the\npart after `/d/`.\n","type":"string"},"spreadsheet_name":{"description":"`google_sheets` only: the sheet's name, for display.","type":"string"},"worksheet_name":{"description":"`google_sheets` only: the tab to append to. Defaults to `Sheet1`.","type":"string"},"channel_id":{"description":"`slack` only: the channel id. Send this or `channel_name`.","type":"string"},"channel_name":{"description":"`slack` only: the channel name. Send this or `channel_id`.","type":"string"},"object_name":{"description":"`salesforce`: `Lead` (default), `Contact`, `Account`,\n`Opportunity`, `Case`, `Task` or `Product`. `hubspot`, required:\n`contact`, `company`, `deal` or `ticket`. Both send a fixed set of\nfields for the chosen object, so they take no `extracted_variables`.\n","type":"string"},"create_call_log":{"description":"`zoho_bigin` only: log the call in Zoho Bigin. Defaults to true.","type":"boolean"},"update_contact":{"description":"`zoho_bigin` only: update a matching contact with what the call captured. Defaults to true.","type":"boolean"},"create_contact":{"description":"`zoho_bigin` only: create a contact when no contact matches. Defaults to true.","type":"boolean"},"action":{"description":"`salesforce` only: `upsert` finds the record by the caller's number\nand updates it or creates it. `create` creates a new record every\ncall. Defaults to `create`.\n","enum":["create","upsert"],"type":"string"},"match_field":{"description":"`salesforce` only, with `upsert`: the phone field the caller's number is looked up in. Defaults to `Phone`.","type":"string"},"log_call":{"description":"`salesforce` only: log the call on the record, with the summary and recording link. Defaults to false.","type":"boolean"},"add_note":{"description":"`salesforce` only: add the call summary as a note on the record. Defaults to false.","type":"boolean"},"recipients":{"description":"`email` only, required: the addresses to notify.","items":{"format":"email","type":"string"},"type":"array"},"url":{"description":"`webhook` only, required: the endpoint that receives a POST with the call payload.","format":"uri","type":"string"},"phone_number_id":{"description":"`cloud_whatsapp` only, required: your Cloud WhatsApp number the message is sent from. Also send `template_id` or `templates`, or nothing is sent.","type":"number"},"template_id":{"description":"`cloud_whatsapp` only: an approved template on that number.","type":"number"},"template_variables":{"description":"`cloud_whatsapp` only: which extracted variable fills each template placeholder.","items":{"properties":{"index":{"description":"The placeholder number, as a string.","type":"string"},"extracted_var":{"description":"The key of the extracted variable whose value fills this placeholder.","type":"string"}},"type":"object"},"type":"array"},"templates":{"description":"`cloud_whatsapp` only: one or more templates to send.","items":{"description":"One Cloud WhatsApp template to send after the call.","properties":{"template_id":{"description":"An approved template on the chosen number.","type":"number"},"usage_description":{"description":"When this template should be sent. After the call, the model reads\nthese descriptions to choose which templates fit the conversation.\n","type":"string"},"always_send":{"description":"Send this template after every call, whichever templates the model chooses.","type":"boolean"},"variable_mappings":{"description":"How to fill each template placeholder.","items":{"properties":{"index":{"description":"The placeholder number, as a string.","type":"string"},"extracted_var":{"description":"The extracted variable whose value fills this placeholder.","type":"string"},"static_value":{"description":"A fixed value for this placeholder. When set, it is used\ninstead of the extracted variable.\n","type":"string"},"mode":{"description":"Which input the dashboard shows for this placeholder. It\ndoes not change the value sent: a `static_value` is used\nfirst, then the extracted variable, then `fallback_value`.\n","enum":["variable","static"],"type":"string"},"fallback_value":{"description":"The value to use when the variable is not extracted.","type":"string"}},"type":"object"},"type":"array"}},"type":"object"},"type":"array"},"workflow_id":{"description":"`workflow` only, required: the workflow to run. It must have a published version, or the action is skipped.","type":"number"},"include":{"description":"Which sections to include.","items":{"enum":["summary","extracted_variables","fullConversation","sentiment"],"type":"string"},"type":"array"},"extracted_variables":{"description":"Variables the model should pull out of the conversation. A key\nalready used by another action on this agent must have the same\nprompt, or the request is refused with `400`. Other actions are\nnever changed to match.\n","items":{"properties":{"key":{"description":"Unique identifier for the variable in the post-call payload.","type":"string"},"prompt":{"description":"Instruction for the model on what to pull out of the conversation.","type":"string"}},"required":["key","prompt"],"type":"object"},"type":"array"},"trigger_call_statuses":{"description":"Call outcomes that fire this action. Omit to use the default\n(`completed`, `voicemail_detected`).\n","items":{"enum":["completed","voicemail_detected","failed","no-answer","busy","canceled"],"type":"string"},"type":"array"}},"type":"object"}},"required":["agent_id","action_id","requestBody"]},
    method: "patch",
    pathTemplate: "/agents/{agent_id}/post-call-actions/{action_id}",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"action_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["listIntegrations", {
    name: "listIntegrations",
    description: `List your workspace integrations, with each one's \`id\` and
\`integration_type\`.

Stored credentials (tokens, secrets, passwords, API keys, and the values of
a custom API's headers and parameters) are never returned. They read
\`********\`. When you create an integration, send the real values: \`********\`
is refused. Accounts that sign in with OAuth (Google Sheets, Slack, HubSpot,
Salesforce, Zoho Bigin) are connected in the dashboard.

Without parameters it returns every integration, oldest first, with all
fields. To find one in a long list, filter by \`integration_type\` or
\`name\`, pass \`order=newest\` to see the latest connected first, page with
\`pageno\` and \`pagesize\`, and pass \`response_format=concise\` to get only
\`id\`, \`name\`, \`integration_type\`, \`user_name\` and \`organization_id\`. Then
read the one you picked with Get an integration.

(Tags: Integrations)`,
    inputSchema: {"type":"object","properties":{"integration_type":{"type":"string","description":"Only integrations of this type, such as `calendly`, `google_sheets` or `custom_api`."},"name":{"type":"string","description":"Only integrations whose name contains this text, in any case."},"order":{"default":"oldest","enum":["oldest","newest"],"type":"string","description":"`oldest` (the default) or `newest` first."},"pageno":{"type":"integer","minimum":1,"description":"Page number, from 1. Without `pageno` or `pagesize`, every match is returned."},"pagesize":{"type":"integer","maximum":150,"minimum":1,"description":"Rows per page, 1 to 150. 50 when only `pageno` is sent."},"response_format":{"default":"detailed","enum":["detailed","concise"],"type":"string","description":"`detailed` (the default) returns every field; `concise` returns only `id`, `name`, `integration_type`, `user_name` and `organization_id`."}}},
    method: "get",
    pathTemplate: "/integrations",
    executionParameters: [{"name":"integration_type","in":"query"},{"name":"name","in":"query"},{"name":"order","in":"query"},{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"},{"name":"response_format","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Integrations"],
    deprecated: false
  }],
  ["getIntegration", {
    name: "getIntegration",
    description: `Read one of your integrations by id, with all its fields. Stored
credentials read \`********\`, as in List integrations.

(Tags: Integrations)`,
    inputSchema: {"type":"object","properties":{"integration_id":{"type":"number","description":"The integration's id, from List integrations."}},"required":["integration_id"]},
    method: "get",
    pathTemplate: "/integrations/{integration_id}",
    executionParameters: [{"name":"integration_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Integrations"],
    deprecated: false
  }],
  ["listCalendlyEventTypes", {
    name: "listCalendlyEventTypes",
    description: `The active event types of a Calendly integration's account, read live from
Calendly: name, length, booking link and the questions Calendly asks the
invitee. \`current_event_type_uri\` is the one the agent books today. To book
another, pass its \`uri\` to Update Calendly integration.

(Tags: Integrations)`,
    inputSchema: {"type":"object","properties":{"integration_id":{"type":"number","description":"The Calendly integration's id, from List integrations."}},"required":["integration_id"]},
    method: "get",
    pathTemplate: "/integrations/{integration_id}/calendly-event-types",
    executionParameters: [{"name":"integration_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Integrations"],
    deprecated: false
  }],
  ["updateCalendlyIntegration", {
    name: "updateCalendlyIntegration",
    description: `Choose which Calendly event type the agent books, by its \`uri\` from List
Calendly event types. Only the person who connected the integration can
change it.

(Tags: Integrations)`,
    inputSchema: {"type":"object","properties":{"integration_id":{"type":"number","description":"The Calendly integration's id, from List integrations."},"requestBody":{"properties":{"event_type_uri":{"description":"One of the account's active event types, from List Calendly event types.","type":"string"}},"required":["event_type_uri"],"type":"object","description":"The JSON request body."}},"required":["integration_id","requestBody"]},
    method: "patch",
    pathTemplate: "/integrations/calendly/{integration_id}",
    executionParameters: [{"name":"integration_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Integrations"],
    deprecated: false
  }],
  ["createCustomApiIntegration", {
    name: "createCustomApiIntegration",
    description: `Save a call to your own HTTP endpoint as an integration.

Attach it to an agent with \`attachAgentIntegration\`. The agent calls the
endpoint during a call when the conversation needs it, then uses the
response in its reply. The agent fills parameters marked \`isLLMGenerated\`
from the conversation.

To look up callers before the agent speaks, do not attach it. Send its id as
\`pre_call.integration_id\` when you create or update the agent.

(Tags: Integrations)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"name":{"description":"A name for the integration.","type":"string"},"description":{"description":"What the endpoint does. The agent reads this to decide\nwhen to call it, so say what it returns and when it is useful.\n","type":"string"},"url":{"format":"uri","type":"string"},"method":{"enum":["GET","POST","PUT","PATCH","DELETE"],"type":"string"},"query_params":{"description":"Query string parameters.","items":{"description":"One query or body parameter of a custom API. With `isLLMGenerated`\ntrue the agent fills the value from the conversation, guided by\n`description`. With it false, the text in `description` is sent as a\nfixed value.\n","properties":{"key":{"description":"The parameter name your endpoint expects.","type":"string"},"description":{"description":"What the agent should put here, or the fixed value when `isLLMGenerated` is false.","type":"string"},"type":{"default":"string","enum":["string","number","boolean","object","array"],"type":"string"},"required":{"description":"Whether the agent must supply this parameter.","type":"boolean"},"isLLMGenerated":{"default":true,"description":"Let the agent fill this value from the conversation.","type":"boolean"},"children":{"description":"Nested fields of an `object` or `array` body parameter. Query parameters have no children.","items":{"type":"object"},"type":"array"}},"required":["key"],"type":"object"},"type":"array"},"body_params":{"description":"Request body fields, sent as JSON. A GET request sends no\nbody. Every request with a body also carries the call's\n`from_number`, `to_number` and `call_sid`.\n","items":{"description":"One query or body parameter of a custom API. With `isLLMGenerated`\ntrue the agent fills the value from the conversation, guided by\n`description`. With it false, the text in `description` is sent as a\nfixed value.\n","properties":{"key":{"description":"The parameter name your endpoint expects.","type":"string"},"description":{"description":"What the agent should put here, or the fixed value when `isLLMGenerated` is false.","type":"string"},"type":{"default":"string","enum":["string","number","boolean","object","array"],"type":"string"},"required":{"description":"Whether the agent must supply this parameter.","type":"boolean"},"isLLMGenerated":{"default":true,"description":"Let the agent fill this value from the conversation.","type":"boolean"},"children":{"description":"Nested fields of an `object` or `array` body parameter. Query parameters have no children.","items":{"type":"object"},"type":"array"}},"required":["key"],"type":"object"},"type":"array"},"request_timeout":{"default":10,"description":"Seconds to wait for your endpoint before the agent moves on.","type":"number"}},"required":["name","url","method"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/integrations/custom-api",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Integrations"],
    deprecated: false
  }],
  ["updateCustomApiIntegration", {
    name: "updateCustomApiIntegration",
    description: `Change a custom API integration. Only the fields you send change; agents it
is attached to use the new settings on their next call. Header values come
back hidden as \`********\` from listings: send the real value or leave
\`headers\` out. Only the person who created the integration can edit it.

(Tags: Integrations)`,
    inputSchema: {"type":"object","properties":{"integration_id":{"type":"number","description":"The ID of the custom API integration."},"requestBody":{"properties":{"name":{"description":"A name for the integration.","type":"string"},"description":{"description":"What the endpoint does. The agent reads this to decide when to call it.","type":"string"},"url":{"format":"uri","type":"string"},"method":{"enum":["GET","POST","PUT","PATCH","DELETE"],"type":"string"},"query_params":{"description":"Query string parameters. Replaces the whole list.","items":{"description":"One query or body parameter of a custom API. With `isLLMGenerated`\ntrue the agent fills the value from the conversation, guided by\n`description`. With it false, the text in `description` is sent as a\nfixed value.\n","properties":{"key":{"description":"The parameter name your endpoint expects.","type":"string"},"description":{"description":"What the agent should put here, or the fixed value when `isLLMGenerated` is false.","type":"string"},"type":{"default":"string","enum":["string","number","boolean","object","array"],"type":"string"},"required":{"description":"Whether the agent must supply this parameter.","type":"boolean"},"isLLMGenerated":{"default":true,"description":"Let the agent fill this value from the conversation.","type":"boolean"},"children":{"description":"Nested fields of an `object` or `array` body parameter. Query parameters have no children.","items":{"type":"object"},"type":"array"}},"required":["key"],"type":"object"},"type":"array"},"body_params":{"description":"Request body fields, sent as JSON. Replaces the whole list.","items":{"description":"One query or body parameter of a custom API. With `isLLMGenerated`\ntrue the agent fills the value from the conversation, guided by\n`description`. With it false, the text in `description` is sent as a\nfixed value.\n","properties":{"key":{"description":"The parameter name your endpoint expects.","type":"string"},"description":{"description":"What the agent should put here, or the fixed value when `isLLMGenerated` is false.","type":"string"},"type":{"default":"string","enum":["string","number","boolean","object","array"],"type":"string"},"required":{"description":"Whether the agent must supply this parameter.","type":"boolean"},"isLLMGenerated":{"default":true,"description":"Let the agent fill this value from the conversation.","type":"boolean"},"children":{"description":"Nested fields of an `object` or `array` body parameter. Query parameters have no children.","items":{"type":"object"},"type":"array"}},"required":["key"],"type":"object"},"type":"array"},"request_timeout":{"description":"Seconds to wait for your endpoint before the agent moves on.","minimum":1,"type":"number"}},"type":"object","description":"The JSON request body."}},"required":["integration_id","requestBody"]},
    method: "patch",
    pathTemplate: "/integrations/custom-api/{integration_id}",
    executionParameters: [{"name":"integration_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Integrations"],
    deprecated: false
  }],
  ["listAgentIntegrations", {
    name: "listAgentIntegrations",
    description: `List the integrations attached to the agent. Stored credentials read \`********\`.
(Tags: Integrations)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."}},"required":["agent_id"]},
    method: "get",
    pathTemplate: "/agents/{agent_id}/integrations",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Integrations"],
    deprecated: false
  }],
  ["attachAgentIntegration", {
    name: "attachAgentIntegration",
    description: `Attach an integration to an agent.

The agent can use it on its next call. Integrations already attached stay as
they are.

(Tags: Integrations)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"requestBody":{"properties":{"integration_id":{"description":"The integration's id, from `listIntegrations` or a create response.","type":"number"}},"required":["integration_id"],"type":"object","description":"The JSON request body."}},"required":["agent_id","requestBody"]},
    method: "post",
    pathTemplate: "/agents/{agent_id}/integrations",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Integrations"],
    deprecated: false
  }],
  ["detachAgentIntegration", {
    name: "detachAgentIntegration",
    description: `Remove the integration from the agent. The integration itself is kept and stays available to attach again.
(Tags: Integrations)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"integration_id":{"type":"number","description":"The ID of the integration to detach."}},"required":["agent_id","integration_id"]},
    method: "delete",
    pathTemplate: "/agents/{agent_id}/integrations/{integration_id}",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"integration_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Integrations"],
    deprecated: false
  }],
  ["listAgentVersions", {
    name: "listAgentVersions",
    description: `List an agent's saved versions, newest first. Includes manual (named) versions and system backups taken before a restore. Nothing is saved automatically.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"pageno":{"type":"integer","minimum":1,"default":1,"description":"Page number for pagination."},"pagesize":{"type":"integer","minimum":1,"default":30,"maximum":150,"description":"Number of items per page (max 150)."},"search":{"type":"string","description":"Filter versions whose name matches this substring (case-insensitive)."},"kind":{"enum":["manual","system"],"type":"string","description":"Filter versions by kind."}},"required":["agent_id"]},
    method: "get",
    pathTemplate: "/agents/{agent_id}/versions",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"},{"name":"search","in":"query"},{"name":"kind","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["createAgentVersion", {
    name: "createAgentVersion",
    description: `Save the agent's current configuration as a named version.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"requestBody":{"properties":{"name":{"description":"Display name for the version.","type":"string"},"note":{"description":"Optional note describing the version.","type":"string"}},"required":["name"],"type":"object","description":"The JSON request body."}},"required":["agent_id","requestBody"]},
    method: "post",
    pathTemplate: "/agents/{agent_id}/versions",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["deleteAgentVersion", {
    name: "deleteAgentVersion",
    description: `Delete a saved version.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"version_number":{"type":"number","description":"The version number, as returned in `version_number` from the list or save endpoints."}},"required":["agent_id","version_number"]},
    method: "delete",
    pathTemplate: "/agents/{agent_id}/versions/{version_number}",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"version_number","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["renameAgentVersion", {
    name: "renameAgentVersion",
    description: `Rename a saved version or edit its note. Version history is immutable otherwise; only the name and note can change.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"version_number":{"type":"number","description":"The version number, as returned in `version_number` from the list or save endpoints."},"requestBody":{"properties":{"name":{"description":"New display name for the version.","type":"string"},"note":{"description":"New note for the version.","type":"string"}},"type":"object","description":"The JSON request body."}},"required":["agent_id","version_number"]},
    method: "patch",
    pathTemplate: "/agents/{agent_id}/versions/{version_number}",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"version_number","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["diffAgentVersion", {
    name: "diffAgentVersion",
    description: `Get a record-level diff for one agent version.

By default it compares this version with the one before it. Use
\`against=current\` to compare with the live config, which shows what
restoring this version would change. Use \`against=<number>\` to compare with
another version.

(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"version_number":{"type":"number","description":"The version number, as returned in `version_number` from the list or save endpoints."},"against":{"type":"string","description":"What to compare against. Omit or `previous` for the version before this one (the default). `current` for the agent's live config. A version number to compare with that version."}},"required":["agent_id","version_number"]},
    method: "get",
    pathTemplate: "/agents/{agent_id}/versions/{version_number}/diff",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"version_number","in":"path"},{"name":"against","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["publishAgent", {
    name: "publishAgent",
    description: `Publish the agent's current setup. It is saved as a version and callers
hear exactly that version until the next publish; later edits wait for it.
Needs agent versioning on your plan.

(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"requestBody":{"properties":{},"type":"object","description":"The JSON request body."}},"required":["agent_id"]},
    method: "post",
    pathTemplate: "/agents/{agent_id}/publish",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["unpublishAgent", {
    name: "unpublishAgent",
    description: `Stop serving a published version. Every edit is live again at once.
(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"requestBody":{"properties":{},"type":"object","description":"The JSON request body."}},"required":["agent_id"]},
    method: "post",
    pathTemplate: "/agents/{agent_id}/unpublish",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["publishAgentVersion", {
    name: "publishAgentVersion",
    description: `Put one saved version live. Callers hear it until the next publish. Your
working draft is not touched.

(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"version_number":{"type":"number","description":"The version number, as returned in `version_number` from the list or save endpoints."},"requestBody":{"properties":{},"type":"object","description":"The JSON request body."}},"required":["agent_id","version_number"]},
    method: "post",
    pathTemplate: "/agents/{agent_id}/versions/{version_number}/publish",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"version_number","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["createAgentDemoLink", {
    name: "createAgentDemoLink",
    description: `Make a public page where anyone with the link can talk to the agent, the
dashboard's Share Demo. Share \`page_url\`. Only for your organization's own agents.

(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"requestBody":{"properties":{"name":{"description":"The page title visitors see.","type":"string"},"description":{"description":"A line under the title.","type":"string"}},"required":["name"],"type":"object","description":"The JSON request body."}},"required":["agent_id","requestBody"]},
    method: "post",
    pathTemplate: "/agents/{agent_id}/demo_links",
    executionParameters: [{"name":"agent_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["restoreAgentVersion", {
    name: "restoreAgentVersion",
    description: `Restore a version onto the live agent.

Your current setup is saved first as a backup version, so restoring is
undoable. Configuration comes back. Knowledge files or integrations deleted
since this version was saved can't be re-linked. They are reported in
\`skipped\`.

(Tags: Agents)`,
    inputSchema: {"type":"object","properties":{"agent_id":{"type":"number","description":"The ID of the agent."},"version_number":{"type":"number","description":"The version number, as returned in `version_number` from the list or save endpoints."},"requestBody":{"properties":{},"type":"object","description":"The JSON request body."}},"required":["agent_id","version_number"]},
    method: "post",
    pathTemplate: "/agents/{agent_id}/versions/{version_number}/restore",
    executionParameters: [{"name":"agent_id","in":"path"},{"name":"version_number","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Agents"],
    deprecated: false
  }],
  ["dispatchCall", {
    name: "dispatchCall",
    description: `Start a call to a phone number with an agent.

The phone number must include a country code with a leading plus.

(Tags: Calls)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"agent_id":{"description":"The ID of the agent that will handle the call.","type":"number"},"to_number":{"description":"The phone number to call. Must include country code (e.g., +15551234567).","type":"string"},"from_number_id":{"description":"Id of a phone number on your account to place the call from (see\nthe phone number list endpoint). Omit it and the call goes out\nfrom a number you set to make this agent's calls (its outbound\nagent), when both numbers have the same country code;\notherwise from the platform's default number.\n","type":"number"},"call_context":{"additionalProperties":true,"description":"Optional context information as key-value pairs to be passed to the agent during the call. Can contain any custom fields relevant to your use case.","type":"object"},"metadata":{"additionalProperties":true,"description":"Key-value pairs stored on the call for your own tracking\n(e.g. CRM or lead IDs). Not shared with the agent; echoed\nback as `metadata` in the post-call webhook so you can\ncorrelate results with your records.\n","type":"object"},"__languages":{"description":"Languages this call runs in, replacing the agent's configured\nlist for this call only. The first entry is the language the\ncall opens in. Send an array, or a pipe-separated string such\nas `Hindi|English`. Names the platform does not recognize are\nskipped and listed in `languages_ignored`.\n","oneOf":[{"items":{"type":"string"},"type":"array"},{"type":"string"}]},"__post_call_actions":{"allOf":[{"type":"object","additionalProperties":true,"description":"Post-call actions: email, webhook, Omni CRM, WhatsApp, workflow, Google Sheets, Slack, Salesforce, HubSpot or Zoho Bigin. On an agent, add them one at a time with addPostCallAction instead. Full shape: https://docs.omnidim.io/docs/per-call-post-call-actions"}],"description":"Post-call actions for this call only, in the same shape as\n`post_call_actions` on agent create. Email and webhook only.\nThey replace the agent's own post-call actions for this call;\nthe agent is not changed. Items that cannot be used are\nskipped and listed in `post_call_actions_ignored`, and the\ncall still goes out. Can also be sent inside `call_context`.\n"}},"required":["agent_id","to_number"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/calls/dispatch",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Calls"],
    deprecated: false
  }],
  ["listCallLogs", {
    name: "listCallLogs",
    description: `Retrieve call logs with pagination and optional filtering.

With \`summary=day\`, returns per-day counts for one agent instead of
call rows: how calls were started, how many were dialed with their own
post-call actions, what each delivery channel did, how fast the agent
replied, and how many calls had words ignored, a cut-off or a fallback.
The same reply and call numbers come per agent version. Use it to
compare a good day or version with a bad one before reading single calls.
\`agentid\`, \`date_from\` and \`date_to\` are required, for at most 31 days
and 20,000 calls. A range that is too large or too slow returns \`400\`
asking for fewer days. One summary runs per account at a time: a
second one returns \`429\` with \`Retry-After\`.

(Tags: Calls)`,
    inputSchema: {"type":"object","properties":{"pageno":{"type":"integer","minimum":1,"default":1,"description":"Page number for pagination."},"pagesize":{"type":"integer","minimum":1,"default":30,"maximum":150,"description":"Number of items per page."},"agentid":{"type":"number","description":"Filter by agent ID."},"call_status":{"enum":["completed","busy","failed","no-answer"],"type":"string","description":"Filter by call outcome."},"bulk_call_id":{"type":"number","description":"Filter by bulk-call campaign ID. Takes one ID."},"date_from":{"format":"date","type":"string","description":"Only calls on or after this day (`YYYY-MM-DD`), in your account's time zone."},"date_to":{"format":"date","type":"string","description":"Only calls on or before this day (`YYYY-MM-DD`), in your account's time zone. Can't be before `date_from`."},"to_number":{"type":"string","description":"Only calls to this phone number. Digits with an optional leading `+`; part of a number matches too, so `5551234567` also finds `+15551234567`."},"from_number":{"type":"string","description":"Only calls from this phone number. Same format as `to_number`."},"call_direction":{"enum":["inbound","outbound"],"type":"string","description":"Only inbound or only outbound calls."},"channel_type":{"enum":["Call","Chat","Web Call","Simulation Call","Widget-Chat","Widget-Call","WhatsApp","SMS","Email","MCP-Test","API-Chat"],"type":"string","description":"One channel only."},"min_duration":{"minimum":0,"type":"number","description":"At least this many seconds long."},"max_duration":{"minimum":0,"type":"number","description":"At most this many seconds long."},"transferred":{"type":"boolean","description":"Transferred calls only, or untransferred only."},"summary":{"enum":["day"],"type":"string","description":"Set to `day` for per-day counts for one agent instead of call rows. Needs `agentid`, `date_from` and `date_to` (at most 31 days and 20,000 calls). Other filters and pagination don't apply."},"include_details":{"default":true,"type":"boolean","description":"Set to `false` for a lighter list. Each row then leaves out\n`call_conversation`, `sentiment_analysis_details`, `llm_prompt`,\n`voice_insides`, `custom_variables` and `metadata`. Fetch those for\none call with Get call log.\n"}}},
    method: "get",
    pathTemplate: "/calls/logs",
    executionParameters: [{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"},{"name":"agentid","in":"query"},{"name":"call_status","in":"query"},{"name":"bulk_call_id","in":"query"},{"name":"date_from","in":"query"},{"name":"date_to","in":"query"},{"name":"to_number","in":"query"},{"name":"from_number","in":"query"},{"name":"call_direction","in":"query"},{"name":"channel_type","in":"query"},{"name":"min_duration","in":"query"},{"name":"max_duration","in":"query"},{"name":"transferred","in":"query"},{"name":"summary","in":"query"},{"name":"include_details","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Calls"],
    deprecated: false
  }],
  ["getCallEvents", {
    name: "getCallEvents",
    description: `What happened on one call, step by step: what the caller and the agent
said, how long the agent took to reply, the tools it ran, transfers,
voicemail, language switches, interruptions, errors, and how the call
ended.

Use it to find out why a call went the way it did: why it hung up, why
a transfer failed, or where the agent was slow.

For a transfer, read \`transfer\`: \`dialed\` is the numbers the carrier
was given, \`status\` says whether anyone answered (\`answered\`,
\`not_answered\`, \`caller_hung_up\`, \`not_started\`, \`unknown\`), and
\`fail_reason\` is the carrier's reason. \`end_reason: transferred\` only
means the call was handed off, not that it was answered.

Calls older than 30 days have no timeline. For those,
\`timeline_available\` is \`false\` and \`turns\` holds the transcript only.

(Tags: Calls)`,
    inputSchema: {"type":"object","properties":{"call_log_id":{"type":"number","description":"Id of the call log, as returned by the call log list."}},"required":["call_log_id"]},
    method: "get",
    pathTemplate: "/calls/logs/{call_log_id}/events",
    executionParameters: [{"name":"call_log_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Calls"],
    deprecated: false
  }],
  ["getCallLog", {
    name: "getCallLog",
    description: `Detailed information about a specific call (duration, status, transcript, sentiment, extracted variables, and \`post_call_override\`: the post-call actions it was dialed with, which replace the agent's own for that call). For a transferred call, read \`transfer\` to see which numbers were dialed and whether anyone answered (\`transfer.status\`).
(Tags: Calls)`,
    inputSchema: {"type":"object","properties":{"call_log_id":{"type":"number","description":"Id of the call log, as returned by the call log list."}},"required":["call_log_id"]},
    method: "get",
    pathTemplate: "/calls/logs/{call_log_id}",
    executionParameters: [{"name":"call_log_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Calls"],
    deprecated: false
  }],
  ["fetchBulkCalls", {
    name: "fetchBulkCalls",
    description: `List bulk-call campaigns with pagination and optional status filter.
(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"pageno":{"type":"integer","minimum":1,"default":1,"description":"Page number for pagination."},"pagesize":{"type":"integer","minimum":1,"default":10,"maximum":150,"description":"Items per page (max 150)."},"status":{"type":"string","description":"Filter by status (e.g. completed)."}}},
    method: "get",
    pathTemplate: "/calls/bulk_call",
    executionParameters: [{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"},{"name":"status","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["createBulkCall", {
    name: "createBulkCall",
    description: `Create a bulk-call campaign.

Only \`name\`, \`phone_number_id\` and a \`contact_list\` are needed to dial a
list now. Every other field adds one behavior: drafts, rotation, filtering,
scheduling, retries or dynamic feeding.

The guide below the field reference shows each behavior with a working
request, every refusal message with its fix, and the endpoints that operate
a running campaign.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"Idempotency-Key":{"type":"string","maxLength":255,"description":"Your own unique key for this campaign, for example a fresh UUID.\nSend the same key when you retry. If the first request already\ncreated the campaign, you get that campaign back instead of a second\none, so nobody is called twice. The same key with a different request\nbody is refused. Keys are kept for 24 hours.\n"},"requestBody":{"properties":{"name":{"description":"Name of the bulk call campaign.","type":"string"},"phone_number_id":{"description":"The number this campaign calls from. With a `rotation`, the\nrotation numbers dial instead and this one is the standby.\n","type":"string"},"bot_id":{"description":"Agent that makes the campaign's calls. Any of your numbers can\ncall for it, whatever agent the number has. Leave it out to use\nthe number's outbound agent, else its inbound agent. Required\nwhen the number has no agent.\n","type":"number"},"save_as_draft":{"default":false,"description":"Store the campaign without dialing; start it later with the\nstart endpoint. See Drafts in the guide below.\n","type":"boolean"},"call_conditions":{"description":"Dial only the contacts that match every condition; the rest\nare kept as `Skipped`. See Filtering in the guide below.\n","items":{"properties":{"column":{"description":"Key on the contact row to test.","type":"string"},"operator":{"default":"equals","description":"`contains` is case-insensitive. `greater_than` and\n`less_than` compare numerically, and a row whose value\nis not a number fails the condition rather than\nerroring.\n","enum":["equals","not_equals","contains","greater_than","less_than"],"type":"string"},"value":{"type":"string"}},"required":["column","operator","value"],"type":"object"},"type":"array"},"rotation":{"properties":{"numbers":{"description":"The numbers to rotate across; each must be yours and\nlisted once.\n","items":{"properties":{"phone_number_id":{"description":"One of your numbers, from List phone numbers.","type":"number"},"sequence":{"default":10,"description":"Rotation order. Lowest dials first.","type":"number"}},"required":["phone_number_id"],"type":"object"},"minItems":1,"type":"array"},"strategy":{"default":"fixed_count","description":"When to move to the next number: every\n`calls_per_number` calls, on low health score, both, or\nnever.\n","enum":["fixed_count","cpr_threshold","both","none"],"type":"string"},"calls_per_number":{"default":50,"description":"Calls before moving on. Used by `fixed_count` and `both`.","type":"number"},"health_threshold":{"default":30,"description":"Health score below which a number is rotated away from.\nUsed by `cpr_threshold` and `both`.\n","type":"number"},"fallback":{"default":"pause","description":"When every number is unhealthy: `pause` the campaign,\nor `continue_best` with the healthiest one.\n","enum":["pause","continue_best"],"type":"string"},"call_back_from_different_number":{"default":false,"description":"When on, a repeat call to the same person goes out from\na different number than the one that called them last.\nNeeds two or more numbers in the pool.\n","type":"boolean"}},"required":["numbers"],"type":"object","description":"Rotate the campaign across several of your numbers, so no\nsingle number burns out. See Rotation in the guide below.\n"},"skip_known_invalid_numbers":{"default":false,"description":"When on, a contact is not dialed if the carrier said its\nnumber does not exist, in any campaign of your organization\nin the last 14 days. That contact shows as a failed call\nwith the reason `Invalid number` and is never retried.\n","type":"boolean"},"is_dynamic":{"default":false,"description":"A dynamic campaign stays alive accepting contacts via the\nadd-contact webhooks, and `contact_list` becomes optional.\n","type":"boolean"},"contact_list":{"description":"Who to call. Each row needs `phone_number`; any other key\nreaches the agent as context for that one call.\n","items":{"additionalProperties":true,"properties":{"phone_number":{"description":"Phone number in international format (e.g., +15551234567).","type":"string"}},"required":["phone_number"],"type":"object"},"type":"array"},"is_scheduled":{"default":false,"description":"Whether the campaign should be scheduled for future execution.","type":"boolean"},"scheduled_datetime":{"description":"Scheduled execution time in format `YYYY-MM-DD HH:MM:SS` (required if `is_scheduled` is true).","type":"string"},"timezone":{"default":"UTC","description":"Timezone for scheduled execution.","type":"string"},"concurrent_call_limit":{"default":1,"description":"Maximum number of concurrent calls allowed.","minimum":1,"type":"number"},"enabled_reschedule_call":{"default":false,"description":"Enable automatic call rescheduling. When enabled the system can reschedule unreachable calls.","type":"boolean"},"retry_config":{"properties":{"auto_retry":{"default":false,"type":"boolean"},"retry_on":{"description":"Which call outcomes auto retry calls again.","items":{"enum":["no-answer","busy","failed","cancelled","voicemail_detected"],"type":"string"},"type":"array"},"auto_retry_schedule":{"description":"Deprecated: send `retry_steps`. Still accepted: without\n`retry_steps`, `immediately` becomes a 0-minute step per\nretry, `next_day` a 1-day step per retry, and\n`scheduled_time` a step of `retry_schedule_days` and\n`retry_schedule_hours` per retry (at most 30 days).\n","enum":["immediately","next_day","scheduled_time"],"type":"string"},"retry_schedule_days":{"default":0,"description":"Deprecated: send `retry_steps`. Days in each step made from `scheduled_time`.","minimum":0,"type":"number"},"retry_schedule_hours":{"default":0,"description":"Deprecated: send `retry_steps`. Hours in each step made from `scheduled_time`.","minimum":0,"type":"number"},"retry_limit":{"default":1,"description":"Retry attempts, 1 to 10. With `retry_steps` it is\nignored: the number of steps is the number of retries.\nWith the deprecated schedule fields, it is how many\nsteps they become. To disable retries omit it and leave\n`auto_retry` false; never send `0`.\n","maximum":10,"minimum":1,"type":"number"},"retry_steps":{"description":"The retry schedule: one delay per retry, in order.\nRetry 1 waits for the first step, retry 2 for the\nsecond, and so on, and a contact gets one retry per\nstep. Each delay is at most 30 days. A retry that falls\noutside the campaign's daily calling hours waits until\nthey open again. It replaces `retry_limit` and the\ndeprecated `auto_retry_schedule`, `retry_schedule_days`\nand `retry_schedule_hours`.\n\nA `days` step can also name a time of day with `at`:\n`{\"delay\": 1, \"unit\": \"days\", \"at\": \"10:00\"}` is 10:00\nthe next day, and `{\"delay\": 0, \"unit\": \"days\", \"at\":\n\"16:00\"}` the same day at 16:00. The date and time are\nread in the calling window's timezone,\n`daily_stop_timezone`; a campaign without a window\n(`enable_daily_hard_stop` off) uses its `timezone`.\nEach retry counts from the try before it; a time that\nhas already passed moves to the next day.\n","items":{"properties":{"delay":{"description":"How long to wait, in `unit`. `0` retries right away.","minimum":0,"type":"number"},"unit":{"enum":["minutes","hours","days"],"type":"string"},"at":{"description":"Time of day, `HH:MM` (24-hour) in\n`daily_stop_timezone`, or in `timezone` when\n`enable_daily_hard_stop` is off. Only on a\n`days` step; `delay: 0` means the same day.\n","pattern":"^([01][0-9]|2[0-3]):[0-5][0-9]$","type":"string"}},"required":["delay","unit"],"type":"object"},"maxItems":10,"minItems":1,"type":"array"},"retry_unanswered":{"default":"off","description":"Also retry calls that connected but got no conversation.\n`no_reply`: the contact never spoke. `no_reply_or_short`:\nthe contact never spoke, or the call lasted at most\n`retry_unanswered_max_seconds`. `model`: the contact\nnever spoke, or post-call analysis read the transcript\nand found no real conversation. Retries follow the same\nretry steps as failed calls.\n","enum":["off","no_reply","no_reply_or_short","model"],"type":"string"},"retry_unanswered_max_seconds":{"default":10,"description":"Under `no_reply_or_short`, a call this long or shorter\n(in seconds) counts as unanswered.\n","maximum":120,"minimum":1,"type":"number"}},"type":"object","description":"Auto-retry configuration object containing retry settings."}},"required":["name","phone_number_id"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/calls/bulk_call/create",
    executionParameters: [{"name":"Idempotency-Key","in":"header"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["addBulkCallContact", {
    name: "addBulkCallContact",
    description: `Push one contact into a dynamic bulk-call campaign.

Dynamic campaigns are created from the dashboard (Bulk Call > Create New
Campaign > Dynamic Campaign) and wait for contacts. Use this webhook to feed
them from a CRM, form or automation platform. The contact is queued at once.
The campaign calls it as soon as it is within operating hours.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"campaign_id":{"type":"number","description":"ID of the dynamic campaign to add the contact to."},"requestBody":{"properties":{"to_number":{"description":"Contact phone number in international format (e.g., +15551234567).","type":"string"},"custom_variables":{"additionalProperties":true,"description":"Key-value pairs passed to the agent as context for this\ncall, so the agent can reference them during the\nconversation (e.g. the contact's name or reason for the\ncall). Match these keys to the variables used in your\nagent's welcome message or prompt.\n","type":"object"},"metadata":{"additionalProperties":true,"description":"Key-value pairs stored on the contact for your own\ntracking (e.g. CRM or lead IDs). Not shared with the\nagent.\n","type":"object"},"previous_from_number":{"description":"The number that called this person last. With\n`call_back_from_different_number` on, the call goes out\nfrom another number in the pool.\n","type":"string"}},"required":["to_number"],"type":"object","description":"The JSON request body."}},"required":["campaign_id","requestBody"]},
    method: "post",
    pathTemplate: "/calls/bulk_call/{campaign_id}/add_contact",
    executionParameters: [{"name":"campaign_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["getBulkCall", {
    name: "getBulkCall",
    description: `Get detailed information about a bulk-call campaign.
(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"include_history":{"default":false,"type":"boolean","description":"`true` adds the 50 latest activity entries as `details.history`."}},"required":["bulk_call_id"]},
    method: "get",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}",
    executionParameters: [{"name":"bulk_call_id","in":"path"},{"name":"include_history","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["bulkCallActions", {
    name: "bulkCallActions",
    description: `Pause, resume, or reschedule a running campaign.
(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{"action":{"description":"What to do with the campaign.","enum":["pause","resume","reschedule"],"type":"string"},"new_scheduled_datetime":{"description":"New start time for `reschedule`. Format `YYYY-MM-DD HH:MM:SS`.","type":"string"},"new_timezone":{"description":"IANA timezone for `reschedule`.","type":"string"}},"required":["action"],"type":"object","description":"The JSON request body."}},"required":["bulk_call_id","requestBody"]},
    method: "put",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["cancelBulkCall", {
    name: "cancelBulkCall",
    description: `Cancel a scheduled bulk-call campaign. A campaign that is already running, or is still a draft, is refused.
(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."}},"required":["bulk_call_id"]},
    method: "delete",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["listBulkCallLines", {
    name: "listBulkCallLines",
    description: `List per-contact results for a campaign.

Each row has what happened on the call, the variables you sent, and
\`call.recording_id\`.

## Paging

Call with no \`cursor\`. Then pass back the \`next_cursor\` you were given until
it is \`null\`. Rows come oldest first. \`pagesize\` defaults to 30 and goes up
to 150. Cursors are opaque, so never build one. No contact is skipped or
returned twice, even while the campaign dials.

\`\`\`
cursor = None
while True:
    page = GET /lines?pagesize=150&cursor={cursor}
    handle(page["records"])
    cursor = page["next_cursor"]
    if not cursor: break
\`\`\`

## Transcripts are not in the row

Transcripts reach 212 KB, so rows carry only \`call.recording_id\`. Fetch the
transcript from \`GET /calls/logs/{recording_id}\`.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"cursor":{"type":"string","description":"The `next_cursor` from your previous response. Omit it on the first\nrequest. Opaque: pass it back unchanged.\n"},"pagesize":{"type":"integer","minimum":1,"default":30,"maximum":150,"description":"Rows per page. Above 150 the request is refused."},"call_status":{"enum":["Pending","In Progress","completed","voicemail_detected","no-answer","busy","Failed","Skipped","retry_scheduled","cancelled"],"type":"string","description":"Return only contacts in this state."},"interaction_status":{"type":"string","description":"Return only contacts with this interaction outcome."},"search":{"type":"string","description":"An exact phone number, matched against the contact's number and the\nnumber that called it. Not a substring search.\n"},"include_total":{"default":false,"type":"boolean","description":"Add `total_records` to the response. It costs a count over the whole\nfiltered campaign, so it is off unless you ask. Ask for it once to\nfill a header, not on every page of a walk.\n"}},"required":["bulk_call_id"]},
    method: "get",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/lines",
    executionParameters: [{"name":"bulk_call_id","in":"path"},{"name":"cursor","in":"query"},{"name":"pagesize","in":"query"},{"name":"call_status","in":"query"},{"name":"interaction_status","in":"query"},{"name":"search","in":"query"},{"name":"include_total","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["listBulkCallNumbers", {
    name: "listBulkCallNumbers",
    description: `The campaign's number pool, and which number is dialing right now.

\`calls_this_cycle\` is what \`fixed_count\` rotation compares against, so
it is the field to watch for the next rotation. \`calls_dispatched\` is
the number's lifetime total across every cycle.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."}},"required":["bulk_call_id"]},
    method: "get",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/numbers",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["addBulkCallNumber", {
    name: "addBulkCallNumber",
    description: `Add one of your numbers to the campaign's rotation pool.

It works while the campaign runs, so use it to bring in a fresh number when
healthy ones run low.

The number must be yours and not already in the pool. It may have any agent
of its own: the campaign's agent makes the calls, and the number's agent
still answers people who call it back. A number with no agent at all gets
this campaign's agent attached as its inbound agent.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{"phone_number_id":{"description":"One of your numbers, from List phone numbers.","type":"number"}},"required":["phone_number_id"],"type":"object","description":"The JSON request body."}},"required":["bulk_call_id","requestBody"]},
    method: "post",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/numbers",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["setBulkCallNumberActive", {
    name: "setBulkCallNumberActive",
    description: `Stop or resume dialing from one number in the pool.

Pause a number that goes bad mid-campaign. Dialing moves to the next number,
and the paused number keeps its history and counters. You cannot pause the
last active number of a running campaign.

Send the state you want, not a toggle, so a retry is harmless.

\`assignment_id\` is the number's id **within this campaign's pool**, from List rotation pool. It is not the \`phone_number_id\`.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"assignment_id":{"type":"number","description":"The `assignment_id` from List rotation pool."},"requestBody":{"properties":{"is_active":{"description":"`false` pauses the number, `true` resumes it.","type":"boolean"}},"required":["is_active"],"type":"object","description":"The JSON request body."}},"required":["bulk_call_id","assignment_id","requestBody"]},
    method: "put",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/numbers/{assignment_id}",
    executionParameters: [{"name":"bulk_call_id","in":"path"},{"name":"assignment_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["addBulkCallContacts", {
    name: "addBulkCallContacts",
    description: `Add up to 1000 contacts to a campaign in one request.

This is the batch form of Add contact to dynamic campaign. Prefer it
whenever you have more than a handful of contacts.

Repeated numbers are kept, not merged. The same number with different
variables is called twice.

Rows that fail validation are reported in \`rejected\`, and the rest are still
added. A row missing a column that the campaign's \`call_conditions\` need is
also rejected. The condition values are not evaluated on this route.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"campaign_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{"contacts":{"description":"Each row needs `to_number`. Note this differs from the\n`contact_list` on Create bulk call, which uses\n`phone_number` and takes loose keys: here the variables go\nin an explicit `custom_variables` object.\n","items":{"properties":{"to_number":{"description":"Number to call, in international format.","type":"string"},"custom_variables":{"additionalProperties":true,"description":"Passed to the agent as context for this call, so it\ncan use them in the conversation.\n","type":"object"},"metadata":{"additionalProperties":true,"description":"Stored with the contact and returned on its row in\nBulk call results. Not shown to the agent.\n","type":"object"},"previous_from_number":{"description":"The number that called this person last. With\n`call_back_from_different_number` on, the call goes\nout from another number in the pool.\n","type":"string"}},"required":["to_number"],"type":"object"},"maxItems":1000,"type":"array"}},"required":["contacts"],"type":"object","description":"The JSON request body."}},"required":["campaign_id","requestBody"]},
    method: "post",
    pathTemplate: "/calls/bulk_call/{campaign_id}/add_contacts",
    executionParameters: [{"name":"campaign_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["startBulkCall", {
    name: "startBulkCall",
    description: `Start a campaign that was created with \`save_as_draft: true\`.

Drafts let you build a campaign over several requests: create it, add
contacts in batches, set the number pool, set concurrency, then start
when everything is in place. A campaign that is already running,
scheduled, or finished cannot be started.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{},"type":"object","description":"The JSON request body."}},"required":["bulk_call_id"]},
    method: "post",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/start",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["setBulkCallConcurrency", {
    name: "setBulkCallConcurrency",
    description: `Change how many calls the campaign places at once, even while it runs.

Raise it to finish sooner. Lower it if your team cannot keep up with
transfers or fewer calls are answered. The ceiling is your account's
concurrency limit.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{"concurrent_call_limit":{"description":"Calls to place at once.","minimum":1,"type":"number"}},"required":["concurrent_call_limit"],"type":"object","description":"The JSON request body."}},"required":["bulk_call_id","requestBody"]},
    method: "put",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/concurrency",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["setBulkCallRotation", {
    name: "setBulkCallRotation",
    description: `Change how a campaign uses its number pool.

Send only the fields you want to change. At least one field is required.

It works while the status is \`draft\`, \`scheduled\`, \`in_progress\`, \`waiting\`,
\`paused\`, \`auto_paused\` or \`retry_scheduled\`. Any other status is refused
with \`Cannot edit rotation for status: <status>\`. To change which numbers
are in the pool, use the numbers endpoints.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{"strategy":{"description":"When to move to the next number: every `calls_per_number`\ncalls, on low health score, both, or never.\n","enum":["fixed_count","cpr_threshold","both","none"],"type":"string"},"calls_per_number":{"description":"Calls before moving on. Used by `fixed_count` and `both`.","type":"number"},"health_threshold":{"description":"Health score below which a number is rotated away from.\nUsed by `cpr_threshold` and `both`.\n","type":"number"},"fallback":{"description":"When every number is unhealthy: `pause` the campaign, or\n`continue_best` with the healthiest one.\n","enum":["pause","continue_best"],"type":"string"},"call_back_from_different_number":{"description":"When on, a repeat call to the same person goes out from a\ndifferent number than the one that called them last. Needs\ntwo or more numbers in the pool. Must be `true` or `false`.\n","type":"boolean"},"skip_known_invalid_numbers":{"description":"When on, a contact is not dialed if the carrier said its\nnumber does not exist, in any campaign of your organization\nin the last 14 days. Must be `true` or `false`.\n","type":"boolean"}},"type":"object","description":"The JSON request body."}},"required":["bulk_call_id","requestBody"]},
    method: "put",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/rotation",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["cancelBulkCallRetries", {
    name: "cancelBulkCallRetries",
    description: `Cancel every retry waiting for its scheduled time. Due, queued retries still dial.
(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{},"type":"object","description":"The JSON request body."}},"required":["bulk_call_id"]},
    method: "post",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/cancel_retries",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["updateBulkCallAutoRetry", {
    name: "updateBulkCallAutoRetry",
    description: `Change auto retry after the campaign was created, with the same rules as
\`createBulkCall\`'s \`retry_config\`. Send \`retry_steps\`. The deprecated
\`auto_retry_schedule\`, \`retry_schedule_days\` and \`retry_schedule_hours\`,
with \`retry_limit\`, are still accepted without it. The change is logged
in the campaign's history.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{"auto_retry":{"description":"Turn auto retry on or off.","type":"boolean"},"retry_limit":{"description":"How many times to retry a contact. Needed without `retry_steps`.","maximum":10,"minimum":0,"type":"number"},"auto_retry_schedule":{"description":"Deprecated: send `retry_steps`. When a retry dials. Needed without `retry_steps`.","enum":["immediately","next_day","scheduled_time"],"type":"string"},"retry_schedule_days":{"description":"Deprecated: send `retry_steps`. With `scheduled_time`, days to wait. Needed without `retry_steps`.","minimum":0,"type":"number"},"retry_schedule_hours":{"description":"Deprecated: send `retry_steps`. With `scheduled_time`, hours to wait. Needed without `retry_steps`.","minimum":0,"type":"number"},"retry_steps":{"description":"One entry per retry, each with its own wait. Replaces `retry_limit` and the schedule.","items":{"properties":{"delay":{"type":"number"},"unit":{"enum":["minutes","hours","days"],"type":"string"},"at":{"description":"Time of day, `HH:MM` (24-hour), on a `days` step only,\nread in `daily_stop_timezone` (the campaign's `timezone`\nwhen `enable_daily_hard_stop` is off). A time that has\nalready passed moves to the next day.\n","pattern":"^([01][0-9]|2[0-3]):[0-5][0-9]$","type":"string"}},"type":"object"},"type":"array"},"retry_on":{"description":"Which call outcomes auto retry calls again.","items":{"enum":["no-answer","busy","failed","cancelled","voicemail_detected"],"type":"string"},"type":"array"},"retry_unanswered":{"description":"Which connected calls with no conversation are also retried. `off` retries none.","enum":["off","no_reply","no_reply_or_short","model"],"type":"string"},"retry_unanswered_max_seconds":{"description":"Under `no_reply_or_short`, a call this long or shorter (in seconds) counts as unanswered.","type":"number"}},"required":["auto_retry"],"type":"object","description":"The JSON request body."}},"required":["bulk_call_id","requestBody"]},
    method: "put",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/auto_retry",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["updateBulkCallReportVariables", {
    name: "updateBulkCallReportVariables",
    description: `Choose which extracted variables the campaign report counts, as free text
or as a fixed set of values. Replaces the whole list; send \`[]\` to clear it.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{"variable_config":{"items":{"properties":{"variable_name":{"description":"The extracted variable's name, as set on the agent.","type":"string"},"variable_type":{"default":"text","enum":["text","enum"],"type":"string"},"enum_values":{"description":"With `enum`, the values to count.","items":{"type":"string"},"type":"array"}},"required":["variable_name"],"type":"object"},"type":"array"}},"required":["variable_config"],"type":"object","description":"The JSON request body."}},"required":["bulk_call_id","requestBody"]},
    method: "put",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/report_variables",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["retryBulkCall", {
    name: "retryBulkCall",
    description: `Re-queue contacts that did not connect, without a new campaign.

Use it after a campaign finishes with more no-answers than expected, or when
the cause was on your side. Retried contacts keep their original variables.

The retry is refused in these cases:

- The status is not \`completed\`. The error is \`Cannot retry calls. Current status: <status>\`.
- Auto retry is on and some contacts are still \`Pending\` or \`In Progress\`. The error is \`Cannot retry while calls are still in progress and auto retry is enabled\`.
- A value in \`failure_reasons\` is not an allowed status. The error is \`Invalid failure reason(s)\` and lists the allowed values.
- No contact matches. The error is \`No failed calls found to retry matching criteria\`.

Each contact is retried from its latest call only. With
\`skip_known_invalid_numbers\` on, contacts whose last call ended with the
carrier saying the number does not exist are skipped. Connected calls with
no conversation are not retried.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{"dry_run":{"default":false,"description":"`true` dials nothing and returns the counts (`total`, `failed`, `no_conversation`, `by_status`).","type":"boolean"},"retry_strategy":{"default":"all","description":"Which contacts to re-queue. `all` takes everything that did\nnot connect. `specific` re-queues only the statuses listed\nin `failure_reasons`.\n","type":"string"},"failure_reasons":{"description":"Statuses to re-queue. Read only when `retry_strategy` is\n`specific`; for example `no-answer` and `busy`. Ignored when\n`retry_strategy` is `all`.\n","items":{"enum":["failed","Failed","no-answer","No Answer","busy","Busy","cancelled","canceled","voicemail_detected"],"type":"string"},"type":"array"}},"type":"object","description":"The JSON request body."}},"required":["bulk_call_id"]},
    method: "post",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/manual_retry",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["setBulkCallDailyTimeControl", {
    name: "setBulkCallDailyTimeControl",
    description: `Limit a campaign to a daily calling window in its timezone.

Outside the window the campaign holds, then resumes the next day.

(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."},"requestBody":{"properties":{"enable_daily_hard_stop":{"description":"Stop dialing at `daily_stop_time` each day.","type":"boolean"},"daily_stop_time":{"description":"Hour of day to stop, 0 to 23. Fractions are allowed, so\n`17.5` is 17:30. Required when the hard stop is on.\n","type":"number"},"daily_stop_timezone":{"description":"Timezone for the stop time.","type":"string"},"enable_daily_auto_start":{"description":"Resume dialing at `daily_start_time` each day.","type":"boolean"},"daily_start_time":{"description":"Hour of day to resume, 0 to 23. Required when auto start\nis on.\n","type":"number"},"daily_start_timezone":{"description":"Timezone for the start time.","type":"string"},"working_days":{"description":"Weekdays the campaign may call on, in the calling window's\ntimezone. On other days it pauses, then resumes by itself on\nthe next working day. Leaving a day out needs both\n`enable_daily_hard_stop` and `enable_daily_auto_start` on.\nHours that run past midnight belong to the day they began.\nOmit to keep the saved days. Turning either switch off\nsets every day again.\n","items":{"enum":["monday","tuesday","wednesday","thursday","friday","saturday","sunday"],"type":"string"},"minItems":1,"type":"array"}},"required":["enable_daily_hard_stop","enable_daily_auto_start"],"type":"object","description":"The JSON request body."}},"required":["bulk_call_id","requestBody"]},
    method: "put",
    pathTemplate: "/calls/bulk_call/{bulk_call_id}/daily-time-control",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["getBulkCallLiveStatus", {
    name: "getBulkCallLiveStatus",
    description: `Real-time status of a running bulk-call campaign.
(Tags: Bulk calls)`,
    inputSchema: {"type":"object","properties":{"bulk_call_id":{"type":"number","description":"Id of the bulk call campaign."}},"required":["bulk_call_id"]},
    method: "get",
    pathTemplate: "/bulk-call/{bulk_call_id}/live-status",
    executionParameters: [{"name":"bulk_call_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Bulk calls"],
    deprecated: false
  }],
  ["listKnowledgeBaseFiles", {
    name: "listKnowledgeBaseFiles",
    description: `List all knowledge-base files for the authenticated user.
(Tags: Knowledge base)`,
    inputSchema: {"type":"object","properties":{}},
    method: "get",
    pathTemplate: "/knowledge_base/list",
    executionParameters: [],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Knowledge base"],
    deprecated: false
  }],
  ["uploadKnowledgeBaseFile", {
    name: "uploadKnowledgeBaseFile",
    description: `Upload a PDF file. The file content must be Base64 encoded.
(Tags: Knowledge base)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"file":{"description":"Base64-encoded file content.","type":"string"},"filename":{"description":"Filename including the `.pdf` extension.","type":"string"}},"required":["file","filename"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/knowledge_base/create",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Knowledge base"],
    deprecated: false
  }],
  ["attachKnowledgeBaseFiles", {
    name: "attachKnowledgeBaseFiles",
    description: `Attach multiple knowledge-base files to an agent.
(Tags: Knowledge base)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"file_ids":{"description":"List of knowledge-base file IDs to attach.","items":{"type":"number"},"minItems":1,"type":"array"},"agent_id":{"description":"ID of the agent to attach files to.","type":"number"},"when_to_use":{"description":"Instruction to the agent on when to consult these files.","type":"string"}},"required":["file_ids","agent_id"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/knowledge_base/attach",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Knowledge base"],
    deprecated: false
  }],
  ["detachKnowledgeBaseFiles", {
    name: "detachKnowledgeBaseFiles",
    description: `Detach multiple knowledge-base files from an agent.
(Tags: Knowledge base)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"file_ids":{"description":"List of knowledge-base file IDs to detach.","items":{"type":"number"},"minItems":1,"type":"array"},"agent_id":{"description":"ID of the agent to detach files from.","type":"number"}},"required":["file_ids","agent_id"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/knowledge_base/detach",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Knowledge base"],
    deprecated: false
  }],
  ["deleteKnowledgeBaseFile", {
    name: "deleteKnowledgeBaseFile",
    description: `Permanently delete a file. Removes it from any attached agents. Cannot be undone.
(Tags: Knowledge base)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"file_id":{"description":"ID of the file to delete.","type":"number"}},"required":["file_id"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/knowledge_base/delete",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Knowledge base"],
    deprecated: false
  }],
  ["listPhoneNumbers", {
    name: "listPhoneNumbers",
    description: `Retrieve the phone numbers on your account, whether you bought them
from the OmniDimension number shop or imported your own.

Each number has \`channels\`: \`voice\`, \`whatsapp\` or both. Numbers
connected only for WhatsApp are left out unless you pass
\`include_whatsapp_only=true\`. Ids are shared with List WhatsApp
numbers: the same number has the same id in both lists.

(Tags: Phone numbers)`,
    inputSchema: {"type":"object","properties":{"pageno":{"type":"integer","minimum":1,"default":1,"description":"Page number for pagination."},"pagesize":{"type":"integer","minimum":1,"default":30,"maximum":150,"description":"Items per page (max 150)."},"include_whatsapp_only":{"default":false,"type":"boolean","description":"`true` also lists numbers connected only for WhatsApp. Default `false`."}}},
    method: "get",
    pathTemplate: "/phone_number/list",
    executionParameters: [{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"},{"name":"include_whatsapp_only","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Phone numbers"],
    deprecated: false
  }],
  ["listReleasedPhoneNumbers", {
    name: "listReleasedPhoneNumbers",
    description: `Phone numbers your organization lost in the last days, newest first,
and why: the renewal failed because your balance did not cover it,
auto renew was off when the paid period ended, or it was released on
request. Use it when a number is missing from List phone numbers.

(Tags: Phone numbers)`,
    inputSchema: {"type":"object","properties":{"days":{"default":90,"maximum":90,"minimum":1,"type":"number","description":"How many days back to look."},"pageno":{"type":"integer","default":1,"maximum":10000,"minimum":1,"description":"Page number."},"pagesize":{"type":"integer","default":50,"maximum":150,"minimum":1,"description":"Numbers per page."}}},
    method: "get",
    pathTemplate: "/phone_number/released",
    executionParameters: [{"name":"days","in":"query"},{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Phone numbers"],
    deprecated: false
  }],
  ["searchPhoneNumbers", {
    name: "searchPhoneNumbers",
    description: `Search the OmniDimension number shop for numbers you can buy in a region.

Price and validity are flat per region. Every result shows the same
\`monthly_rental_usd\` and \`validity_days\`, and a purchase charges exactly
that.

A region can have several carriers, each with different number series. Pass
the \`carrier\` you want. The response names the carrier its results came
from, and a purchase must pass that carrier.

(Tags: Phone numbers)`,
    inputSchema: {"type":"object","properties":{"region":{"enum":["IN","US"],"type":"string","description":"Region to search in. `IN` and `US` both serve numbers. Which\nregions answer is configuration, so a region with no carrier\nenabled returns `404 not_available` rather than an empty list.\n"},"carrier":{"type":"string","description":"Which carrier's stock to search: carriers in a region do not sell\nthe same numbers. Required where a region has more than one\ncarrier; omitting it there returns `409 carrier_required` naming\nthe region's carriers and what each one stocks.\n"},"pattern":{"type":"string","description":"Digits or prefix to match within the number."},"page":{"type":"integer","default":1,"minimum":1,"description":"Page of results to return."},"limit":{"default":20,"maximum":150,"minimum":1,"type":"number","description":"Results per page."}},"required":["region"]},
    method: "get",
    pathTemplate: "/phone_number/search",
    executionParameters: [{"name":"region","in":"query"},{"name":"carrier","in":"query"},{"name":"pattern","in":"query"},{"name":"page","in":"query"},{"name":"limit","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Phone numbers"],
    deprecated: false
  }],
  ["purchasePhoneNumber", {
    name: "purchasePhoneNumber",
    description: `Buy a phone number from the OmniDimension number shop.

The monthly rental comes out of your wallet. The number is added to your
account, ready to attach to an agent.

(Tags: Phone numbers)`,
    inputSchema: {"type":"object","properties":{"Idempotency-Key":{"type":"string","description":"Your own unique key for this purchase, for example a\nfresh UUID. Strongly recommended: it is what makes a\nretry safe.\n"},"requestBody":{"properties":{"region":{"description":"Region the number belongs to.","enum":["IN","US"],"type":"string"},"phone_number":{"description":"The number to buy, as returned by the search operation.","type":"string"},"carrier":{"description":"The carrier to buy from: pass the `carrier` the search\nresponse named, so you buy from the inventory you searched.\nRequired where the region has more than one carrier;\nomitting it there returns `409 carrier_required`.\n","type":"string"}},"required":["region","phone_number","carrier"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/phone_number/purchase",
    executionParameters: [{"name":"Idempotency-Key","in":"header"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Phone numbers"],
    deprecated: false
  }],
  ["releasePhoneNumber", {
    name: "releasePhoneNumber",
    description: `Release a phone number and stop its rental.

It is not charged at the next renewal. Only a number currently allocated to
the account can be released.

(Tags: Phone numbers)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"phone_number":{"description":"The number to release.","type":"string"}},"required":["phone_number"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/phone_number/release",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Phone numbers"],
    deprecated: false
  }],
  ["setPhoneNumberAutoRenew", {
    name: "setPhoneNumberAutoRenew",
    description: `Turn auto-renew on or off for a number bought from the number shop.

With auto-renew off, the number is not charged again. It works until the end
of the period already paid for, then it is released. Turn auto-renew on
before that date and the number renews as normal. Sending the value the
number already has changes nothing and still succeeds.

(Tags: Phone numbers)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"phone_number":{"description":"The number to switch.","type":"string"},"auto_renew":{"description":"`false` stops renewal, `true` turns it back on. Must be a JSON boolean: a string such as `\"false\"`, a number, or a missing value is refused.","type":"boolean"}},"required":["phone_number","auto_renew"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/phone_number/auto_renew",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Phone numbers"],
    deprecated: false
  }],
  ["attachPhoneNumber", {
    name: "attachPhoneNumber",
    description: `Attach a phone number to an existing agent.

A number can have two agents. The inbound agent answers calls to the
number, and SMS and WhatsApp replies use it too. The outbound agent runs
a bulk call from the number that names no \`bot_id\`; leave it unset and such
a bulk call uses the inbound agent. A bulk call that names its agent can use
any of your numbers. The outbound agent's API calls that name no
\`from_number_id\` also go out from this number, to numbers with its country code.
Pick which one to set with \`direction\`; without it, the call sets the
inbound agent.
(Tags: Phone numbers)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"phone_number_id":{"description":"ID of the phone number to attach.","type":"number"},"agent_id":{"description":"ID of the agent to attach the phone number to.","type":"number"},"direction":{"default":"inbound","description":"Which agent to set. `inbound` answers calls to the number.\n`outbound` is the agent a bulk call created on this number\nwithout a `bot_id` uses.\n","enum":["inbound","outbound"],"type":"string"}},"required":["phone_number_id","agent_id"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/phone_number/attach",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Phone numbers"],
    deprecated: false
  }],
  ["detachPhoneNumber", {
    name: "detachPhoneNumber",
    description: `Detach a phone number from its agents: both the inbound and the outbound
agent are removed.
(Tags: Phone numbers)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"phone_number_id":{"description":"ID of the phone number to detach.","type":"number"}},"required":["phone_number_id"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/phone_number/detach",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Phone numbers"],
    deprecated: false
  }],
  ["listLLMProviders", {
    name: "listLLMProviders",
    description: `Retrieve all available Large Language Model providers.
(Tags: Providers)`,
    inputSchema: {"type":"object","properties":{}},
    method: "get",
    pathTemplate: "/providers/llms",
    executionParameters: [],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Providers"],
    deprecated: false
  }],
  ["listVoices", {
    name: "listVoices",
    description: `List the voices your organization can use, with filters and pagination.

Use \`provider=featured\` for OmniDimension voices in the order the dashboard
shows them.

Omit \`provider\` to search every voice your organization can use. To see
which providers your organization has enabled, call \`listTTSProviders\`.

Each voice keeps its own \`service\`: save it as the agent's voice provider. An
unknown provider, or one your organization cannot use, returns a 400 whose
message lists the providers you can use. Cartesia supports filtering by name,
language, accent and gender. Other providers support pagination only.

(Tags: Providers)`,
    inputSchema: {"type":"object","properties":{"provider":{"enum":["featured","cartesia","deepgram","google","rime","playht","hume","inworld","sarvam","smallest"],"type":"string","description":"Provider to list voices from. Omit to list every voice your organization can use.\n`featured` lists OmniDimension voices. A provider your organization cannot use\nreturns a 400; `listTTSProviders` shows the enabled ones.\n"},"search":{"type":"string","description":"Substring match against voice name or description. Cartesia only."},"language":{"type":"string","description":"ISO language code (e.g. `en`, `hi`, `es`). Cartesia only."},"accent":{"type":"string","description":"Accent label (e.g. `american`, `british`). Cartesia only."},"gender":{"enum":["male","female"],"type":"string","description":"Filter voices by gender. Cartesia only."},"page":{"type":"integer","minimum":1,"default":1,"description":"1-indexed page number."},"page_size":{"type":"integer","minimum":1,"default":30,"maximum":100,"description":"Voices per page. Capped at 100."}}},
    method: "get",
    pathTemplate: "/providers/voices",
    executionParameters: [{"name":"provider","in":"query"},{"name":"search","in":"query"},{"name":"language","in":"query"},{"name":"accent","in":"query"},{"name":"gender","in":"query"},{"name":"page","in":"query"},{"name":"page_size","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Providers"],
    deprecated: false
  }],
  ["listSTTProviders", {
    name: "listSTTProviders",
    description: `Retrieve all Speech-to-Text providers.
(Tags: Providers)`,
    inputSchema: {"type":"object","properties":{}},
    method: "get",
    pathTemplate: "/providers/stt",
    executionParameters: [],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Providers"],
    deprecated: false
  }],
  ["listTTSProviders", {
    name: "listTTSProviders",
    description: `Retrieve all Text-to-Speech providers.
(Tags: Providers)`,
    inputSchema: {"type":"object","properties":{}},
    method: "get",
    pathTemplate: "/providers/tts",
    executionParameters: [],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Providers"],
    deprecated: false
  }],
  ["listPhoneNumberProviders", {
    name: "listPhoneNumberProviders",
    description: `Every provider you can import a number from, with the fields each one
needs, where to find them, and the setup to do first. Send those fields
to \`POST /phone_number/import\` in an object with the provider's name.

(Tags: Providers)`,
    inputSchema: {"type":"object","properties":{}},
    method: "get",
    pathTemplate: "/providers/phone_numbers",
    executionParameters: [],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Providers"],
    deprecated: false
  }],
  ["listAllProviders", {
    name: "listAllProviders",
    description: `Comprehensive response with services and voices in one payload.
(Tags: Providers)`,
    inputSchema: {"type":"object","properties":{}},
    method: "get",
    pathTemplate: "/providers/all",
    executionParameters: [],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Providers"],
    deprecated: false
  }],
  ["getVoice", {
    name: "getVoice",
    description: `Detailed metadata for a specific voice.
(Tags: Providers)`,
    inputSchema: {"type":"object","properties":{"voice_id":{"type":"number","description":"Numeric id of the voice, as returned in the `id` field of the voices list."}},"required":["voice_id"]},
    method: "get",
    pathTemplate: "/providers/voice/{voice_id}",
    executionParameters: [{"name":"voice_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Providers"],
    deprecated: false
  }],
  ["getPlanAndAddons", {
    name: "getPlanAndAddons",
    description: `Read your organization's plan: its status and renewal or expiry date,
your concurrency add-ons, your concurrency limit, which plan features
you have, and the phone numbers that renew in the next 14 days with
whether your balance covers each renewal. It also says when your
organization was created, whether it is paid, and how many calls it
made in the last 7 and 30 days.

Your balance and rates are on Get account balance.

The API key's user needs Billing access in your organization. If
you get a \`403\`, an administrator can grant it when Billing is
enabled for your organization. When it is not, contact support.

(Tags: Account)`,
    inputSchema: {"type":"object","properties":{}},
    method: "get",
    pathTemplate: "/account/plan",
    executionParameters: [],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Account"],
    deprecated: false
  }],
  ["getReferrals", {
    name: "getReferrals",
    description: `Your referral link, how many people joined through it, how many
rewards you earned, and your most recent referrals with the status of
each reward. A reward on hold says so in \`status_text\`.

\`program_available\` is \`false\` when referral rewards are not offered
to your account.

(Tags: Account)`,
    inputSchema: {"type":"object","properties":{}},
    method: "get",
    pathTemplate: "/referrals",
    executionParameters: [],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Account"],
    deprecated: false
  }],
  ["listSupportCases", {
    name: "listSupportCases",
    description: `The support cases you filed, newest first, as your ticket page lists
them: case number, title, type, status, when it was created and
resolved, and when the last public message was posted. Read one
case's messages with Get support case.

Cases belong to the person who filed them, so you see your own cases,
not your colleagues'.A white-label account gets an empty list.
(Tags: Account)`,
    inputSchema: {"type":"object","properties":{"pageno":{"type":"integer","default":1,"maximum":10000,"minimum":1,"description":"Page number."},"pagesize":{"type":"integer","default":30,"maximum":150,"minimum":1,"description":"Cases per page."}}},
    method: "get",
    pathTemplate: "/support/cases",
    executionParameters: [{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Account"],
    deprecated: false
  }],
  ["getSupportCase", {
    name: "getSupportCase",
    description: `One support case you filed, with its public thread: the messages you
and support exchanged, as your ticket page shows them. Internal notes
are never included. A case you didn't file returns \`404\`, and so does
any case for a white-label account.
(Tags: Account)`,
    inputSchema: {"type":"object","properties":{"case_number":{"type":"string","description":"The case number, as List support cases returns it."}},"required":["case_number"]},
    method: "get",
    pathTemplate: "/support/cases/{case_number}",
    executionParameters: [{"name":"case_number","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Account"],
    deprecated: false
  }],
  ["getAccountBalance", {
    name: "getAccountBalance",
    description: `Read your organization's wallet balance, plan and auto-recharge state.

The response also has the minutes the balance buys at your rates and your
concurrency headroom.

Call it before a campaign, or on a schedule, so you learn about low credit
here and not from a call failing with \`402 payment_required\`.

The response always describes the organization the API key belongs to. There
is no parameter for another account. Resellers read a client's figures
through the Reseller endpoints.

Calls stop when the balance reaches zero. Turn on auto-recharge in the
dashboard to top up before that happens.

The API key's user needs Billing access in your organization. If you get a
\`403\`, an administrator can grant it when Billing is enabled for your
organization. When it is not, contact support.

(Tags: Account)`,
    inputSchema: {"type":"object","properties":{}},
    method: "get",
    pathTemplate: "/account/balance",
    executionParameters: [],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Account"],
    deprecated: false
  }],
  ["listPayments", {
    name: "listPayments",
    description: `The payments you made, newest first: balance top-ups and subscription
payments, what each was for, the amount and currency, its status, the
subscription period, and why a failed one was refused.

Use it to answer "did my payment go through?" or "why was my card
declined?". It lists the payments the API key's user made, as the
billing page shows them. Card details are never included.

The API key's user needs Billing access in your organization.

(Tags: Account)`,
    inputSchema: {"type":"object","properties":{"pageno":{"type":"integer","default":1,"maximum":10000,"minimum":1,"description":"Page number."},"pagesize":{"type":"integer","default":50,"maximum":150,"minimum":1,"description":"Payments per page."}}},
    method: "get",
    pathTemplate: "/account/payments",
    executionParameters: [{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Account"],
    deprecated: false
  }],
  ["getBalanceHistory", {
    name: "getBalanceHistory",
    description: `Every change to your organization's balance, newest first: each call
charge, recharge, phone number purchase or renewal, subscription
credit, reward and adjustment, with the signed amount and the balance
right after it.

Use it to find out where credit went, or when a top-up landed. The
dashboard's usage statement shows the same entries as totals per day
and per kind.

Days are in your account's time zone. Without dates you get the last 31
days; a range covers at most 31 days. The API key's user needs Billing
access in your organization.

(Tags: Account)`,
    inputSchema: {"type":"object","properties":{"date_from":{"format":"date","type":"string","description":"First day (`YYYY-MM-DD`). Defaults to 30 days before `date_to`."},"date_to":{"format":"date","type":"string","description":"Last day (`YYYY-MM-DD`), included. Defaults to today."},"pageno":{"type":"integer","default":1,"maximum":10000,"minimum":1,"description":"Page number."},"pagesize":{"type":"integer","default":50,"maximum":150,"minimum":1,"description":"Entries per page."}}},
    method: "get",
    pathTemplate: "/account/balance/history",
    executionParameters: [{"name":"date_from","in":"query"},{"name":"date_to","in":"query"},{"name":"pageno","in":"query"},{"name":"pagesize","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Account"],
    deprecated: false
  }],
  ["listClonedVoices", {
    name: "listClonedVoices",
    description: `List your cloned voices, oldest first, one cursor page at a time.

Call it with no \`cursor\`. Then pass back each \`next_cursor\` until it is
\`null\`.

When a voice is \`ready\`, put its \`voice_id\` in an agent's \`voice.voice_id\`
with \`voice.provider: cartesia\`.

(Tags: Voice cloning)`,
    inputSchema: {"type":"object","properties":{"limit":{"default":20,"maximum":100,"type":"number","description":"Rows per page. Above 100 the request is refused."},"cursor":{"type":"string","description":"The `next_cursor` from your previous response. Omit it on the first\nrequest. Opaque: pass it back unchanged.\n"}}},
    method: "get",
    pathTemplate: "/voices",
    executionParameters: [{"name":"limit","in":"query"},{"name":"cursor","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Voice cloning"],
    deprecated: false
  }],
  ["getClonedVoice", {
    name: "getClonedVoice",
    description: `One cloned voice, including its creation \`status\`.
(Tags: Voice cloning)`,
    inputSchema: {"type":"object","properties":{"voice_id":{"type":"number","description":"Id of the cloned voice."}},"required":["voice_id"]},
    method: "get",
    pathTemplate: "/voices/{voice_id}",
    executionParameters: [{"name":"voice_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Voice cloning"],
    deprecated: false
  }],
  ["deleteClonedVoice", {
    name: "deleteClonedVoice",
    description: `Delete a cloned voice and remove it from the provider. A voice that is
still \`processing\` cannot be deleted.

(Tags: Voice cloning)`,
    inputSchema: {"type":"object","properties":{"voice_id":{"type":"number","description":"Id of the cloned voice."}},"required":["voice_id"]},
    method: "delete",
    pathTemplate: "/voices/{voice_id}",
    executionParameters: [{"name":"voice_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Voice cloning"],
    deprecated: false
  }],
  ["updateClonedVoice", {
    name: "updateClonedVoice",
    description: `Change the name, description or gender of a cloned voice.
(Tags: Voice cloning)`,
    inputSchema: {"type":"object","properties":{"voice_id":{"type":"number","description":"Id of the cloned voice."},"requestBody":{"properties":{"name":{"description":"1 to 100 characters.","type":"string"},"description":{"type":"string"},"gender":{"enum":["male","female"],"type":"string"}},"type":"object","description":"The JSON request body."}},"required":["voice_id","requestBody"]},
    method: "patch",
    pathTemplate: "/voices/{voice_id}",
    executionParameters: [{"name":"voice_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Voice cloning"],
    deprecated: false
  }],
  ["regenerateClonedVoiceSample", {
    name: "regenerateClonedVoiceSample",
    description: `Regenerate the sample audio for a \`ready\` voice.
(Tags: Voice cloning)`,
    inputSchema: {"type":"object","properties":{"voice_id":{"type":"number","description":"Id of the cloned voice."}},"required":["voice_id"]},
    method: "post",
    pathTemplate: "/voices/{voice_id}/sample",
    executionParameters: [{"name":"voice_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Voice cloning"],
    deprecated: false
  }],
  ["listWorkflowNodeTypes", {
    name: "listWorkflowNodeTypes",
    description: `Search the node types a workflow can use.

Examples are \`whatsapp\`, \`voice_ai\` and \`conditional\`. Call it first when
you do not know which node to add. Then call \`getWorkflowNodeType\` for one
type's settings.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"q":{"type":"string","description":"Words to match against the type, label and description, such as `whatsapp`."},"category":{"enum":["triggers","messaging","calls","flow","ai","crm","integrations"],"type":"string","description":"Only types in this category."}}},
    method: "get",
    pathTemplate: "/workflow-node-types",
    executionParameters: [{"name":"q","in":"query"},{"name":"category","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["getWorkflowNodeType", {
    name: "getWorkflowNodeType",
    description: `Get the settings one node type reads.

Call it before you add or edit a node. Its \`fields\` are the keys of the
node's \`config\`. Use \`detail=full\` only when you need help text and
examples.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"node_type":{"type":"string","description":"A node type from `listWorkflowNodeTypes`, such as `whatsapp`."},"detail":{"default":"minimal","enum":["minimal","full"],"type":"string","description":"`full` adds descriptions, examples and `output_example`."}},"required":["node_type"]},
    method: "get",
    pathTemplate: "/workflow-node-types/{node_type}",
    executionParameters: [{"name":"node_type","in":"path"},{"name":"detail","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["listWorkflowFieldOptions", {
    name: "listWorkflowFieldOptions",
    description: `List the choices for one \`ref\` field of a node type.

Examples are the phone numbers, agents or integrations in your account. Call
it for every \`ref\` field and never guess an id. If it returns \`400
no_options\`, the field is not a list choice, so ask the user for the value.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"node_type":{"type":"string","description":"A node type from `listWorkflowNodeTypes`, such as `whatsapp`."},"field":{"type":"string","description":"A field name from `getWorkflowNodeType`."},"depends":{"type":"number","description":"The value of the field this one depends on (`depends_on` in the node type), such as the chosen phone number id."}},"required":["node_type","field"]},
    method: "get",
    pathTemplate: "/workflow-node-types/{node_type}/options/{field}",
    executionParameters: [{"name":"node_type","in":"path"},{"name":"field","in":"path"},{"name":"depends","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["listWorkflows", {
    name: "listWorkflows",
    description: `List your workflows, oldest first, one cursor page at a time.

Use it to find a workflow id. Pass back \`next_cursor\` until it is \`null\`.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"limit":{"default":20,"maximum":100,"minimum":1,"type":"number","description":"Rows per page."},"cursor":{"type":"string","description":"The `next_cursor` from the previous page. Omit it on the first request. Pass it back unchanged."}}},
    method: "get",
    pathTemplate: "/workflows",
    executionParameters: [{"name":"limit","in":"query"},{"name":"cursor","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["createWorkflow", {
    name: "createWorkflow",
    description: `Create a workflow with a draft.

Without \`graph\`, the draft holds one \`trigger\` node, ready for
\`editWorkflow\` ops. Pass \`graph\` only to start from a complete graph. The
response carries the \`revision\` you need to edit.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"name":{"description":"A non-empty name.","type":"string"},"graph":{"description":"A complete graph to start a workflow from, in the same shape `getWorkflow`\nreturns under `draft`. A workflow you read can be sent back as a new one.\nIt is built with the same checks as `editWorkflow` ops. Most callers skip it\nand build with `editWorkflow` instead.\n","properties":{"nodes":{"items":{"properties":{"id":{"description":"Lowercase letters, digits and underscores, starting with a letter. Later nodes read this node's output as `{{ context.<id>.<field> }}`.","type":"string"},"type":{"description":"A node type from `listWorkflowNodeTypes`.","type":"string"},"label":{"type":"string"},"position":{"properties":{"x":{"type":"number"},"y":{"type":"number"}},"type":"object"},"config":{"additionalProperties":true,"description":"The node's settings. The fields come from `getWorkflowNodeType`.","type":"object"}},"required":["id","type"],"type":"object"},"type":"array"},"edges":{"items":{"properties":{"from":{"description":"Id of the node the edge starts at.","type":"string"},"to":{"description":"Id of the node the edge ends at.","type":"string"},"handle":{"description":"The output of the `from` node. Omit it, or send `default`, for a plain node's only output.","type":"string"}},"required":["from","to"],"type":"object"},"type":"array"}},"required":["nodes","edges"],"type":"object"}},"required":["name"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/workflows",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["listMemoryCallers", {
    name: "listMemoryCallers",
    description: `The people your agents remember, 50 at a time, with which memory pools
remember each one. Read one with \`getMemoryCaller\`. Needs caller memory on
your plan and the Caller memory role.

(Tags: Caller memory)`,
    inputSchema: {"type":"object","properties":{"q":{"type":"string","description":"Part of a phone number or email address."},"conflicts":{"enum":["true"],"type":"string","description":"`true` lists only callers whose number and email point at different people."},"offset":{"default":0,"maximum":10000,"minimum":0,"type":"number","description":"How many callers to skip."}}},
    method: "get",
    pathTemplate: "/caller_memory/callers",
    executionParameters: [{"name":"q","in":"query"},{"name":"conflicts","in":"query"},{"name":"offset","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Caller memory"],
    deprecated: false
  }],
  ["getMemoryCaller", {
    name: "getMemoryCaller",
    description: `One caller and what each memory pool knows about them: the profile, the
recent conversations, and \`block_preview\`, the exact text agents on that
pool are given when this person next calls.

(Tags: Caller memory)`,
    inputSchema: {"type":"object","properties":{"caller_id":{"type":"number","description":"The caller's `id` from `listMemoryCallers`."}},"required":["caller_id"]},
    method: "get",
    pathTemplate: "/caller_memory/callers/{caller_id}",
    executionParameters: [{"name":"caller_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Caller memory"],
    deprecated: false
  }],
  ["getWorkflow", {
    name: "getWorkflow",
    description: `Get one workflow with its draft, status and \`revision\`.

Call it before every edit to get the current \`revision\`. Use
\`view=structure\` to see nodes and edges without config on a large workflow.
Secrets read back as \`********\`.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."},"view":{"default":"full","enum":["structure","full"],"type":"string","description":"`structure` leaves node `config` out."}},"required":["workflow_id"]},
    method: "get",
    pathTemplate: "/workflows/{workflow_id}",
    executionParameters: [{"name":"workflow_id","in":"path"},{"name":"view","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["deleteWorkflow", {
    name: "deleteWorkflow",
    description: `Delete a workflow and stop its published version.

This cannot be undone, so confirm with the user first. To stop it without
deleting, use \`deactivateWorkflow\`.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."}},"required":["workflow_id"]},
    method: "delete",
    pathTemplate: "/workflows/{workflow_id}",
    executionParameters: [{"name":"workflow_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["editWorkflow", {
    name: "editWorkflow",
    description: `Change the draft with a list of \`ops\`.

Ops add, update, move or delete nodes, and connect or disconnect them. They
apply all together or not at all. Send the \`revision\` from your last read.
On \`409 revision_conflict\`, read the workflow again and retry.

Secrets read back as \`********\`. Send them back unchanged to keep the stored
value. This edits the draft only. Use \`publishWorkflow\` to make it live.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."},"requestBody":{"properties":{"revision":{"description":"The `draft.revision` from your last `getWorkflow` or edit.","type":"string"},"ops":{"items":{"description":"One edit to the draft. Set `op` and the fields that op uses.\n\n| `op` | Fields | Effect |\n|---|---|---|\n| `add_node` | `id`, `type`, `label?`, `config?`, `after?`, `handle?`, `position?` | Adds a node. With `after`, it also connects it to that node (on output `handle`). |\n| `update_node` | `id`, `config?`, `label?` | Merges `config` keys into the node. A `null` value removes a key. |\n| `move_node` | `id`, `position` | Moves a node on the canvas. |\n| `delete_node` | `id` | Deletes a node and its edges. |\n| `connect` | `from`, `to`, `handle?` | Adds an edge. |\n| `disconnect` | `from`, `to`, `handle?` | Removes an edge. |\n","properties":{"op":{"enum":["add_node","update_node","move_node","delete_node","connect","disconnect"],"type":"string"},"id":{"description":"Node id. For `add_node`, lowercase letters, digits and underscores, starting with a letter. It must be new.","type":"string"},"type":{"description":"`add_node`: a node type from `listWorkflowNodeTypes`.","type":"string"},"label":{"description":"`add_node`, `update_node`: the name shown on the canvas.","type":"string"},"config":{"additionalProperties":true,"description":"`add_node`, `update_node`: the node's settings. The fields come from\n`getWorkflowNodeType`. Send a secret back as `********` to keep the\nstored value.\n","type":"object"},"after":{"description":"`add_node`: id of the node to connect the new node to.","type":"string"},"handle":{"description":"`add_node`, `connect`, `disconnect`: the output of the source node. Omit for the default output.","type":"string"},"position":{"properties":{"x":{"type":"number"},"y":{"type":"number"}},"type":"object","description":"`add_node`, `move_node`: canvas position. `add_node` places the node for you if you omit it."},"from":{"description":"`connect`, `disconnect`: id of the node the edge starts at.","type":"string"},"to":{"description":"`connect`, `disconnect`: id of the node the edge ends at.","type":"string"}},"required":["op"],"type":"object"},"type":"array"},"name":{"description":"Rename the workflow.","type":"string"}},"required":["revision","ops"],"type":"object","description":"The JSON request body."}},"required":["workflow_id","requestBody"]},
    method: "patch",
    pathTemplate: "/workflows/{workflow_id}",
    executionParameters: [{"name":"workflow_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["validateWorkflow", {
    name: "validateWorkflow",
    description: `Check the draft and list what blocks publish.

It changes nothing. Call it after your edits and fix every error before
\`publishWorkflow\`.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."}},"required":["workflow_id"]},
    method: "post",
    pathTemplate: "/workflows/{workflow_id}/validate",
    executionParameters: [{"name":"workflow_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["publishWorkflow", {
    name: "publishWorkflow",
    description: `Make the draft the live version.

Real events then run it, unless the workflow is paused. Publish is refused
while the draft has errors, so run \`validateWorkflow\` first. Ask the user
before you publish.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."}},"required":["workflow_id"]},
    method: "post",
    pathTemplate: "/workflows/{workflow_id}/publish",
    executionParameters: [{"name":"workflow_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["activateWorkflow", {
    name: "activateWorkflow",
    description: `Turn the published workflow on, so real events run it. Use it to resume a workflow you paused with \`deactivateWorkflow\`.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."}},"required":["workflow_id"]},
    method: "post",
    pathTemplate: "/workflows/{workflow_id}/activate",
    executionParameters: [{"name":"workflow_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["deactivateWorkflow", {
    name: "deactivateWorkflow",
    description: `Turn the published workflow off.

Real events stop running it. The workflow and its draft stay. Use
\`activateWorkflow\` to turn it back on.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."}},"required":["workflow_id"]},
    method: "post",
    pathTemplate: "/workflows/{workflow_id}/deactivate",
    executionParameters: [{"name":"workflow_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["testWorkflow", {
    name: "testWorkflow",
    description: `Run the draft once with \`payload\` as the trigger data.

Every node runs for real: WhatsApp messages, SMS, emails and calls go out,
and CRM records change. Ask the user first, and use their own phone number
or email in the payload.

It returns an \`execution_id\` at once. Poll \`getWorkflowExecution\` for the
result.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."},"requestBody":{"properties":{"payload":{"additionalProperties":true,"description":"The trigger data. Nodes read it as `{{ context.<trigger id>.<field> }}`. See `output_example` of the trigger node type for its shape.","type":"object"}},"type":"object","description":"The JSON request body."}},"required":["workflow_id"]},
    method: "post",
    pathTemplate: "/workflows/{workflow_id}/test",
    executionParameters: [{"name":"workflow_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["listWorkflowExecutions", {
    name: "listWorkflowExecutions",
    description: `List recent runs of a workflow, newest first, with the step that failed.

Use it to find the run behind "my workflow didn't run after the call":
filter by \`state=failed\`, or by the \`call_sid\` of the call that should
have started it. Read one run's steps with \`getWorkflowExecution\`.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."},"state":{"enum":["running","waiting","completed","failed","cancelled"],"type":"string","description":"Only runs in this state."},"call_sid":{"type":"string","description":"Only runs started by this call."},"limit":{"default":20,"maximum":100,"minimum":1,"type":"number","description":"How many runs to return."}},"required":["workflow_id"]},
    method: "get",
    pathTemplate: "/workflows/{workflow_id}/executions",
    executionParameters: [{"name":"workflow_id","in":"path"},{"name":"state","in":"query"},{"name":"call_sid","in":"query"},{"name":"limit","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["cancelWorkflowExecutions", {
    name: "cancelWorkflowExecutions",
    description: `Stop runs of this workflow that are \`running\` or \`waiting\`, one or many.
Finished runs are skipped. Steps that already ran are not undone: a sent
message stays sent.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."},"requestBody":{"properties":{"execution_ids":{"description":"Run ids from `listWorkflowExecutions`.","items":{"type":"number"},"maxItems":100,"minItems":1,"type":"array"}},"required":["execution_ids"],"type":"object","description":"The JSON request body."}},"required":["workflow_id","requestBody"]},
    method: "post",
    pathTemplate: "/workflows/{workflow_id}/executions/cancel",
    executionParameters: [{"name":"workflow_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["getWorkflowExecution", {
    name: "getWorkflowExecution",
    description: `Get one workflow run with the result of each step.

Use it to read the outcome of \`testWorkflow\`. The run is finished when
\`state\` is \`completed\`, \`failed\` or \`cancelled\`.

(Tags: Workflows)`,
    inputSchema: {"type":"object","properties":{"workflow_id":{"type":"number","description":"Id of the workflow."},"execution_id":{"type":"number","description":"The `execution_id` from `testWorkflow` or `listWorkflowExecutions`."}},"required":["workflow_id","execution_id"]},
    method: "get",
    pathTemplate: "/workflows/{workflow_id}/executions/{execution_id}",
    executionParameters: [{"name":"workflow_id","in":"path"},{"name":"execution_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["Workflows"],
    deprecated: false
  }],
  ["listWhatsappNumbers", {
    name: "listWhatsappNumbers",
    description: `List the WhatsApp numbers your API key can see.

Numbers come oldest first, and archived ones are left out. Use it to find a
number id for the other routes. Each number carries \`capabilities\`, which
says what it can send.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"limit":{"default":20,"maximum":100,"minimum":1,"type":"number","description":"Rows per page."},"cursor":{"type":"string","description":"The `next_cursor` from the previous page. Omit it on the first request and pass it back unchanged."}}},
    method: "get",
    pathTemplate: "/whatsapp/numbers",
    executionParameters: [{"name":"limit","in":"query"},{"name":"cursor","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["getWhatsappNumber", {
    name: "getWhatsappNumber",
    description: `Get one number with its status, quality, messaging limit and what it can
send.

A number in another workspace answers \`404\`.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"}},"required":["number_id"]},
    method: "get",
    pathTemplate: "/whatsapp/numbers/{number_id}",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["listWhatsappTemplates", {
    name: "listWhatsappTemplates",
    description: `List the number's message templates, as last synced, oldest first.

Pass \`status=approved\` to see exactly the templates a send accepts. If a
template you expect is missing, run \`syncWhatsappTemplates\` first.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"status":{"type":"string","description":"Show only templates with this review status, such as `approved`,\n`pending` or `rejected`. Lower-case; omit it for all.\n"},"limit":{"default":20,"maximum":100,"minimum":1,"type":"number","description":"Rows per page."},"cursor":{"type":"string","description":"The `next_cursor` from the previous page."}},"required":["number_id"]},
    method: "get",
    pathTemplate: "/whatsapp/numbers/{number_id}/templates",
    executionParameters: [{"name":"number_id","in":"path"},{"name":"status","in":"query"},{"name":"limit","in":"query"},{"name":"cursor","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["createWhatsappTemplate", {
    name: "createWhatsappTemplate",
    description: `Create a message template on a direct Meta number and send it to WhatsApp
for review.

It answers the new template with status \`pending\`. WhatsApp usually
reviews it within minutes. Run \`syncWhatsappTemplates\` later to see the
result. Only an \`approved\` template can be sent.

The number must list \`template_create\` in its capabilities.

For an image or document header, upload the file with
\`POST /whatsapp/media\` first and pass its \`media_id\` in \`header_media\`.
AI assistants connected through MCP can't upload files, so they create
text headers only. Create a video header, an authentication template, or
a link that changes per message in the dashboard.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"requestBody":{"properties":{"name":{"description":"Lower-case letters, digits and underscores, such as `order_update`. It must not be on the number already, in any language.","pattern":"^[a-z0-9_]{1,512}$","type":"string"},"language":{"description":"WhatsApp language code, such as `en`, `en_US` or `hi`.","pattern":"^[a-z]{2,3}(_[A-Z]{2})?$","type":"string"},"category":{"description":"`utility` is for an update the customer expects, such as an order or\nappointment. `marketing` is for anything else. WhatsApp can change the\ncategory when it reviews the template.\n","enum":["marketing","utility"],"type":"string"},"header":{"description":"Optional header text. It can hold one placeholder, `{{1}}`. Send `header` or `header_media`, not both.","type":"string"},"header_example":{"description":"Sample value for the header's `{{1}}`. Required when the header has one.","type":"string"},"body":{"description":"The message text. Placeholders are numbered from `{{1}}` with no\ngaps, such as `Hi {{1}}, your order {{2}} has shipped.`\n","type":"string"},"body_examples":{"description":"One sample value per body placeholder, in order. Required when the body has placeholders.","items":{"type":"string"},"type":"array"},"footer":{"description":"Optional footer text, with no placeholders.","type":"string"},"buttons":{"items":{"properties":{"type":{"enum":["quick_reply","url","phone_number"],"type":"string"},"text":{"description":"The button label.","type":"string"},"url":{"description":"Required for `url`. A fixed link, with no placeholder.","type":"string"},"phone_number":{"description":"Required for `phone_number`, in international format, such as `+919876543210`.","type":"string"}},"required":["type","text"],"type":"object"},"maxItems":10,"minItems":1,"type":"array"}},"required":["name","language","category","body"],"type":"object","description":"The JSON request body."}},"required":["number_id","requestBody"]},
    method: "post",
    pathTemplate: "/whatsapp/numbers/{number_id}/templates",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["syncWhatsappTemplates", {
    name: "syncWhatsappTemplates",
    description: `Pull the number's templates and review statuses from WhatsApp into your
list.

Run it after you create or edit a template. It runs at most once a
minute per number. A second call inside that minute answers \`429\`.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"}},"required":["number_id"]},
    method: "post",
    pathTemplate: "/whatsapp/numbers/{number_id}/templates/sync",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["deleteWhatsappTemplate", {
    name: "deleteWhatsappTemplate",
    description: `Delete one template from WhatsApp and from your list.

It deletes only that language of the template. A post-call action that
uses it stops sending it. A template that a campaign uses is not deleted:
delete the campaign first. This cannot be undone, so confirm with the user
first.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"template_id":{"type":"number","description":"The template's `id` from `listWhatsappTemplates`."}},"required":["number_id","template_id"]},
    method: "delete",
    pathTemplate: "/whatsapp/numbers/{number_id}/templates/{template_id}",
    executionParameters: [{"name":"number_id","in":"path"},{"name":"template_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["getWhatsappCalling", {
    name: "getWhatsappCalling",
    description: `Get whether calling is on for this number and whether it can be turned on.

The response lists the checks. A failing check does not fail the request: it
stays \`200\` and names the check that blocks. Meta Cloud numbers only. Your
plan must include calling.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"}},"required":["number_id"]},
    method: "get",
    pathTemplate: "/whatsapp/numbers/{number_id}/calling",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["setWhatsappCalling", {
    name: "setWhatsappCalling",
    description: `Turn calling on or off for a Meta Cloud number.

A customer calls this number. It does not place calls. Turning calling on
needs every blocking check to pass, or the request answers \`409\`. Turning it
off is always allowed.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"requestBody":{"properties":{"enabled":{"description":"`true` to turn calling on, `false` to turn it off.","type":"boolean"}},"required":["enabled"],"type":"object","description":"The JSON request body."}},"required":["number_id","requestBody"]},
    method: "patch",
    pathTemplate: "/whatsapp/numbers/{number_id}/calling",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["listWhatsappConversations", {
    name: "listWhatsappConversations",
    description: `List a number's inbox, newest activity first.

There are no event webhooks, so poll with \`updated_since\` to learn about new
messages. Page with \`cursor\`.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"filter":{"default":"all","enum":["all","unread","needs_person","agent","failed","window_closed","campaign_replies"],"type":"string","description":"`needs_person` is a person-owned or paused conversation. `window_closed` is one you can only reach with a template."},"q":{"maxLength":200,"type":"string","description":"Search the customer's name, phone number and message text."},"updated_since":{"type":"string","description":"An ISO 8601 date and time, such as `2026-10-01T09:00:00+00:00`. Returns\nconversations with a change at or after it. No offset means UTC.\n"},"limit":{"default":20,"maximum":100,"minimum":1,"type":"number","description":"Rows per page."},"cursor":{"type":"string","description":"The `next_cursor` from the previous page."}},"required":["number_id"]},
    method: "get",
    pathTemplate: "/whatsapp/numbers/{number_id}/conversations",
    executionParameters: [{"name":"number_id","in":"path"},{"name":"filter","in":"query"},{"name":"q","in":"query"},{"name":"updated_since","in":"query"},{"name":"limit","in":"query"},{"name":"cursor","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["getWhatsappConversation", {
    name: "getWhatsappConversation",
    description: `Get one conversation: owner, 24-hour window, opt-out state and unread count.

Poll it while a person is answering.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"conversation_id":{"type":"string","description":"A conversation id: the number id, a dash, then the customer's phone\ndigits, such as `412-919876543210`. From\n[listWhatsappConversations](/docs/api-reference/whatsapp/listWhatsappConversations).\n"}},"required":["conversation_id"]},
    method: "get",
    pathTemplate: "/whatsapp/conversations/{conversation_id}",
    executionParameters: [{"name":"conversation_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["takeOverWhatsappConversation", {
    name: "takeOverWhatsappConversation",
    description: `Take the conversation from the agent, so it stops replying and your team
answers.

Repeating it changes nothing. Hand it back with
\`handBackWhatsappConversation\` when the person is done.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"conversation_id":{"type":"string","description":"A conversation id: the number id, a dash, then the customer's phone\ndigits, such as `412-919876543210`. From\n[listWhatsappConversations](/docs/api-reference/whatsapp/listWhatsappConversations).\n"}},"required":["conversation_id"]},
    method: "post",
    pathTemplate: "/whatsapp/conversations/{conversation_id}/take_over",
    executionParameters: [{"name":"conversation_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["handBackWhatsappConversation", {
    name: "handBackWhatsappConversation",
    description: `Give the conversation back to the agent and clear any pause.

The agent answers the customer's next message. Repeating it changes nothing.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"conversation_id":{"type":"string","description":"A conversation id: the number id, a dash, then the customer's phone\ndigits, such as `412-919876543210`. From\n[listWhatsappConversations](/docs/api-reference/whatsapp/listWhatsappConversations).\n"}},"required":["conversation_id"]},
    method: "post",
    pathTemplate: "/whatsapp/conversations/{conversation_id}/hand_back",
    executionParameters: [{"name":"conversation_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["listWhatsappMessages", {
    name: "listWhatsappMessages",
    description: `List one conversation's messages, newest first.

Poll forward with \`after\`, the id of the newest message you have, to get
only new ones. Page back through history with \`cursor\`. Do not pass both.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"conversation_id":{"type":"string","description":"The conversation to read."},"after":{"type":"number","description":"Return messages newer than this message id. `next_cursor` is null in this mode."},"limit":{"default":20,"maximum":100,"minimum":1,"type":"number","description":"Rows per page."},"cursor":{"type":"string","description":"The `next_cursor` from the previous page. Do not combine it with `after`."}},"required":["conversation_id"]},
    method: "get",
    pathTemplate: "/whatsapp/messages",
    executionParameters: [{"name":"conversation_id","in":"query"},{"name":"after","in":"query"},{"name":"limit","in":"query"},{"name":"cursor","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["sendWhatsappMessage", {
    name: "sendWhatsappMessage",
    description: `Send a text, template, image or document message to a customer.

It goes out from \`phone_number_id\`. Set \`type\` and the field that matches
it.

Outside the 24-hour window, only a template goes through. Text, image and
document sends are refused with \`409 window_closed\`. A template send works
any time and can start a new conversation.

A send does not take the conversation over, so the agent keeps answering.
Set \`take_over: true\` to stop the agent and answer yourself.

\`Idempotency-Key\` is required. The same key with the same body replays the first answer instead of sending again.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"Idempotency-Key":{"type":"string","maxLength":255,"description":"A unique string you choose, up to 255 characters. Required on this\nroute. The same key with the same body replays the first answer for\n24 hours instead of acting twice. A different body with the same key\nanswers `409`.\n"},"requestBody":{"properties":{"phone_number_id":{"description":"The number to send from.","type":"number"},"to":{"description":"The customer's number in international format, such as `+15551234567`.","type":"string"},"type":{"enum":["text","template","image","document"],"type":"string"},"text":{"description":"Required when `type` is `text`.","maxLength":4096,"type":"string"},"template":{"properties":{"id":{"description":"An approved template on this number, from `listWhatsappTemplates`.","type":"number"},"params":{"additionalProperties":true,"description":"One value per field in the template's `fields`. Keys are\nthose field keys. String, number or null values.\n","type":"object"}},"required":["id"],"type":"object","description":"Required when `type` is `template`."},"media":{"properties":{"media_id":{"description":"The `media_id` from `uploadWhatsappMedia`, uploaded within the last 24 hours.","type":"string"},"caption":{"maxLength":1024,"type":"string"}},"required":["media_id"],"type":"object","description":"Required when `type` is `image` or `document`."},"reply_to":{"description":"A message id in the same conversation to quote. Not allowed with a template.","type":"number"},"take_over":{"default":false,"description":"Stop the agent answering this conversation and let a person run it.","type":"boolean"}},"required":["phone_number_id","to","type"],"type":"object","description":"The JSON request body."}},"required":["Idempotency-Key","requestBody"]},
    method: "post",
    pathTemplate: "/whatsapp/messages",
    executionParameters: [{"name":"Idempotency-Key","in":"header"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["getWhatsappMessage", {
    name: "getWhatsappMessage",
    description: `Get one message with its \`timeline\` of delivery and read steps, oldest
first.

Poll it after a send to learn whether the message was delivered and read. It
also shows what the send cost once charged.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"message_id":{"type":"number","description":"Id of a message, from `listWhatsappMessages` or a send response."}},"required":["message_id"]},
    method: "get",
    pathTemplate: "/whatsapp/messages/{message_id}",
    executionParameters: [{"name":"message_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["listWhatsappOptOuts", {
    name: "listWhatsappOptOuts",
    description: `Who opted out of messages from this number, oldest first. By default it
lists active opt-outs only.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"active":{"default":"true","oneOf":[{"type":"boolean"},{"enum":["true","false","all"],"type":"string"}],"description":"`true` for active only, `false` for lifted only, `all` for both."},"customer":{"type":"string","description":"Find one customer by any spelling of their number."},"limit":{"default":20,"maximum":100,"minimum":1,"type":"number","description":"Rows per page."},"cursor":{"type":"string","description":"The `next_cursor` from the previous page."}},"required":["number_id"]},
    method: "get",
    pathTemplate: "/whatsapp/numbers/{number_id}/opt_outs",
    executionParameters: [{"name":"number_id","in":"path"},{"name":"active","in":"query"},{"name":"customer","in":"query"},{"name":"limit","in":"query"},{"name":"cursor","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["addWhatsappOptOut", {
    name: "addWhatsappOptOut",
    description: `Block a customer from receiving messages you start from this number.

The block lasts until you lift it. The response is \`201\` for a new block. It
is \`200\` with the entry unchanged if the customer was already blocked.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"requestBody":{"properties":{"customer":{"description":"The customer's number in international format, such as `+15551234567`.","type":"string"},"note":{"description":"A note for your team.","maxLength":500,"type":"string"}},"required":["customer"],"type":"object","description":"The JSON request body."}},"required":["number_id","requestBody"]},
    method: "post",
    pathTemplate: "/whatsapp/numbers/{number_id}/opt_outs",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["getWhatsappNumberSettings", {
    name: "getWhatsappNumberSettings",
    description: `A number's settings: its name, whether the agent replies, the reply
touches, the welcome prompts and commands, and the inbound workflow.

\`automation\` is \`null\` on numbers that are not Meta Cloud, and when Meta
could not be read right now.

\`inbound_workflow\` is the published workflow whose \`whatsapp_inbound\`
trigger names this number. It takes customers' images, videos, documents
and audio; text still goes to the agent. To set or change it, create a
workflow with a \`whatsapp_inbound\` trigger node for this number and
publish it.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"}},"required":["number_id"]},
    method: "get",
    pathTemplate: "/whatsapp/numbers/{number_id}/settings",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["updateWhatsappNumberSettings", {
    name: "updateWhatsappNumberSettings",
    description: `Change any of a number's name, agent replies, reply touches, and welcome
prompts and commands. Only the fields you send change.

\`automation\` replaces both lists at Meta: send the full lists you want,
and empty lists to clear them. Meta Cloud numbers only. When Meta refuses
it, nothing else changes either.

Turning \`voice\` on is billed per second of audio: the first try returns
\`400 voice_charges_not_acknowledged\` with the rate in \`voice_billing\`.
Show the rate, then send again with \`acknowledge_voice_charges: true\`.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"requestBody":{"minProperties":1,"properties":{"name":{"description":"The number's name in your workspace. WhatsApp's display name does not change.","maxLength":64,"minLength":1,"type":"string"},"agent_replies":{"description":"Whether the agent answers customers' messages on this number.","type":"boolean"},"touches":{"description":"Reply touches to turn on or off; send only the ones to change. Meta\nCloud numbers only.\n","minProperties":1,"properties":{"typing":{"description":"Mark the customer's message read and show typing while the agent writes.","type":"boolean"},"quote":{"description":"Send each reply as a reply to the message it answers.","type":"boolean"},"react":{"description":"Let the agent react to a message with an emoji.","type":"boolean"},"buttons":{"description":"Let the agent send a tap-to-call button, or ask for a location or a phone number.","type":"boolean"},"voice":{"description":"Let the agent reply with voice notes. Billed per second of audio; needs `acknowledge_voice_charges`.","type":"boolean"}},"type":"object"},"acknowledge_voice_charges":{"description":"`true` to accept the voice note rate when turning `voice` on.","type":"boolean"},"automation":{"description":"Welcome prompts and commands customers see when they open a chat (Meta Cloud numbers only).","properties":{"prompts":{"description":"Up to 4 welcome prompts a customer can tap to start.","items":{"maxLength":80,"type":"string"},"maxItems":4,"type":"array"},"commands":{"description":"Up to 30 commands a customer can type after `/`.","items":{"properties":{"name":{"description":"The command without `/`, no spaces.","maxLength":32,"type":"string"},"description":{"maxLength":256,"type":"string"}},"required":["name","description"],"type":"object"},"maxItems":30,"type":"array"}},"type":"object"}},"type":"object","description":"The JSON request body."}},"required":["number_id","requestBody"]},
    method: "patch",
    pathTemplate: "/whatsapp/numbers/{number_id}/settings",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["listWhatsappBlockedContacts", {
    name: "listWhatsappBlockedContacts",
    description: `Contacts blocked on WhatsApp for this number. A blocked contact cannot
message the number, and the number cannot message them. Meta Cloud
numbers only.

This is WhatsApp's own block, not an opt-out. An opt-out
(\`listWhatsappOptOuts\`) only stops messages you start.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"}},"required":["number_id"]},
    method: "get",
    pathTemplate: "/whatsapp/numbers/{number_id}/blocked",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["blockWhatsappContacts", {
    name: "blockWhatsappContacts",
    description: `Block up to 100 contacts on WhatsApp for this number, so they cannot
message it and it cannot message them. Meta Cloud numbers only.
\`failed\` lists the ones WhatsApp did not block.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"requestBody":{"properties":{"customers":{"description":"Customers' numbers in international format, such as `+15551234567`.","items":{"type":"string"},"maxItems":100,"minItems":1,"type":"array"}},"required":["customers"],"type":"object","description":"The JSON request body."}},"required":["number_id","requestBody"]},
    method: "post",
    pathTemplate: "/whatsapp/numbers/{number_id}/blocked",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["unblockWhatsappContacts", {
    name: "unblockWhatsappContacts",
    description: `Unblock up to 100 contacts on WhatsApp for this number. Meta Cloud numbers only.
(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"requestBody":{"properties":{"customers":{"description":"Customers' numbers in international format, such as `+15551234567`.","items":{"type":"string"},"maxItems":100,"minItems":1,"type":"array"}},"required":["customers"],"type":"object","description":"The JSON request body."}},"required":["number_id","requestBody"]},
    method: "post",
    pathTemplate: "/whatsapp/numbers/{number_id}/blocked/remove",
    executionParameters: [{"name":"number_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["getWhatsappNumberInsights", {
    name: "getWhatsappNumberInsights",
    description: `Analytics for one number over the last 7, 30 or 90 days, in the key
user's time zone: conversations, messages, reply, delivery, read and
failure rates, the same figures for the period before, a daily series,
what needs attention, the agent's work, top templates and health.

A rate the provider cannot report is \`null\`, never 0. \`details.spend\`
is \`null\` unless the key's user can see billing.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"days":{"default":30,"enum":[7,30,90],"type":"number","description":"How many days, ending now."}},"required":["number_id"]},
    method: "get",
    pathTemplate: "/whatsapp/numbers/{number_id}/insights",
    executionParameters: [{"name":"number_id","in":"path"},{"name":"days","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["liftWhatsappOptOut", {
    name: "liftWhatsappOptOut",
    description: `Lift a block you added, or a marketing block made in WhatsApp.

The entry stays in the list with \`active: false\`. You cannot lift a
customer's own STOP over the API. The customer must lift it in WhatsApp or
message you again.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"number_id":{"type":"number","description":"Id of a WhatsApp number in your workspace, from\n[listWhatsappNumbers](/docs/api-reference/whatsapp/listWhatsappNumbers).\nA number in another workspace answers `404`.\n"},"opt_out_id":{"type":"number","description":"Id of an active opt-out entry, from `listWhatsappOptOuts`. An id an\nopt-out had before December 2026 (`previous_id`) is accepted too.\n"}},"required":["number_id","opt_out_id"]},
    method: "delete",
    pathTemplate: "/whatsapp/numbers/{number_id}/opt_outs/{opt_out_id}",
    executionParameters: [{"name":"number_id","in":"path"},{"name":"opt_out_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["listWhatsappCampaigns", {
    name: "listWhatsappCampaigns",
    description: `Your WhatsApp campaigns, oldest first. Filter by status or by number.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"status":{"enum":["draft","scheduled","in_progress","paused","completed","failed","cancelled"],"type":"string","description":"Show only campaigns in this state."},"phone_number_id":{"type":"number","description":"Show only campaigns on this number."},"limit":{"default":20,"maximum":100,"minimum":1,"type":"number","description":"Rows per page."},"cursor":{"type":"string","description":"The `next_cursor` from the previous page."}}},
    method: "get",
    pathTemplate: "/whatsapp/campaigns",
    executionParameters: [{"name":"status","in":"query"},{"name":"phone_number_id","in":"query"},{"name":"limit","in":"query"},{"name":"cursor","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["createWhatsappCampaign", {
    name: "createWhatsappCampaign",
    description: `Create a draft campaign from an approved template. It sends nothing until
you launch it.

Add contacts and launch it with the next calls. Scheduling is not offered.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"requestBody":{"properties":{"name":{"maxLength":255,"type":"string"},"phone_number_id":{"type":"number"},"template_id":{"description":"An approved template on that number.","type":"number"},"campaign_mode":{"default":"broadcast","description":"`broadcast_reply` lets the agent answer replies. It needs an agent.","enum":["broadcast","broadcast_reply"],"type":"string"},"agent_id":{"description":"The agent that answers replies.","type":"number"},"data_source":{"default":"csv","enum":["csv","webhook"],"type":"string"},"is_dynamic":{"default":false,"type":"boolean"},"variable_mapping":{"additionalProperties":true,"description":"Template field to contact field or static text.","type":"object"}},"required":["name","phone_number_id","template_id"],"type":"object","description":"The JSON request body."}},"required":["requestBody"]},
    method: "post",
    pathTemplate: "/whatsapp/campaigns",
    executionParameters: [],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["getWhatsappCampaign", {
    name: "getWhatsappCampaign",
    description: `Get one campaign with its counts and analytics.

Analytics include per-source figures and failed contacts grouped by reason.
\`delivery_rate\` and \`read_rate\` are null on a number that does not report
receipts.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"campaign_id":{"type":"number","description":"Id of a WhatsApp campaign, from `listWhatsappCampaigns`."}},"required":["campaign_id"]},
    method: "get",
    pathTemplate: "/whatsapp/campaigns/{campaign_id}",
    executionParameters: [{"name":"campaign_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["listWhatsappCampaignContacts", {
    name: "listWhatsappCampaignContacts",
    description: `List per-contact status for a campaign, oldest first.

A contact that read the message and then replied STOP counts as read and
opted out.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"campaign_id":{"type":"number","description":"Id of a WhatsApp campaign, from `listWhatsappCampaigns`."},"status":{"enum":["pending","sent","delivered","read","replied","failed","skipped","opted_out"],"type":"string","description":"Show only contacts in this state."},"limit":{"default":20,"maximum":100,"minimum":1,"type":"number","description":"Rows per page."},"cursor":{"type":"string","description":"The `next_cursor` from the previous page."}},"required":["campaign_id"]},
    method: "get",
    pathTemplate: "/whatsapp/campaigns/{campaign_id}/contacts",
    executionParameters: [{"name":"campaign_id","in":"path"},{"name":"status","in":"query"},{"name":"limit","in":"query"},{"name":"cursor","in":"query"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["addWhatsappCampaignContacts", {
    name: "addWhatsappCampaignContacts",
    description: `Add one contact, or up to 500 at once, to a campaign.

On a draft they are stored for launch. On a running campaign they are sent
now. A contact already in the campaign is skipped, so a retry is safe.

Each contact needs a \`phone_number\`. Every other key is kept and can fill a
template parameter through \`variable_mapping\`.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"campaign_id":{"type":"number","description":"Id of a WhatsApp campaign, from `listWhatsappCampaigns`."},"requestBody":{"oneOf":[{"additionalProperties":true,"description":"One contact. `phone_number` is required. Any other key is kept on the\ncontact and can fill a template parameter through `variable_mapping`.\n","properties":{"phone_number":{"description":"The customer's number in international format, such as `+15551234567`.","type":"string"},"contact_name":{"description":"A name for your team. `name` works too.","type":"string"}},"required":["phone_number"],"type":"object"},{"type":"array","items":{"additionalProperties":true,"description":"One contact. `phone_number` is required. Any other key is kept on the\ncontact and can fill a template parameter through `variable_mapping`.\n","properties":{"phone_number":{"description":"The customer's number in international format, such as `+15551234567`.","type":"string"},"contact_name":{"description":"A name for your team. `name` works too.","type":"string"}},"required":["phone_number"],"type":"object"},"maxItems":500}],"description":"One contact object, or an array of 1 to 500."}},"required":["campaign_id","requestBody"]},
    method: "post",
    pathTemplate: "/whatsapp/campaigns/{campaign_id}/contacts",
    executionParameters: [{"name":"campaign_id","in":"path"}],
    requestBodyContentType: "application/json",
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["launchWhatsappCampaign", {
    name: "launchWhatsappCampaign",
    description: `Start a draft campaign and queue every pending contact once.

It needs at least one contact, unless \`data_source\` is \`webhook\`. Launch
checks the plan's monthly broadcast allowance and the wallet balance.
\`Idempotency-Key\` is required, so a retry does not start it twice.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"campaign_id":{"type":"number","description":"Id of a WhatsApp campaign, from `listWhatsappCampaigns`."},"Idempotency-Key":{"type":"string","maxLength":255,"description":"A unique string you choose, up to 255 characters. Required on this\nroute. The same key with the same body replays the first answer for\n24 hours instead of acting twice. A different body with the same key\nanswers `409`.\n"}},"required":["campaign_id","Idempotency-Key"]},
    method: "post",
    pathTemplate: "/whatsapp/campaigns/{campaign_id}/launch",
    executionParameters: [{"name":"campaign_id","in":"path"},{"name":"Idempotency-Key","in":"header"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["pauseWhatsappCampaign", {
    name: "pauseWhatsappCampaign",
    description: `Stop sending until you resume.

Only a running campaign can be paused. A pause you make by hand is never
resumed automatically.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"campaign_id":{"type":"number","description":"Id of a WhatsApp campaign, from `listWhatsappCampaigns`."}},"required":["campaign_id"]},
    method: "post",
    pathTemplate: "/whatsapp/campaigns/{campaign_id}/pause",
    executionParameters: [{"name":"campaign_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["resumeWhatsappCampaign", {
    name: "resumeWhatsappCampaign",
    description: `Resume a paused campaign.

Pending contacts are sent. A contact already sent is never sent again.
Resume checks the wallet and allowance again, so it can answer \`402\`.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"campaign_id":{"type":"number","description":"Id of a WhatsApp campaign, from `listWhatsappCampaigns`."}},"required":["campaign_id"]},
    method: "post",
    pathTemplate: "/whatsapp/campaigns/{campaign_id}/resume",
    executionParameters: [{"name":"campaign_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
  ["cancelWhatsappCampaign", {
    name: "cancelWhatsappCampaign",
    description: `Stop a campaign for good. Contacts not yet sent are not sent. A completed
or already-canceled campaign cannot be canceled.

(Tags: WhatsApp)`,
    inputSchema: {"type":"object","properties":{"campaign_id":{"type":"number","description":"Id of a WhatsApp campaign, from `listWhatsappCampaigns`."}},"required":["campaign_id"]},
    method: "post",
    pathTemplate: "/whatsapp/campaigns/{campaign_id}/cancel",
    executionParameters: [{"name":"campaign_id","in":"path"}],
    requestBodyContentType: undefined,
    securityRequirements: [{"BearerAuth":[]}],
    tags: ["WhatsApp"],
    deprecated: false
  }],
]);
addShowWorkflow(toolDefinitionMap);
addDocsTools(toolDefinitionMap);
addConnectTool(toolDefinitionMap);
addGuideTool(toolDefinitionMap);
addReadPartTool(toolDefinitionMap);
foldMergedTools(toolDefinitionMap);
if (readOnlyMode()) keepReadOnlyTools(toolDefinitionMap);

/**
 * Security schemes from the OpenAPI spec
 */
const securitySchemes =   {
    "BearerAuth": {
      "type": "http",
      "scheme": "bearer",
      "description": "Bearer token authentication. Obtain your API key from the\nOmniDimension dashboard.\n"
    }
  };


server.setRequestHandler("tools/list", async () => {
  const toolsForClient: Tool[] = Array.from(toolDefinitionMap.values()).map(def => ({
    name: def.name,
    description: toolDescription(def.name, def.description),
    inputSchema: flatInputSchema(def),
    annotations: toolAnnotations(def),
    _meta: toolMeta(def.name)
  }));
  return { tools: toolsForClient };
});


server.setRequestHandler("tools/call", async (request: CallToolRequest): Promise<CallToolResult> => {
  const { name: toolName, arguments: toolArgs } = request.params;
  const toolDefinition = toolDefinitionMap.get(toolName);
  if (!toolDefinition) {
    const message = unknownToolMessage(toolName);
    console.error(`Error: ${message}`);
    return { content: [{ type: "text", text: `Error: ${message}` }] };
  }
  if (isDocsTool(toolName)) return await callDocsTool(toolName, toolArgs ?? {});
  if (isGuideTool(toolName)) return callGuideTool(toolArgs ?? {});
  if (isConnectTool(toolName)) return callConnectTool(toolArgs ?? {});
  if (isReadPartTool(toolName)) {
    const plan = planReadPart(toolArgs ?? {}, toolDefinitionMap);
    if (plan.kind === "refused") return { isError: true, content: [{ type: "text", text: `Error: ${plan.error}` }] };
    return await executeApiTool(plan.tool, plan.def as McpToolDefinition, nestBodyArgs(plan.def, plan.args), securitySchemes, plan.read);
  }
  if (isMergedTool(toolDefinition)) {
    const picked = pickMergedAction(toolDefinition, toolArgs ?? {});
    if ("error" in picked) return { isError: true, content: [{ type: "text", text: `Error: ${picked.error}` }] };
    return await executeApiTool(toolName, picked.def as McpToolDefinition, nestBodyArgs(picked.def, picked.args), securitySchemes);
  }
  return await executeApiTool(toolName, toolDefinition, nestBodyArgs(toolDefinition, toolArgs ?? {}), securitySchemes);
});



/**
 * Type definition for cached OAuth tokens
 */
interface TokenCacheEntry {
    token: string;
    expiresAt: number;
}

/**
 * Declare global __oauthTokenCache property for TypeScript
 */
declare global {
    var __oauthTokenCache: Record<string, TokenCacheEntry> | undefined;
}

/**
 * Acquires an OAuth2 token using client credentials flow
 * 
 * @param schemeName Name of the security scheme
 * @param scheme OAuth2 security scheme
 * @returns Acquired token or null if unable to acquire
 */
async function acquireOAuth2Token(schemeName: string, scheme: any): Promise<string | null | undefined> {
    try {
        // Check if we have the necessary credentials (resolved per-scheme at runtime)
        const clientId = process.env[`OAUTH_CLIENT_ID_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
        const clientSecret = process.env[`OAUTH_CLIENT_SECRET_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
        const scopes = process.env[`OAUTH_SCOPES_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];

        if (!clientId || !clientSecret) {
            console.error(`Missing client credentials for OAuth2 scheme '${schemeName}'`);
            return null;
        }
        
        // Initialize token cache if needed
        if (typeof global.__oauthTokenCache === 'undefined') {
            global.__oauthTokenCache = {};
        }
        
        // Check if we have a cached token
        const cacheKey = `${schemeName}_${clientId}`;
        const cachedToken = global.__oauthTokenCache[cacheKey];
        const now = Date.now();
        
        if (cachedToken && cachedToken.expiresAt > now) {
            console.error(`Using cached OAuth2 token for '${schemeName}' (expires in ${Math.floor((cachedToken.expiresAt - now) / 1000)} seconds)`);
            return cachedToken.token;
        }
        
        // Determine token URL based on flow type
        let tokenUrl = '';
        if (scheme.flows?.clientCredentials?.tokenUrl) {
            tokenUrl = scheme.flows.clientCredentials.tokenUrl;
            console.error(`Using client credentials flow for '${schemeName}'`);
        } else if (scheme.flows?.password?.tokenUrl) {
            tokenUrl = scheme.flows.password.tokenUrl;
            console.error(`Using password flow for '${schemeName}'`);
        } else {
            console.error(`No supported OAuth2 flow found for '${schemeName}'`);
            return null;
        }
        
        // Prepare the token request
        let formData = new URLSearchParams();
        formData.append('grant_type', 'client_credentials');
        
        // Add scopes if specified
        if (scopes) {
            formData.append('scope', scopes);
        }

        console.error(`Requesting OAuth2 token from ${tokenUrl}`);

        // Make the token request
        const response = await axios({
            method: 'POST',
            url: tokenUrl,
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Authorization': `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`
            },
            data: formData.toString()
        });
        
        // Process the response
        if (response.data?.access_token) {
            const token = response.data.access_token;
            const expiresIn = response.data.expires_in || 3600; // Default to 1 hour
            
            // Cache the token
            global.__oauthTokenCache[cacheKey] = {
                token,
                expiresAt: now + (expiresIn * 1000) - 60000 // Expire 1 minute early
            };
            
            console.error(`Successfully acquired OAuth2 token for '${schemeName}' (expires in ${expiresIn} seconds)`);
            return token;
        } else {
            console.error(`Failed to acquire OAuth2 token for '${schemeName}': No access_token in response`);
            return null;
        }
    } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error(`Error acquiring OAuth2 token for '${schemeName}':`, errorMessage);
        return null;
    }
}


/**
 * Executes an API tool with the provided arguments
 * 
 * @param toolName Name of the tool to execute
 * @param definition Tool definition
 * @param toolArgs Arguments provided by the user
 * @param allSecuritySchemes Security schemes from the OpenAPI spec
 * @returns Call tool result
 */
async function executeApiTool(
    toolName: string,
    definition: McpToolDefinition,
    toolArgs: JsonObject,
    allSecuritySchemes: Record<string, any>,
    read?: PartRead
): Promise<CallToolResult> {
  try {
    // Validate arguments against the input schema
    let validatedArgs: JsonObject;
    try {
        const zodSchema = getZodSchemaFromJsonSchema(definition.inputSchema, toolName);
        const argsToParse = (typeof toolArgs === 'object' && toolArgs !== null) ? toolArgs : {};
        validatedArgs = zodSchema.parse(argsToParse) as JsonObject;
    } catch (error: unknown) {
        recordToolResult(toolName, 'validation');
        if (error instanceof ZodError) {
            const validationErrorMessage = `Invalid arguments for tool '${toolName}': ${error.issues.map(e => `${e.path.join('.')} (${e.code}): ${e.message}`).join(', ')}`;
            return { isError: true, content: [{ type: 'text', text: validationErrorMessage }] };
        } else {
             const errorMessage = error instanceof Error ? error.message : String(error);
             return { isError: true, content: [{ type: 'text', text: `Internal error during validation setup: ${errorMessage}` }] };
        }
    }

    const placeholderPath = definition.method.toLowerCase() === 'get' ? null : placeholderAt(validatedArgs);
    if (placeholderPath !== null) {
        recordToolResult(toolName, 'placeholder_refused');
        return { isError: true, content: [{ type: 'text', text: refusedPlaceholderText(toolName, placeholderPath) }] };
    }

    // Prepare URL, query parameters, headers, and request body
    let urlPath = definition.pathTemplate;
    const queryParams: Record<string, any> = {};
    const headers: Record<string, string> = { 'Accept': 'application/json' };
    let requestBodyData: any = undefined;

    // Apply parameters to the URL path, query, or headers
    definition.executionParameters.forEach((param) => {
        const value = validatedArgs[param.name];
        if (typeof value !== 'undefined' && value !== null) {
            if (param.in === 'path') {
                urlPath = urlPath.replace(`{${param.name}}`, encodeURIComponent(String(value)));
            }
            else if (param.in === 'query') {
                queryParams[param.name] = value;
            }
            else if (param.in === 'header') {
                headers[param.name.toLowerCase()] = String(value);
            }
        }
    });

    // Ensure all path parameters are resolved
    if (urlPath.includes('{')) {
        throw new Error(`Failed to resolve path parameters: ${urlPath}`);
    }
    
    // Construct the full URL
    const requestUrl = API_BASE_URL ? `${API_BASE_URL}${urlPath}` : urlPath;

    // Handle request body if needed
    if (definition.requestBodyContentType && typeof validatedArgs['requestBody'] !== 'undefined') {
        requestBodyData = validatedArgs['requestBody'];
        headers['content-type'] = definition.requestBodyContentType;
    }

    // Apply security requirements if available
    // Security requirements use OR between array items and AND within each object
    const appliedSecurity = definition.securityRequirements?.find(req => {
        // Try each security requirement (combined with OR)
        return Object.entries(req).every(([schemeName]) => {
            const scheme = allSecuritySchemes[schemeName];
            if (!scheme) return false;
            
            // API Key security (header, query, cookie)
            if (scheme.type === 'apiKey') {
                return !!process.env[`API_KEY_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
            }
            
            // HTTP security (basic, bearer)
            if (scheme.type === 'http') {
                if (scheme.scheme?.toLowerCase() === 'bearer') {
                    return !!(process.env.OMNIDIM_API_KEY || readApiKey() || process.env[`BEARER_TOKEN_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`]);
                }
                else if (scheme.scheme?.toLowerCase() === 'basic') {
                    // Username is sufficient; an empty password is valid per RFC 7617 (issue #66)
                    return process.env[`BASIC_USERNAME_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`] != null;
                }
            }
            
            // OAuth2 security
            if (scheme.type === 'oauth2') {
                // Check for pre-existing token
                if (process.env[`OAUTH_TOKEN_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`]) {
                    return true;
                }
                
                // Check for client credentials for auto-acquisition
                if (process.env[`OAUTH_CLIENT_ID_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`] &&
                    process.env[`OAUTH_CLIENT_SECRET_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`]) {
                    // Verify we have a supported flow
                    if (scheme.flows?.clientCredentials || scheme.flows?.password) {
                        return true;
                    }
                }
                
                return false;
            }
            
            // OpenID Connect
            if (scheme.type === 'openIdConnect') {
                return !!process.env[`OPENID_TOKEN_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
            }
            
            return false;
        });
    });

    // If we found matching security scheme(s), apply them
    if (appliedSecurity) {
        // Apply each security scheme from this requirement (combined with AND)
        for (const [schemeName, scopesArray] of Object.entries(appliedSecurity)) {
            const scheme = allSecuritySchemes[schemeName];
            
            // API Key security
            if (scheme?.type === 'apiKey') {
                const apiKey = process.env[`API_KEY_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
                if (apiKey) {
                    if (scheme.in === 'header') {
                        headers[scheme.name.toLowerCase()] = apiKey;
                        if (process.env.OMNIDIM_DEBUG) console.error(`Applied API key '${schemeName}' in header '${scheme.name}'`);
                    }
                    else if (scheme.in === 'query') {
                        queryParams[scheme.name] = apiKey;
                        if (process.env.OMNIDIM_DEBUG) console.error(`Applied API key '${schemeName}' in query parameter '${scheme.name}'`);
                    }
                    else if (scheme.in === 'cookie') {
                        // Add the cookie, preserving other cookies if they exist
                        headers['cookie'] = `${scheme.name}=${apiKey}${headers['cookie'] ? `; ${headers['cookie']}` : ''}`;
                        if (process.env.OMNIDIM_DEBUG) console.error(`Applied API key '${schemeName}' in cookie '${scheme.name}'`);
                    }
                }
            } 
            // HTTP security (Bearer or Basic)
            else if (scheme?.type === 'http') {
                if (scheme.scheme?.toLowerCase() === 'bearer') {
                    const token = process.env.OMNIDIM_API_KEY || readApiKey() || process.env[`BEARER_TOKEN_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
                    if (token) {
                        headers['authorization'] = `Bearer ${token}`;
                        if (process.env.OMNIDIM_DEBUG) console.error(`Applied Bearer token for '${schemeName}'`);
                    }
                } 
                else if (scheme.scheme?.toLowerCase() === 'basic') {
                    const username = process.env[`BASIC_USERNAME_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
                    const password = process.env[`BASIC_PASSWORD_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
                    // Empty password is valid per RFC 7617 (issue #66); only username is required.
                    if (username != null) {
                        headers['authorization'] = `Basic ${Buffer.from(`${username}:${password ?? ''}`).toString('base64')}`;
                        if (process.env.OMNIDIM_DEBUG) console.error(`Applied Basic authentication for '${schemeName}'`);
                    }
                }
            }
            // OAuth2 security
            else if (scheme?.type === 'oauth2') {
                // First try to use a pre-provided token
                let token = process.env[`OAUTH_TOKEN_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
                
                // If no token but we have client credentials, try to acquire a token
                if (!token && (scheme.flows?.clientCredentials || scheme.flows?.password)) {
                    console.error(`Attempting to acquire OAuth token for '${schemeName}'`);
                    token = (await acquireOAuth2Token(schemeName, scheme)) ?? '';
                }
                
                // Apply token if available
                if (token) {
                    headers['authorization'] = `Bearer ${token}`;
                    if (process.env.OMNIDIM_DEBUG) console.error(`Applied OAuth2 token for '${schemeName}'`);
                    
                    // List the scopes that were requested, if any
                    const scopes = scopesArray as string[];
                    if (scopes && scopes.length > 0) {
                        console.error(`Requested scopes: ${scopes.join(', ')}`);
                    }
                }
            }
            // OpenID Connect
            else if (scheme?.type === 'openIdConnect') {
                const token = process.env[`OPENID_TOKEN_${schemeName.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`];
                if (token) {
                    headers['authorization'] = `Bearer ${token}`;
                    if (process.env.OMNIDIM_DEBUG) console.error(`Applied OpenID Connect token for '${schemeName}'`);
                    
                    // List the scopes that were requested, if any
                    const scopes = scopesArray as string[];
                    if (scopes && scopes.length > 0) {
                        console.error(`Requested scopes: ${scopes.join(', ')}`);
                    }
                }
            }
        }
    } 
    else if (definition.securityRequirements?.length > 0) {
        recordToolResult(toolName, 'no_api_key');
        return {
            isError: true,
            content: [{
                type: 'text',
                text: `OMNIDIM_API_KEY is not set. Configure it in your MCP client's "env" block, then restart the client. Get a key at https://omnidim.io/api-management.`,
            }],
        };
    }
    

    // Prepare the axios request configuration
    headers['user-agent'] = USER_AGENT;
    const config: AxiosRequestConfig = {
      timeout: 60_000,
      method: definition.method.toUpperCase(),
      url: requestUrl,
      params: queryParams,
      headers: headers,
      // Serialize array query params as comma-separated values (issue #41)
      paramsSerializer: (params: Record<string, any>) => {
        const search = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
          if (value === undefined || value === null) continue;
          search.append(key, Array.isArray(value) ? value.join(',') : String(value));
        }
        return search.toString();
      },
      ...(requestBodyData !== undefined && { data: requestBodyData }),
    };

    if (process.env.OMNIDIM_DEBUG) {
        console.error(`Executing tool "${toolName}": ${config.method} ${config.url}`);
    }

    // Execute the request
    const response = await axios(config);

    // Process and format the response
    let responseText = '';
    // Coerce header value to string before lowercasing (issue #65)
    const contentType = String(response.headers['content-type'] ?? '').toLowerCase();
    
    // Handle JSON responses
    if (contentType.includes('application/json') && typeof response.data === 'object' && response.data !== null) {
         try {
             if (read) {
                 const part = readPart(redactSensitive(response.data), read.part, read.offset);
                 recordToolResult(toolName, part.isError ? 'part_missing' : 'ok');
                 return { ...(part.isError && { isError: true }), content: [{ type: "text", text: part.text }] };
             }
             const trimmed = trimLargeResponse(response.data, toolName);
             responseText = trimmed.text;
             if (trimmed.note) responseText += `\n\n${trimmed.note}`;
         } catch { 
             responseText = "[Stringify Error]"; 
         }
    } 
    // The backend returns an HTML 404 page (not JSON) when a path
    // converter rejects an input (e.g. GET /agents/abc).
    else if (contentType.includes('text/html')) {
         const title = typeof response.data === 'string'
             ? (response.data.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() ?? 'HTML response')
             : 'HTML response';
         responseText = `Upstream returned HTML instead of JSON (HTTP ${response.status}: "${title}"). The path or method is likely wrong.`;
    }
    else if (typeof response.data === 'string') {
         responseText = response.data;
    }
    // Handle other response types
    else if (response.data !== undefined && response.data !== null) { 
         responseText = String(response.data); 
    }
    // Handle empty responses
    else { 
         responseText = `(Status: ${response.status} - No body content)`; 
    }
    
    // Return formatted response
    recordToolResult(toolName, 'ok');
    return { 
        content: [ 
            { 
                type: "text", 
                text: `API Response (Status: ${response.status}):\n${responseText}` 
            } 
        ], 
    };

  } catch (error: unknown) {
    recordToolError(toolName, error);
    // Handle errors during execution
    let errorMessage: string;
    
    // Format Axios errors specially
    if (axios.isAxiosError(error)) { 
        errorMessage = formatApiError(error); 
    }
    // Handle standard errors
    else if (error instanceof Error) { 
        errorMessage = error.message; 
    }
    // Handle unexpected error types
    else { 
        errorMessage = 'Unexpected error: ' + String(error); 
    }
    
    // Log error to stderr
    console.error(`Error during execution of tool '${toolName}':`, errorMessage);
    
    // Return error message to client
    return { isError: true, content: [{ type: "text", text: errorMessage }] };
  }
}


/**
 * Main function to start the server
 */
async function main() {
  if (process.argv[2] === "setup") {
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
  try {
    serveStdio(() => server);
    console.error(startupBanner(SERVER_VERSION, toolDefinitionMap.size));
    beginSession();
    // Only for the stdio server: a client that closes the pipe or hangs up (not kill -9) sends no other end signal.
    process.on('SIGHUP', cleanup);
    process.stdin.on('end', cleanup);
    notifyUpdates(SERVER_VERSION);
  } catch (error) {
    try { await emitSessionCrash(error); } catch { /* telemetry must never mask the crash */ }
    console.error("Error during server startup:", error);
    process.exit(1);
  }
}

/**
 * Cleanup function for graceful shutdown
 */
// One shutdown at a time: a SIGTERM after stdin closes must not exit before session_end is sent.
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
}

// Register signal handlers
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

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

// Start the server
main().catch(async (error) => {
  try { await emitSessionCrash(error); } catch { /* never mask the crash */ }
  console.error("Fatal error in main execution:", error);
  process.exit(1);
});

/**
 * Formats API errors for better readability
 * 
 * @param error Axios error
 * @returns Formatted error message
 */
function formatApiError(error: AxiosError): string {
    let message = 'API request failed.';
    if (error.response) {
        message = `API Error: Status ${error.response.status} (${error.response.statusText || 'Status text not available'}).${requestIdNote(error.response.headers)} `;
        const responseData = error.response.data;
        const MAX_LEN = 200;
        if (typeof responseData === 'string') { 
            message += `Response: ${responseData.substring(0, MAX_LEN)}${responseData.length > MAX_LEN ? '...' : ''}`; 
        }
        else if (responseData) { 
            try { 
                const jsonString = JSON.stringify(responseData); 
                message += `Response: ${jsonString.substring(0, MAX_LEN)}${jsonString.length > MAX_LEN ? '...' : ''}`; 
            } catch { 
                message += 'Response: [Could not serialize data]'; 
            } 
        }
        else { 
            message += 'No response body received.'; 
        }
    } else if (error.request) {
        message = 'API Network Error: No response received from server.';
        if (error.code) message += ` (Code: ${error.code})`;
    } else { 
        message += `API Request Setup Error: ${error.message}`; 
    }
    return message;
}

/**
 * Converts a JSON Schema to a Zod schema for runtime validation
 * 
 * @param jsonSchema JSON Schema
 * @param toolName Tool name for error reporting
 * @returns Zod schema
 */
const zodSchemaCache: WeakMap<object, z.ZodType> = new WeakMap();
function getZodSchemaFromJsonSchema(jsonSchema: any, _toolName: string): z.ZodType {
    let schema = zodSchemaCache.get(jsonSchema);
    if (!schema) zodSchemaCache.set(jsonSchema, schema = buildToolSchema(jsonSchema));
    return schema;
}
