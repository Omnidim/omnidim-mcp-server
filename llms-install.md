# Install the OmniDimension MCP server

These steps are for an AI agent, such as Cline, that sets up OmniDimension for its user.

## Use the hosted server

The hosted server needs no API key and nothing to install. The user signs in with their OmniDimension account in the browser.

1. Add this entry to the MCP settings file. In Cline, that file is `cline_mcp_settings.json`. The Cline CLI reads it from `~/.cline/data/settings/cline_mcp_settings.json`. If the file already has servers, add `omnidim` next to them.

   ```json
   {
     "mcpServers": {
       "omnidim": {
         "type": "streamableHttp",
         "url": "https://mcp.omnidim.io/mcp"
       }
     }
   }
   ```

   Keep `"type": "streamableHttp"`. Without it, Cline treats the URL as an SSE server and the connection fails.

2. Tell the user to open the MCP Servers panel and click **Authenticate** on `omnidim`. Their browser opens, and they sign in or create a free account.
3. When the server shows as connected, run the `getAccountBalance` tool to confirm the connection works.

## Use the local server instead

Use it if the client has no remote MCP support or the user wants an API key. It needs Node.js 20 or later.

1. Ask the user for an API key. They create one at https://omnidim.io/api-management.
2. Add this entry to the MCP settings file:

   ```json
   {
     "mcpServers": {
       "omnidim": {
         "command": "npx",
         "args": ["-y", "@omnidim-ai/mcp-server"],
         "env": { "OMNIDIM_API_KEY": "<the user's key>" }
       }
     }
   }
   ```

3. Run the `getAccountBalance` tool to confirm the connection works.

## What to tell the user

Tools can place real phone calls, start campaigns, send WhatsApp messages and buy numbers. Those cost money from the user's OmniDimension balance. Ask the user before any of them.
