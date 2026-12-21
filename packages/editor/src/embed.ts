/**
 * Embedding the editor in another page — a slide, a course page — with
 * nothing but the canvas: `?embed` (canvas only) or `?embed=notebook` (the
 * canvas and the NodeBook panel), usually with `?example=<id>` to say what
 * to open.
 *
 * Embedded, the editor drops its menu bar, palette, shortcut hints and tours,
 * and never autosaves: an embed is a view to play with, and the visitor's own
 * unsaved work in this browser must not be overwritten by it. It also stays
 * up in a frame narrower than the desktop breakpoint, since the frame, not
 * the device, sets the width there. Everything on the canvas still works.
 *
 * `?theme=light` or `?theme=dark` fixes an embed's theme, so a slide deck
 * looks the same whatever the presenting laptop prefers. Like the rest of an
 * embed, it is never saved over the visitor's own setting.
 */

export type EmbedMode = 'canvas' | 'notebook';

export function embedModeOf(url: URL): EmbedMode | undefined {
  if (!url.searchParams.has('embed')) return undefined;
  return url.searchParams.get('embed') === 'notebook' ? 'notebook' : 'canvas';
}

export function embedThemeOf(url: URL): 'light' | 'dark' | undefined {
  if (embedModeOf(url) === undefined) return undefined;
  const theme = url.searchParams.get('theme');
  return theme === 'light' || theme === 'dark' ? theme : undefined;
}

/** This page's embed mode, read once: the URL does not change it afterwards. */
export const EMBED: EmbedMode | undefined =
  typeof window === 'undefined' ? undefined : embedModeOf(new URL(window.location.href));

/** This embed's fixed theme, if its URL gives one. */
export const EMBED_THEME: 'light' | 'dark' | undefined =
  typeof window === 'undefined' ? undefined : embedThemeOf(new URL(window.location.href));

/**
 * The NodeBook panel's width in an embed: 30% of the frame, within the
 * panel's usual limits, so the canvas keeps the larger part of a slide; the
 * panel's content is drawn smaller to match (`.embedded aside.right`). A
 * frame can load hidden — a slide not yet shown — at
 * no width at all, so this is worked out again whenever the frame resizes,
 * until the visitor drags the panel to a width of their own.
 */
export function embedPanelWidth(frameWidth: number): number {
  return Math.min(800, Math.max(240, Math.round(frameWidth * 0.3)));
}
