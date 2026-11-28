/**
 * The editor's presentation API for a domain (ROADMAP item 19): what a
 * domain's `present.tsx` — its output figures and names — may use. Safe for
 * the published-NodeBook viewer: nothing here reaches the canvas or React
 * Flow (the bundle guard in `vite.config.ts` checks). A domain imports it as
 * `@joveworks/editor/present`.
 */

export { registerEditorOutput } from './domain/registry';
export type { EditorOutputDefinition } from './domain/registry';
export { display } from './model/quantity';
export { useDisplay } from './present/display';
