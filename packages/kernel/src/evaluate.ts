/**
 * Running a graph.
 *
 * Everything the other files established meets here: the graph is resolved and
 * ordered, each formula is compiled once, values carry labelled axes
 * so a second range turns a curve into a grid without rewiring, and the
 * quarantine gate refuses anything not signed off.
 *
 * Two boundaries are crossed in this file and nowhere else:
 *
 * - **Units.** A document stores what its author typed — `250 kW` — and the
 *   kernel computes in mm-N-s-rad-K. Conversion happens here, when a value
 *   enters, and again when an output declares what to display in. Inside, there
 *   are no display units at all, which is what makes the density trap a
 *   transcription question rather than a live hazard.
 * - **Sweeps.** A range becomes a series with an axis; a scalar is the same
 *   thing with no axes. There is no second code path for the swept case, which
 *   is the economy that was chosen for.
 *
 * This file holds the pass itself and the nodes that compute in it (formulas,
 * compare, select, statistic, routing). The nodes a value enters through are
 * in `evaluate-inputs.ts`, the output kinds in `evaluate-outputs.ts`, and the
 * result types in `results.ts`, which this module re-exports.
 */

import {
  isDimensionless,
  isGenericDimension,
  toCanonical,
  type Unit,
} from '@joveworks/units';
import {
  VALUE_PORT,
  THRESHOLD_PORT,
  VERDICT_PORT,
  ALONG_PORT,
  AT_PORT,
  BEST_PORT,
  Y_PORT,
  MONTE_CARLO_SAMPLE_PORT,
  PERCENTILE_PORT,
  STATISTIC_RESULT_PORT,
  COUNT_PORT,
  appliesWhenOf,
  domainMember,
  type Catalogue,
  type CompareNode,
  type SelectNode,
  type StatisticNode,
  type Edge,
  type GraphDocument,
  type MonteCarloReceiverNode,
  type OutputNode,
  type ClosureNode,
  type Formula,
  type FormulaNode,
  type LookupCell,
  type NumericPort,
  type Port,
  type RangeNode,
  type ZipNode,
  hasZipInput,
  type AnyDomainNode,
  domainEvaluation,
  isDomainNode,
  isDomainPort,
} from '@joveworks/schema';
import { candidateMask, type AxisReadout } from './candidates.js';
import { packChannelIndices, waypointChannelIndices } from './bundle.js';
import { comparator } from './compile.js';
import { KernelError } from './errors.js';
import { assertEvaluable, compileClosureFormula, compileFormula } from './formula.js';
import { endpointKey, resolveGraph, type Resolution } from './graph.js';
import { select, type SelectResult } from './select.js';
import { interpolate } from './interpolate.js';
import { reduceAlong } from './statistics.js';
import {
  isDomainValue,
  kernelEvaluator,
  kernelNode,
  kernelPortKind,
  type AnyDomainValue,
} from './domain.js';
import {
  LARGE_GRID,
  assertGridSize,
  gridSize,
  indexer,
  isSeries,
  reader,
  scalarSeries,
  categoricalScalar,
  unionAxes,
  type CategoricalSeries,
  type NumericSeries,
  type PortValue,
  type Series,
} from './series.js';
import type { Warning } from './warnings.js';
import {
  evaluateInterpolate,
  fileValues,
  generatorValue,
  inputValue,
  lutValues,
  rangeValue,
  tableValues,
} from './evaluate-inputs.js';
import {
  displayUnit,
  outputResult,
} from './evaluate-outputs.js';
import type {
  Evaluation,
  EvaluationOptions,
  OutputResult,
} from './results.js';

export type * from './results.js';

/** The value on a port after evaluation, by node and port name. */
export function valueAt(
  evaluation: Evaluation,
  node: string,
  port: string,
): PortValue | undefined {
  return evaluation.values.get(endpointKey(node, port));
}

export function evaluateDocument(
  document: GraphDocument,
  catalogues: readonly Catalogue[],
  options: EvaluationOptions = {},
): Evaluation {
  const largeGrid = options.largeGrid ?? LARGE_GRID;
  const rangeLengths = resolveDeferredLengths(document, catalogues, largeGrid);
  const resolution = resolveGraph(document, catalogues, rangeLengths);
  return runEvaluation(document, catalogues, resolution, options);
}

/**
 * The axis lengths only evaluation can tell, by node id: a wired
 * `RangeNode`'s point count, and a zip's length — `0` for a zip of single
 * values. `undefined` (not an empty map) when the document has neither, so
 * `resolveGraph`'s own literal-fallback default (`axisOf`'s comment) is what
 * every ordinary document still gets, with zero extra work.
 *
 * `count` is the one `RangeNode` port that cannot simply be read during the
 * real evaluation pass the way `start`/`stop` are (`rangeParam`, used from
 * `rangeValue` below): it *is* the axis length, and `resolution.axes` has to
 * be complete before that pass starts, not partway through it. A zip's length
 * is the same problem — it is however long the lists wired into it are. So
 * this runs self-contained evaluations first, restricted (via the existing
 * `skip` option) to exactly the nodes upstream of the ports being measured —
 * which, being upstream, need no axis-length knowledge of their own to
 * resolve (or, if one of them is itself axis-introducing, resolves anyway,
 * just tagged as swept, which is exactly the signal the refusal below reads).
 *
 * One measured node can sit upstream of another — a zip of a zip's outputs,
 * a zip of a range whose count is wired — so they are measured in rounds:
 * each round takes every node with nothing unmeasured upstream of it. A
 * document with one zip, or ranges only, takes one round, as before.
 */
function resolveDeferredLengths(
  document: GraphDocument,
  catalogues: readonly Catalogue[],
  largeGrid: number,
): ReadonlyMap<string, number> | undefined {
  const deferred = document.nodes.filter(
    (node): node is RangeNode | ZipNode =>
      (node.kind === 'range' &&
        document.edges.some((edge) => edge.to.node === node.id && edge.to.port === COUNT_PORT)) ||
      (node.kind === 'zip' && hasZipInput(document, node.id)),
  );
  if (deferred.length === 0) return undefined;

  const incomingByTarget = new Map<string, Edge[]>();
  for (const edge of document.edges) {
    const list = incomingByTarget.get(edge.to.node);
    if (list === undefined) incomingByTarget.set(edge.to.node, [edge]);
    else list.push(edge);
  }
  const ancestorsOf = (id: string): ReadonlySet<string> => {
    const ancestors = new Set<string>();
    const queue = [id];
    while (queue.length > 0) {
      const next = queue.pop() as string;
      for (const edge of incomingByTarget.get(next) ?? []) {
        if (ancestors.has(edge.from.node)) continue;
        ancestors.add(edge.from.node);
        queue.push(edge.from.node);
      }
    }
    return ancestors;
  };

  const pending = new Map(deferred.map((node) => [node.id, { node, ancestors: ancestorsOf(node.id) }] as const));
  const lengths = new Map<string, number>();
  while (pending.size > 0) {
    const ready = [...pending.values()].filter(({ ancestors }) => ![...ancestors].some((id) => pending.has(id)));
    // Cannot happen in an acyclic graph, and `resolveGraph` refuses a cycle.
    if (ready.length === 0) throw new KernelError('these axis lengths depend on each other');

    const keep = new Set(ready.flatMap(({ ancestors }) => [...ancestors]));
    const skip = new Set(document.nodes.map((node) => node.id).filter((id) => !keep.has(id)));
    const preResolution = resolveGraph(document, catalogues, lengths);
    const pre = runEvaluation(document, catalogues, preResolution, { largeGrid, skip });

    for (const { node } of ready) {
      lengths.set(
        node.id,
        node.kind === 'zip'
          ? zipChannels(node, preResolution, pre.values).length
          : wiredRangeCount(node, preResolution, pre.values),
      );
      pending.delete(node.id);
    }
  }
  return lengths;
}

function wiredRangeCount(node: RangeNode, resolution: Resolution, values: ReadonlyMap<string, PortValue>): number {
  const key = endpointKey(node.id, COUNT_PORT);
  const edge = resolution.incoming.get(key)?.[0] as Edge;
  const wire = values.get(endpointKey(edge.from.node, edge.from.port));
  if (wire === undefined) throw new KernelError("this range's point count could not be resolved", key);
  if (wire.kind !== 'numeric') {
    throw new KernelError("'count' needs a numeric value, not a categorical one", key);
  }
  if (wire.axes.length > 0) {
    throw new KernelError(
      "a range's point count cannot depend on something that itself varies across a sweep — " +
        'the axis being sized cannot size itself',
      key,
    );
  }
  if (wire.data.length !== 1) {
    throw new KernelError("'count' needs a single value", key);
  }
  const raw = wire.data[0] as number;
  if (!Number.isInteger(raw) || raw < 2) {
    throw new KernelError(`a range needs at least 2 points, not ${raw}`, key);
  }
  return raw;
}

function runEvaluation(
  document: GraphDocument,
  catalogues: readonly Catalogue[],
  resolution: Resolution,
  options: EvaluationOptions,
): Evaluation {
  const warnings: Warning[] = [...resolution.warnings];
  const values = new Map<string, PortValue>(options.seed ?? []);
  const outputs: OutputResult[] = [];
  const axisByNode = resolution.axes;
  const largeGrid = options.largeGrid ?? LARGE_GRID;
  const skip = options.skip;
  // Before any range is expanded: an oversized count is refused on its own
  // node, not allocated on the keystroke that typed it.
  for (const [nodeId, axis] of axisByNode) assertGridSize([axis], nodeId);

  // Output nodes are always sinks — `resolveGraph` never records an edge
  // *from* an output port — so a Feasibility or Best Design node's position
  // in `resolution.order` relative to the Check nodes it references is
  // incidental to node-array/insertion order, not semantic. Deferring both
  // kinds to a second pass, after every other output (including every Check)
  // has been computed, is what makes referencing them by id safe regardless
  // of where either node sits on the canvas.
  //
  // One deferred pass suffices because both kinds reference only *checks*,
  // and a check is never itself deferred: there is no chain to iterate.
  const deferredOutputs: OutputNode[] = [];
  const selections = new Map<string, SelectResult>();

  // Zip axis id → the zip's name and the axes its lists arrived on, for
  // `checkZipMix`. Empty, and the check free, in a document without one.
  const zips = new Map<string, { readonly label: string; readonly sources: ReadonlyMap<string, string> }>();
  const sourceKeys = (nodeId: string): readonly string[] =>
    [...resolution.sources.keys()].filter((key) => key.slice(0, key.lastIndexOf('.')) === nodeId);

  for (const node of resolution.order) {
    if (skip?.has(node.id)) continue;
    if (isDomainNode(node)) {
      const domain: AnyDomainNode = node;
      const definition = kernelNode(domain.kind);
      if (definition === undefined) throw new KernelError(`nothing in this build evaluates a '${domain.kind}' node`, domain.id);
      const produced = definition.evaluate(node as never, { resolution, values, warnings, largeGrid });
      for (const [port, value] of produced) values.set(endpointKey(domain.id, port), value);
      continue;
    }
    switch (node.kind) {
      case 'input':
        values.set(endpointKey(node.id, VALUE_PORT), inputValue(node, axisByNode, resolution));
        break;

      case 'range':
        values.set(endpointKey(node.id, VALUE_PORT), rangeValue(node, axisByNode, resolution, values));
        break;

      case 'file':
        for (const [name, value] of fileValues(node, axisByNode)) {
          values.set(endpointKey(node.id, name), value);
        }
        break;

      case 'table':
        for (const [name, value] of tableValues(node, resolution, axisByNode)) {
          values.set(endpointKey(node.id, name), value);
        }
        break;

      case 'lut':
        for (const [name, value] of lutValues(node, axisByNode)) {
          values.set(endpointKey(node.id, name), value);
        }
        break;

      case 'interpolate':
        values.set(endpointKey(node.id, Y_PORT), evaluateInterpolate(node, resolution, values));
        break;

      case 'monteCarloGenerator':
        values.set(
          endpointKey(node.id, VALUE_PORT),
          generatorValue(node, axisByNode, resolution.document.id, resolution, values, warnings),
        );
        break;

      case 'monteCarloReceiver':
        // A sink, not a source: nothing to store under its own id. Whatever
        // is wired to its `sample` port stays exactly where it already is in
        // `values`, under the wire's own node — `receiverSampleValue` below
        // is how a caller (the editor's playback, the notebook export) reads
        // it back out.
        break;

      case 'formula': {
        const formula = resolution.formulas.get(node.id) as Formula;
        const produced = evaluateFormula(node, formula, resolution, values, warnings, largeGrid);
        for (const [name, series] of produced) values.set(endpointKey(node.id, name), series);
        break;
      }

      case 'closure': {
        const formula = resolution.formulas.get(node.id) as Formula;
        const produced = evaluateFormula(
          node,
          formula,
          resolution,
          values,
          warnings,
          largeGrid,
          /* closure */ true,
        );
        for (const [name, series] of produced) values.set(endpointKey(node.id, name), series);
        break;
      }

      case 'compare':
        values.set(endpointKey(node.id, VERDICT_PORT), evaluateCompare(node, resolution, values));
        break;

      case 'waypoint':
        evaluateWaypoint(node.id, resolution, values, values);
        break;

      case 'pack':
        values.set(endpointKey(node.id, 'bundle'), evaluatePack(node.id, resolution, values));
        break;

      case 'unpack':
        evaluateUnpack(node.id, resolution, values, values);
        break;

      case 'zip': {
        const sources = evaluateZip(node, resolution, values, values);
        const axis = resolution.axes.get(node.id);
        if (axis !== undefined) zips.set(axis.id, { label: axis.label, sources });
        break;
      }

      case 'select': {
        const found = evaluateSelect(node, resolution, values);
        selections.set(node.id, found);
        values.set(endpointKey(node.id, AT_PORT), found.at);
        if (found.best !== undefined) values.set(endpointKey(node.id, BEST_PORT), found.best);
        warnings.push(...found.warnings);
        break;
      }

      case 'statistic': {
        const found = evaluateStatistic(node, resolution, values);
        values.set(endpointKey(node.id, STATISTIC_RESULT_PORT), found.result);
        warnings.push(...found.warnings);
        break;
      }

      case 'output':
        // Every kind that references Check nodes by id: they read other
        // outputs' results, so they wait until every check has been computed.
        if (
          node.output.kind === 'feasibility' ||
          node.output.kind === 'stress' ||
          node.output.kind === 'bestDesign' ||
          node.output.kind === 'pareto' ||
          node.output.kind === 'reliability'
        ) {
          deferredOutputs.push(node);
          break;
        }
        outputs.push(outputResult(node, resolution, values, axisByNode, warnings, catalogues, outputs));
        break;
    }
    if (zips.size > 0) {
      // Checked on what each node *produced*, since that is where the two
      // axes first meet: the error lands on the formula that combined them.
      for (const key of sourceKeys(node.id)) {
        const value = values.get(key);
        if (value !== undefined) checkZipMix(node.id, value, zips);
      }
    }
  }

  const axisReadouts = readAxisReadouts(resolution, values);

  for (const node of deferredOutputs) {
    outputs.push(outputResult(node, resolution, values, axisByNode, warnings, catalogues, outputs));
  }

  warnings.push(...staleMarkWarnings(document, axisReadouts));

  return { document, resolution, values, outputs, selections, axisReadouts, warnings };
}

/**
 * The port holding an axis node's coordinates. Usually `value`; a table
 * node's coordinate is its row key — the frame size that names the part — and
 * it has no `value` port to hold it, so the port to read is the one the
 * table's own axis is named after. A lookup table's is its first column, and
 * a zip's is its first wired channel.
 */
export function axisCoordinateKey(resolution: Resolution, nodeId: string): string {
  const node = resolution.document.nodes.find((candidate) => candidate.id === nodeId);
  return endpointKey(
    nodeId,
    node?.kind === 'lut'
      ? (node.columns[0]?.name ?? VALUE_PORT)
      : node?.kind === 'zip'
        ? `out${packChannelIndices(resolution.document, nodeId)[0] ?? 0}`
        : node !== undefined && kernelNode(node.kind)?.axis !== undefined
          ? (kernelNode(node.kind)?.axis?.coordinatePort ?? VALUE_PORT)
          : (resolution.tables.get(nodeId)?.axis.input ?? VALUE_PORT),
  );
}

/**
 * Every axis's coordinates and unit, keyed by axis id.
 *
 * Keyed by *axis* id rather than node id because that is what a figure and a
 * marked candidate both name. The two normally coincide; they do not for Monte
 * Carlo generators, which deliberately share one trial axis (`graph.ts`'s
 * `mcTrialId`), so several nodes can map to one id. The first in document order
 * wins, which is the same node `graph.ts` took the axis from.
 *
 * An axis whose node produced no plottable value is skipped rather than guessed
 * at — that is already an error reported where it happened, and a fabricated
 * coordinate here would turn it into a wrong answer.
 */
export function readAxisReadouts(
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): ReadonlyMap<string, AxisReadout> {
  const readouts = new Map<string, AxisReadout>();
  for (const [nodeId, axis] of resolution.axes) {
    if (readouts.has(axis.id)) continue;
    const key = axisCoordinateKey(resolution, nodeId);
    const coordinates = values.get(key);
    if (coordinates === undefined || !isSeries(coordinates)) continue;
    readouts.set(axis.id, { axis, coordinates, unit: displayUnit(resolution.sources.get(key)) });
  }
  return readouts;
}

/**
 * Marks that no longer land where they were set.
 *
 * A mark is a claim about one specific design. When the range under it moves,
 * the honest options are to say the coordinate was snapped to a neighbour, or to
 * say it has stopped describing anything — never to redraw it somewhere new and
 * let it keep looking authoritative. Marks are named by their A/B/C letter,
 * which is what the notebook draws.
 */
function staleMarkWarnings(
  document: GraphDocument,
  readouts: ReadonlyMap<string, AxisReadout>,
): readonly Warning[] {
  const warnings: Warning[] = [];
  for (const [index, candidate] of (document.marks ?? []).entries()) {
    const letter = markLetter(index);
    const named = Object.keys(candidate.at);
    const axes = named.flatMap((axisId) => {
      const readout = readouts.get(axisId);
      return readout === undefined ? [] : [readout.axis];
    });
    if (axes.length < named.length) {
      warnings.push({
        kind: 'candidateStale',
        message:
          `candidate ${letter} was marked on ${named.length - axes.length === 1 ? 'an axis' : 'axes'} ` +
          'this document no longer has, so it is drawn against whatever axes remain',
      });
    }
    if (axes.length === 0) continue;

    const { approximate, missing } = candidateMask(axes, candidate, readouts);
    const label = (id: string): string => `'${readouts.get(id)?.axis.label ?? id}'`;
    if (missing.length > 0) {
      warnings.push({
        kind: 'candidateStale',
        message:
          `candidate ${letter} no longer sits on any sampled point of ${missing.map(label).join(', ')} — ` +
          'the range moved under it, so it is not drawn',
      });
    } else if (approximate.length > 0) {
      warnings.push({
        kind: 'candidateStale',
        message:
          `candidate ${letter} was snapped to the nearest sample on ${approximate.map(label).join(', ')} — ` +
          'the range changed since it was marked',
      });
    }
  }
  return warnings;
}

/**
 * A mark's label: A, B, … Z, then AA. Position in `document.marks` is the
 * identity a reader uses, so the letter is derived from it rather than stored.
 */
export function markLetter(index: number): string {
  let letter = '';
  let remaining = index;
  do {
    letter = String.fromCharCode(65 + (remaining % 26)) + letter;
    remaining = Math.floor(remaining / 26) - 1;
  } while (remaining >= 0);
  return letter;
}

/**
 * The value wired into a Monte Carlo receiver's `sample` port — a sink has
 * nothing of its own in `values`, so a caller (the editor's playback loop,
 * the notebook's export) reads through to whatever is wired in, the same way
 * `valueAt` reads any other node's output. `undefined` when nothing is
 * wired, which the editor treats as "incomplete", the same as any other
 * unwired required input.
 */
export function receiverSampleValue(
  node: MonteCarloReceiverNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): PortValue | undefined {
  const edge = resolution.incoming.get(endpointKey(node.id, MONTE_CARLO_SAMPLE_PORT))?.[0];
  if (edge === undefined) return undefined;
  return values.get(endpointKey(edge.from.node, edge.from.port));
}

// --- formula nodes ----------------------------------------------------------

export function valueAtEdge(edge: Edge, key: string, values: ReadonlyMap<string, PortValue>): PortValue {
  const value = values.get(endpointKey(edge.from.node, edge.from.port));
  if (value === undefined) {
    throw new KernelError(`nothing was computed for '${edge.from.node}.${edge.from.port}'`, key);
  }
  return value;
}

/** A non-variadic port takes exactly one edge (`oneEdge` in graph.ts already refused a second). */
export function inputPortValue(
  node: FormulaNode | ClosureNode | { readonly id: string },
  port: Port,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): PortValue {
  const nodeId = node.id;
  const key = endpointKey(nodeId, port.name);
  const edge = resolution.incoming.get(key)?.[0];
  if (edge !== undefined) return valueAtEdge(edge, key, values);

  if ('inputValues' in node) {
    const authored = node.inputValues?.[port.name];
    if (authored?.kind === 'scalar' || authored?.kind === 'slider') {
      return scalarSeries(toCanonical(authored.value, authored.unit));
    }
    if (authored?.kind === 'categorical') return categoricalScalar(authored.value);
    if (authored !== undefined) {
      throw new KernelError(`an inline fallback for '${port.name}' must be a scalar or categorical value`, key);
    }
  }

  // Not wired: a declared default stands in, in the unit it was declared in.
  // Anything else is an incomplete graph, which the editor marks on the
  // node — this is the same fact, said in an error.
  if (port.kind === 'numeric' && port.default !== undefined && !isGenericDimension(port.unit)) {
    return scalarSeries(toCanonical(port.default, port.unit as Unit));
  }
  if (port.kind === 'categorical' && port.default !== undefined) {
    return categoricalScalar(port.default);
  }

  // Still not wired, and generic: this port's dimension is not yet known —
  // it is a hole, not an error. A hole contributes no dimension of its own;
  // it adopts whatever the surrounding expression requires of it (see
  // `dimensionOf`'s handling of the unknown dimension in compile.ts, and
  // `bindInputs` in graph.ts, which leaves it unbound rather than guessing).
  // Canonical `1` needs no unit conversion precisely because everything
  // internal is already canonical (mm, N, s, rad, K) — "one of whatever this
  // turns out to be" is literally the number 1. A concrete-unit numeric port
  // with no declared default, and a categorical port, have nothing to adopt
  // and stay genuinely incomplete below.
  if (port.kind === 'numeric' && isGenericDimension(port.unit)) {
    return scalarSeries(1);
  }
  throw new KernelError(`'${port.name}' is not connected and has no default`, key);
}

/**
 * Every edge wired to a variadic port, each keeping its own value —
 * and so its own axes — rather than flattened into one collection up front.
 *
 * A swept edge is broadcast per source, not flattened across edges: two
 * ranges wired into `minimum` used to broadcast pointwise when it was an
 * ordinary two-port generic node ("two ranges give an n × m grid" applies
 * here exactly as it does to `add`), and flattening across edges would
 * silently lose that — collapsing the whole grid to one scalar instead of a
 * grid of pointwise reductions. `evaluateFormula` instead broadcasts each
 * edge against the node's own axes and collects one value per edge per cell.
 */
function variadicEdgeValues(
  nodeId: string,
  port: Port,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): readonly NumericSeries[] {
  const key = endpointKey(nodeId, port.name);
  const edges = resolution.incoming.get(key) ?? [];
  if (edges.length === 0) throw new KernelError(`'${port.name}' is not connected and has no default`, key);
  return edges.map((edge) => {
    const value = valueAtEdge(edge, key, values);
    if (value.kind !== 'numeric') {
      throw new KernelError(
        `'${edge.from.node}.${edge.from.port}' is a ${value.kind} value, and this port needs a number`,
        key,
      );
    }
    return value;
  });
}

function evaluateFormula(
  node: FormulaNode | ClosureNode | { readonly id: string },
  formula: Formula,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
  warnings: Warning[],
  largeGrid: number,
  closure = false,
): ReadonlyMap<string, PortValue> {
  const nodeId = node.id;
  assertEvaluable(formula, nodeId);
  // A domain's evaluator (`domain.ts`) answers every output by itself.
  const domainEvaluated = domainEvaluation(formula);
  for (const output of formula.outputs) {
    // A table is exactly what a categorical output needs: its column names
    // domain members directly, so there is nothing to compute and no unit to
    // compute it in. An expression still cannot produce one; a domain's
    // evaluator can, since it produces every output itself (a fit's verdict).
    if (output.kind === 'categorical' && formula.lookup === undefined && domainEvaluated === undefined) {
      throw new KernelError(
        `'${formula.id}' produces a categorical value, which needs a table`,
        nodeId,
      );
    }
  }
  if (domainEvaluated !== undefined) {
    const evaluator = kernelEvaluator(domainEvaluated.key);
    if (evaluator === undefined) {
      throw new KernelError(`nothing in this build evaluates a '${domainEvaluated.key}' formula`, nodeId);
    }
    return evaluator.evaluate(node, formula, domainEvaluated.value as never, { resolution, values, warnings, largeGrid });
  }

  // Every branch but the lookup answers with one series, for the one output
  // such a formula declares.
  const only = formula.outputs[0] as NumericPort;
  const single = (series: NumericSeries): ReadonlyMap<string, PortValue> =>
    new Map([[only.name, series]]);

  // A closure's declared output has nothing real to check the expression
  // against (closure.ts, formula.ts's compileClosureFormula) — its
  // dimension was already proven live, during resolution, against this
  // node's actual wiring.
  const compiled = closure
    ? compileClosureFormula(formula, nodeId)
    : compileFormula(formula, resolution.bindings.get(nodeId) ?? new Map(), nodeId);

  // A domain's structured port is read by its own evaluator, never by an
  // expression, so it is neither a regular nor a variadic numeric input.
  const regularPorts = formula.inputs.filter(
    (port) => !isDomainPort(port) && !(port.kind === 'numeric' && port.variadic === true),
  );
  const regularInputs = regularPorts.map((port) => {
    const value = inputPortValue(node, port, resolution, values);
    // An ordinary port's own source is never bundle-kind — that only ever
    // sits on the wire between `pack` and `unpack` (`series.ts`) — so this
    // is a defensive check, not a real case, but it is what lets everything
    // below see NumericSeries | CategoricalSeries instead of the full
    // PortValue union.
    if (value.kind === 'bundle') {
      throw new KernelError(`'${port.name}' cannot hold a bundle — only 'unpack' can`, nodeId);
    }
    if (isDomainValue(value)) {
      const { kind }: AnyDomainValue = value;
      throw new KernelError(`'${port.name}' cannot hold ${kernelPortKind(kind)?.noun ?? kind} — only a port of its own kind can`, nodeId);
    }
    return { port, value };
  });
  const variadicPorts = formula.inputs.filter(
    (port): port is NumericPort => port.kind === 'numeric' && port.variadic === true,
  );
  const variadicInputs = variadicPorts.map((port) => ({
    port,
    edgeValues: variadicEdgeValues(nodeId, port, resolution, values),
  }));

  // Every axis actually in play — a regular port's own, and each variadic
  // port's own edges, broadcast per source rather than flattened across them.
  const axes = unionAxes(
    ...regularInputs.map(({ value }) => value.axes),
    ...variadicInputs.flatMap(({ edgeValues }) => edgeValues.map((value) => value.axes)),
  );
  assertGridSize(axes, nodeId);
  const cells = gridSize(axes);
  if (cells >= largeGrid) {
    warnings.push({
      kind: 'largeGrid',
      nodeId,
      message:
        `this node evaluates ${cells} points (${axes
          .map((axis) => `${axis.label}: ${axis.length}`)
          .join(' × ')}) — a sweep that large takes a moment`,
    });
  }

  if (formula.lookup !== undefined) {
    const lookup = formula.lookup;
    const byName = new Map(regularInputs.map((entry) => [entry.port.name, entry] as const));
    const strides = lookup.axes.map((_axis, i) =>
      lookup.axes.slice(i + 1).reduce((size, axis) => size * axis.values.length, 1),
    );
    // The axes pick one row; every output then reads its own column of it, so
    // a camera chosen once answers with all of its properties at that cell.
    // A categorical column carries domain members rather than quantities —
    // nothing to convert, and no unit to convert it in.
    const columns = formula.outputs.map((output) => {
      const column = lookup.columns[output.name] as readonly LookupCell[];
      if (output.kind === 'categorical') {
        return { name: output.name, cells: column, categorical: new Array<string>(cells) } as const;
      }
      const unit = output.unit;
      if (isGenericDimension(unit)) {
        throw new KernelError('a lookup output must declare a concrete unit', nodeId);
      }
      return { name: output.name, unit, cells: column, numeric: new Array<number>(cells) } as const;
    });
    for (let cell = 0; cell < cells; cell += 1) {
      let flat = 0;
      for (const [axisIndex, lookupAxis] of lookup.axes.entries()) {
        const entry = byName.get(lookupAxis.input);
        if (entry === undefined) throw new KernelError(`lookup input '${lookupAxis.input}' is not declared`, nodeId);
        const valueIndex = indexer(entry.value, axes)(cell);
        let selected = -1;
        /** The spelling that missed, named in the error a miss raises. */
        let missed: string | undefined;
        if (lookupAxis.kind === 'categorical') {
          if (entry.value.kind !== 'categorical') throw new KernelError(`lookup input '${lookupAxis.input}' must be categorical`, nodeId);
          // A wire carries whatever spelling its source produced — a camera
          // names itself 'Canon EOS R6m3' in its own files — so the port's
          // domain gets to say which entry that is before the axis, whose
          // values are domain members by construction, matches exactly.
          const spelling = entry.value.data[valueIndex] as string;
          const member =
            entry.port.kind === 'categorical' ? domainMember(entry.port, spelling) : undefined;
          selected = member === undefined ? -1 : lookupAxis.values.indexOf(member);
          missed = spelling;
        } else {
          if (entry.value.kind !== 'numeric' || entry.port.kind !== 'numeric' || isGenericDimension(entry.port.unit)) {
            throw new KernelError(`lookup input '${lookupAxis.input}' must have a concrete numeric unit`, nodeId);
          }
          const inputUnit = entry.port.unit;
          const coordinate = entry.value.data[valueIndex] as number;
          const below = lookupAxis.lowerExclusive !== undefined &&
            coordinate <= toCanonical(lookupAxis.lowerExclusive, inputUnit);
          selected = below ? -1 : lookupAxis.values.findIndex((bound) => coordinate <= toCanonical(bound as number, inputUnit));
        }
        if (selected < 0) {
          throw new KernelError(
            missed === undefined
              ? `no lookup entry for '${lookupAxis.input}'`
              : `no lookup entry for '${lookupAxis.input}': nothing here is called '${missed}'`,
            endpointKey(nodeId, lookupAxis.input),
          );
        }
        flat += selected * (strides[axisIndex] as number);
      }
      for (const column of columns) {
        const lookedUp = column.cells[flat];
        if (lookedUp === null || lookedUp === undefined) {
          throw new KernelError(
            formula.outputs.length === 1
              ? 'this combination is not defined in the table'
              : `the table defines no '${column.name}' for this combination`,
            nodeId,
          );
        }
        if ('categorical' in column) column.categorical[cell] = lookedUp as string;
        else column.numeric[cell] = toCanonical(lookedUp as number, column.unit);
      }
    }
    return new Map(
      columns.map((column) => [
        column.name,
        ('categorical' in column
          ? { kind: 'categorical', axes, data: column.categorical }
          : { kind: 'numeric', axes, data: column.numeric }) as PortValue,
      ]),
    );
  }

  // Nothing table-backed answered, so an expression must — the schema only
  // lets one be omitted when a lookup covers every output.
  const produced = formula.outputs.map((output) => {
    const evaluate = compiled.evaluate.get(output.name);
    if (evaluate === undefined) {
      throw new KernelError(
        `'${formula.id}' has neither an expression nor a table to compute '${output.name}'`,
        nodeId,
      );
    }
    return {
      name: output.name,
      evaluate,
      appliesWhen: compiled.appliesWhen.get(output.name),
      data: new Array<number>(cells),
      outside: 0,
    };
  });

  const env: Record<string, number | readonly number[]> = {};
  const readers: Array<{ readonly name: string; readonly read: (cell: number) => number }> = [];
  for (const { port, value } of regularInputs) {
    if (value.kind === 'categorical') {
      throw new KernelError(
        `'${port.name}' is a categorical value, and using one in an expression needs a ` +
          'table',
        endpointKey(nodeId, port.name),
      );
    }
    readers.push({ name: port.name, read: reader(value, axes) });
  }

  // One reader per variadic edge — a swept edge contributes one broadcast
  // value per cell — collected into one array per variadic port, per cell.
  const variadicReaders: Array<{
    readonly name: string;
    readonly perEdge: readonly ((cell: number) => number)[];
  }> = variadicInputs.map(({ port, edgeValues }) => ({
    name: port.name,
    perEdge: edgeValues.map((value) => reader(value, axes)),
  }));

  for (let cell = 0; cell < cells; cell += 1) {
    for (const { name, read } of readers) env[name] = read(cell);
    for (const { name, perEdge } of variadicReaders) {
      env[name] = perEdge.map((read) => read(cell));
    }
    // In declared order, each output joining the environment as it is
    // computed: that is what lets a later expression name an earlier output
    // — total depth of field is written `D_f - D_n`, not the near and far
    // algebra restated. Forward-only, so no cycle is expressible.
    for (const output of produced) {
      if (output.appliesWhen !== undefined && !output.appliesWhen(env)) output.outside += 1;
      const value = output.evaluate(env);
      output.data[cell] = value;
      env[output.name] = value;
    }
  }

  // Using a formula outside the condition R&M states for it warns. It does
  // not block — the predecessor library never read these conditions at all, and
  // a student who does not know one exists is exactly who this is for.
  for (const output of produced) {
    if (output.outside === 0) continue;
    warnings.push({
      kind: 'appliesWhen',
      nodeId,
      message:
        `'${formula.id}'${formula.outputs.length === 1 ? '' : ` computes '${output.name}'`} ` +
        `only when ${appliesWhenOf(formula, output.name) as string}, which does not hold ` +
        (cells === 1 ? 'here' : `at ${output.outside} of ${cells} points`),
    });
  }

  return new Map(
    produced.map((output) => [output.name, { kind: 'numeric', axes, data: output.data } as NumericSeries]),
  );
}

// --- compare nodes -----------------------------------------------------------

/**
 * `value` compared against `threshold`, cell for cell. `threshold` falls
 * back to the node's own typed quantity — a port default — when nothing is
 * wired to it, and broadcasts as a scalar the same way a bare
 * number would; wired to a swept series of its own, it lines up
 * positionally against `value`'s cells rather than gridding with it the way
 * two different formula inputs would — a per-point bound naming its
 * own axis (a second sweep unrelated to `value`'s) is not what a threshold
 * means, so this is deliberately a length match, not an axis-identity one.
 */
function evaluateCompare(
  node: CompareNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): CategoricalSeries {
  const valueKey = endpointKey(node.id, VALUE_PORT);
  const valueEdge = resolution.incoming.get(valueKey)?.[0];
  if (valueEdge === undefined) {
    throw new KernelError("'value' is not connected and has no default", valueKey);
  }
  const value = valueAtEdge(valueEdge, valueKey, values);
  if (value.kind !== 'numeric') {
    throw new KernelError('a comparison needs a numeric value, not a categorical one', valueKey);
  }

  const thresholdKey = endpointKey(node.id, THRESHOLD_PORT);
  const thresholdEdge = resolution.incoming.get(thresholdKey)?.[0];
  // A bare, unitless default is read in `value`'s own *display* unit, not its
  // canonical one — a student comparing a Pa-displayed value never sees
  // canonical N/mm² anywhere else on screen, so a typed `6` has to mean
  // 6 of whatever unit is shown, not 6 of a unit the app never shows at all.
  // An explicit unit the student did type is never overridden by this.
  // `value` is a target port here, not a source — its resolved type (with
  // the wired source's own display unit) lives in `targets`, propagated
  // there verbatim by resolveGraph's compare-node branch (graph.ts).
  const valueDimension = resolution.targets.get(valueKey)?.dimension;
  const thresholdUnit =
    isDimensionless(node.threshold.unit.dimension) &&
    valueDimension !== undefined &&
    !isDimensionless(valueDimension)
      ? displayUnit(resolution.targets.get(valueKey))
      : node.threshold.unit;
  const threshold =
    thresholdEdge === undefined
      ? scalarSeries(toCanonical(node.threshold.value, thresholdUnit))
      : valueAtEdge(thresholdEdge, thresholdKey, values);
  if (threshold.kind !== 'numeric') {
    throw new KernelError('a comparison needs a numeric threshold, not a categorical one', thresholdKey);
  }
  // Paired by axis, like every other place two series meet: the threshold
  // may vary along any of the value's axes and is broadcast over the rest.
  // Pairing by position instead matched two unrelated sweeps of equal length
  // cell for cell, in silence, and refused `d × T` against a limit over `d`.
  const foreign = threshold.axes.filter((axis) => !value.axes.some((own) => own.id === axis.id));
  if (foreign.length > 0) {
    throw new KernelError(
      `the threshold varies along ${foreign.map((axis) => `'${axis.label}'`).join(', ')}, which the value ` +
        'it compares against does not — compute the threshold from the value\'s own sweep, or pair the two lists with a zip',
      thresholdKey,
    );
  }

  const compare = comparator(node.comparison);
  const bound = reader(threshold, value.axes);
  const data = value.data.map((cell, i) => (compare(cell, bound(i)) ? 'pass' : 'fail'));
  return { kind: 'categorical', axes: value.axes, data };
}

/**
 * A selection: search the study `value` describes along the axis `along`
 * introduces, and answer with the coordinate.
 *
 * All the arithmetic is `select.ts`'s; this is the wiring around it — read
 * the two required edges, resolve `crossing`'s threshold exactly as
 * `evaluateCompare` does, and name the axis in whatever message comes back.
 */
function evaluateSelect(
  node: SelectNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): SelectResult {
  const valueKey = endpointKey(node.id, VALUE_PORT);
  const valueEdge = resolution.incoming.get(valueKey)?.[0];
  if (valueEdge === undefined) {
    throw new KernelError("'value' is not connected and has no default", valueKey);
  }
  const value = valueAtEdge(valueEdge, valueKey, values);
  if (!isSeries(value)) {
    throw new KernelError(`'value' is a ${value.kind}, which cannot be searched`, valueKey);
  }

  const alongKey = endpointKey(node.id, ALONG_PORT);
  const alongEdge = resolution.incoming.get(alongKey)?.[0];
  if (alongEdge === undefined) {
    throw new KernelError(
      "'along' is not connected — wire the swept range into 'along' so there is an axis to search",
      alongKey,
    );
  }
  const along = valueAtEdge(alongEdge, alongKey, values);
  if (along.kind !== 'numeric') {
    throw new KernelError("'along' needs the swept coordinate, which is a numeric series", alongKey);
  }

  const alongLabel = along.axes[0]?.label;
  const common = {
    value,
    along,
    nodeId: node.id,
    ...(alongLabel === undefined ? {} : { alongLabel }),
  };

  if (node.mode !== 'crossing') return select({ ...common, mode: node.mode });

  // A bare, unitless default is read in `value`'s own display unit, not its
  // canonical one — `evaluateCompare`'s `thresholdUnit` reasoning verbatim,
  // and for the same reason: a typed `6` has to mean 6 of what is on screen.
  const valueDimension = resolution.targets.get(valueKey)?.dimension;
  const thresholdUnit =
    isDimensionless(node.threshold.unit.dimension) &&
    valueDimension !== undefined &&
    !isDimensionless(valueDimension)
      ? displayUnit(resolution.targets.get(valueKey))
      : node.threshold.unit;

  const thresholdKey = endpointKey(node.id, THRESHOLD_PORT);
  const thresholdEdge = resolution.incoming.get(thresholdKey)?.[0];
  const threshold =
    thresholdEdge === undefined
      ? toCanonical(node.threshold.value, thresholdUnit)
      : (() => {
          const series = valueAtEdge(thresholdEdge, thresholdKey, values);
          if (series.kind !== 'numeric') {
            throw new KernelError(
              "a crossing's threshold needs a numeric value, not a categorical one",
              thresholdKey,
            );
          }
          if (series.data.length !== 1) {
            throw new KernelError(
              "a crossing's threshold needs a single value — it is one bound, not one per point",
              thresholdKey,
            );
          }
          return series.data[0] as number;
        })();

  return select({ ...common, mode: node.mode, threshold, direction: node.direction });
}

function evaluateStatistic(
  node: StatisticNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
) {
  const valueKey = endpointKey(node.id, VALUE_PORT);
  const valueEdge = resolution.incoming.get(valueKey)?.[0];
  if (valueEdge === undefined) throw new KernelError("'value' is not connected", valueKey);
  const value = valueAtEdge(valueEdge, valueKey, values);
  if (!isSeries(value)) throw new KernelError(`'value' is a ${value.kind}, which has no axis to reduce`, valueKey);

  const alongKey = endpointKey(node.id, ALONG_PORT);
  const alongEdge = resolution.incoming.get(alongKey)?.[0];
  const along = alongEdge === undefined ? undefined : valueAtEdge(alongEdge, alongKey, values);
  if (along !== undefined && along.kind !== 'numeric') throw new KernelError("'along' needs a numeric swept coordinate", alongKey);

  let percentile = node.statistic === 'percentile' ? node.percentile : undefined;
  if (node.statistic === 'percentile') {
    const percentileKey = endpointKey(node.id, PERCENTILE_PORT);
    const edge = resolution.incoming.get(percentileKey)?.[0];
    if (edge !== undefined) {
      const wired = valueAtEdge(edge, percentileKey, values);
      if (wired.kind !== 'numeric' || wired.data.length !== 1) throw new KernelError("'percentile' needs one numeric value", percentileKey);
      percentile = wired.data[0] as number;
    }
    if (percentile === undefined || percentile < 0 || percentile > 100) throw new KernelError('percentile must be between 0 and 100', percentileKey);
  }
  return reduceAlong({
    statistic: node.statistic,
    value,
    ...(along === undefined ? {} : { along }),
    ...(percentile === undefined ? {} : { percentile }),
    ...(node.statistic === 'probability' ? { match: node.match } : {}),
    ...(node.running === undefined ? {} : { running: node.running }),
    nodeId: node.id,
  });
}

// --- waypoint, pack, unpack ---------------------------------------------

/** Literal passthrough of the first wired input — not a reduction, unlike `minimum`/`sum`. */
function evaluateWaypoint(
  nodeId: string,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
  out: Map<string, PortValue>,
): void {
  for (const n of waypointChannelIndices(resolution.document, nodeId)) {
    const key = endpointKey(nodeId, `in${n}`);
    const edge = resolution.incoming.get(key)?.[0];
    if (edge !== undefined) out.set(endpointKey(nodeId, `out${n}`), valueAtEdge(edge, key, values));
  }
}

/** Collects each currently-wired channel's value, in index order, into one bundle. */
function evaluatePack(
  nodeId: string,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): PortValue {
  const indices = packChannelIndices(resolution.document, nodeId);
  const collected = indices.map((n) => {
    const key = endpointKey(nodeId, `in${n}`);
    const edge = resolution.incoming.get(key)?.[0];
    if (edge === undefined) throw new KernelError(`'in${n}' is not connected`, key);
    return valueAtEdge(edge, key, values);
  });
  return { kind: 'bundle', values: collected };
}

/**
 * Spreads a wired bundle's values back out onto `out0..outN`. Writes
 * nothing when `bundle` is unwired — no outputs exist to write to, the same
 * "just disappears" every other unwired ghost-slot port follows.
 */
function evaluateUnpack(
  nodeId: string,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
  out: Map<string, PortValue>,
): void {
  const key = endpointKey(nodeId, 'bundle');
  const edge = resolution.incoming.get(key)?.[0];
  if (edge === undefined) return;
  const bundle = valueAtEdge(edge, key, values);
  if (bundle.kind !== 'bundle') {
    throw new KernelError("'bundle' is not a bundle value", key);
  }
  bundle.values.forEach((value, i) => out.set(endpointKey(nodeId, `out${i}`), value));
}

/**
 * A zip's wired channels, checked: every one a list along exactly one axis
 * and all of one length, or every one a single value. `length` is that
 * common length, `0` for single values — the pre-pass's measurement and the
 * real pass's check are this one function, so they cannot disagree.
 */
function zipChannels(
  node: ZipNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): { readonly length: number; readonly channels: readonly (readonly [number, Series])[] } {
  const channels: (readonly [number, Series])[] = [];
  let first: { readonly port: string; readonly length: number } | undefined;
  for (const n of packChannelIndices(resolution.document, node.id)) {
    const port = `in${n}`;
    const key = endpointKey(node.id, port);
    const edge = resolution.incoming.get(key)?.[0];
    if (edge === undefined) continue;
    const value = valueAtEdge(edge, key, values);
    if (!isSeries(value)) throw new KernelError('a zip pairs lists, not a bundle — unpack it first', key);
    if (value.axes.length > 1) {
      throw new KernelError(
        `'${port}' varies along ${value.axes.map((axis) => `'${axis.label}'`).join(' and ')} — ` +
          'a zip pairs lists that each vary along one axis',
        key,
      );
    }
    const length = value.axes[0]?.length ?? 0;
    if (first === undefined) {
      first = { port, length };
    } else if (length !== first.length) {
      const describe = (count: number): string => (count === 0 ? 'is a single value' : `has ${count} values`);
      throw new KernelError(
        `'${port}' ${describe(length)} and '${first.port}' ${describe(first.length)} — ` +
          (length === 0 || first.length === 0
            ? 'wire a single value straight into the formula instead of zipping it'
            : 'zipped lists must be the same length'),
        key,
      );
    }
    channels.push([n, value]);
  }
  return { length: first?.length ?? 0, channels };
}

/**
 * Writes each channel back out onto the zip's own axis. The data is
 * untouched — the values were already in order — only the axis they are
 * labelled with changes, which is the whole operation. Returns the axes the
 * lists arrived on, which the paired copies must not meet again downstream.
 */
function evaluateZip(
  node: ZipNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
  out: Map<string, PortValue>,
): ReadonlyMap<string, string> {
  const { length, channels } = zipChannels(node, resolution, values);
  const axis = resolution.axes.get(node.id);
  if ((axis?.length ?? 0) !== length) {
    // Only reachable by evaluating with a resolution the pre-pass did not build.
    throw new KernelError('this zip has not been measured yet', node.id);
  }
  const sources = new Map<string, string>();
  for (const [n, value] of channels) {
    const from = value.axes[0];
    if (axis === undefined || from === undefined) {
      out.set(endpointKey(node.id, `out${n}`), value);
      continue;
    }
    sources.set(from.id, from.label);
    out.set(endpointKey(node.id, `out${n}`), { ...value, axes: [axis] } as Series);
  }
  return sources;
}

/**
 * Refuses a value that varies along a zip's axis *and* along one of the axes
 * the zip was built from: the raw focal lengths meeting their own zipped
 * copy. Broadcasting would quietly cross them into a lens × focal-length
 * grid, every lens paired with every focal length again — exactly what the
 * zip was there to prevent, and never what was meant.
 */
function checkZipMix(
  nodeId: string,
  value: PortValue,
  zips: ReadonlyMap<string, { readonly label: string; readonly sources: ReadonlyMap<string, string> }>,
): void {
  if (value.kind === 'bundle') {
    for (const channel of value.values) checkZipMix(nodeId, channel, zips);
    return;
  }
  if (isDomainValue(value)) {
    const { kind }: AnyDomainValue = value;
    for (const field of kernelPortKind(kind)?.series(value as never) ?? []) checkZipMix(nodeId, field, zips);
    return;
  }
  for (const axis of value.axes) {
    const zip = zips.get(axis.id);
    if (zip === undefined) continue;
    const met = value.axes.find((other) => zip.sources.has(other.id));
    if (met === undefined) continue;
    throw new KernelError(
      `'${met.label}' meets its own zipped copy from '${zip.label}' here, which would cross them ` +
        `into a grid — wire it from '${zip.label}' instead`,
      nodeId,
    );
  }
}
