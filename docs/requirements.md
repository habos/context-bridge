# Requirements

Decided with Harry on 2026-12-17.

| Topic | Decision |
| --- | --- |
| Sharing | With other people from day one. |
| Context | Typed markdown entries with metadata: type, title, tags, source tool, author, timestamps. |
| Clients at launch | Claude (Code, Desktop, claude.ai), ChatGPT, Gemini, and other AI tools with large market share. |
| Saving | Only when the user asks. A share is a deliberate package, like emailing a meeting recap. |
| Delivery | The sender's AI shares directly to recipients through the MCP. The recipient asks their AI in natural language to fetch it into context; a share ID is the fallback. |
| Confirmation | Before sending, the AI shows the drafted markdown, recipients and expiry, and sends only after the user says yes. Where the AI tool supports interactive UI (for example MCP Apps or elicitation), show a rich card with Send and Edit buttons; elsewhere fall back to plain text asking the user to reply yes. |
| Fetch status | Senders see per-recipient fetched status and date in the dashboard only. A fetch through the AI or a dashboard download both count as fetched. No notification is sent when a share is fetched. |
| Expiry | Every share expires after 30 days by default; the sender can choose any date up to 1 year. No share lasts longer than 1 year. |
| Tool permissions | OAuth scopes `share`, `read` and `revoke`. On the consent screen the user picks scopes per connected tool, so a tool can be read-only. Scopes can be changed or the tool disconnected from the dashboard. |
| Received shares | Recipients get two options: fetch through their AI with the sample prompt, or download the share as a .md file from the dashboard. Download is dashboard only, never in the email. The dashboard shows metadata, the prompt and a Download button, not an inline content preview. Received shares stay in the list until they expire or are revoked; there is no hide. |
| Export | Instant download of a zip from account settings: sent and received shares as markdown plus JSON metadata. Never emailed. |
| Share lists | Sent and Received lists can be sorted and filtered by status (Active, Fetched, Not fetched, Expiring soon, Expired, Revoked), plus sort by date. |
| Notification | Email to the recipient with sender, title, share ID and an "Open in context-bridge" button. Recipients without an account are invited to sign up with Google and connect a tool. It includes a sample prompt to paste into their AI, e.g. "Get the context Sam Rivera shared with me about the Q3 launch (share ID ab12cd)". Never the content. |
| Search | Full-text plus pgvector embeddings from day one. |
| Stack | TypeScript, Next.js, Postgres with pgvector. |
| Hosting | Vercel plus Neon, with no lock-in: own Google OAuth, Drizzle, a working Dockerfile. |
| Privacy | Encrypted at rest, sender can revoke, every share expires (30-day default, 1-year max), users can export and delete all data. |
| Agents | Parallel Claude Code sessions, one per issue. Agents merge their own PRs once green (CI, tech-lead review, security-devops review where needed); Harry can stop or revert any merge. Production deploys need Harry's go-ahead. |
| Design | Figma, web only, mobile first: every dashboard screen is designed at 360 px first, then scaled up to tablet (768) and desktop (1440) with min-width media queries. |

## First MCP tools
- `share_context`: package markdown plus metadata and send to one or more recipient emails, with expiry (default 30 days, max 1 year).
- `find_shared_context`: natural-language search over context shared with me (and by me).
- `get_context`: fetch one share by share ID.
- `list_shares`: list sent and received shares.
- `revoke_share`: revoke a share I sent.
