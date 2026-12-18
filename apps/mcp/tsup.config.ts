import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  // Workspace packages ship TypeScript source, so bundle them; npm deps stay external.
  noExternal: [/^@context-bridge\//],
  clean: true,
});
