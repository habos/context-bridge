---
name: user-flows
description: How to draw and maintain the context-bridge user flows in FigJam. Use when adding or changing a flow.
---
# User flows

- One flowchart per flow, generated with `generate_diagram` (load `figma-generate-diagram` first) into the existing FigJam file; never create a new file per diagram.
- Current flows: 1 Sign in and connect an AI tool, 2 Share context (sender confirms before sending), 3 Receive and fetch (natural language, share ID fallback), 4 Manage shares and data.
- Left to right, decisions as diamonds, MCP tools as subroutines, the database as a cylinder, success green, revoke or error red.
- Every step that has a screen names the screen frame in the design file.
- When a requirement changes, update the flow first, then the screens.
