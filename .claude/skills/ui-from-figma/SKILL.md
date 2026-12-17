---
name: ui-from-figma
description: How the frontend agent turns the Figma designs into Next.js screens. Use when implementing or updating any dashboard screen.
---
# UI from Figma

- The Figma file is linked in `docs/design.md`. Read the frame for the screen with the Figma MCP tools before writing code.
- Treat Figma output as a reference: map it onto our components and design tokens rather than pasting generated code.
- Match the user flows: sign in, connect an AI tool, sent shares, received shares, share detail, revoke, expiry, export and delete account.
- Every screen handles empty, loading and error states, and works at 360 px wide and up.
- If a design is missing a state, ask Harry in chat.
