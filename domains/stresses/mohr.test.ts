/**
 * Mohr's circle: its numbers for invented stress states, and the output as a
 * NodeBook evaluates it — wired stresses, unwired ones reading zero, a swept
 * stress drawn at its first point, a wire of the wrong dimension refused.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { fromCanonical, parseUnit } from '@joveworks/units';
import { evaluateDocument } from '@joveworks/kernel';
import { DOCUMENT_SCHEMA_VERSION, parseDocument, type JsonObject } from '@joveworks/schema';

import { mohrCircle, type MohrCircleResult } from './kernel';
import { MohrFigure } from './present/MohrFigure';

const deg = (radians: number): number => (radians * 180) / Math.PI;

describe('mohrCircle', () => {
  it('centres the circle between σx and σy, with τmax its radius', () => {
    const circle = mohrCircle({ sigmaX: 80, sigmaY: -40, tauXY: 25 });
    expect(circle.centre).toBe(20);
    expect(circle.radius).toBeCloseTo(65, 12);
    expect(circle.sigma1).toBeCloseTo(85, 12);
    expect(circle.sigma2).toBeCloseTo(-45, 12);
    // tan 2θ = 50 / 120.
    expect(deg(circle.theta)).toBeCloseTo(deg(Math.atan2(50, 120) / 2), 12);
  });

  it('turns pure shear through 45°, the way τxy points', () => {
    expect(deg(mohrCircle({ sigmaX: 0, sigmaY: 0, tauXY: 30 }).theta)).toBeCloseTo(45, 12);
    expect(deg(mohrCircle({ sigmaX: 0, sigmaY: 0, tauXY: -30 }).theta)).toBeCloseTo(-45, 12);
  });

  it('turns σ₁ onto y when σy is the larger stress, without shear', () => {
    const circle = mohrCircle({ sigmaX: -10, sigmaY: 50, tauXY: 0 });
    expect(circle.sigma1).toBe(50);
    expect(deg(circle.theta)).toBeCloseTo(90, 12);
  });

  it('keeps θp in (−90°, 90°] when the shear is negative zero', () => {
    expect(deg(mohrCircle({ sigmaX: -10, sigmaY: 50, tauXY: -0 }).theta)).toBeCloseTo(90, 12);
  });

  it('shrinks a hydrostatic state to a point, at θp 0', () => {
    const circle = mohrCircle({ sigmaX: 30, sigmaY: 30, tauXY: 0 });
    expect(circle.radius).toBe(0);
    expect(circle.theta).toBe(0);
  });
});

const at = { x: 0, y: 0 };
const input = (id: string, value: JsonObject): JsonObject => ({ kind: 'input', id, position: at, value });
const scalar = (value: number, unit = 'MPa'): JsonObject => ({ kind: 'scalar', value, unit });
const wire = (from: string, port: string): JsonObject => ({ id: `${from}->${port}`, from: { node: from, port: 'value' }, to: { node: 'mohr', port } });
const evaluate = (nodes: readonly JsonObject[], edges: readonly JsonObject[]) => {
  const document = parseDocument({
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id: 'mohr',
    title: 'Mohr',
    nodes: [...nodes, { kind: 'output', id: 'mohr', position: at, output: { kind: 'mohrCircle' } }],
    edges,
    frames: [],
  });
  const evaluation = evaluateDocument(document, []);
  const result = evaluation.outputs.find((entry) => entry.nodeId === 'mohr') as MohrCircleResult | undefined;
  return { evaluation, result };
};

describe('the Mohr’s circle output', () => {
  it('draws the wired state, labelled in σx’s unit', () => {
    const { result } = evaluate(
      [input('sx', scalar(80)), input('sy', scalar(-40)), input('t', scalar(25))],
      [wire('sx', 'sigma_x'), wire('sy', 'sigma_y'), wire('t', 'tau_xy')],
    );
    expect(result?.kind).toBe('mohrCircle');
    expect(result?.unit.symbol).toBe('MPa');
    expect(fromCanonical(result?.sigma1 as number, parseUnit('MPa'))).toBeCloseTo(85, 10);
    expect(result?.unwired).toEqual([]);
  });

  it('reads an unwired σy and τxy as zero, and says which', () => {
    const { result } = evaluate([input('sx', scalar(120))], [wire('sx', 'sigma_x')]);
    expect(result?.sigma1).toBeCloseTo(120, 10);
    expect(result?.sigma2).toBe(0);
    expect(result?.unwired).toEqual(['sigma_y', 'tau_xy']);
  });

  it('draws a swept stress at its first point, with a warning', () => {
    const { evaluation, result } = evaluate(
      [input('sx', { kind: 'list', values: [50, 100], unit: 'MPa' })],
      [wire('sx', 'sigma_x')],
    );
    expect(result?.sigmaX).toBeCloseTo(50, 10);
    expect(evaluation.warnings.some((warning) => warning.kind === 'mohrCircle' && warning.nodeId === 'mohr')).toBe(true);
  });

  it('refuses a wire that is not a stress', () => {
    expect(() => evaluate([input('sx', scalar(10, 'mm'))], [wire('sx', 'sigma_x')])).toThrow();
  });
});

describe('the figure', () => {
  const render = (state: { sigmaX: number; sigmaY: number; tauXY: number }, compact = false): string =>
    renderToStaticMarkup(
      createElement(MohrFigure, {
        result: { kind: 'mohrCircle', nodeId: 'mohr', ...mohrCircle(state), unit: parseUnit('MPa'), unwired: [] },
        compact,
      }),
    );

  it('draws general, pure-shear, uniaxial and hydrostatic states without a NaN', () => {
    for (const state of [
      { sigmaX: 80, sigmaY: -40, tauXY: 25 },
      { sigmaX: 0, sigmaY: 0, tauXY: 30 },
      { sigmaX: 120, sigmaY: 0, tauXY: 0 },
      { sigmaX: 30, sigmaY: 30, tauXY: 0 },
      { sigmaX: 0, sigmaY: 0, tauXY: 0 },
    ]) {
      expect(render(state)).not.toMatch(/NaN|Infinity/u);
      expect(render(state, true)).not.toMatch(/NaN|Infinity/u);
    }
  });

  it('names the principal values in its full drawing, and leaves the labels off the compact one', () => {
    expect(render({ sigmaX: 80, sigmaY: -40, tauXY: 25 })).toContain('σ₁');
    expect(render({ sigmaX: 80, sigmaY: -40, tauXY: 25 }, true)).not.toContain('stress element');
  });
});
