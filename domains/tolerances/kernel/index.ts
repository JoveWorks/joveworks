/**
 * The tolerances domain's part of the kernel: typing and evaluating the
 * Toleranced dimension node and the `tolerance:` formula evaluator,
 * registered through the kernel's `domain.ts`. Part of the tolerances
 * domain; `../kernel.ts` loads it, which is what registers the kinds.
 */

import {
  registerKernelEvaluator,
  registerKernelNode,
  registerKernelOutput,
  registerKernelPortKind,
  type PortValue,
} from '@joveworks/kernel';

import {
  CHAIN_PORT,
  chainChannel,
  CLASS_PORT,
  DIMENSION_FIELD_UNIT,
  DIMENSION_PORT,
  MAX_PORT,
  MEAN_PORT,
  MIN_PORT,
  TOLERANCES_DOMAIN,
  dimensionFields,
  dimensionFieldValue,
  hasClassPort,
  type FormulaTolerance,
  type ToleranceChainNode,
  type TolerancedDimensionNode,
} from '../schema.js';
import { dimensionLimits, evaluateDimension, evaluateTolerance, tolerancedSeries, type TolerancedValue } from './evaluate.js';
import { CHAIN_VIEW_KINDS, chainView, type ChainViewResult } from './chainView.js';
import { chainSeries, evaluateChain, type ChainValue } from './chain.js';

declare module '@joveworks/kernel' {
  interface DomainValueTypes {
    toleranced: TolerancedValue;
    chain: ChainValue;
  }
  interface DomainResultTypes {
    chainWaterfall: ChainViewResult;
    chainContributions: ChainViewResult;
    chainLoop: ChainViewResult;
  }
  interface DomainWarningTypes {
    /** A chain view could only draw the first point of a sweep. */
    chainView: true;
  }
}

registerKernelPortKind({
  domain: TOLERANCES_DOMAIN,
  kind: 'toleranced',
  noun: 'a toleranced dimension',
  // A chain's links may arrive bundled, as a shaft's loads may.
  packable: true,
  stranded: "this wire carries a toleranced dimension, which only a chain, a fit or a dimension's distribution takes — use min, max or mean for a plain length",
  series: (value: TolerancedValue) => tolerancedSeries(value),
});

registerKernelPortKind({
  domain: TOLERANCES_DOMAIN,
  kind: 'chain',
  noun: 'a tolerance chain',
  packable: false,
  // Its parts travel together on the wire, so it is drawn as a pack's is.
  bundled: true,
  stranded: 'this wire carries a tolerance chain, which only a chain formula or a chain view takes',
  series: (value: ChainValue) => chainSeries(value),
});

registerKernelNode({
  domain: TOLERANCES_DOMAIN,
  kind: 'toleranceChain',
  resolve: (node: ToleranceChainNode, context) => {
    // A pack's shape: every numbered port with a wire is a port, taking a
    // dimension or a pack of them; the next free number is the open slot.
    for (const edge of context.document.edges) {
      if (edge.to.node === node.id && chainChannel(edge.to.port) !== undefined) context.structuredInputs(edge.to.port, 'toleranced');
    }
    context.source(CHAIN_PORT, { kind: 'chain' });
  },
  evaluate: (node: ToleranceChainNode, { resolution, values }) => new Map<string, PortValue>([[CHAIN_PORT, evaluateChain(node, resolution, values)]]),
});

registerKernelNode({
  domain: TOLERANCES_DOMAIN,
  kind: 'tolerancedDimension',
  resolve: (node: TolerancedDimensionNode, context) => {
    // A range's shape: each wireable field is a length port, its typed value the fallback.
    for (const field of dimensionFields(node)) context.field(field, DIMENSION_FIELD_UNIT, dimensionFieldValue(node, field)?.unit);
    if (hasClassPort(node)) {
      // A class may come from a category instead: one class, or a list of them to sweep.
      context.target(CLASS_PORT, { kind: 'categorical' });
      const wired = context.wired(CLASS_PORT);
      if (wired !== undefined) context.checkKind(wired, { kind: 'categorical' }, CLASS_PORT);
    }
    context.source(DIMENSION_PORT, { kind: 'toleranced' });
    // The limits read in the unit the nominal was typed in.
    const unit = node.nominal.unit;
    for (const port of [MIN_PORT, MAX_PORT, MEAN_PORT]) context.source(port, { kind: 'numeric', dimension: unit.dimension, unit });
  },
  evaluate: (node: TolerancedDimensionNode, { resolution, values }) => {
    const value = evaluateDimension(node, resolution, values);
    const { min, max, mean } = dimensionLimits(value);
    return new Map<string, PortValue>([
      [DIMENSION_PORT, value],
      [MIN_PORT, min],
      [MAX_PORT, max],
      [MEAN_PORT, mean],
    ]);
  },
});

for (const kind of CHAIN_VIEW_KINDS) {
  registerKernelOutput({
    domain: TOLERANCES_DOMAIN,
    kind,
    ports: () => [CHAIN_PORT],
    variadic: [],
    resolve: (_node, context) => {
      context.target(CHAIN_PORT, { kind: 'chain' });
      const wired = context.wired(CHAIN_PORT);
      if (wired !== undefined) context.checkKind(wired, { kind: 'chain' }, CHAIN_PORT);
    },
    evaluate: (node, { resolution, values, warnings }) => chainView(kind, node, resolution, values, warnings),
  });
}

registerKernelEvaluator({
  domain: TOLERANCES_DOMAIN,
  key: 'tolerance',
  evaluate: (node, formula, spec: FormulaTolerance, { resolution, values }) => evaluateTolerance(node, formula, spec, resolution, values),
});

export { dimensionLimits, tolerancedSeries } from './evaluate.js';
export { CHAIN_VIEW_KINDS, chainSummary } from './chainView.js';
export type { ChainLinkValue, ChainValue } from './chain.js';
export type { ChainSummary, ChainViewKind, ChainViewLink, ChainViewResult } from './chainView.js';
export type { DimensionLimits, TolerancedValue } from './evaluate.js';
export {
  GENERAL_CLASS_NAMES,
  GENERAL_CLASSES,
  generalDeviations,
  isoDeviations,
  LimitsError,
  parseIsoClass,
  standardTolerance,
  type Deviations,
  type GeneralClass,
  type IsoClass,
} from './limits.js';
