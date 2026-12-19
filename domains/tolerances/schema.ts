/**
 * The tolerances domain's part of the formats: the Toleranced dimension
 * node, the `toleranced` port kind it produces, and the `tolerance:`
 * formula evaluator that stacks, fits and samples toleranced dimensions.
 * It adds its kinds through `domain.ts`, as the shafts domain does: declaration
 * merging for the types, a registration for the parsers, run when this
 * module loads.
 *
 * Part of the tolerances domain; nothing in the schema package imports it.
 * `./kernel.ts` loads it, which is what registers the kinds.
 */

import { dimensionsEqual, DIMENSIONLESS, LENGTH, parseUnit, toCanonical, type Dimension, type Unit } from '@joveworks/units';
import {
  fail,
  join,
  optional,
  parseQuantity,
  portDimension,
  put,
  readBoolean,
  readEnum,
  readName,
  readObject,
  readString,
  registerDomainEvaluator,
  registerDomainNode,
  registerDomainOutput,
  registerDomainPort,
  required,
  serializeQuantity,
  type JsonObject,
  type JsonValue,
  type NodeBase,
  type OutputPort,
  type Port,
  type PortBase,
  type Quantity,
} from '@joveworks/schema';

import { GENERAL_CLASSES, parseIsoClass, LimitsError, type GeneralClass } from './kernel/limits.js';

/** This domain's name — its folder under `domains/` — which owns every kind it registers. */
export const TOLERANCES_DOMAIN = 'tolerances';

declare module '@joveworks/schema' {
  interface DomainNodeTypes {
    tolerancedDimension: TolerancedDimensionNode;
  }
  interface DomainPortTypes {
    toleranced: TolerancedPort;
  }
  interface DomainOutputTypes {
    chainWaterfall: ChainViewOutput<'chainWaterfall'>;
    chainContributions: ChainViewOutput<'chainContributions'>;
    chainLoop: ChainViewOutput<'chainLoop'>;
  }
  interface Formula {
    /** Optional toleranced-dimension evaluator; a formula carrying it has no expression and no other evaluator. */
    readonly tolerance?: FormulaTolerance;
  }
}

/**
 * How a dimension's tolerance is given:
 *
 * - `iso286` — a tolerance class from ISO 286, `H7` for a hole or `g6` for a
 *   shaft, looked up at the nominal size;
 * - `iso2768` — a general tolerance from ISO 2768-1, f, m, c or v: what a
 *   drawing's title block gives every size it does not tolerance itself;
 * - `deviations` — the upper and lower deviation, as a drawing writes
 *   20 +0.10/−0.05. Either may be negative; `upper ≥ lower`.
 */
export type Tolerance =
  | { readonly kind: 'iso286'; readonly class: string }
  | { readonly kind: 'iso2768'; readonly class: GeneralClass }
  | { readonly kind: 'deviations'; readonly upper: Quantity; readonly lower: Quantity };

export const TOLERANCE_KINDS = ['iso286', 'iso2768', 'deviations'] as const;

/**
 * One size as a drawing gives it: a nominal size and its tolerance. The
 * whole thing travels on one `toleranced` wire into a chain or a fit, so a
 * chain never has to pair a size with its tolerance by wire order.
 *
 * `nominal` is a port of the same name, the typed value applying until
 * something is wired there; so are `upper` and `lower` when the tolerance
 * is given as deviations, and `class`, a categorical port, when it is given
 * by a class. Out come the dimension itself and its smallest,
 * largest and mean size as plain lengths.
 */
export interface TolerancedDimensionNode extends NodeBase {
  readonly kind: 'tolerancedDimension';
  readonly nominal: Quantity;
  readonly tolerance: Tolerance;
}

/** A Toleranced dimension's output ports. */
export const DIMENSION_PORT = 'dimension';
export const MIN_PORT = 'min';
export const MAX_PORT = 'max';
export const MEAN_PORT = 'mean';

/**
 * A class's input port: an ISO 286 or ISO 2768-1 class typed on the node,
 * or wired from a category — a list of classes sweeps them.
 */
export const CLASS_PORT = 'class';

/** Whether a tolerance is given by a class, which its `class` port can then take from a wire. */
export function hasClassPort(node: TolerancedDimensionNode): boolean {
  return node.tolerance.kind !== 'deviations';
}

export type DimensionField = 'nominal' | 'upper' | 'lower';

/** Every field is a length; this is the unit a fresh node is typed in. */
export const DIMENSION_FIELD_UNIT: Unit = parseUnit('mm');

/** A Toleranced dimension's wireable fields, in display order, given its tolerance. */
export function dimensionFields(node: TolerancedDimensionNode): readonly DimensionField[] {
  return node.tolerance.kind === 'deviations' ? ['nominal', 'upper', 'lower'] : ['nominal'];
}

/** A Toleranced dimension's typed value for one wireable field, if it has one. */
export function dimensionFieldValue(node: TolerancedDimensionNode, field: DimensionField): Quantity | undefined {
  if (field === 'nominal') return node.nominal;
  return node.tolerance.kind === 'deviations' ? node.tolerance[field] : undefined;
}

/**
 * A toleranced dimension, as a Toleranced dimension node produces it.
 * Input-only: only that node makes one. `variadic` takes one wire per
 * link of a chain.
 */
export interface TolerancedPort extends PortBase {
  readonly kind: 'toleranced';
  readonly variadic?: boolean;
}

/**
 * A drawing of a chain: the toleranced dimensions wired into `adds` and
 * `subtracts`, as a chain formula takes them. Three kinds, one per picture —
 * a tolerance waterfall, the parts' contributions, the loop diagram — with
 * nothing to configure: everything they show comes from their wires.
 */
export interface ChainViewOutput<K extends 'chainWaterfall' | 'chainContributions' | 'chainLoop'> {
  readonly kind: K;
}

/** What a `tolerance` record computes. */
export const TOLERANCE_COMPUTES = ['worstCase', 'rss', 'fit', 'distribution'] as const;
export type ToleranceComputes = (typeof TOLERANCE_COMPUTES)[number];

/** A fit's verdict, the domain of its categorical output. */
export const FIT_KINDS = ['clearance', 'transition', 'interference'] as const;

/**
 * A formula answered from toleranced dimensions rather than an expression:
 *
 * - `worstCase` — a chain's gap from the dimensions wired into `adds` (they
 *   open it as they grow) and `subtracts` (they close it): three outputs,
 *   the gap at every part's mid-tolerance, its smallest and its largest
 *   when every part sits at the wrong end of its band.
 * - `rss` — the same three outputs, the limits from adding the half
 *   tolerances in quadrature.
 * - `fit` — a hole and a shaft: the smallest and largest clearance
 *   (negative is interference), and whether the fit is a clearance,
 *   transition or interference fit.
 * - `distribution` — the mean and standard deviation a centred normal
 *   process with capability `cp` makes the dimension with, to wire into a
 *   Monte Carlo generator.
 *
 * Each names the declared inputs it reads; the outputs are what the record
 * computes, in order.
 */
export interface FormulaTolerance {
  readonly computes: ToleranceComputes;
  /** `worstCase`, `rss`: the declared variadic toleranced input of links that open the gap. */
  readonly adds?: string;
  /** `worstCase`, `rss`: the declared variadic toleranced input of links that close it. */
  readonly subtracts?: string;
  /** `fit`: the declared toleranced input of the hole. */
  readonly hole?: string;
  /** `fit`: the declared toleranced input of the shaft. */
  readonly shaft?: string;
  /** `distribution`: the declared toleranced input. */
  readonly dimension?: string;
  /** `distribution`: the declared dimensionless input for the process capability. */
  readonly cp?: string;
}

function parseLength(value: JsonValue | undefined, path: string): Quantity {
  if (value === undefined) fail(path, 'is required');
  const quantity = parseQuantity(value, path);
  if (!dimensionsEqual(quantity.unit.dimension, LENGTH)) {
    fail(join(path, 'unit'), `'${quantity.unit.symbol}' is not a length`);
  }
  return quantity;
}

function parseTolerance(value: JsonValue, path: string): Tolerance {
  const object = readObject(value, path);
  const kind = readEnum(required(object, 'kind', path), join(path, 'kind'), TOLERANCE_KINDS);
  if (kind === 'iso286') {
    const text = readString(required(object, 'class', path), join(path, 'class'));
    try {
      parseIsoClass(text);
    } catch (error) {
      if (error instanceof LimitsError) fail(join(path, 'class'), error.message);
      throw error;
    }
    return { kind, class: text.trim() };
  }
  if (kind === 'iso2768') return { kind, class: readEnum(required(object, 'class', path), join(path, 'class'), GENERAL_CLASSES) };
  return { kind, upper: parseLength(object['upper'], join(path, 'upper')), lower: parseLength(object['lower'], join(path, 'lower')) };
}

function serializeTolerance(tolerance: Tolerance): JsonObject {
  if (tolerance.kind === 'deviations') {
    return { kind: tolerance.kind, upper: serializeQuantity(tolerance.upper), lower: serializeQuantity(tolerance.lower) };
  }
  return { kind: tolerance.kind, class: tolerance.class };
}

function parseToleranceRecord(value: JsonValue, path: string): FormulaTolerance {
  const object = readObject(value, path);
  const name = (key: string): string | undefined => optional(object, key, path, readName);
  return {
    computes: readEnum(required(object, 'computes', path), join(path, 'computes'), TOLERANCE_COMPUTES),
    ...put('adds', name('adds')),
    ...put('subtracts', name('subtracts')),
    ...put('hole', name('hole')),
    ...put('shaft', name('shaft')),
    ...put('dimension', name('dimension')),
    ...put('cp', name('cp')),
  };
}

function serializeToleranceRecord(record: FormulaTolerance): JsonObject {
  return {
    computes: record.computes,
    ...put('adds', record.adds),
    ...put('subtracts', record.subtracts),
    ...put('hole', record.hole),
    ...put('shaft', record.shaft),
    ...put('dimension', record.dimension),
    ...put('cp', record.cp),
  };
}

/** The fields each kind of record reads, in the order they are checked. */
const RECORD_FIELDS: Readonly<Record<ToleranceComputes, readonly (keyof Omit<FormulaTolerance, 'computes'>)[]>> = {
  worstCase: ['adds', 'subtracts'],
  rss: ['adds', 'subtracts'],
  fit: ['hole', 'shaft'],
  distribution: ['dimension', 'cp'],
};

/**
 * Every name a `FormulaTolerance` uses resolves to an input of the right
 * shape, each field is present exactly when its record reads it, and the
 * outputs are what the record computes.
 */
function checkToleranceRecord(record: FormulaTolerance, inputs: readonly Port[], outputs: readonly OutputPort[], path: string): void {
  const at = (key: string): string => join(path, `tolerance.${key}`);
  const reads = RECORD_FIELDS[record.computes];
  for (const key of ['adds', 'subtracts', 'hole', 'shaft', 'dimension', 'cp'] as const) {
    const present = record[key] !== undefined;
    if (reads.includes(key) && !present) fail(at(key), `is required for ${record.computes}`);
    if (!reads.includes(key) && present) fail(at(key), `has no meaning for ${record.computes} — leave it off`);
  }
  const find = (name: string): Port | undefined => inputs.find((port) => port.name === name);
  const toleranced = (key: 'adds' | 'subtracts' | 'hole' | 'shaft' | 'dimension', variadic: boolean): void => {
    const name = record[key] as string;
    const port = find(name);
    const isVariadic = (port as { readonly variadic?: boolean } | undefined)?.variadic === true;
    if (port?.kind !== 'toleranced' || isVariadic !== variadic) {
      fail(at(key), `'${name}' must be a declared ${variadic ? 'variadic' : 'single'} toleranced input`);
    }
  };

  const numeric = (output: OutputPort | undefined, dimension: Dimension): boolean => {
    const actual = output === undefined ? undefined : portDimension(output);
    return output?.kind === 'numeric' && actual !== undefined && dimensionsEqual(actual, dimension);
  };
  let produces: string;
  let fits: boolean;
  if (record.computes === 'worstCase' || record.computes === 'rss') {
    toleranced('adds', true);
    toleranced('subtracts', true);
    produces = 'three lengths: the gap, its smallest and its largest';
    fits = outputs.length === 3 && outputs.every((output) => numeric(output, LENGTH));
  } else if (record.computes === 'fit') {
    toleranced('hole', false);
    toleranced('shaft', false);
    const verdict = outputs[2];
    produces = 'the smallest and largest clearance, then a categorical clearance, transition or interference';
    fits =
      outputs.length === 3 &&
      numeric(outputs[0], LENGTH) &&
      numeric(outputs[1], LENGTH) &&
      verdict?.kind === 'categorical' &&
      FIT_KINDS.every((kind) => verdict.domain.includes(kind));
  } else {
    toleranced('dimension', false);
    const cp = find(record.cp as string);
    const cpDimension = cp === undefined ? undefined : portDimension(cp);
    if (cp?.kind !== 'numeric' || cpDimension === undefined || !dimensionsEqual(cpDimension, DIMENSIONLESS)) {
      fail(at('cp'), `'${record.cp}' must be a declared dimensionless input`);
    }
    produces = 'two lengths: the mean and the standard deviation';
    fits = outputs.length === 2 && outputs.every((output) => numeric(output, LENGTH));
  }
  if (!fits) fail(join(path, 'output'), `a ${record.computes} record declares ${produces}`);
}

registerDomainNode({
  domain: TOLERANCES_DOMAIN,
  kind: 'tolerancedDimension',
  parse: (object, path) => {
    const tolerance = parseTolerance(required(object, 'tolerance', path), join(path, 'tolerance'));
    // A wired field can still break the order, which the kernel checks.
    if (tolerance.kind === 'deviations' && toCanonical(tolerance.upper.value, tolerance.upper.unit) < toCanonical(tolerance.lower.value, tolerance.lower.unit)) {
      fail(join(path, 'tolerance.upper'), 'lies below the lower deviation');
    }
    return { nominal: parseLength(object['nominal'], join(path, 'nominal')), tolerance };
  },
  serialize: (node: TolerancedDimensionNode) => ({
    nominal: serializeQuantity(node.nominal),
    tolerance: serializeTolerance(node.tolerance),
  }),
});

for (const kind of ['chainWaterfall', 'chainContributions', 'chainLoop'] as const) {
  registerDomainOutput({ domain: TOLERANCES_DOMAIN, kind, parse: () => ({}), serialize: () => ({}) });
}

registerDomainPort({
  domain: TOLERANCES_DOMAIN,
  kind: 'toleranced',
  parse: (object, path) => put('variadic', optional(object, 'variadic', path, readBoolean)),
  serialize: (port: TolerancedPort) => put('variadic', port.variadic),
  outputRefusal: 'a toleranced dimension is produced by a Toleranced dimension node only — a catalogue formula cannot produce one',
});

registerDomainEvaluator({
  domain: TOLERANCES_DOMAIN,
  key: 'tolerance',
  noun: 'a tolerance calculation',
  parse: parseToleranceRecord,
  check: (record: FormulaTolerance, ports, path) =>
    checkToleranceRecord(record, ports.inputs as readonly Port[], ports.outputs as readonly OutputPort[], path),
  serialize: serializeToleranceRecord,
});
