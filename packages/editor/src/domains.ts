/**
 * The domains this build includes (ROADMAP item 19), registered before
 * anything opens a document or a catalogue — `main.tsx` imports this first,
 * ahead of both routes, so the editor and the published-NodeBook viewer see
 * the same kinds.
 *
 * A domain with code has up to three entries, found by glob rather than
 * named, so nothing in the editor names a domain: `kernel.ts` (its kinds for
 * the formats and the kernel) and `present.tsx` (its figures) load here, in
 * every route; `editor.tsx` (its canvas views) loads with the editor route
 * only, from `EditorEntry.tsx`, so the viewer never carries the canvas. A
 * domain of catalogues alone has none of them. Every domain folder is
 * included for now; choosing them by name is the next step.
 */
import.meta.glob('../../../domains/*/kernel.ts', { eager: true });
import.meta.glob('../../../domains/*/present.tsx', { eager: true });
