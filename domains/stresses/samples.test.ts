/**
 * The stresses sample NodeBook, opened the way the Examples menu opens it.
 * A sample pins its formulas' hashes: change a record in
 * `catalogues/stresses.json` and the sample has to be saved again.
 */

import { describe, expect, it } from 'vitest';
import type { GraphDocument } from '@joveworks/schema';
import { fromCanonical, parseUnit } from '@joveworks/units';

import { analyse } from '../../packages/editor/src/model/analysis';
import { builtInCatalogues } from '../../packages/editor/src/model/catalogues';
import { domainSample, domainSampleSections } from '../../packages/editor/src/model/domainSamples';
import type { MohrCircleResult } from './kernel';

const catalogues = builtInCatalogues();

function opened(id: string, locale: 'en' | 'nl' = 'en'): GraphDocument {
  const sample = domainSample(id);
  if (sample === undefined) throw new Error(`no sample '${id}'`);
  return sample.document(locale);
}

describe('the stresses sample in the Examples menu', () => {
  it('is listed under a Stresses heading, with a tour, in both languages', () => {
    const section = domainSampleSections(catalogues, 'en').find(({ domain }) => domain === 'stresses');
    expect(section?.heading).toBe('Stresses');
    expect(section?.samples.map(({ id }) => id)).toEqual(['shaft-surface-stress']);
    expect(domainSampleSections(catalogues, 'nl').find(({ domain }) => domain === 'stresses')?.heading).toBe('Spanningen');
    expect(domainSample('shaft-surface-stress')?.tour?.title).toBeDefined();
    expect(opened('shaft-surface-stress', 'nl').title).toBe('Buiging en torsie — de cirkel van Mohr aan het oppervlak van een as');
  });
});

describe('Mohr’s circle at a shaft’s surface', () => {
  const analysis = analyse(opened('shaft-surface-stress'), catalogues);
  const MPa = parseUnit('N/mm²');
  const number = (key: string): number => {
    const value = analysis.evaluation?.values.get(key);
    if (value?.kind !== 'numeric') throw new Error(`no number at '${key}'`);
    return fromCanonical(value.data[0] as number, MPa);
  };

  it('evaluates without a message or a failed node', () => {
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.entries()].filter(([, state]) => state !== 'ok')).toEqual([]);
  });

  it('gives σ = 32M/(πd³) and τ = 16T/(πd³) at the surface', () => {
    expect(number('sigma.sigma')).toBeCloseTo((32 * 400e3) / (Math.PI * 40 ** 3), 9);
    expect(number('tau.tau')).toBeCloseTo((16 * 600e3) / (Math.PI * 40 ** 3), 9);
  });

  it('draws the circle the principal-stress formulas give', () => {
    const circle = analysis.evaluation?.outputs.find((entry) => entry.nodeId === 'out_mohr') as MohrCircleResult | undefined;
    expect(circle?.kind).toBe('mohrCircle');
    expect(circle?.unwired).toEqual(['sigma_y']);
    expect(fromCanonical(circle?.sigma1 as number, MPa)).toBeCloseTo(number('s1.sigma_1'), 9);
    expect(fromCanonical(circle?.sigma2 as number, MPa)).toBeCloseTo(number('s2.sigma_2'), 9);
    expect(fromCanonical(circle?.radius as number, MPa)).toBeCloseTo(number('tmax.tau_max'), 9);
    // σ₁ ≈ 89.2, σ₂ ≈ −25.6, θp ≈ 28.2°, as the notes and the tour say.
    expect(number('s1.sigma_1')).toBeCloseTo(89.2, 1);
    expect(number('s2.sigma_2')).toBeCloseTo(-25.6, 1);
    expect(((circle?.theta as number) * 180) / Math.PI).toBeCloseTo(28.2, 1);
  });
});
