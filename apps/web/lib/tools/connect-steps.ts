/**
 * Connect steps per AI tool (Figma 1.3b, checked against each vendor's docs on 17 Dec 2026).
 * `{url}` in a step or note is replaced with this deployment's MCP server URL.
 */
export const CONNECT_TOOL_IDS = ['claude', 'claude-code', 'chatgpt', 'gemini', 'cursor'] as const;
export type ConnectToolId = (typeof CONNECT_TOOL_IDS)[number];

export interface ConnectStep {
  text: string;
  /** Shown under the text in a mono code box. */
  code?: string;
}

export interface ConnectTool {
  id: ConnectToolId;
  name: string;
  monogram: string;
  description: string;
  steps: ConnectStep[];
  note?: string;
}

const TOOLS: ConnectTool[] = [
  {
    id: 'claude',
    name: 'Claude',
    monogram: 'C',
    description: 'claude.ai and Desktop',
    steps: [
      {
        text: 'In Claude, open Customize > Connectors (claude.ai/customize/connectors). Claude Desktop uses the same page.',
      },
      { text: 'Click + Add, then Add custom connector.' },
      {
        text: 'Paste the server URL and click Continue. Keep the name context-bridge and the sign-in method OAuth, then click Add.',
      },
      { text: 'Click Connect, sign in with Google and choose what Claude may do.' },
      { text: 'In a chat, turn context-bridge on from + > Connectors.' },
    ],
    note: 'Team and Enterprise: an owner adds the connector first in Organization settings > Connectors, then members click Connect. Free plans allow one custom connector.',
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    monogram: 'CC',
    description: 'Terminal (CLI)',
    steps: [
      {
        text: 'In a terminal, run:',
        code: 'claude mcp add --transport http context-bridge {url}',
      },
      { text: 'Start Claude Code, run /mcp, pick context-bridge and sign in with Google.' },
    ],
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    monogram: 'G',
    description: 'Custom MCP server',
    steps: [
      { text: 'Open chatgpt.com/plugins, select +, then Add custom MCP server.' },
      { text: 'Name it context-bridge, paste the server URL and choose OAuth.' },
      { text: 'Confirm the warning, select Create as a plugin, then install it.' },
      { text: 'Sign in with Google and choose what ChatGPT may do.' },
      { text: 'In a chat, type @ and pick context-bridge.' },
    ],
  },
  {
    id: 'gemini',
    name: 'Gemini',
    monogram: 'Ge',
    description: 'Web app or Gemini CLI',
    steps: [
      { text: 'On a computer, open gemini.google.com, then Settings > Connected Apps.' },
      {
        text: 'Under Custom apps, click Add a custom app, paste the server URL and click Next.',
      },
      { text: 'Sign in with Google and choose what Gemini may do.' },
      {
        text: 'In a chat, type @ and pick context-bridge. It also works in the Gemini mobile app once added.',
      },
    ],
    note: 'Custom apps need a personal Google account, age 18 or over, in the US, in English. Otherwise use Gemini CLI: run gemini mcp add --transport http context-bridge {url}, then /mcp auth context-bridge.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    monogram: 'Cu',
    description: 'Editor, via mcp.json',
    steps: [
      { text: 'Open ~/.cursor/mcp.json (all projects) or .cursor/mcp.json (one project).' },
      {
        text: 'Add the server under mcpServers:',
        code: '"context-bridge": { "url": "{url}" }',
      },
      {
        text: 'Save and restart Cursor. A browser opens: sign in with Google and choose what Cursor may do.',
      },
    ],
    note: 'Cursor is being renamed Grok Build; the steps stay the same.',
  },
];

const fill = (s: string, url: string) => s.replaceAll('{url}', url);

/** Every tool's steps with the server URL filled in, in the Figma order. */
export function connectTools(serverUrl: string): ConnectTool[] {
  return TOOLS.map((t) => ({
    ...t,
    steps: t.steps.map((s) => ({
      text: fill(s.text, serverUrl),
      ...(s.code ? { code: fill(s.code, serverUrl) } : {}),
    })),
    ...(t.note ? { note: fill(t.note, serverUrl) } : {}),
  }));
}

/** `?tool=` from the URL, falling back to Claude (selected by default in Figma 1.3). */
export function parseConnectTool(value: string | string[] | undefined): ConnectToolId {
  const v = Array.isArray(value) ? value[0] : value;
  return (CONNECT_TOOL_IDS as readonly string[]).includes(v ?? '')
    ? (v as ConnectToolId)
    : 'claude';
}

/** True once a grant shows up that wasn't there when the page loaded. */
export function hasNewGrant(before: readonly string[], now: readonly string[]): boolean {
  const known = new Set(before);
  return now.some((id) => !known.has(id));
}
