# 0007. Long replies leave values out whole, and readPart reads any of them

## Context

A list reply over 25,000 characters with one huge row was cut at character 25,000, so the client got broken JSON. The hosted server cut long text values in half instead, and an agent saved that cut text over a real prompt. Both servers serve the same tools, so they shortened replies in two different ways.

## Decision

- **A value is never cut inside.** When a reply still does not fit after dropping rows, the longest text values are swapped for a placeholder that names their JSON Pointer: `[left out: 4,815 chars. Read it with readPart, part "/bots/0/context"]`. Then, if needed, the largest lists and objects.
- **A single record that is too big still comes back whole,** as it did before. This server only shortens list replies, so no client loses a reply it can read today.
- **One `readPart` tool reads any value of any API read tool's reply.** It reruns the read tool with the same arguments. Long text comes in character ranges, long lists in whole items, and large objects with their own long values left out, or in key ranges. It runs only tools that fetch with GET, and it never runs the docs, guide or connect tools.
- **A write whose arguments hold a placeholder, or end with the old `...[truncated N chars]` marker, is refused before it is sent.** The old marker in the middle of a sentence still goes through.
- **Every shortened reply fits in 25,000 chars counting the status line and the note.** Before this, the note was added after a body that already filled the budget.
- **A placeholder is caught at any depth of JSON encoding.** A refusal comes back as JSON `{"error": ...}`, as on the hosted server.
- **The format matches the hosted server** (`docs/agents/guides/long-replies-left-out-parts-and-readpart.md` in omnidim-mcp-cloud), so a playbook works the same on both.

## Consequences

- Every byte of a reply stays reachable, and no shortened copy can be saved back.
- The tool list grows by one tool, not one argument per read tool.
- `readPart` reads the live record again, so a value that changed between the two calls comes back as it is now.
