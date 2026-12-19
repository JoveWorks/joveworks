import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

import { domainsPlugin } from './packages/editor/domain-selection';

const src = (pkg: string) =>
  fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

// Tests run against source, not dist, so a test run never depends on a build
// having happened first. `tsc -b` is what enforces the dependency direction
//; these aliases deliberately do not add resolution the compiler refuses.
export default defineConfig({
  // The domains the tests meet: the examples as well as every other folder,
  // unless `JOVEWORKS_DOMAINS` says otherwise — a school's fork tests its own.
  plugins: [domainsPlugin({ ...process.env, VITE_EXAMPLE_CATALOGUES: 'on' })],
  // The automatic JSX runtime everywhere, as the apps build it: a domain's
  // nearest tsconfig.json is its kernel's, which sets no `jsx`, so without
  // this a domain's figure rendered in a test would look for a global React.
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@joveworks/units': src('units'),
      '@joveworks/schema': src('schema'),
      '@joveworks/kernel': src('kernel'),
      '@joveworks/nodes': src('nodes'),
      // A domain's React code reaches the editor's API, and the editor's own
      // React and React Flow — a domain folder has no `node_modules`.
      '@joveworks/editor/present': fileURLToPath(new URL('./packages/editor/src/domain-present-api.ts', import.meta.url)),
      '@joveworks/editor/canvas': fileURLToPath(new URL('./packages/editor/src/domain-canvas-api.ts', import.meta.url)),
      react: fileURLToPath(new URL('./packages/editor/node_modules/react', import.meta.url)),
      'react-dom': fileURLToPath(new URL('./packages/editor/node_modules/react-dom', import.meta.url)),
      '@xyflow/react': fileURLToPath(new URL('./packages/editor/node_modules/@xyflow/react', import.meta.url)),
    },
  },
  test: {
    // The sample and catalogue tests exercise the opt-in example catalogues.
    env: { VITE_EXAMPLE_CATALOGUES: 'on' },
    include: ['packages/*/src/**/*.test.{ts,tsx}', 'domains/**/*.test.{ts,tsx}', 'test/**/*.test.ts'],
    setupFiles: ['./test/setup-domains.ts'],
  },
});
