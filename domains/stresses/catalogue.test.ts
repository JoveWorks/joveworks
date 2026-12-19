/**
 * The Stresses catalogue (`./catalogues/stresses.json`) must keep resolving
 * exactly. Most of its records moved here unchanged — from the base library,
 * the Shafts catalogue and the examples' Mechanics catalogue — and are pinned
 * with the hashes they shipped with, so a NodeBook saved against them still
 * opens; the plane-stress records are pinned as first published.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { fromCanonical, parseUnit } from '@joveworks/units';
import { evaluateDocument, type NumericSeries } from '@joveworks/kernel';
import { DOCUMENT_SCHEMA_VERSION, formulaRef, loadCatalogue, parseDocument, serializeFormulaRef } from '@joveworks/schema';

const SHIPPED = [
  // From the base library (released there in 0.36.0).
  { id: 'mechanics.stress.factor-of-safety', version: 1, hash: '630d5d9b89524eed' },
  { id: 'mechanics.beam.bending-stress', version: 1, hash: 'b4bf773478143cff' },
  { id: 'mechanics.torsion.polar-moment-solid', version: 1, hash: 'baa85bb3032d36c6' },
  { id: 'mechanics.torsion.polar-moment-hollow', version: 1, hash: '7714f5d161220b85' },
  { id: 'mechanics.torsion.shear-stress', version: 1, hash: '5d51301ed43b17f0' },
  { id: 'mechanics.stress.shear', version: 1, hash: 'e1a2e12febc54ecb' },
  { id: 'mechanics.beam.moment-of-inertia-circle', version: 1, hash: '2c8d97cf8e9d9370' },
  { id: 'mechanics.beam.moment-of-inertia-hollow-circle', version: 1, hash: 'ea8f90077578aa6e' },
  // From the Shafts catalogue.
  { id: 'mechanics.shaft.equivalent-stress', version: 1, hash: '34d6ea09167aaa79' },
  // From the examples' Mechanics catalogue.
  { id: 'mechanics.stress.normal', version: 1, hash: '96008623f06b32d2' },
  { id: 'mechanics.stress.hookes-law', version: 1, hash: '884e1beb82774e90' },
  { id: 'mechanics.stress.shear-modulus', version: 1, hash: '3caf8ef33df2ae9f' },
  { id: 'mechanics.stress.thermal-strain', version: 1, hash: '6aaed7afb14a7de4' },
  { id: 'mechanics.stress.axial-elongation', version: 1, hash: '4b0c4b78c620c067' },
  { id: 'mechanics.beam.moment-of-inertia-rectangle', version: 1, hash: 'af51db7b7906f6cc' },
  { id: 'mechanics.beam.section-modulus', version: 1, hash: 'a312b7cc76dcdbad' },
  // New here.
  { id: 'mechanics.plane-stress.principal-major', version: 1, hash: '8d9b5449da6ff990' },
  { id: 'mechanics.plane-stress.principal-minor', version: 1, hash: 'ec14871c7648f861' },
  { id: 'mechanics.plane-stress.max-shear', version: 1, hash: '47aca5199cc2d6f1' },
];

const catalogue = loadCatalogue(readFileSync(new URL('./catalogues/stresses.json', import.meta.url), 'utf8'));

describe('the Stresses catalogue', () => {
  it('is public-stresses', () => {
    expect(catalogue.id).toBe('public-stresses');
    expect(catalogue.restricted).toBe(false);
  });

  it('keeps every record’s id, version and hash', () => {
    expect(catalogue.formulas.map((formula) => formulaRef(formula))).toEqual(SHIPPED);
  });
});

describe('the plane-stress records', () => {
  const MPa = parseUnit('N/mm²');
  /** σ₁, σ₂ and τmax for one stress state, typed in N/mm². */
  const principal = (sigma_x: number, sigma_y: number, tau_xy: number): Record<string, number> => {
    const ids = { sigma_1: 'mechanics.plane-stress.principal-major', sigma_2: 'mechanics.plane-stress.principal-minor', tau_max: 'mechanics.plane-stress.max-shear' };
    const input = (id: string, value: number) => ({ kind: 'input', id, position: { x: 0, y: 0 }, value: { kind: 'scalar', value, unit: 'N/mm²' } });
    const nodes = [input('sx', sigma_x), input('sy', sigma_y), input('t', tau_xy)];
    const edges: object[] = [];
    for (const [name, id] of Object.entries(ids)) {
      const formula = catalogue.formulas.find((entry) => entry.id === id);
      if (formula === undefined) throw new Error(id);
      nodes.push({ kind: 'formula', id: name, position: { x: 0, y: 0 }, formula: serializeFormulaRef(formulaRef(formula)) } as never);
      for (const [from, port] of [['sx', 'sigma_x'], ['sy', 'sigma_y'], ['t', 'tau_xy']] as const) {
        edges.push({ id: `${from}-${name}`, from: { node: from, port: 'value' }, to: { node: name, port } });
      }
    }
    const document = parseDocument({ schemaVersion: DOCUMENT_SCHEMA_VERSION, id: 'd', title: 'd', nodes, edges, frames: [] });
    const evaluation = evaluateDocument(document, [catalogue]);
    return Object.fromEntries(
      Object.keys(ids).map((name) => [name, fromCanonical((evaluation.values.get(`${name}.${name}`) as NumericSeries).data[0] as number, MPa)]),
    );
  };

  it('give the circle’s ends and radius: σx 80, σy −40, τxy 25 → 85, −45, 65', () => {
    // C = 20, R = √(60² + 25²) = 65.
    const result = principal(80, -40, 25);
    expect(result['sigma_1']).toBeCloseTo(85, 10);
    expect(result['sigma_2']).toBeCloseTo(-45, 10);
    expect(result['tau_max']).toBeCloseTo(65, 10);
  });

  it('read pure shear as ±τ at 45°', () => {
    const result = principal(0, 0, 30);
    expect(result['sigma_1']).toBeCloseTo(30, 10);
    expect(result['sigma_2']).toBeCloseTo(-30, 10);
    expect(result['tau_max']).toBeCloseTo(30, 10);
  });
});
