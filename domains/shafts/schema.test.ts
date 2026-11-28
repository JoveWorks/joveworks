/**
 * The shafts' part of the formats (`schema.ts`): the node kinds read and
 * written field by field, checked, and recorded as the shafts domain's when
 * a NodeBook using them is saved; the `load` port kind; and the `shaft:`
 * evaluator's records. Moved from the schema's own tests when these became
 * this domain's.
 */

import { describe, expect, it } from 'vitest';
import {
  asInputPort,
  asOutputPort,
  axes,
  DOCUMENT_SCHEMA_VERSION,
  isGenericPort,
  parseDocument,
  parseFormula,
  parsePort,
  portDimension,
  serializeDocument,
  serializeFormula,
  serializePort,
  type JsonObject,
  type JsonValue,
} from '@joveworks/schema';

/** A NodeBook holding only `nodes` — saved, it names the shafts domain they come from. */
const only = (...nodes: JsonObject[]): JsonObject => ({
  schemaVersion: DOCUMENT_SCHEMA_VERSION,
  id: 'shafts',
  title: 'Shafts',
  domains: ['shafts'],
  nodes,
  edges: [],
  frames: [],
});

describe('load nodes', () => {
  const gear = {
    kind: 'load',
    id: 'gear',
    position: { x: 0, y: 0 },
    label: 'gear',
    at: { value: 60, unit: 'mm' },
    Fx: { value: -1.5, unit: 'kN' },
    Fy: { value: 400, unit: 'N' },
    torque: { value: 30, unit: 'Nm' },
    Cx: { value: 2000, unit: 'Nmm' },
    Cy: { value: -1, unit: 'Nm' },
  };
  const span = {
    kind: 'distributedLoad',
    id: 'weight',
    position: { x: 0, y: 120 },
    from: { value: 10, unit: 'mm' },
    to: { value: 90, unit: 'mm' },
    qy: { value: -2, unit: 'N/mm' },
  };

  it('round-trips a load and a distributed load, every field in the unit it was typed in', () => {
    expect(serializeDocument(parseDocument(only(gear, span)))).toEqual(only(gear, span));
  });

  it('reads a field left out as absent, which the kernel takes as zero', () => {
    const parsed = parseDocument(only({ kind: 'load', id: 'bare', position: { x: 0, y: 0 }, at: { value: 5, unit: 'mm' } }))
      .nodes[0];
    expect(parsed?.kind === 'load' ? [parsed.Fx, parsed.Fy, parsed.torque, parsed.Cx, parsed.Cy] : 'not a load').toEqual([
      undefined, undefined, undefined, undefined, undefined,
    ]);
  });

  it('needs a position, and both ends of a span', () => {
    expect(() => parseDocument(only({ kind: 'load', id: 'g', position: { x: 0, y: 0 } }))).toThrow(/at.*required/u);
    const { to: _to, ...open } = span;
    expect(() => parseDocument(only(open))).toThrow(/to.*required/u);
  });

  it('refuses a field typed in a unit of the wrong kind of quantity', () => {
    expect(() => parseDocument(only({ ...gear, Fx: { value: 3, unit: 'mm' } }))).toThrow(/Fx\.unit/u);
    expect(() => parseDocument(only({ ...span, qy: { value: 3, unit: 'N' } }))).toThrow(/qy\.unit/u);
  });

  it('introduces no axis', () => {
    expect(axes(parseDocument(only(gear, span)))).toEqual([]);
  });
});

describe('support and shaft nodes', () => {
  const bearing = { kind: 'support', id: 'A', position: { x: 0, y: 0 }, at: { value: 20, unit: 'mm' }, support: 'locating' };
  const shaft = (section: JsonObject): JsonObject => ({
    kind: 'shaft',
    id: 'S',
    position: { x: 0, y: 120 },
    from: { value: 0, unit: 'mm' },
    to: { value: 0.3, unit: 'm' },
    count: 61,
    E: { value: 210, unit: 'GPa' },
    section,
  });

  it('round-trips a support and every kind of shaft section', () => {
    for (const section of [
      { kind: 'round', d: { value: 40, unit: 'mm' }, d_i: { value: 25, unit: 'mm' } },
      { kind: 'secondMoment', I: { value: 1.2e5, unit: 'mm⁴' } },
      { kind: 'stepped', unit: 'mm', steps: [{ start: 0, d: 30 }, { start: 60, d: 45, d_i: 20 }, { start: 180, d: 35 }] },
    ]) {
      expect(serializeDocument(parseDocument(only(bearing, shaft(section))))).toEqual(only(bearing, shaft(section)));
    }
  });

  it('refuses a support type it does not know, and a field of the wrong kind of quantity', () => {
    expect(() => parseDocument(only({ ...bearing, support: 'hinge' }))).toThrow(/support/u);
    expect(() => parseDocument(only({ ...shaft({ kind: 'round', d: { value: 40, unit: 'mm' } }), E: { value: 3, unit: 'mm' } }))).toThrow(/E\.unit/u);
  });

  it('refuses steps out of order, and a bore that does not fit', () => {
    const steps = (rows: JsonObject[]): JsonObject => shaft({ kind: 'stepped', unit: 'mm', steps: rows });
    expect(() => parseDocument(only(steps([{ start: 50, d: 30 }, { start: 10, d: 30 }])))).toThrow(/must lie after the step before it/u);
    expect(() => parseDocument(only(steps([{ start: 0, d: 30, d_i: 30 }])))).toThrow(/must lie between zero and d/u);
  });

  it('counts a shaft as an axis, and a support as none', () => {
    const parsed = parseDocument(only(bearing, shaft({ kind: 'round', d: { value: 40, unit: 'mm' } })));
    expect(axes(parsed).map((node) => node.id)).toEqual(['S']);
  });
});

describe('load ports', () => {
  const loads: JsonValue = { kind: 'load', name: 'loads', variadic: true, description: { en: 'Every load on the shaft' } };

  it('round-trips, variadic flag and description intact', () => {
    expect(serializePort(parsePort(loads, 'port'))).toEqual(loads);
  });

  it('has no dimension and is not generic', () => {
    const port = parsePort(loads, 'port');
    expect(portDimension(port)).toBeUndefined();
    expect(isGenericPort(port)).toBe(false);
    expect(asInputPort(port, 'input')).toBe(port);
  });

  it('is never a formula output', () => {
    expect(() => asOutputPort(parsePort(loads, 'output'), 'output')).toThrow(/a load is produced by a Load node only/u);
  });
});

describe('shaft formulas', () => {
  const moment: JsonObject = {
    id: 'demo.shaft-moment',
    version: 1,
    output: { kind: 'numeric', name: 'M', unit: 'Nmm' },
    inputs: [
      { kind: 'shaft', name: 'shaft' },
      { kind: 'load', name: 'acting', variadic: true },
      { kind: 'numeric', name: 'z', unit: 'mm' },
      { kind: 'categorical', name: 'plane', domain: ['x', 'y', 'resultant'], default: 'y' },
    ],
    shaft: { answers: 'diagrams', quantities: ['moment'], acting: 'acting', shaft: 'shaft', axis: 'z', plane: 'plane' },
    description: { en: 'An invented shaft-moment record.' },
    status: 'unverified',
  };
  const shaft = moment['shaft'] as JsonObject;
  const withShaft = (change: JsonObject): JsonObject => ({ ...moment, shaft: { ...shaft, ...change } });

  it('round-trips, with no expression to state', () => {
    expect(serializeFormula(parseFormula(moment, ''))).toEqual(moment);
  });

  it('needs each field its diagram uses, and refuses the ones it does not', () => {
    const { plane: _plane, ...noPlane } = shaft;
    expect(() => parseFormula({ ...moment, shaft: noPlane }, '')).toThrow(/shaft\.plane: is required when a quantity lies in a plane/u);
    expect(() => parseFormula(withShaft({ support: 'acting' }), '')).toThrow(/shaft\.support: has no meaning for diagrams/u);
  });

  it('refuses an expression beside it', () => {
    expect(() => parseFormula({ ...moment, expression: 'z' }, '')).toThrow(/no meaning beside a shaft diagram/u);
  });

  it('takes what acts on the shaft from a variadic load port, and the shaft from a shaft port', () => {
    expect(() => parseFormula(withShaft({ acting: 'z' }), '')).toThrow(/must be a declared variadic load input/u);
    expect(() => parseFormula(withShaft({ shaft: 'z' }), '')).toThrow(/must be a declared shaft input/u);
  });

  it('keeps its position input free of a default, so unwired it runs along the shaft', () => {
    const inputs = (moment['inputs'] as JsonObject[]).map((port) => (port['name'] === 'z' ? { ...port, default: 0 } : port));
    expect(() => parseFormula({ ...moment, inputs }, '')).toThrow(/takes no default/u);
  });

  it('checks each output against the quantity it answers', () => {
    expect(() => parseFormula({ ...moment, output: { kind: 'numeric', name: 'M', unit: 'N' } }, '')).toThrow(
      /dimension its quantity is answered in/u,
    );
    expect(() => parseFormula(withShaft({ quantities: ['moment', 'shear'] }), '')).toThrow(/one output per quantity/u);
  });
});
