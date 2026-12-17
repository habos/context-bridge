---
name: mcp-client-testing
description: Verify MCP tools with the MCP Inspector and real AI clients. Use before marking an MCP change done or before a release.
---
# MCP client testing

1. Run the server locally and connect with `npx @modelcontextprotocol/inspector`; complete the OAuth flow and call each changed tool.
2. Check tool descriptions read well to a model: `share_context` must not be called without a user request.
3. Before a release, test the full flow from at least two real clients: Claude Code or Claude Desktop, plus ChatGPT or Gemini CLI. One user shares, another fetches by natural language and by share ID.
4. Record what was tested in the PR description.
