---
name: figma-ownership
description: Rules for who edits the context-bridge Figma files and how they are organized. Use before any Figma read or write.
---
# Figma ownership

- Files live in Harry's own Figma team ("Harry Andrzej Bos's team"), never in other teams.
- Two files, both linked in `docs/design.md`:
  - FigJam "context-bridge user flows": one flowchart per user flow.
  - Design "context-bridge screens": pages `Foundations` (variables, components) and `Screens` (one section per flow).
- Only the ui-ux agent writes to these files. Frontend, QA and others read them and request changes through the tech lead or an issue.
- Name frames `<Flow number>.<step> <Screen name>`, e.g. `2.1 Review share`, so code and issues can cite them.
- After each change, save a named file version and update `docs/design.md`.
- Designs reflect `docs/requirements.md`; when they disagree, ask Harry in chat.
