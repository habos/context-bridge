---
name: component-conventions
description: React and Next.js conventions for apps/web. Use when writing UI code.
---
# Component conventions

- Next.js App Router, server components by default, client components only where interaction needs them.
- Tailwind CSS with design tokens from Figma variables; shadcn/ui primitives for inputs, dialogs and tables.
- Forms validated with the shared zod schemas from `packages/shared`.
- Accessible by default: labels, focus states, keyboard support, colour contrast AA.
- Components live in `apps/web/components`, one per file, with a test for anything with logic.
