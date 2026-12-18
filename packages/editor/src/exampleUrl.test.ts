import { describe, expect, it } from 'vitest';

import { exampleIdFromUrl, urlForExample } from './exampleUrl';

describe('example notebook URLs', () => {
  it('recognises a known example', () => {
    expect(exampleIdFromUrl(new URL('https://example.test/app/?example=belt-lab'))).toBe('belt-lab');
    expect(exampleIdFromUrl(new URL('https://example.test/?example=milling-power-envelope'))).toBe(
      'milling-power-envelope',
    );
    expect(exampleIdFromUrl(new URL('https://example.test/?example=platform-footprint'))).toBe(
      'platform-footprint',
    );
    // A domain's sample is recognised once the app passes the domains' sample ids.
    expect(exampleIdFromUrl(new URL('https://example.test/?example=wildlife-camera-comparison'))).toBeUndefined();
    expect(
      exampleIdFromUrl(new URL('https://example.test/?example=wildlife-camera-comparison'), ['wildlife-camera-comparison']),
    ).toBe('wildlife-camera-comparison');
  });

  it('ignores unknown example names', () => {
    expect(exampleIdFromUrl(new URL('https://example.test/?example=unknown'))).toBeUndefined();
  });

  it('retains the static deployment path and unrelated parameters', () => {
    const next = urlForExample(
      new URL('https://example.test/joveworks/?theme=dark#canvas'),
      'cantilever-hollow-sections',
    );

    expect(next.href).toBe(
      'https://example.test/joveworks/?theme=dark&example=cantilever-hollow-sections#canvas',
    );
  });
});
