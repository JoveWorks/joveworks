/**
 * The bundled tolerance-chains catalogue, end to end: every record loads and
 * passes the dimension check, and each one gives the number worked by hand in
 * the book for the bearing stack of chapter 1.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { checkFormulaDimensions, evaluateDocument, valueAt } from '@joveworks/kernel';
import {
  DOCUMENT_SCHEMA_VERSION,
  formulaRef,
  loadCatalogue,
  parseDocument,
  serializeFormulaRef,
  type Formula,
  type JsonObject,
  type NumericPort,
} from '@joveworks/schema';
import { fromCanonical } from '@joveworks/units';

const catalogue = loadCatalogue(
  readFileSync(new URL('./catalogues/tolerances.yaml', import.meta.url), 'utf8'),
  'yaml',
);

function formula(id: string): Formula {
  const found = catalogue.formulas.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`no tolerances formula '${id}'`);
  return found;
}

/**
 * One formula node with its variadic ports fed by one value node per entry,
 * read back in each output's declared unit.
 */
function evaluate(
  id: string,
  scalars: Readonly<Record<string, readonly [number, string]>>,
  lists: Readonly<Record<string, readonly number[]>> = {},
  listUnit = 'mm',
): Readonly<Record<string, number>> {
  const record = formula(id);
  const nodes: JsonObject[] = [
    {
      kind: 'formula',
      id: 'f',
      position: { x: 0, y: 0 },
      formula: serializeFormulaRef(formulaRef(record)),
    } as JsonObject,
  ];
  const edges: JsonObject[] = [];
  const all: [string, number, string][] = [
    ...Object.entries(scalars).map(([port, [value, unit]]): [string, number, string] => [port, value, unit]),
  ];
  for (const [port, values] of Object.entries(lists)) {
    values.forEach((value, index) => all.push([`${port}#${index}`, value, listUnit]));
  }
  for (const [key, value, unit] of all) {
    const port = key.split('#')[0] as string;
    const nodeId = `in_${key.replace('#', '_')}`;
    nodes.push({ kind: 'input', id: nodeId, position: { x: 0, y: 0 }, value: { kind: 'scalar', value, unit } } as JsonObject);
    edges.push({ id: `${nodeId}.value->f.${port}.${key}`, from: { node: nodeId, port: 'value' }, to: { node: 'f', port } } as JsonObject);
  }
  const document = parseDocument({
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id: 'study',
    title: 'Study',
    nodes,
    edges,
    frames: [],
  } as unknown as JsonObject);
  const evaluation = evaluateDocument(document, [catalogue]);
  return Object.fromEntries(
    record.outputs.map((output) => {
      const value = valueAt(evaluation, 'f', output.name);
      if (value?.kind !== 'numeric') throw new Error(`'${output.name}' produced no number`);
      return [output.name, fromCanonical(value.data[0] as number, (output as NumericPort).unit as never)];
    }),
  );
}

// The bearing stack of the book's chapter 1 and the sample: a housing of
// 52.00 against two bearings of 15.00, a spacer of 20.10 and a circlip of 1.75.
const tolerances = [0.1, 0.06, 0.06, 0.05, 0.04];

describe('the bundled tolerance-chains catalogue', () => {
  it('is public, namespaced, and mechanically valid', () => {
    expect(catalogue.id).toBe('public-tolerances');
    expect(catalogue.restricted).toBe(false);
    for (const entry of catalogue.formulas) {
      expect(entry.id).toMatch(/^tolerances\./u);
      expect(() => checkFormulaDimensions(entry), entry.id).not.toThrow();
      expect(entry.href, entry.id).toMatch(/^#eq-\d\.\d$/u);
    }
  });

  it('links every formula to an equation that is in the book', () => {
    const book = readFileSync(new URL('./books/tolerances.html', import.meta.url), 'utf8');
    expect(catalogue.source?.url).toBe('tolerances.html');
    for (const entry of catalogue.formulas) {
      expect(book, entry.id).toContain(`id="${(entry.href ?? '').slice(1)}"`);
    }
  });

  it('closes the bearing chain at 0.15 mm', () => {
    const { G } = evaluate('tolerances.stack.nominal-gap', {}, { L_plus: [52], L_minus: [15, 15, 20.1, 1.75] });
    expect(G).toBeCloseTo(0.15, 10);
  });

  it('adds the tolerances for the worst case: ±0.31 mm, so the stack can interfere', () => {
    const result = evaluate('tolerances.stack.worst-case', { G: [0.15, 'mm'] }, { t: tolerances });
    expect(result.T_wc).toBeCloseTo(0.31, 10);
    expect(result.G_min).toBeCloseTo(-0.16, 10);
    expect(result.G_max).toBeCloseTo(0.46, 10);
  });

  it('adds them in quadrature for RSS: ±0.146 mm, so it just assembles', () => {
    const plain = evaluate('tolerances.stack.rss', { G: [0.15, 'mm'], k: [1, ''] }, { t: tolerances });
    expect(plain.T_rss).toBeCloseTo(Math.sqrt(0.0213), 10);
    expect(plain.G_min).toBeCloseTo(0.0041, 4);
    const bender = evaluate('tolerances.stack.rss', { G: [0.15, 'mm'], k: [1.5, ''] }, { t: tolerances });
    expect(bender.G_min).toBeLessThan(0);
  });

  it('puts ±t at ±3σ when Cp = 1, and at ±4σ when Cp = 1.33', () => {
    expect(evaluate('tolerances.process.sigma-from-cp', { t: [0.06, 'mm'], C_p: [1, ''] }).sigma).toBeCloseTo(0.02, 10);
    expect(evaluate('tolerances.process.sigma-from-cp', { t: [0.06, 'mm'], C_p: [1.5, ''] }).sigma).toBeCloseTo(0.06 / 4.5, 10);
  });

  it('predicts z = 3.08 for the gap when every link has Cp = 1', () => {
    const result = evaluate(
      'tolerances.stack.statistical-margin',
      { G: [0.15, 'mm'], G_lim: [0, 'mm'] },
      { sigma: tolerances.map((t) => t / 3) },
    );
    expect(result.sigma_G).toBeCloseTo(Math.sqrt(0.0213) / 3, 10);
    expect(result.z).toBeCloseTo(3.083, 3);
  });

  it('gives the housing 47 % of the variance', () => {
    const { p } = evaluate('tolerances.stack.contribution', { t_i: [0.1, 'mm'] }, { t: tolerances });
    expect(p).toBeCloseTo(46.95, 2);
  });

  it('grows 100 mm of aluminium by 0.115 mm over 50 K', () => {
    const { dL } = evaluate('tolerances.thermal.length-change', { alpha: [23e-6, '1/K'], L: [100, 'mm'], dT: [50, 'K'] });
    expect(dL).toBeCloseTo(0.115, 10);
  });

  it('doubles the precision cost when the tolerance halves', () => {
    const wide = evaluate('tolerances.cost.reciprocal', { t: [0.1, 'mm'], a: [1, ''], b: [0.05, 'mm'] }).c;
    const tight = evaluate('tolerances.cost.reciprocal', { t: [0.05, 'mm'], a: [1, ''], b: [0.05, 'mm'] }).c;
    expect(wide).toBeCloseTo(1.5, 10);
    expect(tight).toBeCloseTo(2, 10);
  });
});
