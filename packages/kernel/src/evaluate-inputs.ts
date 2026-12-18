/**
 * Evaluating the nodes a value enters through: input and range nodes, Monte
 * Carlo generators, files, lookup tables, catalogue tables and interpolation.
 * Part of `evaluate.ts`'s single pass, which calls these in graph order.
 */

import { isGenericDimension, toCanonical } from '@joveworks/units';
import {
  X_PORT,
  MIN_PORT,
  MAX_PORT,
  MEAN_PORT,
  STDDEV_PORT,
  MODE_PORT,
  VALUES_PORT,
  WEIGHTS_PORT,
  START_PORT,
  STOP_PORT,
  XS_PORT,
  YS_PORT,
  lutRows,
  isRange,
  renardValues,
  type FileNode,
  type InputNode,
  type MonteCarloGeneratorNode,
  type LookupCell,
  type RangeNode,
  type TableNode,
  type LutNode,
  type InterpolateNode,
} from '@joveworks/schema';
import { monteCarloSamples } from './random.js';
import { KernelError } from './errors.js';
import { endpointKey, type Resolution } from './graph.js';
import { interpolate } from './interpolate.js';
import {
  isSeries,
  scalarSeries,
  categoricalScalar,
  type Axis,
  type NumericSeries,
  type PortValue,
  type Series,
} from './series.js';
import type { Warning } from './warnings.js';
import {
  valueAtEdge,
} from './evaluate.js';

// --- input nodes ------------------------------------------------------------

/**
 * One distribution parameter's value: the wired edge if `name`'s port has
 * one — already canonical, like every resolved value — else the node's own
 * typed field, converted in here the same way `inputValue` converts a bare
 * literal. `CompareNode.threshold`'s pattern, minus the dimension inference
 * `evaluateCompare` needs (`resolveGraph`'s `monteCarloGenerator` branch
 * already pins every one of these ports to `node.unit`'s dimension, since
 * there is no `value` port here to infer it from).
 *
 * A wired source has to collapse to one number: unlike `threshold`, which is
 * allowed to line up one bound per point against the value it bounds, a
 * distribution parameter has nothing on this node's own axis to line up
 * against — the generator is what introduces that axis in the first place.
 */
function generatorParam(
  node: MonteCarloGeneratorNode,
  name: string,
  literal: number,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): number {
  const key = endpointKey(node.id, name);
  const edge = resolution.incoming.get(key)?.[0];
  if (edge === undefined) return toCanonical(literal, node.unit);
  const wired = valueAtEdge(edge, key, values);
  if (wired.kind !== 'numeric') {
    throw new KernelError(`'${name}' needs a numeric value, not a categorical one`, key);
  }
  if (wired.data.length !== 1) {
    throw new KernelError(
      `'${name}' needs a single value, not a swept series of ${wired.data.length} — ` +
        'nothing on the axis this generator introduces exists yet to line up against',
      key,
    );
  }
  return wired.data[0] as number;
}

/**
 * Every number wired into a discrete generator's `values` or `weights` port,
 * flattened across wires in wire order. Unlike `generatorParam`, which
 * collapses a wired edge to one number, this reads each edge whole: one wire
 * carrying a `list` of three, three wires each carrying one scalar, and a
 * mix of both all express the same distribution, and there is no reason to
 * make the student split a set of choices across N single-value nodes just
 * because they arrive by wire.
 *
 * Consuming an edge whole is safe here specifically, and would not be
 * elsewhere: `generatorParam` already refuses any swept edge at this node's
 * own parameters, because sweeping needs an axis to line up against and this
 * node is what introduces its axis in the first place — there is nothing
 * for a multi-valued wire to sweep. That leaves only one reading for several
 * values arriving on one wire here: they are more choices (or more
 * weights), not points on some other axis. A shaft's `force` port, or any
 * other ordinary variadic port, has no such guarantee — a multi-valued wire
 * there legitimately means "sweep this load", so those ports keep the
 * one-value-per-wire-per-cell contract instead.
 */
function discreteWireValues(
  name: string,
  key: string,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): readonly number[] {
  return (resolution.incoming.get(key) ?? []).flatMap((edge) => {
    const wired = valueAtEdge(edge, key, values);
    if (wired.kind !== 'numeric') {
      throw new KernelError(`'${name}' needs a numeric value, not a categorical one`, key);
    }
    return wired.data;
  });
}

/** A generator's draws, converted into canonical units — the same boundary `inputValue` crosses. */
export function generatorValue(
  node: MonteCarloGeneratorNode,
  axes: ReadonlyMap<string, Axis>,
  documentId: string,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
  warnings: Warning[],
): NumericSeries {
  const axis = axes.get(node.id);
  if (axis === undefined) {
    throw new KernelError('a generator node introduces an axis, and this one has none', node.id);
  }
  const draw =
    node.distribution === 'uniform'
      ? {
          distribution: 'uniform' as const,
          min: generatorParam(node, MIN_PORT, node.min, resolution, values),
          max: generatorParam(node, MAX_PORT, node.max, resolution, values),
        }
      : node.distribution === 'triangular'
        ? {
            distribution: 'triangular' as const,
            min: generatorParam(node, MIN_PORT, node.min, resolution, values),
            mode: generatorParam(node, MODE_PORT, node.mode, resolution, values),
            max: generatorParam(node, MAX_PORT, node.max, resolution, values),
          }
      : node.distribution === 'discrete'
        ? (() => {
            const valuesKey = endpointKey(node.id, VALUES_PORT);
            const choices = discreteWireValues(VALUES_PORT, valuesKey, resolution, values);
            if (choices.length === 0) throw new KernelError("'values' needs at least one wire", valuesKey);
            const weightsKey = endpointKey(node.id, WEIGHTS_PORT);
            const weights = discreteWireValues(WEIGHTS_PORT, weightsKey, resolution, values);
            const invalid = weights.length > 0 && (weights.length !== choices.length || weights.some((value) => value < 0) || weights.every((value) => value === 0));
            if (invalid) warnings.push({
              kind: 'monteCarloDiscreteWeights',
              nodeId: node.id,
              message: 'discrete weights must match values, be non-negative, and contain a positive weight — equal weights were used',
            });
            return { distribution: 'discrete' as const, values: choices, ...(weights.length === 0 || invalid ? {} : { weights }) };
          })()
      : {
          distribution: node.distribution,
          mean: generatorParam(node, MEAN_PORT, node.mean, resolution, values),
          // `toCanonical` is a pure scale factor (`convert.ts`) — every
          // internal unit is a plain multiple, never an offset scale — so
          // converting the spread this way is exactly as valid as
          // converting the mean.
          stddev: generatorParam(node, STDDEV_PORT, node.stddev, resolution, values),
        };
  if (draw.distribution === 'uniform' && draw.min >= draw.max) {
    throw new KernelError('a uniform generator needs min below max', node.id);
  }
  if (draw.distribution === 'triangular' && (draw.min >= draw.max || draw.mode < draw.min || draw.mode > draw.max)) {
    throw new KernelError('a triangular generator needs min ≤ mode ≤ max, with min below max', node.id);
  }
  if ((draw.distribution === 'normal' || draw.distribution === 'lognormal') && draw.stddev <= 0) {
    throw new KernelError('a distribution standard deviation must be above zero', node.id);
  }
  if (draw.distribution === 'lognormal' && draw.mean <= 0) {
    throw new KernelError('a lognormal mean must be above zero', node.id);
  }
  return {
    kind: 'numeric',
    axes: [axis],
    data: monteCarloSamples(documentId, node.id, draw, axis.length),
  };
}

/**
 * One `RangeNode` bound's value — `generatorParam`'s pattern exactly, just
 * worded for a range rather than a generator, since a Monte Carlo draw and a
 * linear/logarithmic sweep are not the same kind of "axis" to a student
 * reading a refusal about one.
 */
function rangeParam(
  node: RangeNode,
  name: string,
  literal: number,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): number {
  const key = endpointKey(node.id, name);
  const edge = resolution.incoming.get(key)?.[0];
  if (edge === undefined) {
    // The port's own resolved unit, not necessarily `node.unit` — the
    // *other* bound may be wired and have pinned the dimension this one's
    // bare literal is read in, `resolveGraph`'s `range` branch's own
    // "bare default adopts the wired dimension" rule (`evaluateCompare`'s
    // threshold does the same from `value`).
    return toCanonical(literal, resolution.targets.get(key)?.unit ?? node.unit);
  }
  const wired = valueAtEdge(edge, key, values);
  if (wired.kind !== 'numeric') {
    throw new KernelError(`'${name}' needs a numeric value, not a categorical one`, key);
  }
  if (wired.data.length !== 1) {
    throw new KernelError(
      `'${name}' needs a single value, not a swept series of ${wired.data.length} — ` +
        'nothing on the axis this range introduces exists yet to line up against',
      key,
    );
  }
  return wired.data[0] as number;
}

/**
 * A wired range's points, converted into canonical units — `inputValue`'s
 * own `'linear'`/`'logarithmic'` cases, just reading `start`/`stop` off
 * wired ports (`rangeParam`) instead of a literal `ValueSpec`, and reading
 * `count` off `axis.length`, already resolved by the pre-pass in
 * `resolveDeferredLengths` (or, unwired, by `axisOf`'s own literal
 * fallback — the same axis either way).
 */
export function rangeValue(
  node: RangeNode,
  axes: ReadonlyMap<string, Axis>,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): NumericSeries {
  const axis = axes.get(node.id);
  if (axis === undefined) {
    throw new KernelError('a range node introduces an axis, and this one has none', node.id);
  }
  const start = rangeParam(node, START_PORT, node.start, resolution, values);
  const stop = rangeParam(node, STOP_PORT, node.stop, resolution, values);
  if (node.spacing === 'logarithmic' && (start <= 0 || stop <= 0)) {
    throw new KernelError('a logarithmic range needs both endpoints above zero', node.id);
  }
  const last = axis.length - 1;
  const data =
    node.spacing === 'logarithmic'
      ? Array.from({ length: axis.length }, (_, i) => start * Math.exp((Math.log(stop / start) * i) / last))
      : // Both endpoints included, and the last point is `stop` exactly rather
        // than the accumulation of `points - 1` additions.
        Array.from({ length: axis.length }, (_, i) => start + ((stop - start) * i) / last);
  return { kind: 'numeric', axes: [axis], data };
}

/**
 * What a file node's ports carry: each field's stored values, converted into
 * canonical units on the way in — the same boundary `inputValue` is.
 *
 * A field the file did not record is skipped rather than emitted as a hole:
 * its port still resolves, so the node keeps its shape and the rest of it
 * keeps working, and only a wire that actually asks for the missing field
 * fails. One file gives a scalar; several give a series over the node's own
 * axis, exactly as a list range does.
 */
export function fileValues(
  node: FileNode,
  axes: ReadonlyMap<string, Axis>,
): readonly (readonly [string, PortValue])[] {
  const axis = node.sources.length > 1 ? axes.get(node.id) : undefined;
  if (node.sources.length > 1 && axis === undefined) {
    throw new KernelError('several files introduce an axis, and this node has none', node.id);
  }
  const emitted: (readonly [string, PortValue])[] = [];
  for (const field of node.fields) {
    if (field.values.some((value) => value === null)) continue;
    const unit = field.unit;
    if (unit === undefined) {
      const data = field.values as readonly string[];
      emitted.push([
        field.name,
        axis === undefined
          ? categoricalScalar(data[0] as string)
          : { kind: 'categorical', axes: [axis], data: [...data] },
      ]);
      continue;
    }
    const data = (field.values as readonly number[]).map((value) => toCanonical(value, unit));
    emitted.push([
      field.name,
      axis === undefined ? scalarSeries(data[0] as number) : { kind: 'numeric', axes: [axis], data },
    ]);
  }
  return emitted;
}

/**
 * A lookup table's ports: every column, over the node's own row axis when it
 * has more than one row — `fileValues` again, row for file.
 *
 * Unlike a file field, a column with an empty cell is still emitted: an
 * empty cell is a row the table leaves undefined, which is meaningful to an
 * interpolator (`interpolate.ts` refuses to land on it), and refusing the
 * whole column would make the band-start row (`10 → —`) impossible to write.
 * It travels as `NaN`, or as an empty name in a categorical column.
 */
export function lutValues(
  node: LutNode,
  axes: ReadonlyMap<string, Axis>,
): readonly (readonly [string, PortValue])[] {
  const rows = lutRows(node);
  if (rows === 0) return [];
  const axis = rows > 1 ? axes.get(node.id) : undefined;
  if (rows > 1 && axis === undefined) {
    throw new KernelError('several rows introduce an axis, and this node has none', node.id);
  }
  return node.columns.map((column) => {
    const unit = column.unit;
    if (unit === undefined) {
      const data = column.values.map((value) => (typeof value === 'string' ? value : ''));
      return [
        column.name,
        axis === undefined ? categoricalScalar(data[0] as string) : { kind: 'categorical', axes: [axis], data },
      ] as const;
    }
    const data = column.values.map((value) => (typeof value === 'number' ? toCanonical(value, unit) : Number.NaN));
    return [
      column.name,
      axis === undefined ? scalarSeries(data[0] as number) : { kind: 'numeric', axes: [axis], data },
    ] as const;
  });
}

/**
 * An interpolator's one answer. The table's own rules live in
 * `interpolate.ts`; this only gathers the four wires, the way
 * `evaluateSelect` gathers its two.
 */
export function evaluateInterpolate(
  node: InterpolateNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): Series {
  const wired = (port: string): Series | undefined => {
    const key = endpointKey(node.id, port);
    const edge = resolution.incoming.get(key)?.[0];
    if (edge === undefined) return undefined;
    const value = valueAtEdge(edge, key, values);
    if (!isSeries(value)) throw new KernelError(`'${port}' is a ${value.kind}, which cannot be looked up`, key);
    return value;
  };
  const required = (port: string, what: string): Series => {
    const value = wired(port);
    if (value === undefined) throw new KernelError(`'${port}' is not connected — wire ${what} into it`, endpointKey(node.id, port));
    return value;
  };
  const xs = required(XS_PORT, "the table's key column");
  const ys = required(YS_PORT, "the table's value column");
  const x = required(X_PORT, 'the point to look up');
  const mode = wired(MODE_PORT);
  if (mode !== undefined && mode.kind !== 'categorical') {
    throw new KernelError("'mode' takes a name — linear, nextUp, nextDown or exact", endpointKey(node.id, MODE_PORT));
  }
  return interpolate({
    xs,
    ys,
    x,
    mode: mode ?? node.mode,
    outOfRange: node.outOfRange ?? 'error',
    nodeId: node.id,
  });
}

/**
 * A table node's ports: its row key, then one series per projected column.
 *
 * One selected row answers with scalars, several with **one shared axis** —
 * which is the whole point of selecting rows rather than cells. Two columns
 * read in the same grid cell then always come from the same row of the
 * catalogue, so a width and a depth can never be quietly taken from two
 * different parts.
 *
 * An empty selection emits nothing at all. The ports still exist and still
 * type (`resolveGraph`), so the node wires up and reads `—`; asking for a
 * value is what fails, exactly as it does for a file field the file never
 * recorded.
 */
export function tableValues(
  node: TableNode,
  resolution: Resolution,
  axes: ReadonlyMap<string, Axis>,
): readonly (readonly [string, PortValue])[] {
  const table = resolution.tables.get(node.id);
  if (table === undefined) throw new KernelError('this table could not be resolved', node.id);
  if (table.rows.length === 0) return [];
  // "All rows" is an axis even over a one-row table (`axes` in document.ts
  // cannot know how long the table is), so it follows the node, not the count.
  const swept = node.allRows === true || table.rows.length > 1;
  const axis = swept ? axes.get(node.id) : undefined;
  if (swept && axis === undefined) {
    throw new KernelError('several rows introduce an axis, and this node has none', node.id);
  }
  const over = axis === undefined ? [] : [axis];
  const emitted: (readonly [string, PortValue])[] = [];

  const keys = table.rows.map((row) => table.axis.values[row] as number | string);
  if (table.axis.kind === 'categorical') {
    emitted.push([table.axis.input, { kind: 'categorical', axes: over, data: keys as string[] }]);
  } else {
    const key = table.key;
    if (key.kind !== 'numeric' || isGenericDimension(key.unit)) {
      throw new KernelError(`'${table.axis.input}' must have a concrete numeric unit`, node.id);
    }
    const unit = key.unit;
    emitted.push([
      table.axis.input,
      { kind: 'numeric', axes: over, data: (keys as number[]).map((value) => toCanonical(value, unit)) },
    ]);
  }

  const columns = table.formula.lookup?.columns ?? {};
  for (const port of table.columns) {
    const cells = columns[port.name] as readonly LookupCell[];
    const picked = table.rows.map((row, i) => {
      const cell = cells[row];
      if (cell === null || cell === undefined) {
        // Named by row *and* column, because both are selections the student
        // made and either one is a fix: drop the row, or drop the column.
        throw new KernelError(`the table defines no '${port.name}' for '${keys[i]}'`, node.id);
      }
      return cell;
    });
    if (port.kind === 'categorical') {
      emitted.push([port.name, { kind: 'categorical', axes: over, data: picked as string[] }]);
      continue;
    }
    if (isGenericDimension(port.unit)) {
      throw new KernelError('a lookup output must declare a concrete unit', node.id);
    }
    const unit = port.unit;
    emitted.push([
      port.name,
      { kind: 'numeric', axes: over, data: (picked as number[]).map((value) => toCanonical(value, unit)) },
    ]);
  }
  return emitted;
}

/**
 * A literal, a categorical choice, or a range, converted into canonical
 * units on the way in. This is the boundary.
 */
export function inputValue(node: InputNode, axes: ReadonlyMap<string, Axis>, resolution: Resolution): PortValue {
  const spec = node.value;
  const axis = isRange(spec) ? axes.get(node.id) : undefined;
  if (isRange(spec) && axis === undefined) {
    throw new KernelError('a range node introduces an axis, and this one has none', node.id);
  }

  switch (spec.kind) {
    case 'scalar':
    case 'slider':
      return scalarSeries(toCanonical(spec.value, spec.unit));

    case 'categorical':
      return categoricalScalar(spec.value);

    case 'list':
      return {
        kind: 'numeric',
        axes: [axis as Axis],
        data: spec.values.map((value) => toCanonical(value, spec.unit)),
      };

    case 'categoricalList':
      return { kind: 'categorical', axes: [axis as Axis], data: [...spec.values] };

    case 'linear': {
      const start = toCanonical(spec.start, spec.unit);
      const stop = toCanonical(spec.stop, spec.unit);
      const last = spec.points - 1;
      return {
        kind: 'numeric',
        axes: [axis as Axis],
        // Both endpoints included, and the last point is `stop` exactly rather
        // than the accumulation of `points - 1` additions.
        data: Array.from({ length: spec.points }, (_, i) => start + ((stop - start) * i) / last),
      };
    }

    case 'logarithmic': {
      // Geometric spacing. The schema has already refused endpoints at or below
      // zero, which is where this would otherwise produce NaN halfway down a
      // sweep instead of a message.
      const start = toCanonical(spec.start, spec.unit);
      const stop = toCanonical(spec.stop, spec.unit);
      const last = spec.points - 1;
      const ratio = Math.log(stop / start);
      return {
        kind: 'numeric',
        axes: [axis as Axis],
        data: Array.from({ length: spec.points }, (_, i) => start * Math.exp((ratio * i) / last)),
      };
    }

    case 'renard':
      return {
        kind: 'numeric',
        axes: [axis as Axis],
        data: renardValues(spec.series, spec.start, spec.stop).map((value) =>
          toCanonical(value, spec.unit),
        ),
      };

    case 'tableColumn':
      {
        const column = resolution.tableColumns.get(node.id);
        if (column === undefined) throw new KernelError('this table column could not be resolved', node.id);
        return column.kind === 'categorical'
          ? { kind: 'categorical', axes: [axis as Axis], data: [...column.values] }
          : {
              kind: 'numeric',
              axes: [axis as Axis],
              data: column.values.map((value) => toCanonical(value, column.unit)),
            };
      }
  }
}
