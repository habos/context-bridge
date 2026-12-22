/**
 * Whether the consent screen shows the 1.4b treatment (quoted name, "Unverified name" badge,
 * warning banner). The authorization server already sets `verified` only when the metadata
 * document's host is the redirect host; this repeats the Figma 1.4b rule on the screen so a
 * verified name never sits next to a return host that isn't its own domain or a subdomain of it.
 */
export function isUnverifiedClient(
  client: { verified: boolean; host: string | null },
  redirect: { kind: 'website' | 'this_device'; host: string | null },
): boolean {
  if (!client.verified || !client.host) return true;
  if (redirect.kind !== 'website' || !redirect.host) return false;
  const own = client.host.toLowerCase();
  const back = redirect.host.toLowerCase();
  return !(back === own || back.endsWith(`.${own}`));
}
