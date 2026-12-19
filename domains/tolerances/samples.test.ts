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
  it('lists the bearing stack under a Tolerance chains heading, with a tour', () => {
    const section = domainSampleSections(catalogues, 'en').find(({ domain }) => domain === 'tolerances');
    expect(section?.heading).toBe('Tolerance chains');
    expect(section?.samples.map(({ id }) => id).sort()).toEqual(['bearing-stack', 'drawn-stack', 'hot-and-cold', 'simple-stack', 'tolerance-allocation']);
    expect(domainSampleSections(catalogues, 'nl').find(({ domain }) => domain === 'tolerances')?.heading).toBe('Toleranceketens');
    for (const id of ['bearing-stack', 'drawn-stack', 'hot-and-cold', 'simple-stack', 'tolerance-allocation']) {
      expect(domainSample(id)?.tour?.title, id).toBeDefined();
    }
  });
});

describe('the bearing stack', () => {
  const analysis = analyse(opened('bearing-stack'), catalogues);
  const mm = parseUnit('mm');
  const number = (key: string): number => {
    const value = analysis.evaluation?.values.get(key);
    if (value?.kind !== 'numeric') throw new Error(`no number at '${key}'`);
    return value.data[0] as number;
  };
  const output = (id: string) => analysis.evaluation?.outputs.find((entry) => entry.nodeId === id);

  it('evaluates without a message or a failed node', () => {
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);
  });

  it('closes at 0.15 mm; worst case can interfere and RSS just assembles', () => {
    expect(fromCanonical(number('gap.G'), mm)).toBeCloseTo(0.15, 10);
    expect(fromCanonical(number('wc.G_min'), mm)).toBeCloseTo(-0.16, 10);
    expect(fromCanonical(number('rss.G_min'), mm)).toBeCloseTo(0.0041, 4);
    expect(output('check_wc')).toMatchObject({ kind: 'check' });
    const verdicts = (id: string) => {
      const result = output(id);
      return result?.kind === 'check' ? result.results : undefined;
    };
    expect(verdicts('check_wc')).toEqual([false]);
    expect(verdicts('check_rss')).toEqual([true]);
  });

  it('predicts z = 3.08 and gives the housing 47 % of the variance', () => {
    expect(number('margin.z')).toBeCloseTo(3.083, 3);
    expect(fromCanonical(number('share.p'), parseUnit('%'))).toBeCloseTo(46.95, 2);
  });

  it('measures about one failure in a thousand, and a β whose interval holds z', () => {
    const result = output('reliability');
    if (result?.kind !== 'reliability') throw new Error('missing reliability output');
    const [estimate] = result.checks;
    expect(estimate?.trials).toBe(10_000);
    expect(estimate?.failures).toBeGreaterThan(0);
    const [low = 0, high = 1] = estimate?.interval ?? [];
    // Φ(−3.083) = 0.00102: the simulation's interval must contain the RSS prediction.
    expect(low).toBeLessThan(0.00102);
    expect(high).toBeGreaterThan(0.00102);
    expect(estimate?.beta).toBeGreaterThan(2.7);
    expect(estimate?.beta).toBeLessThan(3.5);
  });
});

describe('the tolerance allocation', () => {
  const analysis = analyse(opened('tolerance-allocation'), catalogues);
  const output = (id: string) => analysis.evaluation?.outputs.find((entry) => entry.nodeId === id);

  it('evaluates without a message or a failed node', () => {
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);
  });

  it('buys housing ±0.05 and bearings ±0.04, the cheapest of 16 that assemble', () => {
    const best = output('best');
    if (best?.kind !== 'bestDesign') throw new Error('missing Best Design');
    expect(best.feasibleCount).toBe(16);
    expect(best.winner?.at.map((entry) => [entry.axis.label, entry.value])).toEqual([
      ['housing ±t', 0.05],
      ['bearing ±t', 0.04],
    ]);
    expect(best.winner?.governing?.checkId).toBe('check');
    expect(best.winner?.governing?.margin).toBeCloseTo(0.01, 3);
    const total = analysis.evaluation?.values.get('total.total');
    const cells = total?.kind === 'numeric' ? total.data : [];
    // Housing ±0.05 is the 4th housing value, bearings ±0.04 the 3rd: cell 3 × 5 + 2.
    expect(cells[3 * 5 + 2]).toBeCloseTo(8.4, 10);
    // As drawn (housing ±0.10, bearings ±0.06) the stack costs 7.4 and fails.
    expect(cells[8 * 5 + 4]).toBeCloseTo(7.4, 10);
  });

  it('draws a Pareto front over the 16 allocations that assemble', () => {
    const front = output('front');
    if (front?.kind !== 'pareto') throw new Error('missing Pareto');
    expect(front.feasibleCount).toBe(16);
    expect(front.points).toHaveLength(45);
    expect(front.frontCount).toBeGreaterThan(1);
  });
});

describe('the hot and cold study', () => {
  const analysis = analyse(opened('hot-and-cold'), catalogues);
  const output = (id: string) => analysis.evaluation?.outputs.find((entry) => entry.nodeId === id);

  it('evaluates without a message or a failed node', () => {
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);
  });

  it('closes the RSS gap below 0 from 25 K colder than room temperature', () => {
    const check = output('check_rss');
    expect(check?.kind === 'check' ? check.results : undefined).toEqual([false, false, true, true, true, true]);
    const rss = analysis.evaluation?.values.get('rss.G_min');
    const gaps = rss?.kind === 'numeric' ? rss.data.map((value) => fromCanonical(value, parseUnit('mm'))) : [];
    expect(gaps[0]).toBeCloseTo(-0.0246, 4);
    expect(gaps[5]).toBeCloseTo(0.0500, 4);
  });

  it('reports one reliability block per temperature, jamming most often when cold', () => {
    const result = output('reliability');
    if (result?.kind !== 'reliability') throw new Error('missing reliability output');
    const blocks = result.designs ?? [];
    expect(blocks.map((block) => block.at.map((entry) => entry.value))).toEqual([[-50], [-25], [0], [25], [50], [80]]);
    const pf = blocks.map((block) => block.checks[0]?.probability ?? 1);
    // RSS predicts Φ(−2.50) = 0.62 % at −30 °C and 0.10 % at 20 °C.
    const [coldLow = 0, coldHigh = 1] = blocks[0]?.checks[0]?.interval ?? [];
    expect(coldLow).toBeLessThan(0.0062);
    expect(coldHigh).toBeGreaterThan(0.0062);
    expect(pf[0]).toBeGreaterThan(pf[2] as number);
    expect(pf[2]).toBeGreaterThan(pf[5] as number);
  });
});

describe('the stack from the drawing', () => {
  const analysis = analyse(opened('drawn-stack'), catalogues);
  const mm = parseUnit('mm');
  const number = (key: string): number => {
    const value = analysis.evaluation?.values.get(key);
    if (value?.kind !== 'numeric') throw new Error(`no number at '${key}'`);
    return fromCanonical(value.data[0] as number, mm);
  };
  const category = (key: string): string | undefined => {
    const value = analysis.evaluation?.values.get(key);
    return value?.kind === 'categorical' ? value.data[0] : undefined;
  };
  const output = (id: string) => analysis.evaluation?.outputs.find((entry) => entry.nodeId === id);
  const verdicts = (id: string) => {
    const result = output(id);
    return result?.kind === 'check' ? result.results : undefined;
  };

  it('evaluates without a message or a failed node', () => {
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.entries()].filter(([, state]) => state !== 'ok')).toEqual([]);
  });

  it('reads each size off its tolerance: the seat depth 52.000 to 52.100, a 20.2 mm spacer at ISO 2768-m ±0.2', () => {
    expect(number('housing.min')).toBeCloseTo(52, 10);
    expect(number('housing.max')).toBeCloseTo(52.1, 10);
    expect(number('spacer.min')).toBeCloseTo(20.0, 10);
    expect(number('spacer.max')).toBeCloseTo(20.4, 10);
  });

  it('closes at 0.250 mm; worst case can jam and RSS assembles, as the book works it', () => {
    expect(number('wc.G')).toBeCloseTo(0.25, 10);
    expect(number('wc.G_min')).toBeCloseTo(-0.15, 10);
    expect(number('rss.G_min')).toBeCloseTo(0.25 - Math.sqrt(0.0506), 10);
    expect(verdicts('check_wc')).toEqual([false]);
    expect(verdicts('check_rss')).toEqual([true]);
  });

  it('feeds each generator the middle of its band and a σ from Cp = 1', () => {
    expect(number('process_bearing1.mu')).toBeCloseTo(14.94, 10);
    expect(number('process_bearing1.sigma')).toBeCloseTo(0.02, 10);
    expect(number('process_spacer.sigma')).toBeCloseTo(0.4 / 6, 10);
  });

  it('builds 10 000 and finds the few that jam, its interval holding the RSS prediction', () => {
    const result = output('reliability');
    if (result?.kind !== 'reliability') throw new Error('missing reliability output');
    const [estimate] = result.checks;
    expect(estimate?.trials).toBe(10_000);
    expect(estimate?.failures).toBeGreaterThan(0);
    const [low = 0, high = 1] = estimate?.interval ?? [];
    // z = 0.250 / (√0.0506 / 3) = 3.334, and Φ(−3.334) = 0.00043.
    expect(low).toBeLessThan(0.00043);
    expect(high).toBeGreaterThan(0.00043);
  });

  it('draws the chain three ways, every part in each', () => {
    for (const id of ['waterfall', 'contributions', 'loop']) {
      const result = output(id) as { readonly links?: readonly unknown[] } | undefined;
      expect(result?.links, id).toHaveLength(5);
    }
  });

  it('fits the inner ring with interference on k5 and the outer ring with clearance in H7', () => {
    expect(category('fit_inner.fit')).toBe('interference');
    expect(number('fit_inner.C_min')).toBeCloseTo(-0.021, 10);
    expect(number('fit_inner.C_max')).toBeCloseTo(-0.002, 10);
    expect(category('fit_outer.fit')).toBe('clearance');
    expect(number('fit_outer.C_min')).toBeCloseTo(0, 10);
    expect(number('fit_outer.C_max')).toBeCloseTo(0.043, 10);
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

  it('evaluates without a message or a failed node, and without a Monte Carlo generator', () => {
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.entries()].filter(([, state]) => state !== 'ok')).toEqual([]);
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
