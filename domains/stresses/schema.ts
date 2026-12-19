/**
 * The stresses domain's part of the formats: the Mohr's circle output. It
 * holds nothing of its own — what it draws comes in on its three wires — so
 * it saves as its kind alone.
 *
 * Part of the stresses domain; nothing in the schema package imports it.
 * `./kernel.ts` loads it, which is what registers the kind.
 */

import { registerDomainOutput } from '@joveworks/schema';

/** This domain's name — its folder under `domains/` — which owns every kind it registers. */
export const STRESSES_DOMAIN = 'stresses';

declare module '@joveworks/schema' {
  interface DomainOutputTypes {
    mohrCircle: MohrCircleOutput;
  }
}

export interface MohrCircleOutput {
  readonly kind: 'mohrCircle';
}

/**
 * The plane stress state a Mohr's circle draws, named as the Stresses
 * catalogue's plane-stress records name their inputs, so a state wired into
 * one is wired into the other the same way.
 */
export const SIGMA_X_PORT = 'sigma_x';
export const SIGMA_Y_PORT = 'sigma_y';
export const TAU_XY_PORT = 'tau_xy';
export const MOHR_PORTS = [SIGMA_X_PORT, SIGMA_Y_PORT, TAU_XY_PORT] as const;

registerDomainOutput({ domain: STRESSES_DOMAIN, kind: 'mohrCircle', parse: () => ({}), serialize: () => ({}) });
