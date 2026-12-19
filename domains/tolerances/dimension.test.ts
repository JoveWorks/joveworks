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
const CHAIN_NODE: JsonObject = { kind: 'toleranceChain', id: 'chain', position: at };
/** The stack joined by a chain node: the housing opens the gap, the four inside close it. */
const intoChain = (): JsonObject[] => [
  wire('housing.dimension', 'chain.add0'),
  ...['bearing1', 'spacer', 'bearing2', 'circlip'].map((link, i) => wire(`${link}.dimension`, `chain.sub${i}`)),
];
/** The stack's chain wired into one chain formula. */
const chain = (id: string, record: string): GraphDocument =>
  document([...STACK, CHAIN_NODE, formula(id, record)], [...intoChain(), wire('chain.chain', `${id}.chain`)]);
const candidate = (from: string, to: string): Parameters<typeof canConnect>[2] => {
  const [fromNode = '', fromPort = ''] = from.split('.');
  const [toNode = '', toPort = ''] = to.split('.');
  return { id: 'c', from: { node: fromNode, port: fromPort }, to: { node: toNode, port: toPort } };
};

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

  it('take a chain of a pack on one slot, with nothing that closes it', () => {
    const evaluation = evaluateDocument(
      document(
        [
          drawn('a', 10, 0.1, -0.1),
          drawn('b', 20, 0.2, 0),
          { kind: 'pack', id: 'parts', position: at },
          CHAIN_NODE,
          formula('total', 'tolerances.dimension.worst-case'),
        ],
        [wire('a.dimension', 'parts.in0'), wire('b.dimension', 'parts.in1'), wire('parts.bundle', 'chain.add0'), wire('chain.chain', 'total.chain')],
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

describe('a chain built by Monte Carlo', () => {
  it('draws each part from its μ and σ and finds the failures RSS predicts', () => {
    // Two parts whose gap is 0.1 mm at mid-tolerance with σ_G = √(0.02² + 0.02²) = 0.0283 mm:
    // z = 3.54, so about 2 in 10 000 close below zero.
    const generator = (id: string, mean: number): JsonObject => ({
      kind: 'monteCarloGenerator', id, position: at, distribution: 'normal', mean, stddev: 0.01, count: 10000, unit: 'mm',
    });
    const evaluation = evaluateDocument(
      document(
        [
          drawn('outer', 30, 0.06, -0.06),
          drawn('inner', 29.9, 0.06, -0.06),
          formula('p_outer', 'tolerances.dimension.distribution'),
          formula('p_inner', 'tolerances.dimension.distribution'),
          generator('g_outer', 30),
          generator('g_inner', 29.9),
          formula('gap', 'tolerances.stack.nominal-gap'),
          { kind: 'output', id: 'check', position: at, output: { kind: 'check', comparison: '>=', threshold: mm(0) } },
          { kind: 'output', id: 'reliability', position: at, output: { kind: 'reliability', checks: ['check'], confidence: 0.95 } },
        ],
        [
          wire('outer.dimension', 'p_outer.X'),
          wire('inner.dimension', 'p_inner.X'),
          wire('p_outer.mu', 'g_outer.mean'),
          wire('p_outer.sigma', 'g_outer.stddev'),
          wire('p_inner.mu', 'g_inner.mean'),
          wire('p_inner.sigma', 'g_inner.stddev'),
          wire('g_outer.value', 'gap.L_plus'),
          wire('g_inner.value', 'gap.L_minus'),
          wire('gap.G', 'check.value'),
        ],
      ),
      [catalogue],
    );
    expect(number(evaluation, 'p_outer', 'sigma')).toBeCloseTo(0.02, 10);
    const result = evaluation.outputs.find((entry) => entry.nodeId === 'reliability');
    if (result?.kind !== 'reliability') throw new Error('no reliability');
    const [estimate] = result.checks;
    expect(estimate?.trials).toBe(10_000);
    // Φ(−3.536) = 0.0002: the simulation's interval must hold it.
    const [low = 0, high = 1] = estimate?.interval ?? [];
    expect(low).toBeLessThan(0.0002);
    expect(high).toBeGreaterThan(0.0002);
  });
});

describe('a Tolerance chain node', () => {
  const links = (document: GraphDocument): readonly (readonly [string, string])[] => {
    const value = valueAt(evaluateDocument(document, [catalogue]), 'chain', 'chain');
    if (value?.kind !== 'chain') throw new Error('no chain');
    return value.links.map((link) => [link.label, link.direction] as const);
  };

  it('keeps its parts in the order they were wired, across both sides', () => {
    expect(links(document([...STACK, CHAIN_NODE], intoChain()))).toEqual([
      ['housing', 'adds'],
      ['bearing1', 'subtracts'],
      ['spacer', 'subtracts'],
      ['bearing2', 'subtracts'],
      ['circlip', 'subtracts'],
    ]);
  });

  it('keeps going when a slot in the middle is unwired', () => {
    const gapped = document([...STACK.slice(0, 3), CHAIN_NODE], [
      wire('housing.dimension', 'chain.add0'),
      wire('spacer.dimension', 'chain.sub2'),
      wire('bearing1.dimension', 'chain.sub0'),
    ]);
    expect(links(gapped)).toEqual([
      ['housing', 'adds'],
      ['spacer', 'subtracts'],
      ['bearing1', 'subtracts'],
    ]);
  });

  it('takes a dimension on any numbered slot, and nothing else', () => {
    const base = document([iso('seat', 25, 'g6'), CHAIN_NODE, formula('gap', 'tolerances.stack.nominal-gap')]);
    expect(canConnect(base, [catalogue], candidate('seat.dimension', 'chain.add0'))).toEqual({ ok: true });
    expect(canConnect(base, [catalogue], candidate('seat.dimension', 'chain.sub7'))).toEqual({ ok: true });
    expect(canConnect(base, [catalogue], candidate('seat.dimension', 'chain.left')).ok).toBe(false);
    expect(canConnect(base, [catalogue], candidate('seat.mean', 'chain.add0')).ok).toBe(false);
  });
});

describe('the wires', () => {
  const nodes = [
    iso('seat', 25, 'g6'),
    CHAIN_NODE,
    formula('gap', 'tolerances.stack.nominal-gap'),
    formula('wc', 'tolerances.dimension.worst-case'),
    { kind: 'output', id: 'view', position: at, output: { kind: 'chainWaterfall' } },
  ];
  const base = document(nodes, [wire('seat.dimension', 'chain.add0')]);

  it('a dimension goes into a chain node, not into a chain formula or a formula of numbers', () => {
    expect(canConnect(base, [catalogue], candidate('seat.dimension', 'wc.chain')).ok).toBe(false);
    expect(canConnect(base, [catalogue], candidate('seat.dimension', 'gap.L_plus')).ok).toBe(false);
  });

  it('a chain goes into a chain formula and a chain view, and nowhere a number goes', () => {
    expect(canConnect(base, [catalogue], candidate('chain.chain', 'wc.chain'))).toEqual({ ok: true });
    expect(canConnect(base, [catalogue], candidate('chain.chain', 'view.chain'))).toEqual({ ok: true });
    expect(canConnect(base, [catalogue], candidate('chain.chain', 'gap.L_plus')).ok).toBe(false);
  });

  it('a dimension’s plain lengths go anywhere a length does', () => {
    expect(canConnect(base, [catalogue], candidate('seat.mean', 'gap.L_plus'))).toEqual({ ok: true });
    expect(canConnect(base, [catalogue], candidate('seat.mean', 'wc.chain')).ok).toBe(false);
  });
});

describe('the chain views', () => {
  const view = (kind: string): JsonObject => ({ kind: 'output', id: 'view', position: at, output: { kind } });
  const viewOf = (nodes: readonly JsonObject[], edges: readonly JsonObject[], kind = 'chainWaterfall'): Evaluation =>
    evaluateDocument(document([...nodes, CHAIN_NODE, view(kind)], [...edges, wire('chain.chain', 'view.chain')]), [catalogue]);
  const resultOf = (evaluation: Evaluation): ChainViewResult =>
    evaluation.outputs.find((entry) => entry.nodeId === 'view') as unknown as ChainViewResult;

  for (const kind of ['chainWaterfall', 'chainContributions', 'chainLoop']) {
    it(`${kind} lists the chain's parts in wiring order, each labelled by its node`, () => {
      const labelled = STACK.map((node) => ({ ...node, label: `the ${node['id']}` }));
      const result = resultOf(viewOf(labelled, intoChain(), kind));
      expect(result.kind).toBe(kind);
      expect(result.links.map((link) => [link.label, link.direction])).toEqual([
        ['the housing', 'adds'],
        ['the bearing1', 'subtracts'],
        ['the spacer', 'subtracts'],
        ['the bearing2', 'subtracts'],
        ['the circlip', 'subtracts'],
      ]);
    });
  }

  it('sums up to the chain formulas’ numbers, with each part’s share of the variance', () => {
    const summary = chainSummary(resultOf(viewOf(STACK, intoChain())).links);
    expect(summary.gap).toBeCloseTo(0.25, 10);
    expect(summary.worstCase).toBeCloseTo(0.4, 10);
    expect(summary.rss).toBeCloseTo(Math.sqrt(0.0506), 10);
    expect(summary.links[2]?.share).toBeCloseTo(0.04 / 0.0506, 10);
    expect(summary.links.reduce((sum, entry) => sum + entry.share, 0)).toBeCloseTo(1, 10);
  });

  it('opens a pack into its parts, labelled by what was wired into it', () => {
    const result = resultOf(
      viewOf(
        [drawn('a', 10, 0.1, -0.1), { ...drawn('b', 20, 0.2, 0), label: 'Bee' }, { kind: 'pack', id: 'parts', position: at }],
        [wire('a.dimension', 'parts.in0'), wire('b.dimension', 'parts.in1'), wire('parts.bundle', 'chain.add0')],
        'chainLoop',
      ),
    );
    expect(result.links.map((link) => link.label)).toEqual(['a', 'Bee']);
  });

  it('draws the first point of a sweep, and says so', () => {
    const evaluation = viewOf(
      [{ kind: 'range', id: 'd', position: at, spacing: 'linear', start: 20, stop: 40, count: 3, unit: 'mm' }, iso('bore', 25, 'H7')],
      [wire('d.value', 'bore.nominal'), wire('bore.dimension', 'chain.add0')],
    );
    expect(resultOf(evaluation).links[0]?.nominal).toBe(20);
    expect(evaluation.warnings.some((warning) => warning.kind === 'chainView' && warning.nodeId === 'view')).toBe(true);
  });

  it('needs a chain with something that opens the gap', () => {
    expect(() => viewOf(STACK, [wire('spacer.dimension', 'chain.sub0')])).toThrow(/view\.chain: the chain has nothing that opens the gap/u);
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
      { kind: 'chain', name: 'parts' },
      { kind: 'toleranced', name: 'one' },
    ],
    tolerance,
    label: { en: 'Invented chain' },
    description: { en: 'An invented chain record.' },
    status: 'unverified',
    ...extra,
  });

  it('reads a chain record naming its chain input', () => {
    expect(parseFormula(record({ computes: 'rss', chain: 'parts' }), 'f').tolerance).toEqual({ computes: 'rss', chain: 'parts' });
  });

  it('refuses a missing or a meaningless field, and an input of the wrong kind', () => {
    expect(() => parseFormula(record({ computes: 'rss' }), 'f')).toThrow(/chain.*required/u);
    expect(() => parseFormula(record({ computes: 'rss', chain: 'parts', hole: 'one' }), 'f')).toThrow(/hole.*no meaning/u);
    expect(() => parseFormula(record({ computes: 'rss', chain: 'one' }), 'f')).toThrow(/'one' must be a declared chain input/u);
  });

  it('refuses a formula that would output a toleranced dimension or a chain', () => {
    expect(() => parseFormula(record({ computes: 'rss', chain: 'parts' }, { output: [{ kind: 'toleranced', name: 'G' }] }), 'f')).toThrow(
      /Toleranced dimension node only/u,
    );
    expect(() => parseFormula(record({ computes: 'rss', chain: 'parts' }, { output: [{ kind: 'chain', name: 'G' }] }), 'f')).toThrow(
      /Tolerance chain node only/u,
    );
  });
});

describe('the catalogue', () => {
  it('is the one the domain names', () => {
    expect(catalogue.id).toBe(TOLERANCES_CATALOGUE_ID);
  });
});
