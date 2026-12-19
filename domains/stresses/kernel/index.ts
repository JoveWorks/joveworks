/**
 * The stresses domain's kernel part: the Mohr's circle output, typed and
 * evaluated.
 */

import { registerKernelOutput } from '@joveworks/kernel';

import { MOHR_PORTS, STRESSES_DOMAIN } from '../schema.js';
import { evaluateMohrCircle, STRESS_UNIT, type MohrCircleResult } from './mohr.js';

declare module '@joveworks/kernel' {
  interface DomainResultTypes {
    mohrCircle: MohrCircleResult;
  }
  interface DomainWarningTypes {
    /** A Mohr's circle drew the first point of a swept stress. */
    mohrCircle: true;
  }
}

registerKernelOutput({
  domain: STRESSES_DOMAIN,
  kind: 'mohrCircle',
  ports: () => MOHR_PORTS,
  variadic: [],
  // Each port takes one stress; a wire of another dimension is refused when it is made.
  resolve: (_node, context) => {
    for (const port of MOHR_PORTS) context.field(port, STRESS_UNIT, context.wired(port)?.unit);
  },
  evaluate: (node, { resolution, values, warnings }) => evaluateMohrCircle(node, resolution, values, warnings),
});

export { mohrCircle, STRESS_UNIT } from './mohr.js';
export type { MohrCircle, MohrCircleResult, MohrState } from './mohr.js';
