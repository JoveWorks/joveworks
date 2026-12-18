/**
 * The belt lab, opened the way the editor opens it.
 *
 * `test/belt-goldens.test.ts` proves the kernel reproduces the notebook. This
 * proves the *editor's* path to the same numbers — sample builder, analysis,
 * output results — which is the path a student actually takes, and the one that
 * could quietly diverge from the test's hand-built document.
 *
 * The catalogue is not in this repository and never will be, so this skips
 * without `JOVEWORKS_CATALOGUE`, exactly as the goldens test does. What is asserted
 * here is numbers and ids; no expression appears.
 */

import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  catalogueFormatFromFileName,
  loadCatalogue,
  type Catalogue,
  type GraphDocument,
} from '@joveworks/schema';
import { fromCanonical, parseUnit } from '@joveworks/units';

import { analyse } from './analysis';
import { axisNaturesOf, inferPlotPanels, settlePlots } from './plot';
import { baseCatalogue, builtInCatalogues, bundledCatalogues } from './catalogues';
import { DEFAULT_ADVANCED_NODES } from './editorSettings';
import { availableDomainSamples } from './domainSamples';
import { GAP } from './layout-constants';
import {
  beltLab,
  monteCarloClearance,
  padPressure,
  platformFootprint,
  pressfitLab,
} from './samples';

const path = process.env['JOVEWORKS_CATALOGUE'];
const present = path !== undefined && path.length > 0 && existsSync(path);

const PUBLIC_CATALOGUES: readonly Catalogue[] = builtInCatalogues();
const CATALOGUES: readonly Catalogue[] = present
  ? [
      ...PUBLIC_CATALOGUES,
      loadCatalogue(
        readFileSync(path as string, 'utf8'),
        catalogueFormatFromFileName(path as string),
      ),
    ]
  : PUBLIC_CATALOGUES;
const catalogueFormulaIds = new Set(CATALOGUES.flatMap((catalogue) => catalogue.formulas.map((formula) => formula.id)));
const beltPresent = catalogueFormulaIds.has('rm.16.19A');
const pressfitPresent = catalogueFormulaIds.has('rm.12.8');

describe('the samples the editor opens with', () => {
  it('offers the pad sweep with nothing but the base library loaded', () => {
    expect(padPressure([baseCatalogue()])).toBeDefined();
  });

  it('renders example-owned text in the selected app language', () => {
    const example = padPressure([baseCatalogue()], 'nl');
    expect(example?.title).toBe('Pad druk vegen');
    expect(example?.nodes.find((node) => node.id === 'F')?.label).toBe('Padbelasting F');
  });

  it('withholds the belt lab until its catalogue is loaded, rather than embedding it', () => {
    expect(beltLab([baseCatalogue()])).toBeUndefined();
  });

  it('offers the Monte Carlo clearance stack-up with nothing but the base library loaded', () => {
    const example = monteCarloClearance([baseCatalogue()]);
    expect(example).toBeDefined();
    // Two independent generators — hole and shaft — feeding one `subtract`
    // node: they pair sample-by-sample rather than gridding (`ROADMAP.md`
    // #31), which is what makes wiring both straight in safe now.
    expect(example?.nodes.filter((node) => node.kind === 'monteCarloGenerator')).toHaveLength(2);
    expect(example?.nodes.some((node) => node.kind === 'monteCarloReceiver')).toBe(true);
  });

  it('wires the clearance example so the kernel evaluates it end to end', () => {
    const example = monteCarloClearance([baseCatalogue()]) as GraphDocument;
    const analysis = analyse(example, [baseCatalogue()]);
    expect(analysis.states.get('out_clearance') ?? 'ok').toBe('ok');
    expect(analysis.states.get('watch') ?? 'ok').toBe('ok');
  });

  // Beta gating (packages/editor/src/palette/advancedNodes.ts) only hides the
  // Monte Carlo palette entries when the "advanced nodes" preference is off
  // — it must never stop a document that already uses them from working.
  // `analyse` here is exactly what the editor and the NodeBook call to load
  // and render a document, and it never consults the preference, so this
  // stands in for "opens a cloud-supplied NodeBook with the setting off".
  it('still loads, evaluates, and renders a Monte Carlo sample with advanced nodes off (the beta default)', () => {
    expect(DEFAULT_ADVANCED_NODES).toBe(false);

    const example = monteCarloClearance([baseCatalogue()]) as GraphDocument;
    expect(example.nodes.some((node) => node.kind === 'monteCarloGenerator')).toBe(true);
    expect(example.nodes.some((node) => node.kind === 'monteCarloReceiver')).toBe(true);

    const analysis = analyse(example, [baseCatalogue()]);
    expect(analysis.message).toBeUndefined();
    expect(analysis.states.get('out_clearance') ?? 'ok').toBe('ok');
    expect(analysis.states.get('watch') ?? 'ok').toBe('ok');
  });

  it('exposes a curated set of sliders and evaluates every travel endpoint', () => {
    const examples = [
      padPressure(PUBLIC_CATALOGUES),
      platformFootprint(PUBLIC_CATALOGUES),
    ];
    const expected = [
      ['F', 'L'],
      ['load', 'length'],
    ];

    examples.forEach((example, exampleIndex) => {
      expect(example).toBeDefined();
      const exposed = (example?.nodes ?? []).filter(
        (node) => node.kind === 'input' && node.value.kind === 'slider' && node.exposeInNotebook === true,
      );
      expect(exposed.map((node) => node.id)).toEqual(expected[exampleIndex]);
      for (const slider of exposed) {
        if (slider.kind !== 'input' || slider.value.kind !== 'slider' || example === undefined) continue;
        for (const value of [slider.value.min, slider.value.max]) {
          const atEndpoint: GraphDocument = {
            ...example,
            nodes: example.nodes.map((node) =>
              node.id === slider.id && node.kind === 'input' && node.value.kind === 'slider'
                ? { ...node, value: { ...node.value, value } }
                : node,
            ),
          };
          expect(analyse(atEndpoint, PUBLIC_CATALOGUES).message).toBeUndefined();
        }
      }
    });
  });

  it('snaps example nodes and sections to the canvas grid', () => {
    const example = platformFootprint(PUBLIC_CATALOGUES);
    expect(example).toBeDefined();
    const aligned = (value: number): boolean => Number.isInteger(value / GAP);
    for (const node of example?.nodes ?? []) {
      expect(aligned(node.position.x)).toBe(true);
      expect(aligned(node.position.y)).toBe(true);
    }
    for (const frame of example?.frames ?? []) {
      expect(aligned(frame.position.x)).toBe(true);
      expect(aligned(frame.position.y)).toBe(true);
    }
  });
});

describe.runIf(beltPresent)('the belt lab through the editor', () => {
  it('reproduces the golden values of Lab_belt.ipynb', () => {
    const document = beltLab(CATALOGUES);
    expect(document).toBeDefined();
    const analysis = analyse(document as NonNullable<typeof document>, CATALOGUES);

    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);

    const shown = (nodeId: string): number => {
      const result = analysis.evaluation?.outputs.find((entry) => entry.nodeId === nodeId);
      if (result === undefined || result.kind !== 'value') throw new Error(`no output '${nodeId}'`);
      if (result.series.kind !== 'numeric') throw new Error(`'${nodeId}' is not numeric`);
      return fromCanonical(result.series.data[0] as number, result.unit);
    };

    // From the stored notebook outputs, at rel=1e-3 because they are 4 figures.
    const golden: readonly (readonly [string, number])[] = [
      ['out_i', 4.444],
      ['out_Pprime', 3080],
      ['out_Lprime', 2204],
      ['out_e', 691.3],
      ['out_z', 1.132],
      ['out_v', 7.069],
      ['out_f_B', 6.464],
    ];
    for (const [nodeId, expected] of golden) {
      expect(Math.abs(shown(nodeId) - expected) / expected, nodeId).toBeLessThan(1e-3);
    }
  });
});

describe.runIf(pressfitPresent)('the press-fit lab through the editor', () => {
  it('reproduces the values recorded by PressFit1_TD.ipynb', () => {
    const document = pressfitLab(CATALOGUES);
    expect(document).toBeDefined();
    const analysis = analyse(document as NonNullable<typeof document>, CATALOGUES);
    expect(analysis.message).toBeUndefined();
    expect([...analysis.states.values()].every((state) => state === 'ok')).toBe(true);

    const shown = (nodeId: string): number => {
      const result = analysis.evaluation?.outputs.find((entry) => entry.nodeId === nodeId);
      if (result === undefined || result.kind !== 'print' || result.series.kind !== 'numeric') {
        throw new Error(`no numeric output '${nodeId}'`);
      }
      return fromCanonical(result.series.data[0] as number, result.unit);
    };
    const golden: readonly (readonly [string, number])[] = [
      ['out_F_S', 17500], ['out_p_Fmin', 15.92], ['out_S_nmin', 41.64],
      ['out_p_FmaxU', 67.58], ['out_S_nmax', 150.1], ['out_P_T', 108.4], ['out_T_B', 65.05],
    ];
    for (const [nodeId, expected] of golden) {
      expect(Math.abs(shown(nodeId) - expected) / expected, nodeId).toBeLessThan(1e-3);
    }
  });
});

describe('the samples under plot inference', () => {
  const builders = [
    beltLab, monteCarloClearance, padPressure, platformFootprint, pressfitLab,
  ];
  // Every domain's sample NodeBooks too (`domainSamples.ts`), whose formulas are loaded.
  const opened = [
    ...builders.map((build) => build(CATALOGUES)),
    ...availableDomainSamples(CATALOGUES).map((sample) => sample.document('en')),
  ].filter((document): document is GraphDocument => document !== undefined);

  it.each(opened.map((document) => [document.id, document] as const))('%s opens and stays exactly as authored', (_id, document) => {
    const evaluation = analyse(document, CATALOGUES).evaluation;
    expect(evaluation).toBeDefined();
    const outputs = evaluation?.outputs ?? [];
    const natures = axisNaturesOf(document);
    const first = settlePlots(document, outputs, natures, undefined);
    expect(first.document).toBe(document);
    // The first settle never writes; the second, as after any edit, must not either.
    expect(settlePlots(document, outputs, natures, first.seen).document).toBe(document);
  });

  it('draws every sample plot with the type its author chose', () => {
    const drawn = Object.fromEntries(opened.flatMap((document) => {
      const outputs = analyse(document, CATALOGUES).evaluation?.outputs ?? [];
      const natures = axisNaturesOf(document);
      return outputs.flatMap((output) => output.kind === 'plot' && output.measures !== undefined
        ? [[`${document.id}/${output.nodeId}`, inferPlotPanels(natures, output.measures).map((panel) => panel.type).join(',')]]
        : []);
    }));
    expect(drawn).toMatchObject({
      'aperture-decision/diffractionPlot': 'line',
      'aperture-decision/dofPlot': 'line',
      'cantilever-hollow-sections/out_plot': 'heatmap',
      'depth-of-field/out_dof_plot': 'contour',
      'zoom-depth-of-field/out_plot': 'line',
      'milling-power-envelope/out_Q_plot': 'contour',
      'milling-power-envelope/out_P_plot': 'contour',
      'milling-power-envelope/out_M_plot': 'contour',
      'pad-pressure/p_plot': 'line',
      'platform-footprint/decision_plot': 'line',
    });
  });
});
