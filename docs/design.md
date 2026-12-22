# Design

Owner: ui-ux agent (see `.claude/skills/figma-ownership/SKILL.md`).

- User flows (FigJam): https://www.figma.com/board/IA9A3LdSmVh0suVHVcymeX (flows 1 to 4, regenerated 17 Dec 2026; flow 3 replaced in place for recipient download; 18 Dec 2026: hide step removed from flows 3 and 4, "Filter or sort by status" added to flow 4; every step with a screen names its frame)
- Screens (Design): https://www.figma.com/design/1jGc4ngUvRFMWeeeiAmClB (version "Screens v4.11: AI tools empty state, export file name only")
  - Pages: `Foundations`, `Screens` (one section per flow), `Archive · Screens v1` (old v1 frames, do not build from them)

## Breakpoints
Mobile first. Every dashboard screen exists at 360 (base styles), 768 (`md:`) and 1440 (`xl:` and up), laid out in one row per screen inside its flow section. Frame names: `<flow>.<step> <Name> / <width>`.

- 360: `Top bar/Mobile` plus `Bottom nav`; single column; page padding 24/16.
- 768: `Top bar/Tablet` with nav links; single column; padding 32.
- 1440: `Nav sidebar` (248); two columns where a screen has a side panel (side column 340 to 360); padding 40/48.
- The AI chat mock-ups (flow 2) and the email notice (3.1) are not our web app, so they have 360 and 1440 only.

## Foundations
Variables for colour (neutral plus indigo accent), spacing, radius and type; text styles in Inter and JetBrains Mono.

### Code mapping (one to one with `apps/web/app/globals.css`, ADR 0002)
Every Figma variable has its Web code syntax set, so Dev Mode shows the CSS variable. The `Code mapping` section on the Foundations page documents the same table.

| Figma | CSS / Tailwind |
| --- | --- |
| Color `group/name`, e.g. `bg/canvas` | `var(--color-bg-canvas)`, utilities `bg-bg-canvas`, `text-text-primary`, `border-border-default` |
| `space/N` (`space/0-5` = 0.5) | `calc(var(--spacing) * N)`, i.e. Tailwind `p-N`, `gap-N` (4 px steps) |
| `radius/sm`, `md`, `lg`, `full` | `var(--radius-*)`, `rounded-*` |
| `size/<style>`, `line-height/<style>` | `var(--text-<style>)`, `var(--text-<style>--line-height)` |
| `font/sans`, `font/mono` | `var(--font-sans)`, `var(--font-mono)` |
| Text styles Display, Heading, Title, Subtitle, Body, Body strong, Small, Small strong, Mono | `type-display`, `type-heading`, `type-title`, `type-subtitle`, `type-body`, `type-body-strong`, `type-small`, `type-small-strong`, `type-mono` |
| Frames `/ 360`, `/ 768`, `/ 1440` | base styles, `md:`, `xl:` (1280 and up) |

Tokens change in Figma first (ui-ux), then in `globals.css`. Checked 18 Dec 2026: all 57 variable values and 9 text styles match the code.

Components: button, Google button, input, tab, nav item, nav sidebar, avatar, logo, card, table row, badge, banner, copy field, tool option, dialog, icons, plus (new in v2) checkbox, chip, top nav link, top bar (mobile, tablet), bottom nav item, bottom nav, share list item, recipient row, and icons eye-off, pencil, external-link, calendar, refresh, menu; plus (new in v4) sort select (Default and Compact), menu option (Default and Selected), and icons chevron-down and arrow-up-down.

## Screens (status: v4 draft built to Harry's 17 and 18 Dec 2026 decisions; awaiting Harry's review, not yet ready for frontend)

| Frame | 360 | 768 | 1440 |
| --- | --- | --- | --- |
| 1.1 Sign in | 17:266 | 17:290 | 17:314 |
| 1.1a Sign in error | 17:338 | 17:371 | 17:404 |
| 1.1b Sign in from share invite | 17:437 | 17:464 | 17:491 |
| 1.2 Dashboard empty state | 18:389 | 18:473 | 18:551 |
| 1.3 Connect an AI tool | 19:683 | 19:836 | 19:981 |
| 1.3b Connect steps for each tool (content for step 3 of 1.3) | 19:1130 | – | – |
| 1.4 OAuth consent | 18:633 | 18:691 | 18:749 |
| 1.4a OAuth consent nothing selected | 18:807 | 18:862 | 18:917 |
| 1.4b OAuth consent unverified tool (self-registered name, loopback or native redirect) | 33:4687 | 33:4728 | 33:4769 |
| 1.4c Consent request invalid (unknown client, bad redirect; no buttons) | 38:4806 | 38:4848 | 38:4890 |
| 2.1 Share review in AI chat (rich card) | 20:970 | – | 20:1077 |
| 2.1a Share review text fallback | 20:1192 | – | 20:1226 |
| 2.2 Share sent confirmation | 20:1270 | – | 20:1345 |
| 2.2a Share cancelled (card after Cancel, no buttons) | 35:4774 | – | 35:4841 |
| 3.1 Email notice | 21:1130 | – | 21:1187 |
| 3.2 Received share view (Option 1 prompt card, Option 2 Download .md card) | 22:1144 | 22:1289 | 22:1425 |
| 3.3 Revoked share (Download unavailable) | 22:2022 | 22:2115 | 22:2205 |
| 3.3a Expired share (Download unavailable) | 22:2299 | 22:2391 | 22:2480 |
| 4.1 Dashboard Sent (status filter chips and sort) | 23:1873 | 23:2019 | 23:2162 |
| 4.1a Dashboard loading (filters shown without counts) | 23:2351 | 23:2438 | 23:2540 |
| 4.1b Dashboard load error | 23:2646 | 23:2732 | 23:2818 |
| 4.1c Received tab empty (no filters: nothing to filter) | 23:2908 | 23:2981 | 23:3054 |
| 4.1d Dashboard Received (status filter chips and sort) | 23:3131 | 23:3245 | 23:3359 |
| 4.1e No shares match filter (Received, "Expiring soon" selected, Clear filter) | 28:4475 | 28:4551 | 28:4636 |
| 4.1f Sort options (bottom sheet at 360, dropdown at 768 and 1440) | 28:4828 | 28:4924 | 28:5035 |
| 4.1g Sent tab empty (received shares exist, none sent) | 41:4845 | 41:4924 | 41:5003 |
| 4.1h Search no matches (Sent, "roadmap"; Clear search) | 41:5086 | 41:5197 | 41:5305 |
| 4.2 Share detail | 24:3010 | 24:3205 | 24:3388 |
| 4.2a Share detail expiry error | 24:3576 | 24:3762 | 24:3945 |
| 4.2b Revoke confirmation (inline in the Revoke card) | 41:5426 | 41:5597 | 41:5782 |
| 4.2c Revoked share detail (read-only expiry, no Revoke card) | 41:5972 | 41:6118 | 41:6284 |
| 4.3 Connected AI tools (one tool in edit-scopes state) | 25:3592 | 25:3766 | 25:3925 |
| 4.3a Connected AI tools empty | 42:5733 | 42:5809 | 42:5905 |
| 4.4 Account settings | 25:4088 | 25:4173 | 25:4252 |
| 4.4a Delete account dialog | 25:4335 | 25:4445 | 25:4546 |

98 frames in total.

## What v2 changed
- Mobile first at 360, 768 and 1440 for every dashboard screen.
- 2.1 keeps the rich card (Send, Edit, Cancel) and adds 2.1a, the plain-text confirmation ("Reply yes to send").
- Every share expires: quick picks 7 days, 30 days (default), 90 days, 1 year, or a custom date up to 1 year after sharing (4.2, error in 4.2a). No "no expiry" anywhere.
- 1.4 consent: per-tool scope checkboxes for share, read and revoke; 4.3 shows each tool's scopes with Edit scopes and Disconnect.
- 4.2 shows per-recipient fetched status and date (dashboard only, no notification).
- 3.1 email: sender, title, share ID, "Open in context-bridge", a sample prompt to paste into an AI, and a sign-up invite. Never content.
- 3.2 received view: metadata, share ID and a copyable sample prompt only; no content preview; "Hide from my list" (3.2a). (Superseded in v3: Download .md added. Superseded in v4: hide removed, 3.2a deleted.)
- 4.4 export is an instant zip download; delete still requires typing DELETE.
- 1.3 per-tool steps checked against vendor docs on 17 Dec 2026 (1.3b holds the copy for Claude, Claude Code, ChatGPT, Gemini and Cursor).

## What v3 changed
- 3.2 and 3.2a: recipients get two options, side by side in the main column under "Two ways to get it": Option 1 "Ask your AI" (copyable sample prompt and share ID) and Option 2 "Download .md" (primary button, file name and size). Download is dashboard only. Still no inline content preview. Hide from my list unchanged. (Superseded in v4: no hide.)
- 3.3 and 3.3a: a disabled Download .md with "Download unavailable" copy after revoke or expiry.
- 3.1 email unchanged: it has no download link and must never get one.
- 4.1d Received tab unchanged: rows have no inline actions (tap opens 3.2).
- 4.4 and 4.4a export copy: the zip holds sent and received shares as markdown plus JSON metadata.
- Frame IDs are unchanged; some frames are taller and the flow 3 and 4 sections moved down.

## What v4 changed
- No hide (Harry, 18 Dec 2026): "Hide from my list" removed from 3.2, 3.3 and 3.3a at every width; the 3.2a hidden-state frames are deleted. Received shares stay listed until they expire or are revoked. Flow 3 lost its hide branch; flow 4 lost "Hide from my list".
- Sent and Received lists (4.1, 4.1d, and the 4.1a loading state) get a `List controls` row under the tabs:
  - Status filter chips, single select: All, Active, Fetched, Not fetched, Expiring soon, Expired, Revoked, each with a count (no counts while loading). Both tabs show all seven; on Received, Fetched and Not fetched mean fetched by you.
  - Sort select: Newest (default), Oldest, Expiring soonest, Status. Status order: Expiring soon, Active, Expired, Revoked.
  - 768 and 1440: chips wrap to a second line if needed, Sort select ("Sort: Newest") on the right; opens a dropdown (4.1f).
  - 360: chips in one horizontally scrolling row (clipped at the edge), then a result bar with the count ("12 sent shares") and a compact Sort select ("Newest") that opens a bottom sheet (4.1f).
- 4.1e: empty state when a filter matches nothing, with a Clear filter button (360 shows the chip row scrolled to the selected chip).
- Expired and revoked rows keep their Expired (neutral) and Revoked (danger) badges; the "Expires soon" badge now reads "Expiring soon" to match the filter.
- Flow 4 adds "Filter or sort by status" between the Sent and Received tabs and opening a share. Flow 3 connectors were redrawn in place (same steps, labels and colours).
- Frame IDs for existing frames are unchanged; the flow 3 rows below 3.2 and the whole flow 4 section moved up 1993 after removing 3.2a; flow 4 rows from 4.2 down moved down 2636 to fit 4.1e and 4.1f.

## What v4.2 changed (18 Dec 2026, from backend PR #21 and the security review)
- 1.4, 1.4a and 1.4b: a `Client identity` block sits under the title. It shows the tool name with its host for tools that registered with a metadata URL, e.g. "Claude (claude.ai)", then "Will return to <redirect host>", or "Will return to an app on this device" for loopback and native-scheme redirects. It replaces the old footer line "Client: Claude · redirects to claude.ai".
- The return line follows `redirect.kind` from #21, independent of verification: `website` shows "Will return to <host>", `this_device` shows "Will return to an app on this device". The "Unverified name" badge and banner follow `client.verified` (plus the host-mismatch rule). So a DCR client with a website redirect shows "Will return to <host>" with the badge and banner; 1.4b illustrates the `this_device` case.
- 1.4b (new): when a tool registered itself (DCR), the title quotes its name ("“Claude” wants to access…"), the name gets a Warning badge "Unverified name", and a Warning banner says "Check this is the tool you are connecting". The same badge and banner show when a verified tool's return host differs from its own domain.
- 4.3 edit scopes: scopes live on the grant, so edits take effect at once. Helper copy: "Pick at least one. Changes apply right away, and ChatGPT doesn’t need to reconnect."
- Flows 2 to 4 moved down 1184 to fit the 1.4b row; other frame IDs are unchanged.

## What v4.3 changed (19 Dec 2026, from backend PR #34)
- 4.4 and 4.4a export copy: "Download a zip of every share you sent and received, as markdown plus JSON metadata. Revoked or expired shares you received come as metadata only, and exporting a live received share marks it as fetched for its sender. It downloads straight away and is never emailed."
- Export rules behind it: revoked and expired received shares are exported as metadata only (no content); exporting counts as fetching for live received shares, so senders see them as fetched (same as Download .md).
- The 360 frames of 4.4 and 4.4a are 40 px taller; frame IDs are unchanged.

## What v4.4 changed (19 Dec 2026, for backend #35, the in-chat share card)
- Edit on the 2.1 card does not open a form. It sends a chat message ("I want to change this share before sending"), the AI asks what to change and drafts a new card. This matches the composer hint "tell me what to change".
- Cancel switches the card to 2.2a: a neutral "Cancelled" badge and "Cancelled. Nothing was sent.", with no buttons. The AI replies that nothing was sent and offers to draft again.
- "Manage in context-bridge" on 2.2 opens the sent share's detail (4.2) at `/sent/<shareId>`.
- Sample share IDs now use the real format: 8 lowercase Crockford base32 characters, e.g. `k7m2x9qa` (no `cb_` prefix, no dash).
- Flows 3 and 4 moved down 1051 to fit the 2.2a row; other frame IDs are unchanged.

## What v4.5 changed (19 Dec 2026)
- Type chips use the labels of `CONTEXT_TYPES` in `packages/shared/src/tools.ts`: Meeting recap, Decision, Spec, Notes, Other. "Meeting notes" became "Meeting recap" and "Plan" became "Notes".
- Dates in the in-chat card follow the frames: day month year, e.g. "16 Jan 2027".

## What v4.6 changed (22 Dec 2026, from frontend #5)
- 1.1b "Sign in from share invite" reveals nothing beyond the URL. A signed-out visitor at `/received/<shareId>` is unknown, and a share is readable only by its recipients and sender, so the frame no longer shows the sender, title, type, expiry or recipient email.
- Copy: title "Sign in to open your share"; body "Sign in with Google using the email address the share was sent to. Its content only ever loads in your AI, or as a download you choose."; share summary is one line, "Share ID" (Body strong) plus the ID (Mono); footnote "Use the Google account for the address the share was sent to, so it’s matched to you. We only use Google to sign you in."

## What v4.7 changed (22 Dec 2026, from frontend #6)
- New 1.4c "Consent request invalid" for authorization requests the server rejects (for example an unknown client or a bad redirect). It shows the Consent card with Logo, Title "Can't connect this AI tool", a Danger banner titled "This connection request isn't valid" whose message is the server's reason (sample: "This AI tool is not registered with context-bridge."), and Small secondary text "Go back to your AI tool and start connecting again." It has no buttons, because the request can't continue.
- Flows 2 to 4 moved down 1184 to fit the 1.4c row; other frame IDs are unchanged.

## What v4.8 changed (22 Dec 2026, from the tech lead)
- Consent shield line in 1.4, 1.4a and 1.4b: "<tool> can’t send anything until you confirm the draft, and never sees your Google account data." The old "can never send anything without showing it to you first" claimed more than the server can enforce: it checks that only the exact draft given to the AI is sent, but it can't prove the AI showed it to the user.

## What v4.9 changed (22 Dec 2026, from backend PR #47)
- Privacy rule: a recipient's display name shows only after that recipient has fetched or downloaded that share. Until then the sender sees only their email. This stops anyone from looking up account names by sharing with an address.
  - 4.1 and 4.1f (Sent list, every width): recipient lines show names for recipients who fetched and emails for the rest, e.g. "To Priya Shah, jordan.lee@example.com".
  - 4.2 and 4.2a recipient rows: Fetched shows name plus email; Not fetched shows the email as the only line (avatar uses its first letter).
  - 2.2 confirmation names recipients by email, since nobody has fetched yet.
- Recipient row name and email truncate to one line with an ellipsis.
- List subtitles now use `CONTEXT_TYPES` labels too (Meeting recap, Notes, Spec, Other), finishing the v4.5 change.

## What v4.10 changed (22 Dec 2026, from frontend #12)
- 4.1g Sent tab empty: when the user has received shares but sent none (if both lists are empty, 1.2 shows instead). Send icon, "Nothing sent yet", "Ask your AI tool to share context with someone. You confirm the package before it’s sent, and it shows up here."
- 4.1h Search no matches: the 4.1e layout with the search icon. "No sent shares match “<query>”" (Received says "received"), "No share titles contain that text. Try other words, or clear the search.", button "Clear search". Filter chips reset to All.
- 4.2b Revoke confirmation: pressing "Revoke share" turns the Revoke card into an inline confirm: "Revoke this share?", "Both recipients lose access straight away. This can’t be undone.", Ghost "Cancel" and Destructive "Yes, revoke". Use "the recipient" for one recipient. The copy never names recipients, because of the v4.9 name rule; the 4.2 and 4.2a Revoke card copy changed to "Both recipients" for the same reason.
- 4.2c Revoked or expired share detail: status badge Revoked (danger) or Expired (neutral), no Revoke card, and a read-only Expiry card: "Revoked on 22 Dec 2026, 17:10 UTC. Recipients can no longer fetch or download it." or "Expired on 30 Nov 2026. Recipients can no longer fetch or download it." The audit trail gets a "Revoked by <you>" event. Times show in UTC for now.
- Flow 4 rows below 4.1f and 4.2a moved down; existing frame IDs are unchanged.

## What v4.11 changed (22 Dec 2026, from frontend #14)
- 4.3a Connected AI tools empty: shared empty-state card with the plug icon, "No AI tools connected yet", "Connect Claude, ChatGPT, Gemini or Cursor, then ask it to share context with someone or to fetch what was shared with you." The header keeps "Connect an AI tool".
- 1.2 Dashboard empty state shows only while the user has no shares and no connected tools. With a tool connected but no shares, Shares shows the normal tabs with 4.1g (Sent empty) and 4.1c (Received empty).
- 4.4 and 4.4a export line shows the file name only (`context-bridge-export-<date>.zip`); the size isn't known before the zip is generated.
- 1.3 Connect an AI tool, waiting row: the page polls for a new grant and opens Connected AI tools (`/tools`) as soon as the tool connects. Cancel goes back to `/tools`.
- The 4.4 rows moved down 1198 to fit the 4.3a row; frame IDs are unchanged.

## Known gaps
Loading and error states for share detail, connect and the received view (consent has 1.4c for invalid requests); dark mode.
