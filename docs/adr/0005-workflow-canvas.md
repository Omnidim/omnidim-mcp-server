# 0005. The workflow canvas is an MCP App that edits through the server's tools

## Context

`showWorkflow` draws a workflow as an MCP App (`ui://` resource) inside the chat. The page runs in the host's sandbox, so it never holds an API key.

## Decision

- **The page address carries a hash of the page.** Chat apps cache views by address, so a changed page needs a new address. The old unhashed address keeps resolving for chats that already showed it.
- **The page loads the workflow itself** when the host hands over the tool result late, instead of sitting empty.
- **Problems come from `validateWorkflow`**, because `getWorkflow` carries none.
- **Workflow text is data, not instructions.** Text sent into the chat is one line, capped and quoted.
- **Drags are tracked on the whole document.** A release outside the chat frame never reaches the frame, so leaving it drops the node there. Redraws wait for the drop, because a redraw replaces the node under the pointer.
- **Every edit sends the draft revision**, so a stale edit is refused instead of overwriting a newer one.
- **The settings form sends only the fields the user changed.** If the agent changed the same field meanwhile, the save is refused, so neither edit overwrites the other.

## Consequences

- The hosted server serves the same page. A change to the page must land in both repos until one repo owns the source.
