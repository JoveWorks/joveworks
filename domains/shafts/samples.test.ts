/**
 * The shafts domain's sample NodeBooks (`samples/`), opened the way the
 * Examples menu opens them (`packages/editor/src/model/domainSamples.ts`).
 * A sample is a saved file, so it pins its formulas' hashes: if a record in
 * `catalogues/shafts.json` changes, the sample has to be saved again, and
 * this is what says so. The editor's own modules are reached by relative
 * path, as the kernel tests reach the kernel's invented fixtures.
 */

import { describe, expect, it } from 'vitest';
import type { GraphDocument } from '@joveworks/schema';

import { analyse } from '../../packages/editor/src/model/analysis';
import { builtInCatalogues } from '../../packages/editor/src/model/catalogues';
import { availableDomainSamples, domainSample } from '../../packages/editor/src/model/domainSamples';
import { GAP } from '../../packages/editor/src/model/layout-constants';

const catalogues = builtInCatalogues();

function opened(id: string): { readonly english: GraphDocument; readonly dutch: GraphDocument } {
  const sample = domainSample(id);
  if (sample === undefined) throw new Error(`no sample '${id}'`);
  return { english: sample.document('en'), dutch: sample.document('nl') };
}

function series(document: GraphDocument, key: string): readonly number[] {
  const value = analyse(document, catalogues).evaluation?.values.get(key);
  if (value?.kind !== 'numeric') throw new Error(`no numbers at ${key}`);
  return value.data;
}

/** The texts a translation table covers that are still in English. */
function untranslated(english: GraphDocument, dutch: GraphDocument, allowed: readonly string[] = []): readonly string[] {
  const texts = (document: GraphDocument) => [
    document.title,
    ...document.nodes.map((node) => node.label),
    ...document.frames.flatMap((frame) => [frame.title, frame.note]),
  ];
  const original = new Set(texts(english));
  return texts(dutch).filter((text): text is string => text !== undefined && original.has(text) && !allowed.includes(text));
}

describe('the shafts samples', () => {
  it('are both offered while the Shafts catalogue is loaded', () => {
    expect(availableDomainSamples(catalogues).filter((sample) => sample.domain === 'shafts').map((sample) => sample.id).sort()).toEqual([
      'shaft-sizing',
      'stepped-shaft-stress',
    ]);
  });

  it.each(['shaft-sizing', 'stepped-shaft-stress'])('%s matches its catalogue exactly, and every node evaluates', (id) => {
    const analysis = analyse(opened(id).english, catalogues);
    expect(analysis.message).toBeUndefined();
    expect(analysis.warnings.filter((warning) => warning.kind === 'formulaChanged')).toEqual([]);
    expect([...analysis.states.entries()].filter(([, state]) => state !== 'ok')).toEqual([]);
  });

  it.each(['shaft-sizing', 'stepped-shaft-stress'])('%s sits on the canvas grid', (id) => {
    const { english } = opened(id);
    for (const item of [...english.nodes, ...english.frames]) {
      expect(Number.isInteger(item.position.x / GAP)).toBe(true);
      expect(Number.isInteger(item.position.y / GAP)).toBe(true);
    }
  });
});

describe('the shaft-sizing sample', () => {
  const { english, dutch } = opened('shaft-sizing');

  it('keeps the stepped profile above the required diameter, and picks the first standard size that passes', () => {
    const required = series(english, 'd_req.d');
    series(english, 'shaft.profile').forEach((step, i) => expect(step).toBeGreaterThanOrEqual(required[i] as number));
    // The gear's section governs, at z = 60 mm, and needs about 22.9 mm.
    expect(series(english, 'governing.at')).toEqual([60]);
    expect(series(english, 'size.at')).toEqual([25]);
  });

  it('speaks Dutch', () => {
    expect(untranslated(english, dutch, ['z', 'S ≥ 1', 'Equivalent moment'])).toEqual([]);
  });
});

describe('the stepped-shaft stress sample', () => {
  const { english, dutch } = opened('stepped-shaft-stress');

  it('puts equal moments under the gear and over bearing B, and eight times the stress over the thin bearing seat', () => {
    const z = series(english, 'shaft.z');
    const M = series(english, 'calc.M');
    const sigma = series(english, 'sigma.sigma');
    const atZ = (target: number): number => z.findIndex((value) => Math.abs(value - target) < 1e-9);
    expect(M[atZ(75)]).toBeCloseTo(50_000, 3);
    expect(M[atZ(150)]).toBeCloseTo(-50_000, 3);
    expect(Math.abs(sigma[atZ(150)] as number) / Math.abs(sigma[atZ(75)] as number)).toBeCloseTo(8, 6);
  });

  it('speaks Dutch', () => {
    expect(untranslated(english, dutch)).toEqual([]);
  });
});
