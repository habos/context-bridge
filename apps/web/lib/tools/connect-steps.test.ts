import { describe, expect, it } from 'vitest';
import { CONNECT_TOOL_IDS, connectTools, hasNewGrant, parseConnectTool } from './connect-steps';

const URL = 'https://mcp.example.test/mcp';

describe('connectTools', () => {
  it('lists the five tools in the Figma order', () => {
    expect(connectTools(URL).map((t) => t.id)).toEqual([...CONNECT_TOOL_IDS]);
  });

  it('fills in the server URL in commands, config and notes', () => {
    const tools = connectTools(URL);
    const code = tools.find((t) => t.id === 'claude-code')!.steps[0]!.code;
    expect(code).toBe(`claude mcp add --transport http context-bridge ${URL}`);
    expect(tools.find((t) => t.id === 'cursor')!.steps[1]!.code).toBe(
      `"context-bridge": { "url": "${URL}" }`,
    );
    expect(tools.find((t) => t.id === 'gemini')!.note).toContain(URL);
    expect(JSON.stringify(tools)).not.toContain('{url}');
  });
});

describe('parseConnectTool', () => {
  it('accepts known ids and falls back to Claude', () => {
    expect(parseConnectTool('cursor')).toBe('cursor');
    expect(parseConnectTool(['gemini', 'x'])).toBe('gemini');
    expect(parseConnectTool('nope')).toBe('claude');
    expect(parseConnectTool(undefined)).toBe('claude');
  });
});

describe('hasNewGrant', () => {
  it('is true only for a grant not seen before', () => {
    expect(hasNewGrant(['a'], ['a'])).toBe(false);
    expect(hasNewGrant(['a', 'b'], ['b'])).toBe(false);
    expect(hasNewGrant(['a'], ['a', 'c'])).toBe(true);
  });
});
