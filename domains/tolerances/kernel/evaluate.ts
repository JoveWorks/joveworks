/**
 * Evaluating the tolerances domain: the Toleranced dimension node, and the
 * `tolerance:` formula evaluator that stacks chains, judges fits and turns a
 * dimension into the mean and σ of a process. `./index.ts` registers these
 * with the kernel's `domain.ts`.
 *
 * Every number is canonical, so every length is in millimetres, the unit the
 * ISO tables are written in.
 */

import { toCanonical } from '@joveworks/units';
import type { Formula, Port } from '@joveworks/schema';
import {
  assertGridSize,
  categoricalScalar,
  endpointKey,
  gridSize,
  indexer,
  inputPortValue,
  KernelError,
  reader,
  scalarSeries,
  unionAxes,
  valueAtEdge,
  type Axis,
  type CategoricalSeries,
  type NumericSeries,
  type PortValue,
  type Resolution,
} from '@joveworks/kernel';

import {
  CLASS_PORT,
  dimensionFieldValue,
  type DimensionField,
  type FormulaTolerance,
  type TolerancedDimensionNode,
} from '../schema.js';
import { GENERAL_CLASSES, generalDeviations, isoDeviations, LimitsError, type Deviations, type GeneralClass } from './limits.js';

/**
 * What a Toleranced dimension node produces: its nominal size and its upper
 * and lower deviations, each a series so a swept nominal (and with it the
 * class's deviations) broadcasts like any other value.
 *
 * Like a load, it never reaches an expression — only a `tolerance:`
 * formula's toleranced ports take one.
 */
export interface TolerancedValue {
  readonly kind: 'toleranced';
  readonly nominal: NumericSeries;
  readonly upper: NumericSeries;
  readonly lower: NumericSeries;
}

/** A dimension's numbers as series, for broadcasting and the zip checks. */
export function tolerancedSeries(value: TolerancedValue): readonly NumericSeries[] {
  return [value.nominal, value.upper, value.lower];
}

/** A series of `axes` filled cell by cell. */
function fill(axes: readonly Axis[], at: (cell: number) => number): NumericSeries {
  const data = new Array<number>(gridSize(axes));
  for (let cell = 0; cell < data.length; cell += 1) data[cell] = at(cell);
  return { kind: 'numeric', axes, data };
}

/** The three plain lengths a dimension's node also outputs. */
export interface DimensionLimits {
  readonly min: NumericSeries;
  readonly max: NumericSeries;
  readonly mean: NumericSeries;
}

export function dimensionLimits(value: TolerancedValue): DimensionLimits {
  const axes = unionAxes(...tolerancedSeries(value).map((series) => series.axes));
  const nominal = reader(value.nominal, axes);
  const upper = reader(value.upper, axes);
  const lower = reader(value.lower, axes);
  return {
    min: fill(axes, (cell) => nominal(cell) + lower(cell)),
    max: fill(axes, (cell) => nominal(cell) + upper(cell)),
    mean: fill(axes, (cell) => nominal(cell) + (upper(cell) + lower(cell)) / 2),
  };
}

/**
 * A Toleranced dimension node's value: its fields as typed or wired, and
 * its deviations looked up at each nominal size for a class.
 */
export function evaluateDimension(
  node: TolerancedDimensionNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): TolerancedValue {
  const field = (name: DimensionField): NumericSeries => {
    const key = endpointKey(node.id, name);
    const edge = resolution.incoming.get(key)?.[0];
    if (edge === undefined) {
      const typed = dimensionFieldValue(node, name);
      return scalarSeries(typed === undefined ? 0 : toCanonical(typed.value, typed.unit));
    }
    const wired = valueAtEdge(edge, key, values);
    if (wired.kind !== 'numeric') throw new KernelError(`'${name}' needs a length, not a ${wired.kind} value`, key);
    return wired;
  };

  const nominal = field('nominal');
  const tolerance = node.tolerance;
  if (tolerance.kind === 'deviations') {
    const upper = field('upper');
    const lower = field('lower');
    const axes = unionAxes(upper.axes, lower.axes);
    const readUpper = reader(upper, axes);
    const readLower = reader(lower, axes);
    for (let cell = 0; cell < gridSize(axes); cell += 1) {
      if (readUpper(cell) < readLower(cell)) {
        throw new KernelError('the upper deviation lies below the lower one', endpointKey(node.id, 'upper'));
      }
    }
    return { kind: 'toleranced', nominal, upper, lower };
  }

  // The class as typed, or as wired: a category, or a list of them to sweep.
  const classKey = endpointKey(node.id, CLASS_PORT);
  const classEdge = resolution.incoming.get(classKey)?.[0];
  let classes: CategoricalSeries = categoricalScalar(tolerance.class);
  if (classEdge !== undefined) {
    const wired = valueAtEdge(classEdge, classKey, values);
    if (wired.kind !== 'categorical') throw new KernelError(`'${CLASS_PORT}' needs a class, not a ${wired.kind} value`, classKey);
    classes = wired;
  }
  const axes = unionAxes(nominal.axes, classes.axes);
  assertGridSize(axes, node.id);
  const readNominal = reader(nominal, axes);
  const readClass = indexer(classes, axes);
  const lookUp = (cell: number): Deviations => {
    const written = (classes.data[readClass(cell)] as string).trim();
    try {
      if (tolerance.kind === 'iso286') return isoDeviations(readNominal(cell), written);
      if (!(GENERAL_CLASSES as readonly string[]).includes(written)) {
        throw new LimitsError(`'${written}' is not an ISO 2768-1 class — use f, m, c or v`);
      }
      return generalDeviations(readNominal(cell), written as GeneralClass);
    } catch (error) {
      // A wired class is the port's fault; a typed one, with a wired or typed nominal, the node's.
      if (error instanceof LimitsError) throw new KernelError(error.message, classEdge === undefined ? node.id : classKey);
      throw error;
    }
  };
  const deviations = Array.from({ length: gridSize(axes) }, (_unused, cell) => lookUp(cell));
  return {
    kind: 'toleranced',
    nominal,
    upper: { kind: 'numeric', axes, data: deviations.map((entry) => entry.upper) },
    lower: { kind: 'numeric', axes, data: deviations.map((entry) => entry.lower) },
  };
}

// --- the tolerance: evaluator -------------------------------------------------------

/**
 * Every dimension wired into a variadic toleranced port, in wire order: a
 * wire from a pack is opened up into the dimensions it holds.
 */
function wiredDimensions(nodeId: string, port: string, resolution: Resolution, values: ReadonlyMap<string, PortValue>): readonly TolerancedValue[] {
  const key = endpointKey(nodeId, port);
  return (resolution.incoming.get(key) ?? []).flatMap((edge): TolerancedValue[] => {
    const value = valueAtEdge(edge, key, values);
    if (value.kind === 'toleranced') return [value];
    if (value.kind === 'bundle') {
      return value.values.map((channel) => {
        if (channel.kind !== 'toleranced') throw new KernelError(`'${edge.from.node}' bundles something that is not a toleranced dimension`, key);
        return channel;
      });
    }
    throw new KernelError(`'${edge.from.node}.${edge.from.port}' is not a toleranced dimension`, key);
  });
}

/** The one dimension wired into a single toleranced port. */
function wiredDimension(nodeId: string, port: string, resolution: Resolution, values: ReadonlyMap<string, PortValue>): TolerancedValue {
  const key = endpointKey(nodeId, port);
  const edge = resolution.incoming.get(key)?.[0];
  if (edge === undefined) throw new KernelError(`wire a Toleranced dimension into '${port}'`, key);
  const value = valueAtEdge(edge, key, values);
  if (value.kind !== 'toleranced') throw new KernelError(`'${port}' needs a toleranced dimension`, key);
  return value;
}

/** A dimension read cell by cell over a shared grid: its mean size and its half tolerance. */
interface ReadDimension {
  readonly mean: (cell: number) => number;
  readonly half: (cell: number) => number;
  readonly min: (cell: number) => number;
  readonly max: (cell: number) => number;
}

function readDimension(value: TolerancedValue, axes: readonly Axis[]): ReadDimension {
  const nominal = reader(value.nominal, axes);
  const upper = reader(value.upper, axes);
  const lower = reader(value.lower, axes);
  return {
    mean: (cell) => nominal(cell) + (upper(cell) + lower(cell)) / 2,
    half: (cell) => (upper(cell) - lower(cell)) / 2,
    min: (cell) => nominal(cell) + lower(cell),
    max: (cell) => nominal(cell) + upper(cell),
  };
}

/**
 * A `tolerance` record (`FormulaTolerance`): a chain's gap and its limits, a
 * fit's clearances and verdict, or a dimension's mean and σ — broadcast over
 * one grid with everything it reads.
 */
export function evaluateTolerance(
  node: { readonly id: string },
  formula: Formula,
  spec: FormulaTolerance,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): ReadonlyMap<string, PortValue> {
  const nodeId = node.id;
  const outputs = formula.outputs.map((output) => output.name);
  const grid = (...series: readonly NumericSeries[]): readonly Axis[] => {
    const axes = unionAxes(...series.map((entry) => entry.axes));
    assertGridSize(axes, nodeId);
    return axes;
  };

  if (spec.computes === 'worstCase' || spec.computes === 'rss') {
    const adds = wiredDimensions(nodeId, spec.adds as string, resolution, values);
    const subtracts = wiredDimensions(nodeId, spec.subtracts as string, resolution, values);
    if (adds.length === 0) throw new KernelError(`'${spec.adds}' has nothing wired to it`, endpointKey(nodeId, spec.adds as string));
    const axes = grid(...[...adds, ...subtracts].flatMap(tolerancedSeries));
    const opening = adds.map((value) => readDimension(value, axes));
    const closing = subtracts.map((value) => readDimension(value, axes));
    const links = [...opening, ...closing];
    const gap = fill(axes, (cell) =>
      opening.reduce((sum, link) => sum + link.mean(cell), 0) - closing.reduce((sum, link) => sum + link.mean(cell), 0),
    );
    // Worst case adds the half tolerances; RSS adds them in quadrature,
    // as independent, centred links whose bands are the same multiple of σ.
    const spread = fill(axes, (cell) =>
      spec.computes === 'worstCase'
        ? links.reduce((sum, link) => sum + link.half(cell), 0)
        : Math.sqrt(links.reduce((sum, link) => sum + link.half(cell) ** 2, 0)),
    );
    return new Map<string, PortValue>([
      [outputs[0] as string, gap],
      [outputs[1] as string, { kind: 'numeric', axes, data: gap.data.map((value, cell) => value - (spread.data[cell] as number)) }],
      [outputs[2] as string, { kind: 'numeric', axes, data: gap.data.map((value, cell) => value + (spread.data[cell] as number)) }],
    ]);
  }

  if (spec.computes === 'fit') {
    const hole = wiredDimension(nodeId, spec.hole as string, resolution, values);
    const shaft = wiredDimension(nodeId, spec.shaft as string, resolution, values);
    const axes = grid(...tolerancedSeries(hole), ...tolerancedSeries(shaft));
    const h = readDimension(hole, axes);
    const s = readDimension(shaft, axes);
    const smallest = fill(axes, (cell) => h.min(cell) - s.max(cell));
    const largest = fill(axes, (cell) => h.max(cell) - s.min(cell));
    const verdict: CategoricalSeries = {
      kind: 'categorical',
      axes,
      data: smallest.data.map((low, cell) => (low >= 0 ? 'clearance' : (largest.data[cell] as number) <= 0 ? 'interference' : 'transition')),
    };
    return new Map<string, PortValue>([
      [outputs[0] as string, smallest],
      [outputs[1] as string, largest],
      [outputs[2] as string, verdict],
    ]);
  }

  const dimension = wiredDimension(nodeId, spec.dimension as string, resolution, values);
  const cpPort = formula.inputs.find((port) => port.name === spec.cp) as Port;
  const cp = inputPortValue(node, cpPort, resolution, values);
  const cpKey = endpointKey(nodeId, cpPort.name);
  if (cp.kind !== 'numeric') throw new KernelError(`'${cpPort.name}' needs a number`, cpKey);
  const axes = grid(...tolerancedSeries(dimension), cp);
  const d = readDimension(dimension, axes);
  const readCp = reader(cp, axes);
  const sigma = fill(axes, (cell) => {
    const capability = readCp(cell);
    if (!(capability > 0)) throw new KernelError('the process capability must be above zero', cpKey);
    // A centred normal process with capability Cp spends ±3·Cp·σ on the band.
    return (2 * d.half(cell)) / (6 * capability);
  });
  return new Map<string, PortValue>([
    [outputs[0] as string, fill(axes, d.mean)],
    [outputs[1] as string, sigma],
  ]);
}
