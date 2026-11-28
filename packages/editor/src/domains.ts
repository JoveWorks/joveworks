/**
 * The domains this build includes (ROADMAP item 19), registered before
 * anything opens a document or a catalogue — `main.tsx` imports this first,
 * ahead of both routes, so the editor and the published-NodeBook viewer see
 * the same kinds.
 *
 * Which domains those are is the build's choice (`JOVEWORKS_DOMAINS`); the
 * plugin in `domain-selection.ts` writes this module's imports — every chosen
 * domain's `kernel.ts` (its kinds for the formats and the kernel) and
 * `present.tsx` (its figures). Their `editor.tsx` (canvas views) loads with
 * the editor route only, from `EditorEntry.tsx`, so the viewer never carries
 * the canvas. Nothing in the editor names a domain.
 */
import 'virtual:joveworks-domains';
