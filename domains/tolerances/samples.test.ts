/**
 * The tolerance-chains sample NodeBooks, opened the way the Examples menu
 * opens them. A sample pins its formulas' hashes: change a record in
 * `catalogues/tolerances.yaml` and the sample has to be saved again.
 */

import { describe, expect, it } from 'vitest';
import type { GraphDocument } from '@joveworks/schema';
import { fromCanonical, parseUnit } from '@joveworks/units';

import { analyse } from '../../packages/editor/src/model/analysis';
import { builtInCatalogues } from '../../packages/editor/src/model/catalogues';
import { domainSample, domainSampleSections } from '../../packages/editor/src/model/domainSamples';

const catalogues = builtInCatalogues();

function opened(id: string): GraphDocument {
  const sample = domainSample(id);
  if (sample === undefined) throw new Error(`no sample '${id}'`);
  return sample.document('en');
}

describe('the tolerance-chains samples in the Examples menu', () => {
  it('lists its samples under a Tolerance chains heading, each with a tour', () => {
    const section = domainSampleSections(catalogues, 'en').find(({ domain }) => domain === 'tolerances');
    expect(section?.heading).toBe('Tolerance chains');
    expect(section?.samples.map(({ id }) => id)).toEqual(['simple-stack', 'bearing-fits', 'hot-and-cold']);
    expect(domainSample('bearing-fits')?.tour?.title).toBeDefined();
    expect(domainSample('hot-and-cold')?.tour?.title).toBeDefined();
    expect(domainSampleSections(catalogues, 'nl').find(({ domain }) => domain === 'tolerances')?.heading).toBe('Toleranceketens');
    expect(domainSample('simple-stack')?.tour?.title).toBeDefined();
  });
});

describe('the simple stack from the drawing', () => {
  const analysis = analyse(opened('simple-stack'), catalogues);
  const mm = parseUnit('mm');
  const number = (key: string): number => {
    const value = analysis.evaluation?.values.get(key);
    if (value?.kind !== 'numeric') throw new Error(`no number at '${key}'`);
    return fromCanonical(value.data[0] as number, mm);
  };
  const verdicts = (id: string) => {
    const result = analysis.evaluation?.outputs.find((entry) => entry.nodeId === id);
    return result?.kind === 'check' ? result.results : undefined;
  };

  it('evaluates without a message, a failed node or a changed formula, and without a Monte Carlo generator', () => {
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.entries()].filter(([, state]) => state !== 'ok')).toEqual([]);
    expect(analysis.warnings.filter((warning) => warning.kind === 'formulaChanged')).toEqual([]);
    expect(opened('simple-stack').nodes.some((node) => node.kind === 'monteCarloGenerator')).toBe(false);
  });

  it('draws the gap’s band as a waterfall of its five parts', () => {
    const result = analysis.evaluation?.outputs.find((entry) => entry.nodeId === 'waterfall') as { readonly kind?: string; readonly links?: readonly unknown[] } | undefined;
    expect(result?.kind).toBe('chainWaterfall');
    expect(result?.links).toHaveLength(5);
  });

  it('gives the book’s numbers: 0.250 mm, worst case −0.150 to 0.650, RSS from 0.025', () => {
    expect(number('wc.G')).toBeCloseTo(0.25, 10);
    expect(number('wc.G_min')).toBeCloseTo(-0.15, 10);
    expect(number('wc.G_max')).toBeCloseTo(0.65, 10);
    expect(number('rss.G_min')).toBeCloseTo(0.25 - Math.sqrt(0.0506), 10);
    expect(verdicts('check_wc')).toEqual([false]);
    expect(verdicts('check_rss')).toEqual([true]);
  });
});

describe('the bearing’s fits', () => {
  const analysis = analyse(opened('bearing-fits'), catalogues);
  const read = (key: string, unit: string): number => {
    const value = analysis.evaluation?.values.get(key);
    if (value?.kind !== 'numeric') throw new Error(`no number at '${key}'`);
    return fromCanonical(value.data[0] as number, parseUnit(unit));
  };
  const category = (key: string): unknown => {
    const value = analysis.evaluation?.values.get(key);
    return value?.kind === 'categorical' ? value.data[0] : value;
  };

  it('evaluates without a message, a failed node or a changed formula', () => {
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.entries()].filter(([, state]) => state !== 'ok')).toEqual([]);
    expect(analysis.warnings.filter((warning) => warning.kind === 'formulaChanged')).toEqual([]);
  });

  it('presses the inner ring on with −0.021 to −0.002 mm, and slides the outer ring with 0 to 0.043 mm', () => {
    expect(read('fit_inner.C_min', 'mm')).toBeCloseTo(-0.021, 10);
    expect(read('fit_inner.C_max', 'mm')).toBeCloseTo(-0.002, 10);
    expect(category('fit_inner.fit')).toBe('interference');
    expect(read('fit_outer.C_min', 'mm')).toBeCloseTo(0, 10);
    expect(read('fit_outer.C_max', 'mm')).toBeCloseTo(0.043, 10);
    expect(category('fit_outer.fit')).toBe('clearance');
  });

  it('gives the book’s press fit: 34.4 N/mm² and 4.05 kN to press on, 142 N/mm² in the bore, 4.8 N·m held', () => {
    expect(read('p_on.p', 'N/mm²')).toBeCloseTo(34.37, 2);
    expect(read('p_on.sigma_t', 'N/mm²')).toBeCloseTo(142.03, 2);
    expect(read('F_on.F', 'kN')).toBeCloseTo(4.049, 3);
    expect(read('p_hold.p', 'N/mm²')).toBeCloseTo(3.273, 3);
    expect(read('T_hold.T', 'Nm')).toBeCloseTo(4.82, 2);
  });
});

describe('hot and cold', () => {
  const analysis = analyse(opened('hot-and-cold'), catalogues);
  const mm = parseUnit('mm');
  // ΔT runs −50 K to +80 K in 27 steps of 5 K: −30 °C is the first, 20 °C the eleventh.
  const series = (key: string): readonly number[] => {
    const value = analysis.evaluation?.values.get(key);
    if (value?.kind !== 'numeric') throw new Error(`no number at '${key}'`);
    return (value.data as readonly number[]).map((data) => fromCanonical(data, mm));
  };
  const verdicts = (id: string) => {
    const result = analysis.evaluation?.outputs.find((entry) => entry.nodeId === id);
    return result?.kind === 'check' ? result.results : undefined;
  };

  it('evaluates without a message, a failed node or a changed formula, and without a Monte Carlo generator', () => {
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.entries()].filter(([, state]) => state !== 'ok')).toEqual([]);
    expect(analysis.warnings.filter((warning) => warning.kind === 'formulaChanged')).toEqual([]);
    expect(opened('hot-and-cold').nodes.some((node) => node.kind === 'monteCarloGenerator')).toBe(false);
  });

  it('closes the chain once per temperature, at the drawn stack’s numbers at 20 °C', () => {
    const gap = series('rss.G');
    expect(gap).toHaveLength(27);
    expect(gap[10]).toBeCloseTo(0.25, 10);
    expect(series('rss.G_min')[10]).toBeCloseTo(0.25 - Math.sqrt(0.0506), 10);
  });

  it('moves the play 0.57 µm per kelvin, so RSS fails from about −24 °C', () => {
    const gap = series('rss.G');
    expect((gap[26]! - gap[0]!) / 130).toBeCloseTo(52 * 23e-6 - 51.95 * 12e-6, 9);
    expect(series('rss.G_min')[0]).toBeCloseTo(-0.00357, 5);
    // −30 °C and −25 °C fail; −20 °C (ΔT = −40 K) and everything warmer assembles.
    expect(verdicts('check_rss')).toEqual([false, false, ...Array.from({ length: 25 }, () => true)]);
  });
});
