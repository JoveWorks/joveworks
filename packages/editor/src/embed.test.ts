import { describe, expect, it } from 'vitest';

import { embedModeOf, embedPanelWidth, embedThemeOf } from './embed';

describe('embed mode', () => {
  it('is off without the parameter', () => {
    expect(embedModeOf(new URL('https://example.test/?example=pad-pressure'))).toBeUndefined();
  });

  it('shows the canvas alone for a bare ?embed', () => {
    expect(embedModeOf(new URL('https://example.test/?embed&example=pad-pressure'))).toBe('canvas');
    expect(embedModeOf(new URL('https://example.test/?embed=canvas'))).toBe('canvas');
  });

  it('keeps the NodeBook panel for ?embed=notebook', () => {
    expect(embedModeOf(new URL('https://example.test/?embed=notebook'))).toBe('notebook');
  });
});

describe('embed panel width', () => {
  it('takes 30% of the frame', () => {
    expect(embedPanelWidth(870)).toBe(261);
  });

  it('keeps the panel minimum in a frame that has no width yet', () => {
    expect(embedPanelWidth(0)).toBe(240);
  });

  it('keeps the panel maximum in a wide frame', () => {
    expect(embedPanelWidth(3000)).toBe(800);
  });
});

describe('embed theme', () => {
  it('fixes the theme an embed URL names', () => {
    expect(embedThemeOf(new URL('https://example.test/?embed&theme=light'))).toBe('light');
    expect(embedThemeOf(new URL('https://example.test/?embed=notebook&theme=dark'))).toBe('dark');
  });

  it('leaves the theme alone for anything else', () => {
    expect(embedThemeOf(new URL('https://example.test/?embed&theme=sepia'))).toBeUndefined();
    expect(embedThemeOf(new URL('https://example.test/?embed'))).toBeUndefined();
  });

  it('applies only to an embed, never to the full editor', () => {
    expect(embedThemeOf(new URL('https://example.test/?theme=light'))).toBeUndefined();
  });
});
