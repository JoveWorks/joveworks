/**
 * The photography domain's sample NodeBooks (`samples/`), opened the way the
 * Examples menu opens them (`packages/editor/src/model/domainSamples.ts`).
 * A sample is a saved file, so it pins its formulas' hashes: if a record in
 * `catalogues/photography.json` changes, the sample has to be saved again,
 * and these tests say so. The editor's own modules are reached by relative
 * path, as the shafts domain's tests reach them.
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

describe('the photography samples in the Examples menu', () => {
  it('lists three under a Photography heading, and keeps the wildlife comparison out', () => {
    const section = domainSampleSections(catalogues, 'en').find(({ domain }) => domain === 'photography');
    expect(section?.heading).toBe('Photography');
    expect(section?.samples.map(({ id }) => id).sort()).toEqual(['aperture-decision', 'depth-of-field', 'zoom-depth-of-field']);
    expect(domainSampleSections(catalogues, 'nl').find(({ domain }) => domain === 'photography')?.heading).toBe('Fotografie');
    expect(domainSample('wildlife-camera-comparison')?.hidden).toBe(true);
  });

  it('brings a tour for each', () => {
    for (const id of ['aperture-decision', 'depth-of-field', 'zoom-depth-of-field', 'wildlife-camera-comparison']) {
      expect(domainSample(id)?.tour?.title, id).toBeDefined();
    }
  });
});

describe('the wildlife camera comparison', () => {
  it('opens the wildlife camera comparison from the bundled public catalogue', () => {
    const example = opened('wildlife-camera-comparison');
    expect(example).toBeDefined();
    expect(example?.id).toBe('wildlife-camera-comparison');
    expect(example?.nodes).toHaveLength(35);
    expect(example?.edges).toHaveLength(54);
    expect(example?.frames.map((frame) => frame.note)).toHaveLength(2);

    const analysis = analyse(example as GraphDocument, catalogues);
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);
  });
});

describe('the depth-of-field study', () => {
  it('evaluates its 5 × 5 grid and crosses the depth-of-field threshold', () => {
    const document = opened('depth-of-field');
    expect(document).toBeDefined();
    const analysis = analyse(document as NonNullable<typeof document>, catalogues);

    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);

    const dof = analysis.evaluation?.values.get('dof.DoF');
    expect(dof?.kind).toBe('numeric');
    const depths = dof?.kind === 'numeric' ? dof.data.map((value) => fromCanonical(value, parseUnit('m'))) : [];
    expect(depths).toHaveLength(25);
    // Every point stays within the near/far-limit formula's own domain
    // (s < H) — the whole grid is a valid reading, not merely 25 numbers.
    expect(depths.every((value) => Number.isFinite(value) && value > 0)).toBe(true);
    expect(Math.min(...depths)).toBeCloseTo(0.031, 3);
    expect(Math.max(...depths)).toBeCloseTo(6.763, 3);

    const outputs = analysis.evaluation?.outputs ?? [];
    // A mixed pass/fail, like the milling study above: worth demonstrating
    // the shaded Feasibility output precisely because it is not uniform.
    const feasible = outputs.find((entry) => entry.nodeId === 'out_feasible');
    expect(feasible?.kind).toBe('feasibility');
    if (feasible?.kind !== 'feasibility') throw new Error('missing feasibility output');
    expect(feasible.mask).toHaveLength(25);
    expect(feasible.mask.some(Boolean)).toBe(true);
    expect(feasible.mask.some((value) => !value)).toBe(true);

    const table = outputs.find((entry) => entry.nodeId === 'out_table');
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') throw new Error('missing depth-of-field table');
    expect(table.axes.map((axis) => axis.id)).toEqual(['f', 'N']);
  });
});

describe('the zoom-lens depth-of-field study', () => {
  it('reads the widest aperture off the lens\'s own bands, one per focal length', () => {
    const document = opened('zoom-depth-of-field');
    expect(document).toBeDefined();
    const analysis = analyse(document as NonNullable<typeof document>, catalogues);

    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);

    const aperture = analysis.evaluation?.values.get('aperture.y');
    const dof = analysis.evaluation?.values.get('dof.DoF');
    const depths = dof?.kind === 'numeric' ? dof.data.map((value) => fromCanonical(value, parseUnit('m'))) : [];
    // f = 100, 125, … 500 mm, against the lens's aperture bands in the sample.
    expect(aperture?.kind === 'numeric' ? aperture.data : undefined).toEqual([
      4.5, 4.5, 4.5, 5, 5, 5, 5, 5.6, 5.6, 5.6, 5.6, 6.3, 6.3, 6.3, 6.3, 7.1, 7.1,
    ]);
    expect(aperture?.kind === 'numeric' ? aperture.axes.map((axis) => axis.id) : undefined).toEqual(['f']);

    // The numbers `docs/examples/zoom-lens-depth-of-field.md` quotes, at 50 m.
    const at = (focal: number): number => Number((depths[(focal - 100) / 25] as number).toFixed(2));
    expect([at(100), at(200), at(300), at(400), at(450), at(475), at(500)]).toEqual([
      111.25, 18.54, 8.99, 5.65, 4.45, 4.5, 4.06,
    ]);

    const outputs = analysis.evaluation?.outputs ?? [];
    const plot = outputs.find((entry) => entry.nodeId === 'out_plot');
    if (plot?.kind !== 'plot') throw new Error('missing plot');
    expect(plot.x.axis.id).toBe('f');
    expect(document?.nodes.find((node) => node.id === 's')).toMatchObject({
      value: { kind: 'slider', min: 1, max: 75 },
      exposeInNotebook: true,
    });
  });
});

describe('the aperture decision', () => {
  it('selects the deepest f-stop that passes both depth and diffraction checks', () => {
    const document = opened('aperture-decision');
    expect(document).toBeDefined();
    const analysis = analyse(document as NonNullable<typeof document>, catalogues);

    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);

    const result = analysis.evaluation?.outputs.find((entry) => entry.nodeId === 'bestAperture');
    expect(result?.kind).toBe('bestDesign');
    if (result?.kind !== 'bestDesign') throw new Error('missing aperture decision');

    expect(result.feasibleCount).toBe(2);
    expect(result.winner?.at.map((entry) => [entry.axis.label, entry.value])).toEqual([
      ['aperture (f-number)', 11],
    ]);
    expect(result.winner?.governing?.checkId).toBe('sharpEnough');
  });
});
