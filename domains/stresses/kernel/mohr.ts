/**
 * A plane stress state as Mohr's circle draws it: the centre and radius, the
 * principal stresses at either end, and the angle from x to the major
 * principal direction.
 *
 * Sign conventions, as the drawing uses them: a normal stress is positive in
 * tension; τxy is positive when it acts along +y on the +x face (and so
 * along +x on the +y face); angles are positive counter-clockwise, from x.
 */

import { parseUnit, type Unit } from '@joveworks/units';
import type { OutputNode } from '@joveworks/schema';
import { endpointKey, KernelError, valueAtEdge, type OutputBase, type PortValue, type Resolution, type Warning } from '@joveworks/kernel';

import { SIGMA_X_PORT, SIGMA_Y_PORT, TAU_XY_PORT } from '../schema.js';

/** The unit a stress is shown in when nothing wired says otherwise. */
export const STRESS_UNIT: Unit = parseUnit('N/mm²');

export interface MohrState {
  /** Canonical stresses (N/mm²). */
  readonly sigmaX: number;
  readonly sigmaY: number;
  readonly tauXY: number;
}

export interface MohrCircle extends MohrState {
  /** (σx + σy) / 2, the circle's centre on the σ axis. */
  readonly centre: number;
  /** √(((σx − σy)/2)² + τxy²): the radius, and the largest in-plane shear stress. */
  readonly radius: number;
  readonly sigma1: number;
  readonly sigma2: number;
  /**
   * The angle θp from x to σ₁'s direction, counter-clockwise, in radians, in
   * (−π/2, π/2]: tan 2θp = 2τxy / (σx − σy), the quadrant from the signs.
   * Zero for a state with no shear and σx ≥ σy, including a hydrostatic one,
   * where every direction is principal.
   */
  readonly theta: number;
}

export function mohrCircle(state: MohrState): MohrCircle {
  const { sigmaX, sigmaY, tauXY } = state;
  const centre = (sigmaX + sigmaY) / 2;
  const radius = Math.hypot((sigmaX - sigmaY) / 2, tauXY);
  let theta = radius === 0 ? 0 : Math.atan2(2 * tauXY, sigmaX - sigmaY) / 2;
  // atan2 gives −π for (−0 shear, σx < σy); keep θp in (−π/2, π/2].
  if (theta <= -Math.PI / 2) theta += Math.PI;
  return { ...state, centre, radius, sigma1: centre + radius, sigma2: centre - radius, theta };
}

export interface MohrCircleResult extends OutputBase, MohrCircle {
  readonly kind: 'mohrCircle';
  /** The unit to label stresses in: σx's own, else N/mm². */
  readonly unit: Unit;
  /** The ports left unwired, which read as zero. */
  readonly unwired: readonly string[];
}

/**
 * The circle for the state wired in. σx must be wired; σy and τxy read as
 * zero when they are not, which is what a beam's surface under bending and
 * torsion is (σy = 0) and what a bar in pure tension is (τxy = 0 too). A
 * circle is one state, so a stress that varies across a sweep is drawn at
 * its first point, with a warning that says so — as the shaft view does.
 */
export function evaluateMohrCircle(
  node: OutputNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
  warnings: Warning[],
): Omit<MohrCircleResult, keyof OutputBase> {
  let swept = false;
  const unwired: string[] = [];
  let unit: Unit | undefined;
  const read = (port: string): number => {
    const key = endpointKey(node.id, port);
    const edge = resolution.incoming.get(key)?.[0];
    if (edge === undefined) {
      if (port === SIGMA_X_PORT) throw new KernelError('wire the normal stress σx into its port', key);
      unwired.push(port);
      return 0;
    }
    const value = valueAtEdge(edge, key, values);
    if (value.kind !== 'numeric') throw new KernelError('this port needs a stress', key);
    if (value.axes.length > 0) swept = true;
    unit ??= resolution.sources.get(endpointKey(edge.from.node, edge.from.port))?.unit;
    return value.data[0] as number;
  };
  const circle = mohrCircle({ sigmaX: read(SIGMA_X_PORT), sigmaY: read(SIGMA_Y_PORT), tauXY: read(TAU_XY_PORT) });
  if (swept) {
    warnings.push({
      kind: 'mohrCircle',
      nodeId: node.id,
      message: 'a stress wired here varies across a sweep — the circle shows its first point',
    });
  }
  return { kind: 'mohrCircle', ...circle, unit: unit ?? STRESS_UNIT, unwired };
}
