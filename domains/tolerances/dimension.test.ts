/**
 * The Toleranced dimension node and the `tolerance:` formulas, end to end:
 * the node read and written, evaluated through its class, and wired into the
 * chain, fit and distribution formulas of `catalogues/tolerances.yaml`. The
 * numbers are the drawn bearing stack the book works by hand in chapter 6.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { canConnect, evaluateDocument, valueAt, type Evaluation } from '@joveworks/kernel';
import {
  DOCUMENT_SCHEMA_VERSION,
  formulaRef,
  loadCatalogue,
  parseDocument,
  parseFormula,
  serializeDocument,
  serializeFormulaRef,
  type Catalogue,
  type GraphDocument,
  type JsonObject,
} from '@joveworks/schema';

import { chainSummary, TOLERANCES_CATALOGUE_ID, type ChainViewResult } from './kernel.js';

const catalogue: Catalogue = loadCatalogue(readFileSync(new URL('./catalogues/tolerances.yaml', import.meta.url), 'utf8'), 'yaml');

const at = { x: 0, y: 0 };
const mm = (value: number): JsonObject => ({ value, unit: 'mm' });
const iso = (id: string, nominal: number, cls: string): JsonObject => ({
  kind: 'tolerancedDimension',
  id,
  position: at,
  nominal: mm(nominal),
  tolerance: { kind: 'iso286', class: cls },
});
const general = (id: string, nominal: number, cls: string): JsonObject => ({
  kind: 'tolerancedDimension',
  id,
  position: at,
  nominal: mm(nominal),
  tolerance: { kind: 'iso2768', class: cls },
});
const drawn = (id: string, nominal: number, upper: number, lower: number): JsonObject => ({
  kind: 'tolerancedDimension',
  id,
  position: at,
  nominal: mm(nominal),
  tolerance: { kind: 'deviations', upper: mm(upper), lower: mm(lower) },
});
const formula = (id: string, record: string): JsonObject => {
  const found = catalogue.formulas.find((entry) => entry.id === record);
  if (found === undefined) throw new Error(`no formula '${record}'`);
  return { kind: 'formula', id, position: at, formula: serializeFormulaRef(formulaRef(found)) };
};
let wires = 0;
const wire = (from: string, to: string): JsonObject => {
  const [fromNode = '', fromPort = ''] = from.split('.');
  const [toNode = '', toPort = ''] = to.split('.');
  wires += 1;
  return { id: `w${wires}`, from: { node: fromNode, port: fromPort }, to: { node: toNode, port: toPort } };
};
const document = (nodes: readonly JsonObject[], edges: readonly JsonObject[] = []): GraphDocument =>
  parseDocument({ schemaVersion: DOCUMENT_SCHEMA_VERSION, id: 'study', title: 'Study', nodes: [...nodes], edges: [...edges], frames: [] });

const number = (evaluation: Evaluation, node: string, port: string): number => {
  const value = valueAt(evaluation, node, port);
  if (value?.kind !== 'numeric') throw new Error(`no number at '${node}.${port}'`);
  return value.data[0] as number;
};

/** The bearing stack of the book's § 6.2, drawn. */
const STACK = [
  drawn('housing', 52, 0.1, 0),
  drawn('bearing1', 15, 0, -0.12),
  general('spacer', 20.2, 'm'),
  drawn('bearing2', 15, 0, -0.12),
  drawn('circlip', 1.75, 0, -0.06),
];
/** The stack wired into one chain formula. */
const chain = (id: string, record: string): GraphDocument =>
  document(
    [...STACK, formula(id, record)],
    [
      wire('housing.dimension', `${id}.adds`),
      ...['bearing1', 'spacer', 'bearing2', 'circlip'].map((link) => wire(`${link}.dimension`, `${id}.subtracts`)),
    ],
  );

describe('a Toleranced dimension node', () => {
  const saved = (node: JsonObject): JsonObject => ({
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id: 'dims',
    title: 'Dims',
    domains: ['tolerances'],
    nodes: [node],
    edges: [],
    frames: [],
  });

  it('round-trips each way of giving a tolerance, and is recorded as the tolerances domain’s', () => {
    for (const node of [iso('a', 25, 'H7'), general('b', 20, 'f'), drawn('c', 15, 0.1, -0.05)]) {
      expect(serializeDocument(parseDocument(saved(node)))).toEqual(saved(node));
    }
  });

  it('refuses a class that does not read, a deviation below the other, and a nominal that is not a length', () => {
    expect(() => parseDocument(saved(iso('a', 25, 'Hx')))).toThrow(/tolerance\.class.*not an ISO tolerance class/u);
    expect(() => parseDocument(saved(general('a', 25, 'g')))).toThrow(/tolerance\.class/u);
    expect(() => parseDocument(saved(drawn('a', 25, -0.1, 0.1)))).toThrow(/upper.*below the lower/u);
    expect(() => parseDocument(saved({ ...iso('a', 25, 'H7'), nominal: { value: 25, unit: 'N' } }))).toThrow(/nominal\.unit.*not a length/u);
  });

  it('outputs its limits and mean in the unit its nominal was typed in', () => {
    const evaluation = evaluateDocument(document([iso('seat', 25, 'k5')]), [catalogue]);
    expect(number(evaluation, 'seat', 'min')).toBeCloseTo(25.002, 10);
    expect(number(evaluation, 'seat', 'max')).toBeCloseTo(25.011, 10);
    expect(number(evaluation, 'seat', 'mean')).toBeCloseTo(25.0065, 10);
  });

  it('looks its class up at every point of a swept nominal', () => {
    const evaluation = evaluateDocument(
      document(
        [
          { kind: 'range', id: 'd', position: at, spacing: 'linear', start: 20, stop: 40, count: 3, unit: 'mm' },
          iso('bore', 25, 'H7'),
        ],
        [wire('d.value', 'bore.nominal')],
      ),
      [catalogue],
    );
    const max = valueAt(evaluation, 'bore', 'max');
    // 20 and 30 mm are in the 18–30 range, IT7 = 21 µm; 40 mm is in 30–50, 25 µm.
    expect(max?.kind === 'numeric' ? max.data.map((value) => Math.round(value * 1000) / 1000) : undefined).toEqual([20.021, 30.021, 40.025]);
  });

  it('says on the node when its class has no value at that size', () => {
    expect(() => evaluateDocument(document([iso('big', 600, 'H7')]), [catalogue])).toThrow(/^big: .*up to 500 mm/u);
  });
});

describe('a class wired from a category', () => {
  const category = (id: string, value: JsonObject): JsonObject => ({ kind: 'input', id, position: at, value });

  it('takes one class in place of the typed one', () => {
    const evaluation = evaluateDocument(
      document([category('c', { kind: 'categorical', value: 'g6' }), iso('seat', 25, 'H7')], [wire('c.value', 'seat.class')]),
      [catalogue],
    );
    expect(number(evaluation, 'seat', 'min')).toBeCloseTo(24.98, 10);
    expect(number(evaluation, 'seat', 'max')).toBeCloseTo(24.993, 10);
  });

  it('sweeps a list of classes, one set of limits per class', () => {
    const evaluation = evaluateDocument(
      document(
        [category('c', { kind: 'categoricalList', values: ['H7', 'H8', 'H9'] }), iso('bore', 25, 'H7')],
        [wire('c.value', 'bore.class')],
      ),
      [catalogue],
    );
    const max = valueAt(evaluation, 'bore', 'max');
    expect(max?.kind === 'numeric' ? max.data.map((value) => Math.round(value * 1000) / 1000) : undefined).toEqual([25.021, 25.033, 25.052]);
  });

  it('takes an ISO 2768-1 class too, and names the wire when the class does not read', () => {
    const general2768 = evaluateDocument(
      document([category('c', { kind: 'categorical', value: 'c' }), general('spacer', 20, 'm')], [wire('c.value', 'spacer.class')]),
      [catalogue],
    );
    expect(number(general2768, 'spacer', 'max')).toBeCloseTo(20.5, 10);
    expect(() =>
      evaluateDocument(document([category('c', { kind: 'categorical', value: 'x' }), general('spacer', 20, 'm')], [wire('c.value', 'spacer.class')]), [catalogue]),
    ).toThrow(/^spacer\.class: 'x' is not an ISO 2768-1 class/u);
    expect(() =>
      evaluateDocument(document([category('c', { kind: 'categorical', value: 'Q7' }), iso('bore', 25, 'H7')], [wire('c.value', 'bore.class')]), [catalogue]),
    ).toThrow(/^bore\.class: .*not a fundamental deviation/u);
  });

  it('refuses a number on the class port, and has no class port for explicit deviations', () => {
    const base = document([{ kind: 'input', id: 'n', position: at, value: { kind: 'scalar', value: 7, unit: '' } }, iso('bore', 25, 'H7'), drawn('ring', 25, 0, -0.01)]);
    const to = (node: string): Parameters<typeof canConnect>[2] => ({ id: 'c', from: { node: 'n', port: 'value' }, to: { node, port: 'class' } });
    expect(canConnect(base, [catalogue], to('bore')).ok).toBe(false);
    expect(canConnect(base, [catalogue], to('ring')).ok).toBe(false);
  });
});

describe('the chain formulas', () => {
  it('give the drawn stack’s worst case: 0.250 mm, from −0.150 to 0.650', () => {
    const evaluation = evaluateDocument(chain('wc', 'tolerances.dimension.worst-case'), [catalogue]);
    expect(number(evaluation, 'wc', 'G')).toBeCloseTo(0.25, 10);
    expect(number(evaluation, 'wc', 'G_min')).toBeCloseTo(-0.15, 10);
    expect(number(evaluation, 'wc', 'G_max')).toBeCloseTo(0.65, 10);
  });

  it('give its RSS limits, 0.250 ∓ √0.0506', () => {
    const evaluation = evaluateDocument(chain('rss', 'tolerances.dimension.rss'), [catalogue]);
    expect(number(evaluation, 'rss', 'G_min')).toBeCloseTo(0.25 - Math.sqrt(0.0506), 10);
    expect(number(evaluation, 'rss', 'G_max')).toBeCloseTo(0.25 + Math.sqrt(0.0506), 10);
  });

  it('take a pack of dimensions on one wire, and need nothing in subtracts', () => {
    const evaluation = evaluateDocument(
      document(
        [
          drawn('a', 10, 0.1, -0.1),
          drawn('b', 20, 0.2, 0),
          { kind: 'pack', id: 'parts', position: at },
          formula('total', 'tolerances.dimension.worst-case'),
        ],
        [wire('a.dimension', 'parts.in0'), wire('b.dimension', 'parts.in1'), wire('parts.bundle', 'total.adds')],
      ),
      [catalogue],
    );
    expect(number(evaluation, 'total', 'G')).toBeCloseTo(30.1, 10);
    expect(number(evaluation, 'total', 'G_min')).toBeCloseTo(29.9, 10);
    expect(number(evaluation, 'total', 'G_max')).toBeCloseTo(30.3, 10);
  });
});

describe('the fit formula', () => {
  const fit = (hole: JsonObject, shaft: JsonObject): Evaluation =>
    evaluateDocument(
      document([hole, shaft, formula('fit', 'tolerances.dimension.fit')], [wire(`${hole['id']}.dimension`, 'fit.hole'), wire(`${shaft['id']}.dimension`, 'fit.shaft')]),
      [catalogue],
    );
  const verdict = (evaluation: Evaluation): string | undefined => {
    const value = valueAt(evaluation, 'fit', 'fit');
    return value?.kind === 'categorical' ? value.data[0] : undefined;
  };

  it('finds a rotating inner ring on k5 an interference fit', () => {
    const evaluation = fit(drawn('ring', 25, 0, -0.01), iso('seat', 25, 'k5'));
    expect(number(evaluation, 'fit', 'C_min')).toBeCloseTo(-0.021, 10);
    expect(number(evaluation, 'fit', 'C_max')).toBeCloseTo(-0.002, 10);
    expect(verdict(evaluation)).toBe('interference');
  });

  it('finds H7/g6 a clearance fit and H7/k6 a transition fit', () => {
    expect(verdict(fit(iso('h', 25, 'H7'), iso('s', 25, 'g6')))).toBe('clearance');
    const transition = fit(iso('h', 25, 'H7'), iso('s', 25, 'k6'));
    expect(number(transition, 'fit', 'C_min')).toBeCloseTo(-0.015, 10);
    expect(number(transition, 'fit', 'C_max')).toBeCloseTo(0.019, 10);
    expect(verdict(transition)).toBe('transition');
  });
});

describe('the distribution formula', () => {
  it('centres the mean in the band and spends it on ±3·Cp·σ', () => {
    const evaluation = evaluateDocument(
      document(
        [iso('seat', 25, 'g6'), formula('process', 'tolerances.dimension.distribution')],
        [wire('seat.dimension', 'process.X')],
      ),
      [catalogue],
    );
    expect(number(evaluation, 'process', 'mu')).toBeCloseTo(24.9865, 10);
    expect(number(evaluation, 'process', 'sigma')).toBeCloseTo(0.013 / 6, 10);
  });
});

describe('a toleranced wire', () => {
  const nodes = [iso('seat', 25, 'g6'), formula('gap', 'tolerances.stack.nominal-gap'), formula('wc', 'tolerances.dimension.worst-case')];
  const base = document(nodes);
  const candidate = (from: string, to: string): Parameters<typeof canConnect>[2] => {
    const [fromNode = '', fromPort = ''] = from.split('.');
    const [toNode = '', toPort = ''] = to.split('.');
    return { id: 'c', from: { node: fromNode, port: fromPort }, to: { node: toNode, port: toPort } };
  };

  it('lands on a chain, but not on a formula that takes numbers', () => {
    expect(canConnect(base, [catalogue], candidate('seat.dimension', 'wc.adds'))).toEqual({ ok: true });
    expect(canConnect(base, [catalogue], candidate('seat.dimension', 'gap.L_plus')).ok).toBe(false);
  });

  it('while its plain lengths go anywhere a length does', () => {
    expect(canConnect(base, [catalogue], candidate('seat.mean', 'gap.L_plus'))).toEqual({ ok: true });
    expect(canConnect(base, [catalogue], candidate('seat.mean', 'wc.adds')).ok).toBe(false);
  });
});

describe('the chain views', () => {
  const view = (kind: string): JsonObject => ({ kind: 'output', id: 'view', position: at, output: { kind } });
  const stackInto = (target: string): JsonObject[] => [
    wire('housing.dimension', `${target}.adds`),
    ...['bearing1', 'spacer', 'bearing2', 'circlip'].map((link) => wire(`${link}.dimension`, `${target}.subtracts`)),
  ];

  for (const kind of ['chainWaterfall', 'chainContributions', 'chainLoop']) {
    it(`${kind} lists the parts in wiring order, each labelled by its node`, () => {
      const labelled = STACK.map((node) => ({ ...node, label: `the ${node['id']}` }));
      const evaluation = evaluateDocument(document([...labelled, view(kind)], stackInto('view')), [catalogue]);
      const result = evaluation.outputs.find((entry) => entry.nodeId === 'view');
      if (result?.kind !== kind) throw new Error(`no ${kind} result`);
      const { links } = result as unknown as ChainViewResult;
      expect(links.map((link) => [link.label, link.direction])).toEqual([
        ['the housing', 'adds'],
        ['the bearing1', 'subtracts'],
        ['the spacer', 'subtracts'],
        ['the bearing2', 'subtracts'],
        ['the circlip', 'subtracts'],
      ]);
    });
  }

  it('sums up to the chain formulas’ numbers, with each part’s share of the variance', () => {
    const evaluation = evaluateDocument(document([...STACK, view('chainWaterfall')], stackInto('view')), [catalogue]);
    const result = evaluation.outputs.find((entry) => entry.nodeId === 'view') as unknown as ChainViewResult;
    const summary = chainSummary(result.links);
    expect(summary.gap).toBeCloseTo(0.25, 10);
    expect(summary.worstCase).toBeCloseTo(0.4, 10);
    expect(summary.rss).toBeCloseTo(Math.sqrt(0.0506), 10);
    expect(summary.links[2]?.share).toBeCloseTo(0.04 / 0.0506, 10);
    expect(summary.links.reduce((sum, entry) => sum + entry.share, 0)).toBeCloseTo(1, 10);
  });

  it('opens a pack into its parts, labelled by what was wired into it', () => {
    const evaluation = evaluateDocument(
      document(
        [drawn('a', 10, 0.1, -0.1), { ...drawn('b', 20, 0.2, 0), label: 'Bee' }, { kind: 'pack', id: 'parts', position: at }, view('chainLoop')],
        [wire('a.dimension', 'parts.in0'), wire('b.dimension', 'parts.in1'), wire('parts.bundle', 'view.adds')],
      ),
      [catalogue],
    );
    const result = evaluation.outputs.find((entry) => entry.nodeId === 'view') as unknown as ChainViewResult;
    expect(result.links.map((link) => link.label)).toEqual(['a', 'Bee']);
  });

  it('draws the first point of a sweep, and says so', () => {
    const evaluation = evaluateDocument(
      document(
        [{ kind: 'range', id: 'd', position: at, spacing: 'linear', start: 20, stop: 40, count: 3, unit: 'mm' }, iso('bore', 25, 'H7'), view('chainWaterfall')],
        [wire('d.value', 'bore.nominal'), wire('bore.dimension', 'view.adds')],
      ),
      [catalogue],
    );
    const result = evaluation.outputs.find((entry) => entry.nodeId === 'view') as unknown as ChainViewResult;
    expect(result.links[0]?.nominal).toBe(20);
    expect(evaluation.warnings.some((warning) => warning.kind === 'chainView' && warning.nodeId === 'view')).toBe(true);
  });

  it('needs something in adds, and takes only toleranced dimensions', () => {
    expect(() => evaluateDocument(document([...STACK, view('chainWaterfall')], [wire('spacer.dimension', 'view.subtracts')]), [catalogue])).toThrow(
      /view\.adds: wire the dimensions that open the gap into adds/u,
    );
    const base = document([iso('seat', 25, 'g6'), view('chainWaterfall')]);
    expect(canConnect(base, [catalogue], { id: 'c', from: { node: 'seat', port: 'mean' }, to: { node: 'view', port: 'adds' } }).ok).toBe(false);
    expect(canConnect(base, [catalogue], { id: 'c', from: { node: 'seat', port: 'dimension' }, to: { node: 'view', port: 'adds' } })).toEqual({ ok: true });
  });
});

describe('a tolerance record', () => {
  const record = (tolerance: JsonObject, extra: JsonObject = {}): JsonObject => ({
    id: 'invented.chain',
    version: 1,
    output: [
      { kind: 'numeric', name: 'G', unit: 'mm' },
      { kind: 'numeric', name: 'G_min', unit: 'mm' },
      { kind: 'numeric', name: 'G_max', unit: 'mm' },
    ],
    inputs: [
      { kind: 'toleranced', name: 'up', variadic: true },
      { kind: 'toleranced', name: 'down', variadic: true },
    ],
    tolerance,
    label: { en: 'Invented chain' },
    description: { en: 'An invented chain record.' },
    status: 'unverified',
    ...extra,
  });

  it('reads a chain naming its two variadic inputs', () => {
    expect(parseFormula(record({ computes: 'rss', adds: 'up', subtracts: 'down' }), 'f').tolerance).toEqual({ computes: 'rss', adds: 'up', subtracts: 'down' });
  });

  it('refuses a missing or a meaningless field, and an input of the wrong shape', () => {
    expect(() => parseFormula(record({ computes: 'rss', adds: 'up' }), 'f')).toThrow(/subtracts.*required/u);
    expect(() => parseFormula(record({ computes: 'rss', adds: 'up', subtracts: 'down', hole: 'up' }), 'f')).toThrow(/hole.*no meaning/u);
    expect(() =>
      parseFormula(record({ computes: 'rss', adds: 'up', subtracts: 'down' }, { inputs: [{ kind: 'toleranced', name: 'up', variadic: true }, { kind: 'toleranced', name: 'down' }] }), 'f'),
    ).toThrow(/'down' must be a declared variadic toleranced input/u);
  });

  it('refuses a formula that would output a toleranced dimension', () => {
    expect(() =>
      parseFormula(record({ computes: 'rss', adds: 'up', subtracts: 'down' }, { output: [{ kind: 'toleranced', name: 'G' }] }), 'f'),
    ).toThrow(/Toleranced dimension node only/u);
  });
});

describe('the catalogue', () => {
  it('is the one the domain names', () => {
    expect(catalogue.id).toBe(TOLERANCES_CATALOGUE_ID);
  });
});
