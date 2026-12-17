# Design

Owner: ui-ux agent (see `.claude/skills/figma-ownership/SKILL.md`).

- User flows (FigJam): https://www.figma.com/board/IA9A3LdSmVh0suVHVcymeX
- Screens (Design): https://www.figma.com/design/1jGc4ngUvRFMWeeeiAmClB (version "Screens v1: Foundations and flows 1 to 4")

## Foundations
Variables for colour (neutral plus indigo accent), spacing, radius and type; text styles in Inter and JetBrains Mono; components: button, Google button, input, tab, nav item, nav sidebar, avatar, logo, card, table row, badge, banner, copy field, tool option, dialog, icons.

## Screens (status: v1 draft, awaiting Harry's review; not yet ready for frontend)
| Frame | Node |
| --- | --- |
| 1.1 Sign in | 5:113 |
| 1.1a Sign in error | 10:829 |
| 1.2 Dashboard empty state | 5:136 |
| 1.3 Connect an AI tool | 5:225 |
| 1.4 OAuth consent | 5:358 |
| 2.1 Share review in AI chat | 6:266 |
| 2.2 Share sent confirmation | 6:391 |
| 3.1 Email notice | 7:336 |
| 3.2 Received context view | 7:386 |
| 3.2m Received context mobile 360 | 10:1153 |
| 3.3 Revoked or expired share | 7:506 |
| 4.1 Dashboard with Sent and Received | 8:452 |
| 4.1a Dashboard loading | 10:855 |
| 4.1b Dashboard load error | 10:970 |
| 4.1c Received tab empty | 10:1045 |
| 4.1m Dashboard mobile 360 | 10:1103 |
| 4.2 Share detail | 8:644 |
| 4.3 Connected AI tools | 9:693 |
| 4.4 Account settings with delete dialog | 9:864 |

Known gaps: loading and error states for share detail, connect, consent and received view; dark mode.
