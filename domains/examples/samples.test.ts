/**
 * The examples domain's sample NodeBooks (`samples/`), opened the way the
 * Examples menu opens them (`packages/editor/src/model/domainSamples.ts`).
 * A sample is a saved file, so it pins its formulas' hashes: if a record in
 * `catalogues/` changes, the sample has to be saved again, and these tests
 * say so. The editor's own modules are reached by relative path, as the
 * other domains' tests reach them.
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

describe('the examples samples in the Examples menu', () => {
  it('lists both under their own heading, each with a tour', () => {
    const section = domainSampleSections(catalogues, 'en').find(({ domain }) => domain === 'examples');
    expect(section?.heading).toBe('More examples');
    expect(section?.samples.map(({ id }) => id).sort()).toEqual(['cantilever-hollow-sections', 'milling-power-envelope']);
    for (const sample of section?.samples ?? []) expect(sample.tour?.title, sample.id).toBeDefined();
  });

  it('exposes a curated set of sliders and evaluates every travel endpoint', () => {
    const expected: Readonly<Record<string, readonly string[]>> = {
      // The cantilever's wall thickness is a swept axis, so the tip load is its
      // one exposed control — and the better one to drag: it moves the whole
      // Pareto front rather than walking along it.
      'cantilever-hollow-sections': ['F'],
      'milling-power-envelope': ['a_p', 'eta'],
    };
    for (const [id, sliders] of Object.entries(expected)) {
      const example = opened(id);
      const exposed = example.nodes.filter(
        (node) => node.kind === 'input' && node.value.kind === 'slider' && node.exposeInNotebook === true,
      );
      expect(exposed.map((node) => node.id)).toEqual(sliders);
      for (const slider of exposed) {
        if (slider.kind !== 'input' || slider.value.kind !== 'slider') continue;
        for (const value of [slider.value.min, slider.value.max]) {
          const atEndpoint: GraphDocument = {
            ...example,
            nodes: example.nodes.map((node) =>
              node.id === slider.id && node.kind === 'input' && node.value.kind === 'slider'
                ? { ...node, value: { ...node.value, value } }
                : node,
            ),
          };
          expect(analyse(atEndpoint, catalogues).message).toBeUndefined();
        }
      }
    }
  });
});

describe('the milling power-envelope study', () => {
  it('uses the machining-material library for its cutting-force estimate', () => {
    const example = opened('milling-power-envelope');
    expect(example?.nodes.some((node) => node.id === 'material' && node.kind === 'formula')).toBe(true);
    expect(example?.edges.some((edge) => edge.from.node === 'material' && edge.from.port === 'k_c' && edge.to.node === 'cutting_power')).toBe(true);
  });


  it('evaluates its 5 × 4 grid and crosses both spindle constraints', () => {
    const document = opened('milling-power-envelope');
    expect(document).toBeDefined();
    const analysis = analyse(document as NonNullable<typeof document>, catalogues);

    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);

    const removalRate = analysis.evaluation?.values.get('removal_rate.Q');
    expect(removalRate?.kind).toBe('numeric');
    expect(removalRate?.kind === 'numeric' && removalRate.data).toHaveLength(20);
    const rates =
      removalRate?.kind === 'numeric'
        ? removalRate.data.map((value) => fromCanonical(value, parseUnit('cm³/min')))
        : [];
    expect(Math.max(...rates)).toBeCloseTo(176.013, 3);
    expect(rates.some((value) => Math.abs(value - 132.009) < 0.01)).toBe(true);

    const outputs = analysis.evaluation?.outputs ?? [];
    const powerCheck = outputs.find((entry) => entry.nodeId === 'out_P_check');
    const torqueCheck = outputs.find((entry) => entry.nodeId === 'out_M_check');
    expect(powerCheck?.kind === 'check' && powerCheck.passed).toBe(false);
    expect(torqueCheck?.kind === 'check' && torqueCheck.passed).toBe(false);

    const productivity = outputs.find((entry) => entry.nodeId === 'out_Q_plot');
    expect(productivity?.kind).toBe('plot');
    expect(productivity?.kind === 'plot' && productivity.x.axis.id).toBe('f_z');
    expect(productivity?.kind === 'plot' && productivity.series2?.axis.id).toBe('a_e');

    const table = outputs.find((entry) => entry.nodeId === 'out_table');
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') throw new Error('missing machining table');
    expect(table.axes.map((axis) => axis.id)).toEqual(['f_z', 'a_e']);
    expect(table.columns.map((column) => column.series.data)).toEqual([
      [0.08, 0.08, 0.08, 0.08, 0.12, 0.12, 0.12, 0.12, 0.16, 0.16, 0.16, 0.16, 0.2, 0.2, 0.2, 0.2, 0.24, 0.24, 0.24, 0.24],
      [10, 20, 30, 40, 10, 20, 30, 40, 10, 20, 30, 40, 10, 20, 30, 40, 10, 20, 30, 40],
      expect.any(Array),
      expect.any(Array),
      expect.any(Array),
      expect.any(Array),
      expect.any(Array),
    ]);
    expect(table.columns.every((column) => column.series.data.length === 20)).toBe(true);
    expect(document?.nodes.find((node) => node.id === 'out_table')).toMatchObject({
      output: { figures: { f_z: 2, a_e: 2, v_f: 2, Q: 2, P_m: 2, M_c: 2, t_c: 2 } },
    });

    // Both spindle limits are crossed by some, but not all, of the grid
    // (the checks above are 'passed: false' each) — a genuinely mixed
    // feasible region, which is exactly what makes this study a good
    // demonstration of the shaded Feasibility output.
    const feasible = outputs.find((entry) => entry.nodeId === 'out_feasible');
    expect(feasible?.kind).toBe('feasibility');
    if (feasible?.kind !== 'feasibility') throw new Error('missing feasibility output');
    expect(feasible.mask).toHaveLength(20);
    expect(feasible.mask.some(Boolean)).toBe(true);
    expect(feasible.mask.some((value) => !value)).toBe(true);
  });
});

describe('the cantilever study, as a trade-off', () => {
  it('offers a real front: four candidates worth arguing about, two simply beaten', () => {
    const document = opened('cantilever-hollow-sections');
    expect(document).toBeDefined();
    const analysis = analyse(document as NonNullable<typeof document>, catalogues);
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);

    const front = (analysis.evaluation?.outputs ?? []).find((entry) => entry.nodeId === 'out_pareto');
    if (front?.kind !== 'pareto') throw new Error('missing pareto output');
    expect(front.axes.map((axis) => axis.id)).toEqual(['d_o', 't']);
    expect(front.points).toHaveLength(20);

    // The point of this sample. Fourteen sections miss the L/300 limit and
    // never compete; of the six that pass, two are beaten outright — which is
    // what makes the chart worth drawing rather than a straight line.
    expect(front.feasibleCount).toBe(6);
    expect(front.frontCount).toBe(4);

    // Row-major over [d_o, t]: cell 16 is d_o = 80 mm with a 2 mm wall, and
    // cell 14 is d_o = 60 mm with a 4 mm wall. The big thin tube is lighter
    // *and* stiffer, so the small thick one is dominated — the classic result
    // this study exists to show.
    const at = (cell: number) => front.points[cell] as NonNullable<(typeof front.points)[number]>;
    expect(at(16).onFront).toBe(true);
    expect(at(14).feasible).toBe(true);
    expect(at(14).onFront).toBe(false);
    expect(at(16).x).toBeLessThan(at(14).x);
    expect(at(16).y).toBeLessThan(at(14).y);
  });

  it('marks that candidate, and the mark still lands on a sample', () => {
    const document = opened('cantilever-hollow-sections');
    expect(document?.marks).toEqual([{ at: { d_o: 80, t: 2 } }]);
    const analysis = analyse(document as NonNullable<typeof document>, catalogues);
    // A mark shipped with a sample must not arrive stale — it would tell every
    // reader the range had moved under a design nobody had touched.
    expect(analysis.warnings.filter((entry) => entry.kind === 'candidateStale')).toEqual([]);
  });
});

describe('the seminar deck’s beam sample', () => {
  it('passes from a 23 mm bar height at the authored 200 N load', () => {
    const document = opened('slide-beam');
    const analysis = analyse(document, catalogues);
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);

    const check = (analysis.evaluation?.outputs ?? []).find((entry) => entry.nodeId === 'stiff');
    if (check?.kind !== 'check') throw new Error('missing deflection check');
    // h = 15, 16, … 40 mm: δ = 4FL³ / (E·b·h³) crosses 2 mm between 22 and 23 mm.
    expect(check.results).toHaveLength(26);
    expect(check.results.indexOf(true)).toBe(8);
    expect(check.results.slice(8).every(Boolean)).toBe(true);
    expect(check.passed).toBe(false);
  });

  it('stays out of the Examples menu', () => {
    expect(domainSample('slide-beam')?.hidden).toBe(true);
  });
});

describe('the seminar deck’s beam sample, before the sweep', () => {
  // The same bar as `slide-beam`, as it stands when the graph is first wired:
  // one height, no frame, no plot. The demo changes the height live.
  it('fails at the authored 20 mm height and passes at 25 mm', () => {
    const document = opened('slide-beam-start');
    const checkAt = (height: number): boolean => {
      const edited: GraphDocument = {
        ...document,
        nodes: document.nodes.map((node) =>
          node.id === 'h' && node.kind === 'input' && node.value.kind === 'scalar'
            ? { ...node, value: { ...node.value, value: height } }
            : node,
        ),
      };
      const analysis = analyse(edited, catalogues);
      expect(analysis.message).toBeUndefined();
      const check = (analysis.evaluation?.outputs ?? []).find((entry) => entry.nodeId === 'stiff');
      if (check?.kind !== 'check') throw new Error('missing deflection check');
      return check.passed;
    };
    // δ = 4FL³ / (E·b·h³): 2.98 mm at h = 20 mm, 1.52 mm at h = 25 mm, against 2 mm.
    expect(checkAt(20)).toBe(false);
    expect(checkAt(25)).toBe(true);
  });

  it('starts with the finished sample’s nodes, less its plot and frame', () => {
    const start = opened('slide-beam-start');
    const finished = opened('slide-beam');
    expect(start.nodes.map((node) => node.id)).toEqual(
      finished.nodes.map((node) => node.id).filter((id) => id !== 'plot'),
    );
    expect(start.frames).toEqual([]);
  });

  it('stays out of the Examples menu', () => {
    expect(domainSample('slide-beam-start')?.hidden).toBe(true);
  });
});
