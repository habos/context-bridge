---
name: screen-design
description: How to design context-bridge web screens in Figma. Use when creating or changing any screen.
---
# Screen design

- Web only, desktop frames 1440 wide with a 360-wide mobile-web check for key screens.
- Build from the Foundations page: variables for colour, type and spacing, and components (button, input, card, table row, badge, dialog, nav). Never hard-code values on screens.
- Use auto layout everywhere so the frontend agent can map frames to flexbox and Tailwind.
- Every screen covers its empty, loading and error states where they apply.
- Show real-looking sample content (a meeting recap, a project spec), never lorem ipsum, and never real personal data.
- Screens to cover: sign-in, dashboard (received and sent), connect an AI tool, OAuth consent, share review in the AI tool (what the confirm step shows), share detail with audit trail and revoke, received context view, account settings with export and delete, email notice.
- Hand-off: list ready frames in `docs/design.md` and mark them ready for frontend.
