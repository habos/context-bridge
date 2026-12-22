---
name: component-conventions
description: React and Next.js conventions for apps/web. Use when writing UI code.
---
# Component conventions

- Next.js App Router, server components by default, client components only where interaction needs them.
- Tailwind CSS with design tokens from Figma variables; shadcn/ui primitives for inputs, dialogs and tables.
- Forms validated with the shared zod schemas from `packages/shared`.
- Mobile first: base styles target 360 px; add layout for larger screens with min-width media queries (Tailwind `md:` 768, `xl:` 1280+). Never write desktop-first max-width overrides.
- Accessible by default: labels, focus states, keyboard support, colour contrast AA.
- Auth: every page, route handler or server action that loads or changes data calls `requireSessionUser()` (`apps/web/lib/session.ts`) itself and passes that user to the user-scoped db functions. The dashboard layout guards only the shell, because Next renders layouts and pages in parallel.
- Components live in `apps/web/components`, one per file, with a test for anything with logic.
