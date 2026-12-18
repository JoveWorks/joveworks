/**
 * The built-in examples under Help → Examples, built in code against the
 * loaded catalogues. A domain's samples are saved NodeBook files instead
 * (`domainSamples.ts`); an example that belongs to one domain's catalogue
 * belongs there.
 *
 * **The pad-pressure study is built from base nodes only**, so it opens
 * with nothing loaded and carries no textbook content whatsoever. It shows
 * the core idea in its smallest form: an input set to a range, a whole
 * downstream graph becoming a series, and a plot with a threshold on it.
 *
 * **The belt lab is the graph already known to be right** — it is the golden
 * fixture of `test/belt-goldens.test.ts`, wired on a canvas instead of in a
 * test. It names formulas by id and supplies numbers, and it holds no expression
 * of any kind: the references are built from the catalogue *in memory*, so
 * without that catalogue loaded the sample is unavailable rather than embedded.
 * That is what makes "the editor degrades honestly" a mechanism
 * rather than an intention: there is nothing to degrade from, so no fixture
 * ever goes stale against the catalogue it was built from.
 */

import { parseUnit, type Unit } from '@joveworks/units';
import {
  DOCUMENT_SCHEMA_VERSION,
  formulaRef,
  loadDocument,
  type Catalogue,
  type Formula,
  type FormulaNode,
  type GraphDocument,
  type GraphNode,
  type InputNode,
  type MonteCarloGeneratorNode,
  type MonteCarloReceiverNode,
  type Output,
  type OutputNode,
  type Position,
  type ValueSpec,
} from '@joveworks/schema';

import { lookup } from './analysis';
import { edgeId, frameAround as frameAroundExact } from './document';
import { GAP as CANVAS_GRID_SIZE } from './layout-constants';
import { type AppLocale } from '../i18n';
import dutchText from './sample-translations.json';

const snapExampleCoordinate = (value: number): number =>
  Math.round(value / CANVAS_GRID_SIZE) * CANVAS_GRID_SIZE;

const at = (x: number, y: number): Position => ({
  x: snapExampleCoordinate(x),
  y: snapExampleCoordinate(y),
});

/**
 * `frameAround`, snapped to the canvas grid the same way every other example
 * frame is (`at`'s own snap) — its own top edge sits half a `GAP` above the
 * padding line for a title bar, which is not itself a grid multiple. The
 * right/bottom edge is left exactly where `frameAround` put it, since only a
 * frame's `position` needs grid alignment (`samples.test.ts`'s check), not
 * its `size`.
 */
function frameAround(
  id: string,
  title: string,
  nodes: readonly GraphNode[],
  padding?: number,
): ReturnType<typeof frameAroundExact> {
  const frame = frameAroundExact(id, title, nodes, padding);
  const x = snapExampleCoordinate(frame.position.x);
  const y = snapExampleCoordinate(frame.position.y);
  return {
    ...frame,
    position: { x, y },
    size: { width: frame.position.x + frame.size.width - x, height: frame.position.y + frame.size.height - y },
  };
}

function input(id: string, label: string, value: ValueSpec, position: Position): InputNode {
  return { kind: 'input', id, label, value, position };
}

function formulaNode(id: string, formula: Formula, position: Position): FormulaNode {
  return { kind: 'formula', id, formula: formulaRef(formula), position };
}

function output(id: string, label: string, spec: Output, position: Position): OutputNode {
  return { kind: 'output', id, label, output: spec, position };
}

function normalGenerator(
  id: string,
  label: string,
  mean: number,
  stddev: number,
  count: number,
  unit: Unit,
  position: Position,
): MonteCarloGeneratorNode {
  return { kind: 'monteCarloGenerator', id, label, distribution: 'normal', mean, stddev, count, unit, position };
}

/**
 * `min`/`max` here are only the fallback the node falls back to once its
 * wired `min`/`max` edge (`MIN_PORT`/`MAX_PORT`, `packages/schema/src/document.ts`)
 * is removed — a caller wiring both is free to pick any placeholder that
 * satisfies `min < max`.
 */
function uniformGenerator(
  id: string,
  label: string,
  min: number,
  max: number,
  count: number,
  unit: Unit,
  position: Position,
): MonteCarloGeneratorNode {
  return { kind: 'monteCarloGenerator', id, label, distribution: 'uniform', min, max, count, unit, position };
}

function receiver(id: string, label: string, sampleLimit: number, position: Position): MonteCarloReceiverNode {
  return { kind: 'monteCarloReceiver', id, label, sampleLimit, position };
}

function wire(from: string, to: string) {
  const [fromNode = '', fromPort = ''] = from.split('.');
  const [toNode = '', toPort = ''] = to.split('.');
  const endpoints = { from: { node: fromNode, port: fromPort }, to: { node: toNode, port: toPort } };
  return { id: edgeId(endpoints.from, endpoints.to), ...endpoints };
}

function document(
  id: string,
  title: string,
  nodes: readonly GraphNode[],
  edges: readonly { id: string; from: { node: string; port: string }; to: { node: string; port: string } }[],
  frames: GraphDocument['frames'] = [],
  marks: GraphDocument['marks'] = undefined,
): GraphDocument {
  return { schemaVersion: DOCUMENT_SCHEMA_VERSION, id, title, nodes, edges, frames, ...(marks === undefined ? {} : { marks }) };
}

/** Examples are templates, not student-authored content, so their visible
 * text follows the app language at the moment the template is opened. */
/**
 * An example in `locale`: its labels, frame titles, notes and captions looked
 * up in `table` (English → the locale's text), the built-in examples' own
 * Dutch table unless a domain's sample brings its own.
 */
export function localizeExample(
  value: GraphDocument,
  locale: AppLocale,
  table: Readonly<Record<string, string>> = dutchText as Readonly<Record<string, string>>,
): GraphDocument {
  if (locale === 'en') return value;
  const text = (english: string): string => table[english] ?? english;
  return {
    ...value,
    title: text(value.title),
    nodes: value.nodes.map((node) => ({
      ...node,
      ...(node.label === undefined ? {} : { label: text(node.label) }),
      ...(node.kind === 'input' && node.axisLabel !== undefined ? { axisLabel: text(node.axisLabel) } : {}),
      ...(node.kind === 'output' && node.caption !== undefined ? { caption: text(node.caption) } : {}),
    })),
    frames: value.frames.map((frame) => ({
      ...frame,
      title: text(frame.title),
      ...(frame.note === undefined ? {} : { note: text(frame.note) }),
    })),
  };
}

/** Every id present in the loaded catalogues? A sample needs all of its own. */
export function provides(catalogues: readonly Catalogue[], ids: readonly string[]): boolean {
  return ids.every((id) => lookup(catalogues, id) !== undefined);
}

// --- base nodes only: a sweep and a plot -------------------------------------

const PAD = ['base.math.multiply', 'base.math.divide'] as const;

/**
 * Pressure under a rectangular pad, swept over its width.
 *
 * `p = F / (w · L)` is the definition of pressure rather than anything a book
 * numbers, which is deliberate: a demo fixture must not be a catalogue formula
 * (CLAUDE.md), and this one is assembled from `multiply` and `divide` on the
 * canvas anyway. What it demonstrates is one range input, and everything
 * downstream of it is a series with no rewiring.
 */
export function padPressure(catalogues: readonly Catalogue[], locale: AppLocale = 'en'): GraphDocument | undefined {
  const multiply = lookup(catalogues, 'base.math.multiply');
  const divide = lookup(catalogues, 'base.math.divide');
  if (multiply === undefined || divide === undefined) return undefined;

  const mm = parseUnit('mm');
  const stress = parseUnit('Pa');

  const nodes: GraphNode[] = [
    { ...input('F', 'Pad load F', { kind: 'slider', value: 12, min: 5, max: 20, unit: parseUnit('kN') }, at(0, 0)), exposeInNotebook: true },
    { ...input('L', 'Pad length L', { kind: 'slider', value: 40, min: 20, max: 80, unit: mm }, at(0, 150)), exposeInNotebook: true },
    {
      ...input('w', 'Pad width w', { kind: 'linear', start: 10, stop: 60, points: 26, unit: mm }, at(0, 300)),
      axisLabel: 'pad width w',
    },

    formulaNode('area', multiply, at(340, 220)),
    formulaNode('pressure', divide, at(680, 90)),

    output('p', 'Contact pressure p', { kind: 'print', unit: stress }, at(1020, 0)),
    output(
      'p_check',
      'Pressure within the bearing limit',
      { kind: 'check', comparison: '<=', threshold: { value: 2_000_000, unit: stress } },
      at(1020, 170),
    ),
    output(
      'p_plot',
      'Pressure against pad width',
      { kind: 'plot', x: 'w', threshold: { value: 2_000_000, unit: stress }, unit: stress },
      at(1020, 340),
    ),
  ];

  const edges = [
    wire('w.value', 'area.b'),
    wire('L.value', 'area.a'),
    wire('F.value', 'pressure.a'),
    wire('area.product', 'pressure.b'),
    wire('pressure.quotient', 'p.value'),
    wire('pressure.quotient', 'p_check.value'),
    wire('pressure.quotient', 'p_plot.value'),
  ];

  const frames = [
    {
      id: 'sizing',
      title: 'Pad sizing',
      note:
        'The authored case starts at a 12 kN load and 40 mm pad length. Use the controls below ' +
        'to test those assumptions while pad width remains the 10 to 60 mm sweep; ' +
        'the pressure limit is 2 MPa.',
      position: at(960, -80),
      size: { width: 400, height: 620 },
    },
  ];

  const withFrames = nodes.map((node) =>
    node.kind === 'output' ? { ...node, frameId: 'sizing' } : node,
  );

  return localizeExample(document('pad-pressure', 'Pad pressure sweep', withFrames, edges, frames), locale);
}

// --- a plain-language decision example, for demonstrations ------------------

/**
 * A deliberately familiar version of the pad-pressure study. It gives a
 * sponsor, partner, or first-time visitor one question to follow: how wide
 * must a temporary platform be before it stays within the agreed floor-load
 * limit? The graph uses only public base nodes, so it is always available and
 * does not expose catalogue or textbook content.
 */
export function platformFootprint(catalogues: readonly Catalogue[], locale: AppLocale = 'en'): GraphDocument | undefined {
  const multiply = lookup(catalogues, 'base.math.multiply');
  const divide = lookup(catalogues, 'base.math.divide');
  if (multiply === undefined || divide === undefined) return undefined;

  const mm = parseUnit('mm');
  const stress = parseUnit('Pa');
  const nodes: GraphNode[] = [
    { ...input('load', 'Equipment load', { kind: 'slider', value: 12, min: 5, max: 20, unit: parseUnit('kN') }, at(0, 0)), exposeInNotebook: true },
    { ...input('length', 'Platform length', { kind: 'slider', value: 1000, min: 500, max: 2000, unit: mm }, at(0, 150)), exposeInNotebook: true },
    {
      ...input('width', 'Platform width to compare', { kind: 'linear', start: 200, stop: 1200, points: 26, unit: mm }, at(0, 300)),
      axisLabel: 'platform width',
    },

    formulaNode('footprint', multiply, at(340, 220)),
    { ...formulaNode('floor_pressure', divide, at(680, 90)), label: 'floor pressure' },

    output('pressure', 'Pressure on the floor', { kind: 'print', unit: stress }, at(1020, 0)),
    output(
      'safe',
      'Within the agreed floor-load limit',
      { kind: 'check', comparison: '<=', threshold: { value: 20_000, unit: stress } },
      at(1020, 170),
    ),
    output(
      'decision_plot',
      'How width changes the floor pressure',
      { kind: 'plot', x: 'width', threshold: { value: 20_000, unit: stress }, unit: stress },
      at(1020, 340),
    ),
  ];
  const edges = [
    wire('width.value', 'footprint.b'),
    wire('length.value', 'footprint.a'),
    wire('load.value', 'floor_pressure.a'),
    wire('footprint.product', 'floor_pressure.b'),
    wire('floor_pressure.quotient', 'pressure.value'),
    wire('floor_pressure.quotient', 'safe.value'),
    wire('floor_pressure.quotient', 'decision_plot.value'),
  ];
  const frames = [
    {
      id: 'decision',
      title: 'A decision at a glance',
      note:
        'The authored case starts at a 12 kN equipment load and 1000 mm platform length. ' +
        'Use the controls below to see the value, check, and chart update together; ' +
        'the width sweep and agreed floor-load threshold remain fixed.',
      position: at(960, -80),
      size: { width: 430, height: 620 },
    },
  ];
  const withFrames = nodes.map((node) =>
    node.kind === 'output' ? { ...node, frameId: 'decision' } : node,
  );

  return localizeExample(document('platform-footprint', 'Choose a safe platform size', withFrames, edges, frames), locale);
}

// --- Monte Carlo: a clearance-fit stack-up ------------------------------------

/**
 * The classic tolerance stack-up, on a real ISO 286 fit rather than two
 * hand-picked ± numbers. A nominal Ø20 mm hole/shaft pair, each toleranced by
 * a chosen letter and IT grade (H7 for the hole, g6 for the shaft — an easy
 * running clearance fit), is looked up once per feature — both its `lower`
 * and `upper` limit deviation, as the two outputs of one node — through
 * `base.iso286.hole-deviation`/`base.iso286.shaft-deviation`
 * (`packages/nodes/src/iso286.ts`), each added back onto the nominal
 * diameter and wired straight into a *uniform* generator's
 * `min`/`max` ports (`MIN_PORT`/`MAX_PORT`, wireable-with-typed-default the
 * same way `CompareNode.threshold` is — `packages/kernel/src/graph.ts`'s
 * `monteCarloGenerator` branch). A uniform draw across the standard's hard
 * bounds is the honest read of what ISO 286 actually promises — a normal
 * draw would need a σ this graph has no standard to derive from a nominal
 * size and tolerance class alone.
 *
 * Their clearance is still the two draws subtracted trial by trial, not one
 * worst-case subtraction: two independent generators, `hole` and `shaft`,
 * feed a `subtract` node directly. Every Monte Carlo generator's axis shares
 * one trial identity (`packages/kernel/src/graph.ts`'s `Resolution.axes` doc
 * comment), so the two combine sample-for-sample rather than broadcasting
 * into their cross-product grid the way two ordinary independent sweeps
 * would (`series.ts`'s `unionAxes`) — a 1,000-sample pairing, not a
 * 1,000,000-cell grid.
 */
export function monteCarloClearance(catalogues: readonly Catalogue[], locale: AppLocale = 'en'): GraphDocument | undefined {
  const subtract = lookup(catalogues, 'base.math.subtract');
  const add = lookup(catalogues, 'base.math.add');
  const holeDeviation = lookup(catalogues, 'base.iso286.hole-deviation');
  const shaftDeviation = lookup(catalogues, 'base.iso286.shaft-deviation');
  if (subtract === undefined || add === undefined || holeDeviation === undefined || shaftDeviation === undefined) {
    return undefined;
  }

  const mm = parseUnit('mm');
  const categorical = (value: string): ValueSpec => ({ kind: 'categorical', value });

  const fitNodes: GraphNode[] = [
    input('nominal_d', 'Nominal diameter', { kind: 'scalar', value: 20, unit: mm }, at(0, -260)),
    input('hole_letter', 'Hole tolerance position', categorical('H'), at(0, -180)),
    input('hole_grade', 'Hole IT grade', categorical('7'), at(0, -100)),
    input('shaft_letter', 'Shaft tolerance position', categorical('g'), at(0, 20)),
    input('shaft_grade', 'Shaft IT grade', categorical('6'), at(0, 100)),

    // Both limit deviations off the same lookup, at once — one node per
    // feature, not one per bound.
    formulaNode('hole_fit', holeDeviation, at(340, -180)),
    formulaNode('shaft_fit', shaftDeviation, at(340, 60)),

    formulaNode('hole_min', add, at(680, -220)),
    formulaNode('hole_max', add, at(680, -100)),
    formulaNode('shaft_min', add, at(680, 60)),
    formulaNode('shaft_max', add, at(680, 180)),
  ];

  const stackUpNodes: GraphNode[] = [
    uniformGenerator('hole', 'Hole diameter', 19.98, 20.04, 1000, mm, at(1020, -140)),
    uniformGenerator('shaft', 'Shaft diameter', 19.95, 20, 1000, mm, at(1020, 60)),

    formulaNode('clearance', subtract, at(1360, -40)),

    output('out_clearance', 'Clearance', { kind: 'print', unit: mm, figures: 4 }, at(1700, -140)),
    output(
      'out_positive',
      'Clearance stays positive (no interference)',
      { kind: 'check', comparison: '>=', threshold: { value: 0, unit: mm } },
      at(1700, 40),
    ),
  ];

  const distributionNodes: GraphNode[] = [receiver('watch', 'Clearance distribution', 1000, at(1700, 220))];

  const nodes: GraphNode[] = [...fitNodes, ...stackUpNodes, ...distributionNodes];

  const edges = [
    wire('nominal_d.value', 'hole_fit.diameter'),
    wire('nominal_d.value', 'shaft_fit.diameter'),
    wire('hole_letter.value', 'hole_fit.letter'),
    wire('hole_grade.value', 'hole_fit.grade'),
    wire('shaft_letter.value', 'shaft_fit.letter'),
    wire('shaft_grade.value', 'shaft_fit.grade'),

    wire('nominal_d.value', 'hole_min.a'),
    wire('hole_fit.lower', 'hole_min.b'),
    wire('nominal_d.value', 'hole_max.a'),
    wire('hole_fit.upper', 'hole_max.b'),
    wire('nominal_d.value', 'shaft_min.a'),
    wire('shaft_fit.lower', 'shaft_min.b'),
    wire('nominal_d.value', 'shaft_max.a'),
    wire('shaft_fit.upper', 'shaft_max.b'),

    wire('hole_min.sum', 'hole.min'),
    wire('hole_max.sum', 'hole.max'),
    wire('shaft_min.sum', 'shaft.min'),
    wire('shaft_max.sum', 'shaft.max'),

    wire('hole.value', 'clearance.a'),
    wire('shaft.value', 'clearance.b'),
    wire('clearance.difference', 'out_clearance.value'),
    wire('clearance.difference', 'out_positive.value'),
    wire('clearance.difference', 'watch.sample'),
  ];

  // Three sections: picking the fit, the stack-up's numbers, and —
  // separately — the receiver that watches them accumulate. Different
  // content, different note, so a student can read "which fit is this",
  // "what the calculation says" and "what playback shows" as three distinct
  // claims rather than one frame doing all three jobs.
  const frames = [
    {
      ...frameAround('fit', 'Pick an ISO fit', fitNodes),
      note:
        'A Ø20 mm hole and shaft, each toleranced by an ISO 286 letter and IT grade — H7 for the hole, g6 for the shaft, an easy running clearance fit. Looking up each feature’s lower and upper limit deviation and adding it back onto the nominal diameter gives the hard bounds the two generators on the right draw uniformly across — change a letter or grade here and both redraw from the standard, not from a hand-typed ± number.',
    },
    {
      ...frameAround('stack-up', 'Clearance-fit stack-up', stackUpNodes),
      note:
        'The hole and shaft each vary from part to part within their ISO-fit bounds. Their clearance is the two draws subtracted trial by trial, not one worst-case subtraction — the value and interference check both read that same difference.',
    },
    {
      ...frameAround('distribution', 'Watch it converge', distributionNodes),
      note:
        'Press play and watch the samples accumulate and the mean converge — a single worst-case subtraction would miss how rarely the extremes actually coincide.',
    },
  ];

  const withFrames = nodes.map((node) => {
    if (fitNodes.some((candidate) => candidate.id === node.id)) return { ...node, frameId: 'fit' };
    if (stackUpNodes.some((candidate) => candidate.id === node.id)) return { ...node, frameId: 'stack-up' };
    return { ...node, frameId: 'distribution' };
  });

  return localizeExample(
    document('monte-carlo-clearance', 'Clearance-fit stack-up', withFrames, edges, frames),
    locale,
  );
}

// --- reliability: load against strength --------------------------------------

/** A complete public reliability report built only from the base catalogue. */
export function reliabilityLoadStrength(catalogues: readonly Catalogue[], locale: AppLocale = 'en'): GraphDocument | undefined {
  const subtract = lookup(catalogues, 'base.math.subtract');
  if (subtract === undefined) return undefined;
  const stress = parseUnit('N/mm²');
  const count = 2_000;
  const nodes: GraphNode[] = [
    { kind: 'monteCarloGenerator', id: 'load', label: 'Applied stress', distribution: 'lognormal', mean: 180, stddev: 25, count, unit: stress, position: at(0, 0) },
    { kind: 'monteCarloGenerator', id: 'strength', label: 'Material strength', distribution: 'lognormal', mean: 260, stddev: 30, count, unit: stress, position: at(0, 220) },
    formulaNode('margin', subtract, at(360, 100)),
    { kind: 'compare', id: 'margin_verdict', label: 'Margin verdict', comparison: '>=', threshold: { value: 0, unit: stress }, position: at(700, 0) },
    { kind: 'statistic', id: 'running_pf', label: 'Running failure probability', statistic: 'probability', match: 'fail', running: true, position: at(700, 220) },
    output('margin_check', 'Strength exceeds load', { kind: 'check', comparison: '>=', threshold: { value: 0, unit: stress } }, at(1040, 0)),
    output('margin_distribution', 'Strength margin distribution', { kind: 'distribution', view: 'histogram', percentiles: [5, 50, 95], fit: true }, at(1040, 180)),
    output('reliability', 'Reliability report', { kind: 'reliability', checks: ['margin_check'], confidence: 0.95 }, at(1040, 360)),
    output('convergence', 'Failure probability convergence', { kind: 'plot', x: 'load' }, at(1040, 540)),
  ];
  const edges = [
    wire('strength.value', 'margin.a'),
    wire('load.value', 'margin.b'),
    wire('margin.difference', 'margin_verdict.value'),
    wire('margin_verdict.verdict', 'running_pf.value'),
    wire('load.value', 'running_pf.along'),
    wire('margin.difference', 'margin_check.value'),
    wire('margin.difference', 'margin_distribution.value'),
    wire('running_pf.result', 'convergence.value'),
  ];
  const reportOutputs = nodes.filter((node): node is OutputNode => node.kind === 'output');
  const frame = {
    ...frameAround('report', 'Load against strength', reportOutputs, 50),
    note: 'The histogram shows the margin distribution; Pf, its interval and beta state the reliability, and the running estimate shows whether the sample count was enough.',
  };
  const withFrame = nodes.map((node) => node.kind === 'output' ? { ...node, frameId: 'report' } : node);
  return localizeExample(document('reliability-load-strength', 'Load against strength — reliability', withFrame, edges, [frame]), locale);
}

// --- the belt lab, which needs its catalogue ---------------------------------

/**
 * The assignment, exactly as `test/belt-goldens.test.ts` states it — numbers,
 * which carry no citation and are safe here. `d_dg` is 400 mm where the
 * assignment text says 420; that is a defect in the source material, recorded
 * rather than quietly corrected.
 */
const ASSIGNMENT: readonly (readonly [string, string, number, string])[] = [
  ['P', 'Motor rating P', 2200, 'W'],
  ['K_A', 'Application factor K_A', 1.4, ''],
  ['d_dk', 'Small pulley d_dk', 90, 'mm'],
  ['d_dg', 'Large pulley d_dg', 400, 'mm'],
  ['eprime', "Provisional shaft distance e'", 700, 'mm'],
  ['P_N', 'Rated power P_N', 2300, 'W'],
  ['U_z', 'Power increment U_z', 270, 'W'],
  ['c_1', 'Angle factor c_1', 0.98, ''],
  ['c_2', 'Length factor c_2', 1.08, ''],
  ['zz', 'Pulleys passed z', 2, ''],
  ['n', 'Motor speed n', 1500, 'rpm'],
  ['L_d', 'Stock belt length L_d', 2187, 'mm'],
];

/** The catalogue records the belt lab needs, by id. */
export const BELT_LAB_FORMULAS = [
  'base.math.multiply',
  'rm.16.19A',
  'rm.16.23',
  'rm.16.22',
  'rm.16.29',
  'rm.16.36',
  'rm.16.37',
] as const;

/**
 * The belt lab as a canvas graph: `Lab_belt.ipynb`, whose eleven reproducible
 * golden values `test/belt-goldens.test.ts` checks the kernel against.
 *
 * β₁ is absent for the reason it is absent from the test — `rm.16.24A` is
 * quarantined until its wrap-angle unit tag is confirmed. Drag it in from
 * the palette and the node says so; that is the quarantine gate, visible.
 */
export function beltLab(catalogues: readonly Catalogue[], locale: AppLocale = 'en'): GraphDocument | undefined {
  if (!provides(catalogues, BELT_LAB_FORMULAS)) return undefined;
  const formula = (id: string): Formula => lookup(catalogues, id) as Formula;

  const nodes: GraphNode[] = [
    ...ASSIGNMENT.map(([id, label, value, unit], i) =>
      input(id, label, { kind: 'scalar', value, unit: parseUnit(unit) }, at(0, i * 110)),
    ),

    formulaNode('Pprime', formula('base.math.multiply'), at(380, 0)),
    formulaNode('ratio', formula('rm.16.19A'), at(380, 220)),
    formulaNode('theoretical', formula('rm.16.23'), at(380, 440)),
    formulaNode('shaft', formula('rm.16.22'), at(380, 660)),
    formulaNode('belts', formula('rm.16.29'), at(380, 880)),
    formulaNode('speed', formula('rm.16.36'), at(380, 1100)),
    formulaNode('bending', formula('rm.16.37'), at(760, 1100)),

    output('out_i', 'Transmission ratio i', { kind: 'print' }, at(1120, 0)),
    output('out_Pprime', "Design power P'", { kind: 'print', unit: parseUnit('W') }, at(1120, 150)),
    output('out_Lprime', "Theoretical belt length L'", { kind: 'print', unit: parseUnit('mm') }, at(1120, 300)),
    output('out_e', 'Shaft distance e', { kind: 'print', unit: parseUnit('mm') }, at(1120, 450)),
    output('out_z', 'Belts required z', { kind: 'print' }, at(1120, 600)),
    output('out_v', 'Belt speed v', { kind: 'print', unit: parseUnit('m/s') }, at(1120, 750)),
    output('out_f_B', 'Bending frequency f_B', { kind: 'print', unit: parseUnit('Hz') }, at(1120, 900)),
  ];

  const edges = [
    wire('P.value', 'Pprime.a'),
    wire('K_A.value', 'Pprime.b'),

    wire('d_dg.value', 'ratio.d_dg'),
    wire('d_dk.value', 'ratio.d_dk'),

    wire('eprime.value', 'theoretical.eprime'),
    wire('d_dg.value', 'theoretical.d_dg'),
    wire('d_dk.value', 'theoretical.d_dk'),

    wire('L_d.value', 'shaft.L_d'),
    wire('d_dg.value', 'shaft.d_dg'),
    wire('d_dk.value', 'shaft.d_dk'),

    wire('Pprime.product', 'belts.Pprime'),
    wire('P_N.value', 'belts.P_N'),
    wire('U_z.value', 'belts.U_z'),
    wire('c_1.value', 'belts.c_1'),
    wire('c_2.value', 'belts.c_2'),

    // The lab drives the belt over the small pulley: d_w is d_dk.
    wire('d_dk.value', 'speed.d_w'),
    wire('n.value', 'speed.n'),

    wire('speed.v', 'bending.v'),
    wire('zz.value', 'bending.zz'),
    wire('L_d.value', 'bending.L_d'),

    wire('ratio.i', 'out_i.value'),
    wire('Pprime.product', 'out_Pprime.value'),
    wire('theoretical.Lprime', 'out_Lprime.value'),
    wire('shaft.e', 'out_e.value'),
    wire('belts.z', 'out_z.value'),
    wire('speed.v', 'out_v.value'),
    wire('bending.f_B', 'out_f_B.value'),
  ];

  const frames = [
    {
      id: 'results',
      title: 'Belt drive results',
      note:
        'The lab assignment: a 2.2 kW motor at 1500 rpm, 90 mm and 400 mm pulleys, 700 mm ' +
        'provisional shaft distance, on a 2187 mm stock belt. These are the values the course ' +
        'notebook records.',
      position: at(1060, -80),
      size: { width: 420, height: 1120 },
    },
  ];

  const withFrames = nodes.map((node) =>
    node.kind === 'output' ? { ...node, frameId: 'results' } : node,
  );

  return localizeExample(document('belt-lab', 'Belt lab', withFrames, edges, frames), locale);
}

// --- cylindrical press fit, from PressFit1_TD.ipynb -------------------------

/** The restricted records used by the first press-fit notebook. */
export const PRESSFIT_LAB_FORMULAS = [
  'rm.12.5.helper-a', 'rm.12.5.helper-b', 'rm.12.8.helper-a', 'rm.12.8',
  'rm.12.9', 'rm.12.9.helper-a', 'rm.12.12', 'rm.12.13', 'rm.12.14',
  'rm.12.15', 'rm.12.16A', 'rm.12.16B.hollow', 'rm.12.17', 'rm.12.18',
  'rm.12.19', 'rm.12.20.helper-a',
] as const;

/**
 * The worked cylindrical press-fit calculation from `PressFit1_TD.ipynb`.
 * Inputs use the stated dimensions and material data; the result is a fit and
 * tolerance window, not a formula embedded in this public editor package.
 */
export function pressfitLab(catalogues: readonly Catalogue[], locale: AppLocale = 'en'): GraphDocument | undefined {
  if (!provides(catalogues, PRESSFIT_LAB_FORMULAS)) return undefined;
  const formula = (id: string): Formula => lookup(catalogues, id) as Formula;
  const stress = parseUnit('N/mm²');
  const um = parseUnit('µm');

  const values: readonly (readonly [string, string, number, string])[] = [
    ['D_Ii', 'Hub bore D_Ii', 60, 'mm'], ['D_F', 'Fit diameter D_F', 100, 'mm'],
    ['D_Uu', 'Hub outside diameter D_Uu', 160, 'mm'], ['l_F', 'Fit length l_F', 50, 'mm'],
    ['F_t', 'Tangential load F_t', 0, 'N'], ['F_l', 'Longitudinal load F_l', 5000, 'N'],
    ['K_A', 'Load factor K_A', 2, ''], ['S_S', 'Slip safety S_S', 1.75, ''],
    ['mu', 'Friction coefficient μ', 0.07, ''], ['E_U', "Hub Young's modulus E_U", 210000, 'N/mm²'],
    ['E_I', "Shaft Young's modulus E_I", 210000, 'N/mm²'], ['nu_U', "Hub Poisson ratio ν_U", 0.3, ''],
    ['nu_I', "Shaft Poisson ratio ν_I", 0.3, ''], ['Rz_UI', 'Hub roughness Rz_UI', 6.3, 'µm'],
    ['Rz_Iu', 'Shaft roughness Rz_Iu', 4, 'µm'], ['R_eU', 'Hub yield strength R_eU', 220.9, 'N/mm²'],
    ['R_eI', 'Shaft yield strength R_eI', 328.3, 'N/mm²'], ['S_pU', 'Hub plastic safety S_pU', 1.15, ''],
    ['S_pI', 'Shaft plastic safety S_pI', 1.15, ''],
  ];

  const nodes: GraphNode[] = [
    ...values.map(([id, label, value, unit], index) => input(id, label, { kind: 'scalar', value, unit: parseUnit(unit) }, at(0, index * 82))),
    formulaNode('F_res', formula('rm.12.8.helper-a'), at(310, 360)),
    formulaNode('F_S', formula('rm.12.8'), at(570, 360)),
    formulaNode('A_F', formula('rm.12.9.helper-a'), at(310, 80)),
    formulaNode('p_Fmin', formula('rm.12.9'), at(830, 250)),
    formulaNode('Q_U', formula('rm.12.5.helper-a'), at(310, 680)),
    formulaNode('Q_I', formula('rm.12.5.helper-b'), at(310, 820)),
    formulaNode('K', formula('rm.12.12'), at(570, 760)),
    formulaNode('Z_min', formula('rm.12.13'), at(1090, 250)),
    formulaNode('G', formula('rm.12.14'), at(570, 1050)),
    formulaNode('S_nmin', formula('rm.12.15'), at(1350, 250)),
    formulaNode('p_FmaxU', formula('rm.12.16A'), at(830, 620)),
    formulaNode('p_FmaxI', formula('rm.12.16B.hollow'), at(830, 780)),
    formulaNode('Z_max', formula('rm.12.17'), at(1090, 620)),
    formulaNode('S_nmax', formula('rm.12.18'), at(1350, 620)),
    formulaNode('P_T', formula('rm.12.19'), at(1610, 440)),
    formulaNode('T_B', formula('rm.12.20.helper-a'), at(1870, 440)),
    output('out_F_S', 'Resulting design force F_S', { kind: 'print', unit: parseUnit('N') }, at(1610, 80)),
    output('out_p_Fmin', 'Minimum contact pressure p_Fmin', { kind: 'print', unit: stress }, at(1610, 180)),
    output('out_S_nmin', 'Minimum interference S_nmin', { kind: 'print', unit: um }, at(2130, 80)),
    output('out_p_FmaxU', 'Maximum hub pressure p_Fmax', { kind: 'print', unit: stress }, at(1610, 620)),
    output('out_S_nmax', 'Maximum interference S_nmax', { kind: 'print', unit: um }, at(2130, 620)),
    output('out_P_T', 'Permissible fit tolerance P_T', { kind: 'print', unit: um }, at(2130, 440)),
    output('out_T_B', 'Hub tolerance share T_B', { kind: 'print', unit: um }, at(2130, 540)),
  ];

  const wires: readonly (readonly [string, string])[] = [
    ['F_t.value', 'F_res.F_t'], ['F_l.value', 'F_res.F_l'], ['S_S.value', 'F_S.S_S'], ['K_A.value', 'F_S.K_A'], ['F_res.F_res', 'F_S.F_res'],
    ['D_F.value', 'A_F.D_F'], ['l_F.value', 'A_F.l_F'], ['F_S.F_S', 'p_Fmin.F_S'], ['A_F.A_F', 'p_Fmin.A_F'], ['mu.value', 'p_Fmin.mu'],
    ['D_F.value', 'Q_U.D_F'], ['D_Uu.value', 'Q_U.D_Uu'], ['D_Ii.value', 'Q_I.D_Ii'], ['D_F.value', 'Q_I.D_F'],
    ['E_U.value', 'K.E_U'], ['E_I.value', 'K.E_I'], ['Q_I.Q_I', 'K.Q_I'], ['nu_I.value', 'K.nu_I'], ['Q_U.Q_U', 'K.Q_U'], ['nu_U.value', 'K.nu_U'],
    ['p_Fmin.p_Fmin', 'Z_min.p_Fmin'], ['D_F.value', 'Z_min.D_F'], ['E_U.value', 'Z_min.E_U'], ['K.K', 'Z_min.K'],
    ['Rz_UI.value', 'G.Rz_UI'], ['Rz_Iu.value', 'G.Rz_Iu'], ['Z_min.Z_min', 'S_nmin.Z_min'], ['G.G', 'S_nmin.G'],
    ['R_eU.value', 'p_FmaxU.R_eU'], ['S_pU.value', 'p_FmaxU.S_pU'], ['Q_U.Q_U', 'p_FmaxU.Q_U'],
    ['R_eI.value', 'p_FmaxI.R_eI'], ['S_pI.value', 'p_FmaxI.S_pI'], ['Q_I.Q_I', 'p_FmaxI.Q_I'],
    ['p_FmaxU.p_Fmax', 'Z_max.p_Fmax'], ['D_F.value', 'Z_max.D_F'], ['E_U.value', 'Z_max.E_U'], ['K.K', 'Z_max.K'],
    ['Z_max.Z_max', 'S_nmax.Z_max'], ['G.G', 'S_nmax.G'], ['S_nmax.S_nmax', 'P_T.S_nmax'], ['S_nmin.S_nmin', 'P_T.S_nmin'], ['P_T.P_T', 'T_B.P_T'],
    ['F_S.F_S', 'out_F_S.value'], ['p_Fmin.p_Fmin', 'out_p_Fmin.value'], ['S_nmin.S_nmin', 'out_S_nmin.value'], ['p_FmaxU.p_Fmax', 'out_p_FmaxU.value'], ['S_nmax.S_nmax', 'out_S_nmax.value'], ['P_T.P_T', 'out_P_T.value'], ['T_B.T_B', 'out_T_B.value'],
  ];
  const edges = wires.map(([from, to]) => wire(from, to));
  const frames = [{ id: 'pressfit-results', title: 'Cylindrical press-fit results', note: 'The PressFit1 lab derives the required interference and permissible tolerance window for a 100 mm fit. The source omits F_res’s tag; R&M sign-off declares it a force in N.', position: at(1560, -60), size: { width: 860, height: 800 } }];
  const withFrames = nodes.map((node) => node.kind === 'output' ? { ...node, frameId: 'pressfit-results' } : node);
  return localizeExample(document('pressfit-lab', 'Cylindrical press-fit lab', withFrames, edges, frames), locale);
}
