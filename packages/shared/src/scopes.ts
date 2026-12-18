/** OAuth scopes a connected AI tool can be granted. The user picks any subset at consent. */
export const SCOPES = ['share', 'read', 'revoke'] as const;
export type Scope = (typeof SCOPES)[number];

/** Which scope each MCP tool needs. Every tool checks this on every call. */
export const TOOL_SCOPES = {
  share_context: 'share',
  find_shared_context: 'read',
  get_context: 'read',
  list_shares: 'read',
  revoke_share: 'revoke',
} as const satisfies Record<string, Scope>;
export type ToolName = keyof typeof TOOL_SCOPES;

export function parseScopes(value: string | null | undefined): Scope[] {
  if (!value) return [];
  const wanted = new Set(value.split(/\s+/).filter(Boolean));
  return SCOPES.filter((s) => wanted.has(s));
}

export function hasScope(granted: readonly Scope[], tool: ToolName): boolean {
  return granted.includes(TOOL_SCOPES[tool]);
}
