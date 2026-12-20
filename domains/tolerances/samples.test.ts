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
  it('lists the simple stack under a Tolerance chains heading, with a tour', () => {
    const section = domainSampleSections(catalogues, 'en').find(({ domain }) => domain === 'tolerances');
    expect(section?.heading).toBe('Tolerance chains');
    expect(section?.samples.map(({ id }) => id)).toEqual(['simple-stack']);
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
