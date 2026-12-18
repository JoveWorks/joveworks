/**
 * Evaluating output nodes: what each output kind reports, from the values
 * the pass in `evaluate.ts` has already computed. Part of that single pass.
 */

import {
  DIMENSIONLESS,
  DIMENSIONLESS_UNIT,
  isDimensionless,
  toCanonical,
  type Unit,
} from '@joveworks/units';
import {
  VALUE_PORT,
  THRESHOLD_PORT,
  ALONG_PORT,
  OBJECTIVE_PORT,
  X_PORT,
  Y_PORT,
  expressionOf,
  isRange,
  effectivePlotView,
  plotMeasures,
  plotViewChanged,
  plotThresholdPort,
  type Catalogue,
  type OutputNode,
  type Comparison,
  type Formula,
  type AnyDomainOutput,
  isDomainOutput,
  type PlotMeasure,
  type PlotViewOverride,
} from '@joveworks/schema';
import { candidateAt, coordinatesAt } from './candidates.js';
import { paretoFront } from './pareto.js';
import { comparator } from './compile.js';
import { KernelError } from './errors.js';
import {
  canonicalUnit,
  endpointKey,
  type PortType,
  type Resolution,
} from './graph.js';
import { evaluateSensitivity } from './sensitivity.js';
import { crossingsAlong } from './select.js';
import { numericExtent } from './statistics.js';
import {
  isDomainValue,
  kernelOutput,
  kernelPortKind,
  type AnyDomainValue,
} from './domain.js';
import { buildDistribution } from './distribution.js';
import { inverseNormal, wilsonInterval } from './normal.js';
import {
  LARGE_GRID,
  broadcastBoolean,
  broadcastSeries,
  gridSize,
  indexer,
  isSeries,
  unionAxes,
  type Axis,
  type CategoricalSeries,
  type NumericSeries,
  type PortValue,
  type Series,
} from './series.js';
import type { Warning } from './warnings.js';
import {
  axisCoordinateKey,
  readAxisReadouts,
  valueAtEdge,
} from './evaluate.js';
import type {
  CheckResult,
  OutputBase,
  OutputResult,
  ParetoPoint,
  PlotAxis,
  PlotMeasureResult,
  ReliabilityDesign,
  ReliabilityEstimate,
  StressTrace,
} from './results.js';

// --- output nodes -----------------------------------------------------------

function sourceOf(
  node: OutputNode,
  port: string,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): { readonly value: Series; readonly unit: Unit } {
  const key = endpointKey(node.id, port);
  const value = (() => {
    // An output's own port is never variadic — only a formula's input can be
    // widened that way — so resolveGraph has already refused a second edge.
    const edge = resolution.incoming.get(key)?.[0];
    if (edge === undefined) throw new KernelError(`'${port}' is not connected`, key);
    const found = values.get(endpointKey(edge.from.node, edge.from.port));
    if (found === undefined) {
      throw new KernelError(`nothing was computed for '${edge.from.node}.${edge.from.port}'`, key);
    }
    return found;
  })();

  if (value.kind === 'bundle') {
    throw new KernelError(`'${port}' is a bundle, which an output node cannot render`, key);
  }
  if (isDomainValue(value)) {
    const { kind }: AnyDomainValue = value;
    throw new KernelError(`'${port}' is ${kernelPortKind(kind)?.noun ?? kind}, which an output node cannot render`, key);
  }
  return { value, unit: displayUnit(resolution.targets.get(key)) };
}

/**
 * What an output displays in: the unit the student chose, else the unit the
 * source port declares, else the canonical unit of its dimension — which is
 * where a generic node lands, since it has no display unit of its own.
 */
export function displayUnit(type: PortType | undefined): Unit {
  if (type?.unit !== undefined) return type.unit;
  return canonicalUnit(type?.dimension ?? DIMENSIONLESS);
}

/**
 * Up to three slots — x, series (color), facet (small multiples) — each
 * either pinned by the student or filled automatically, in document order,
 * from `varyingAxes` — the plotted value's own axes for a plot, or the union
 * of every referenced check's axes for a Feasibility output. A pinned slot
 * is never touched, and never double-filled by autofill.
 */
/**
 * The view one plot measure is drawn with (`effectivePlotView`). A stored
 * inference that names an axis the measure no longer sweeps — a range was
 * deleted or rewired since the editor last settled the plot — is ignored, so
 * the plot falls back to the shape-based rule instead of failing, and the
 * editor's next settle sees the new wiring and infers again.
 */
function drawnView(
  measure: PlotMeasure,
  plotted: NumericSeries,
): { readonly view?: PlotViewOverride; readonly viewInferred?: true } {
  const own = measure.view === undefined ? {} : { view: measure.view };
  if (plotViewChanged(measure.view) || measure.inferred === undefined) return own;
  const swept = new Set(plotted.axes.map((axis) => axis.id));
  const { x, y, series, facet } = measure.inferred.view;
  if ([x, y, series, facet].some((id) => id !== undefined && !swept.has(id))) return own;
  const view = effectivePlotView(measure);
  return { ...(view === undefined ? {} : { view }), viewInferred: true };
}

function pickPlotAxes(
  pinned: {
    readonly x?: string | undefined;
    readonly series?: string | undefined;
    readonly facet?: string | undefined;
  },
  varyingAxes: readonly Axis[],
  axes: ReadonlyMap<string, Axis>,
  nodeId: string,
  warnings: Warning[],
): { readonly x: string; readonly series?: string; readonly facet?: string } {
  const pinnedIds = new Set(
    [pinned.x, pinned.series, pinned.facet].filter((id): id is string => id !== undefined),
  );
  const autofill = [...varyingAxes].filter((axis) => !pinnedIds.has(axis.id)).sort((a, b) => a.order - b.order);
  let cursor = 0;
  const nextAuto = (): string | undefined => autofill[cursor++]?.id;

  const xId = pinned.x ?? nextAuto() ?? [...axes.values()].sort((a, b) => a.order - b.order)[0]?.id;
  if (xId === undefined) {
    throw new KernelError('needs at least one range input node in the document', nodeId);
  }
  const seriesId = pinned.series ?? nextAuto();
  const facetId = pinned.facet ?? nextAuto();

  for (; cursor < autofill.length; cursor += 1) {
    const axis = autofill[cursor] as Axis;
    warnings.push({
      kind: 'plotAxisDropped',
      nodeId,
      message: `this output also varies along '${axis.label}', which it has no room to show`,
    });
  }

  return {
    x: xId,
    ...(seriesId === undefined ? {} : { series: seriesId }),
    ...(facetId === undefined ? {} : { facet: facetId }),
  };
}

/**
 * The Check results a `checks` list names, in that order.
 *
 * Both kinds that reference checks by id — Feasibility and Best Design —
 * resolve them here rather than each keeping its own copy of the two error
 * messages. `outputsSoFar` is the authority: a check is never deferred, so by
 * the time either of these runs, every one of them has been computed.
 */
function referencedChecks(
  checks: readonly string[],
  nodeId: string,
  kindLabel: string,
  outputsSoFar: readonly OutputResult[],
): readonly CheckResult[] {
  return checks.map((checkId) => {
    const result = outputsSoFar.find((entry) => entry.nodeId === checkId);
    if (result === undefined) {
      throw new KernelError(`'${checkId}' is not a Check node, or has not been computed yet`, nodeId);
    }
    if (result.kind !== 'check') {
      throw new KernelError(
        `'${checkId}' is not a Check node — a ${kindLabel} node can only reference checks`,
        nodeId,
      );
    }
    return result;
  });
}

/**
 * Each check's verdicts broadcast onto `target`, and their AND.
 *
 * No checks at all means nothing constrains the study, so every cell is
 * feasible — which is what `checks: []` means on a Best Design node (a plain
 * unconstrained min or max) and the only reading that composes.
 */
function feasibleMask(
  checkResults: readonly CheckResult[],
  target: readonly Axis[],
): { readonly perCheck: readonly (readonly boolean[])[]; readonly mask: readonly boolean[] } {
  const perCheck = checkResults.map((result) =>
    broadcastBoolean(result.results, result.series.axes, target),
  );
  const mask =
    perCheck.length === 0
      ? new Array<boolean>(gridSize(target)).fill(true)
      : perCheck.reduce((acc, next) => acc.map((value, i) => value && (next[i] as boolean)));
  return { perCheck, mask };
}

function reliabilityEstimate(
  checkId: string,
  verdicts: readonly boolean[],
  confidence: number,
): ReliabilityEstimate {
  const trials = verdicts.length;
  const failures = verdicts.filter((passed) => !passed).length;
  const probability = trials === 0 ? Number.NaN : failures / trials;
  const interval = wilsonInterval(failures, trials, confidence);
  const unresolved = failures === 0 && trials > 0;
  const resolvedProbability = unresolved ? 1 / trials : probability;
  const beta = inverseNormal(1 - resolvedProbability);
  const halfWidth = (interval[1] - interval[0]) / 2;
  return {
    checkId,
    trials,
    failures,
    probability,
    interval,
    beta,
    unresolved,
    converged: !unresolved && halfWidth <= Math.max(0.01, probability * 0.2),
  };
}

/**
 * How much room a check still has at one cell, as a fraction of its own bound
 * — what "governing" is ranked by, and why it is a *normalised* margin: a
 * safety factor 0.02 above 1.5 and a pressure 4 N/mm² below 200 are not
 * comparable as raw differences, and are as ratios.
 *
 * `undefined` where there is no margin to speak of: `==`/`!=` assert equality
 * rather than a one-sided bound, and a zero threshold makes the ratio
 * meaningless whatever the comparison.
 */
function normalisedMargin(result: CheckResult, value: number): number | undefined {
  if (result.comparison === '==' || result.comparison === '!=') return undefined;
  if (result.threshold === 0 || !Number.isFinite(value)) return undefined;
  const slack = (value - result.threshold) / Math.abs(result.threshold);
  return result.comparison === '>=' || result.comparison === '>' ? slack : -slack;
}

/** The pass-to-fail direction for one-sided checks. */
function stressDirection(comparison: Comparison): 'rising' | 'falling' | undefined {
  if (comparison === '>=' || comparison === '>') return 'falling';
  if (comparison === '<=' || comparison === '<') return 'rising';
  return undefined;
}

/** A challenge is deliberately a visible deterministic range, never a trial or file axis. */
function stressAlong(
  node: OutputNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
): PlotAxis {
  const { value, unit } = sourceOf(node, ALONG_PORT, resolution, values);
  if (value.kind !== 'numeric' || value.axes.length !== 1) {
    throw new KernelError("an Assumption Stress output needs one numeric range wired to 'along'", endpointKey(node.id, ALONG_PORT));
  }
  const axis = value.axes[0] as Axis;
  const introducedBy = resolution.document.nodes.find((candidate) => candidate.id === axis.id);
  if (
    introducedBy === undefined ||
    !(
      introducedBy.kind === 'range' ||
      (introducedBy.kind === 'input' && isRange(introducedBy.value))
    )
  ) {
    throw new KernelError(
      "'along' must be a deterministic range, not a Monte Carlo, file, or derived axis",
      endpointKey(node.id, ALONG_PORT),
    );
  }
  if (value.data.length < 2) {
    throw new KernelError("the challenged range needs at least two points", endpointKey(node.id, ALONG_PORT));
  }
  const direction = Math.sign((value.data[1] as number) - (value.data[0] as number));
  if (direction === 0 || !value.data.every(Number.isFinite) || value.data.some((entry, i) => i > 0 && Math.sign(entry - (value.data[i - 1] as number)) !== direction)) {
    throw new KernelError("the challenged range must be finite and strictly monotonic", endpointKey(node.id, ALONG_PORT));
  }
  return { axis, coordinates: value, unit };
}

function stressTrace(
  check: CheckResult,
  along: PlotAxis,
  studyAxes: readonly Axis[],
  nodeId: string,
  warnings: Warning[],
): StressTrace {
  const designAxes = studyAxes.filter((axis) => axis.id !== along.axis.id);
  const ordered = [...designAxes, along.axis];
  const series = broadcastSeries(check.series, studyAxes);
  const verdicts = broadcastBoolean(check.results, check.series.axes, studyAxes);
  const rankable = normalisedMargin(check, check.threshold) !== undefined;
  const margins = series.data.map((value) => normalisedMargin(check, value) ?? Number.NaN);
  const readValue = indexer(series, ordered);
  const readAlong = indexer(along.coordinates, ordered);
  const verdictSeries: CategoricalSeries = {
    kind: 'categorical',
    axes: studyAxes,
    data: verdicts.map((verdict) => (verdict ? 'pass' : 'fail')),
  };
  const readVerdict = indexer(verdictSeries, ordered);
  const failures = new Array<number>(gridSize(designAxes)).fill(Number.NaN);
  let coarse = 0;
  let recovered = 0;

  for (let cell = 0; cell < failures.length; cell += 1) {
    const base = cell * along.axis.length;
    const coordinates = Array.from({ length: along.axis.length }, (_unused, i) =>
      along.coordinates.data[readAlong(base + i)] as number,
    );
    const readings = Array.from({ length: along.axis.length }, (_unused, i) =>
      series.data[readValue(base + i)] as number,
    );
    const passes = Array.from({ length: along.axis.length }, (_unused, i) =>
      verdictSeries.data[readVerdict(base + i)] === 'pass',
    );
    if (!(passes[0] as boolean)) {
      failures[cell] = coordinates[0] as number;
      continue;
    }
    const direction = stressDirection(check.comparison);
    if (direction === undefined || check.threshold === 0) {
      const first = passes.findIndex((pass) => !pass);
      if (first !== -1) failures[cell] = coordinates[first] as number;
    } else {
      const found = crossingsAlong(readings, coordinates, check.threshold, direction);
      if (found.coarse) coarse += 1;
      if (found.roots.length > 0) failures[cell] = found.roots[0] as number;
    }
    const failed = passes.findIndex((pass) => !pass);
    if (failed !== -1 && passes.slice(failed + 1).some(Boolean)) recovered += 1;
  }

  if (!rankable) {
    warnings.push({
      kind: 'stressUnrankable',
      nodeId,
      message: `'${check.nodeId}' has a pass/fail verdict but no normalised margin (an equality or zero threshold)`,
    });
  }
  if (coarse > 0) warnings.push({
    kind: 'stressCoarseSweep',
    nodeId,
    message: `'${check.nodeId}' reaches failure across a coarse interval at ${coarse} design point${coarse === 1 ? '' : 's'}`,
  });
  if (recovered > 0) warnings.push({
    kind: 'stressNonMonotonic',
    nodeId,
    message: `'${check.nodeId}' fails and later recovers at ${recovered} design point${recovered === 1 ? '' : 's'}; the first failure is reported`,
  });

  return {
    checkId: check.nodeId,
    unit: check.unit,
    comparison: check.comparison,
    threshold: check.threshold,
    series,
    rankable,
    margins: { kind: 'numeric', axes: studyAxes, data: margins },
    verdicts,
    firstFailure: { kind: 'numeric', axes: designAxes, data: failures },
  };
}

export function outputResult(
  node: OutputNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
  axes: ReadonlyMap<string, Axis>,
  warnings: Warning[],
  catalogues: readonly Catalogue[],
  outputsSoFar: readonly OutputResult[],
): OutputResult {
  const base: OutputBase = {
    nodeId: node.id,
    ...(node.label === undefined ? {} : { label: node.label }),
    ...(node.caption === undefined ? {} : { caption: node.caption }),
    ...(node.frameId === undefined ? {} : { frameId: node.frameId }),
  };
  const output = node.output;

  if (output.kind === 'equation') {
    const key = endpointKey(node.id, VALUE_PORT);
    const edge = resolution.incoming.get(key)?.[0];
    if (edge === undefined) throw new KernelError("'value' is not connected", key);
    // Guaranteed defined: resolveGraph already refused any wire whose
    // source is not a formula or closure node (graph.ts).
    const formula = resolution.formulas.get(edge.from.node) as Formula;
    // The expression for the port actually wired, not the record's first:
    // wire a merged node's far limit here and the far limit is what is
    // typeset, which is the only reading that makes sense of the value
    // beside it.
    const expression = expressionOf(formula, edge.from.port);
    if (expression === undefined) {
      throw new KernelError(`'${formula.id}' reads from a table, so there is no equation to show`, key);
    }
    return {
      ...base,
      kind: 'equation',
      expression,
      ...(formula.citation === undefined ? {} : { citation: formula.citation }),
    };
  }

  if (output.kind === 'table') {
    const sources = output.columns.map((name) => {
      const { value, unit } = sourceOf(node, name, resolution, values);
      return { name, series: value, unit };
    });
    const tableAxes = unionAxes(...sources.map((column) => column.series.axes));
    const columns = sources.map((column) => ({
      ...column,
      series: broadcastSeries(column.series, tableAxes),
    }));
    return {
      ...base,
      kind: 'table',
      columns,
      axes: tableAxes,
    };
  }

  if (output.kind === 'feasibility') {
    const checkResults = referencedChecks(output.checks, node.id, 'Feasibility', outputsSoFar);
    const maskAxes = unionAxes(...checkResults.map((result) => result.series.axes));

    const picked = pickPlotAxes(
      { x: output.x, series: output.series, facet: output.facet },
      maskAxes,
      axes,
      node.id,
      warnings,
    );
    const axisFor = (id: string): PlotAxis => {
      const axis = axes.get(id);
      if (axis === undefined) {
        throw new KernelError(`'${id}' is not a range input node, so it introduces no axis`, node.id);
      }
      const coordinates = values.get(axisCoordinateKey(resolution, id));
      if (coordinates === undefined || !isSeries(coordinates)) {
        throw new KernelError(`'${id}' produced no coordinates to plot against`, node.id);
      }
      if (!maskAxes.some((own) => own.id === axis.id)) {
        warnings.push({
          kind: 'plotAxis',
          nodeId: node.id,
          message: `the shaded region does not vary along '${axis.label}' — it will be flat`,
        });
      }
      return { axis, coordinates, unit: displayUnit(resolution.sources.get(axisCoordinateKey(resolution, id))) };
    };

    // The mask is over the checks' own axes and nothing else — one cell when
    // no check varies at all, which is what makes "passes at 3 of 5 points"
    // count real points rather than repetitions of one verdict.
    //
    // The axis a figure draws this against is a separate question, and need
    // not be one of these: a pinned axis, or the document-order fallback
    // `pickPlotAxes` uses when nothing varies, can be an axis the verdict
    // does not depend on. `axisFor` warns that the shading will be flat, and
    // flat is a drawing rather than a failure — `FeasibilityFigure` widens
    // the grid at draw time (`PlotFigure`'s `plotGrid` does the same for a
    // flat curve) instead of this result claiming a shape it does not have.
    const { perCheck, mask } = feasibleMask(checkResults, maskAxes);

    return {
      ...base,
      kind: 'feasibility',
      checks: output.checks,
      axes: maskAxes,
      mask,
      perCheck,
      x: axisFor(picked.x),
      ...(picked.series === undefined ? {} : { series2: axisFor(picked.series) }),
      ...(picked.facet === undefined ? {} : { facet: axisFor(picked.facet) }),
    };
  }

  if (output.kind === 'stress') {
    const checks = referencedChecks(output.checks, node.id, 'Assumption Stress', outputsSoFar);
    const along = stressAlong(node, resolution, values);
    const studyAxes = unionAxes(along.axis ? [along.axis] : [], ...checks.map((check) => check.series.axes));
    const traces = checks.map((check) => stressTrace(check, along, studyAxes, node.id, warnings));
    return {
      ...base,
      kind: 'stress',
      checks: output.checks,
      along,
      axes: studyAxes,
      designAxes: studyAxes.filter((axis) => axis.id !== along.axis.id),
      traces,
    };
  }

  if (output.kind === 'bestDesign') {
    const checkResults = referencedChecks(output.checks, node.id, 'Best Design', outputsSoFar);
    const { value: objective, unit } = sourceOf(node, OBJECTIVE_PORT, resolution, values);
    if (objective.kind !== 'numeric') {
      throw new KernelError(
        'a Best Design objective needs a numeric value, not a categorical one',
        endpointKey(node.id, OBJECTIVE_PORT),
      );
    }

    // The study is the objective's own grid unioned with the checks': a check
    // varying along a second axis genuinely narrows which cells of that grid
    // are candidates, even where the objective itself does not vary along it.
    const studyAxes = unionAxes(objective.axes, ...checkResults.map((result) => result.series.axes));
    const { perCheck, mask: feasible } = feasibleMask(checkResults, studyAxes);
    const scores = broadcastSeries(objective, studyAxes);
    const feasibleCount = feasible.filter(Boolean).length;

    const card = {
      ...base,
      kind: 'bestDesign' as const,
      checks: output.checks,
      direction: output.direction,
      axes: studyAxes,
      feasible,
      objective: scores,
      unit,
      feasibleCount,
    };

    if (feasibleCount === 0) {
      // Not a failure — a partly-failing study is the ordinary state of a
      // design that has not been sized yet. Naming the check that fails at
      // the most candidates is the review's "failure card" in its cheapest
      // honest form: it says where to look next.
      const ranked = checkResults
        .map((result, i) => ({
          checkId: result.nodeId,
          failures: (perCheck[i] as readonly boolean[]).filter((entry) => !entry).length,
        }))
        .sort((a, b) => b.failures - a.failures);
      const blocking = ranked[0];
      warnings.push({
        kind: 'bestDesignInfeasible',
        nodeId: node.id,
        message:
          blocking === undefined
            ? 'nothing to choose from — the objective has no points'
            : `no candidate satisfies every check at once — '${blocking.checkId}' fails at ` +
              `${blocking.failures} of ${feasible.length} point${feasible.length === 1 ? '' : 's'}`,
      });
      return { ...card, ...(blocking === undefined ? {} : { blocking }) };
    }

    // Ties resolve to the first cell in axis order, which is what makes the
    // answer stable: re-evaluating an unchanged document never picks a
    // different one of two equally good designs.
    let cell = -1;
    for (const [i, ok] of feasible.entries()) {
      if (!ok) continue;
      const score = scores.data[i] as number;
      if (!Number.isFinite(score)) continue;
      if (cell === -1) {
        cell = i;
        continue;
      }
      const current = scores.data[cell] as number;
      if (output.direction === 'minimize' ? score < current : score > current) cell = i;
    }
    if (cell === -1) {
      throw new KernelError('the objective has no usable value at any feasible point', node.id);
    }

    const spread = feasible
      .map((ok, i) => (ok ? (scores.data[i] as number) : Number.NaN))
      .filter((entry) => Number.isFinite(entry));
    if (feasibleCount > 1 && numericExtent(spread)[0] === numericExtent(spread)[1]) {
      warnings.push({
        kind: 'bestDesignFlat',
        nodeId: node.id,
        message:
          `every feasible candidate scores the same — the winner is simply the first, ` +
          'so this is not yet a decision the objective makes',
      });
    }

    // The winning coordinate on *every* axis the study varies along, read from
    // each axis node's own coordinate series — no `along` wire needed, because
    // the axes are already in the result. `coordinatesAt` is the same "where is
    // this cell" question a marked candidate asks, so both use it.
    const at = coordinatesAt(studyAxes, cell, readAxisReadouts(resolution, values));

    const unrankable: string[] = [];
    const margins = checkResults
      .flatMap((result) => {
        const margin = normalisedMargin(result, broadcastSeries(result.series, studyAxes).data[cell] as number);
        if (margin === undefined) {
          unrankable.push(result.nodeId);
          return [];
        }
        return [{ checkId: result.nodeId, margin }];
      })
      .sort((a, b) => a.margin - b.margin);
    if (unrankable.length > 0) {
      warnings.push({
        kind: 'bestDesignUnrankable',
        nodeId: node.id,
        message:
          `${unrankable.map((id) => `'${id}'`).join(', ')} cannot be ranked for "governing" — ` +
          'an equality has no margin, and a zero threshold has no scale to measure one against',
      });
    }
    const governing = margins[0];

    return {
      ...card,
      winner: {
        cell,
        objective: scores.data[cell] as number,
        at,
        ...(governing === undefined ? {} : { governing }),
        margins,
      },
    };
  }

  if (output.kind === 'pareto') {
    const checkResults = referencedChecks(output.checks, node.id, 'Pareto', outputsSoFar);
    const objective = (port: string): { readonly series: NumericSeries; readonly unit: Unit } => {
      const { value, unit } = sourceOf(node, port, resolution, values);
      if (value.kind !== 'numeric') {
        throw new KernelError(
          `a Pareto objective needs a numeric value, not a categorical one`,
          endpointKey(node.id, port),
        );
      }
      return { series: value, unit };
    };
    const x = objective(X_PORT);
    const y = objective(Y_PORT);
    // A scatter with unlabelled axes says nothing about what is being traded,
    // and the wired node already carries the name the student gave it.
    const objectiveLabel = (port: string): string => {
      const edge = resolution.incoming.get(endpointKey(node.id, port))?.[0];
      if (edge === undefined) return port;
      const source = resolution.document.nodes.find((entry) => entry.id === edge.from.node);
      return source?.label ?? edge.from.port;
    };

    // The same union Best Design takes, and for the same reason: a check
    // varying along a third axis genuinely narrows which cells are candidates,
    // even where neither objective varies along it.
    const studyAxes = unionAxes(x.series.axes, y.series.axes, ...checkResults.map((r) => r.series.axes));
    const { mask: feasible } = feasibleMask(checkResults, studyAxes);
    const xs = broadcastSeries(x.series, studyAxes);
    const ys = broadcastSeries(y.series, studyAxes);

    const { onFront, undefinedPoints } = paretoFront(
      xs.data,
      ys.data,
      feasible,
      output.xDirection,
      output.yDirection,
    );

    const readouts = readAxisReadouts(resolution, values);
    const points = Array.from({ length: gridSize(studyAxes) }, (_unused, cell): ParetoPoint => ({
      cell,
      x: xs.data[cell] as number,
      y: ys.data[cell] as number,
      feasible: feasible[cell] === true,
      onFront: onFront[cell] === true,
      candidate: candidateAt(studyAxes, cell, readouts),
      at: coordinatesAt(studyAxes, cell, readouts),
    }));

    const feasibleCount = feasible.filter(Boolean).length;
    const frontCount = onFront.filter(Boolean).length;

    if (undefinedPoints > 0) {
      warnings.push({
        kind: 'paretoUndefinedPoint',
        nodeId: node.id,
        message:
          `${undefinedPoints} candidate(s) have no value on one of the objectives, ` +
          'so they cannot be compared and are left off the chart',
      });
    }
    if (feasibleCount === 0 && points.length > 0) {
      // Not a failure. A study whose checks nothing passes yet is the ordinary
      // state of a design that has not been sized — and the chart still shows
      // where the candidates sit, which is how you find out how far off they are.
      warnings.push({
        kind: 'paretoInfeasible',
        nodeId: node.id,
        message:
          'no candidate satisfies every referenced check, so nothing competes — ' +
          'every point is drawn, but the front is empty',
      });
    } else if (points.length === 1) {
      warnings.push({
        kind: 'paretoFlat',
        nodeId: node.id,
        message: 'this study has one candidate, so there is no trade-off to draw a front through',
      });
    }

    return {
      ...base,
      kind: 'pareto',
      checks: output.checks,
      axes: studyAxes,
      points,
      xUnit: x.unit,
      yUnit: y.unit,
      xDirection: output.xDirection,
      yDirection: output.yDirection,
      xLabel: objectiveLabel(X_PORT),
      yLabel: objectiveLabel(Y_PORT),
      frontCount,
      feasibleCount,
    };
  }

  if (output.kind === 'reliability') {
    const confidence = output.confidence ?? 0.95;
    const checkResults = referencedChecks(output.checks, node.id, 'Reliability', outputsSoFar);
    const generator = resolution.document.nodes.find((candidate) => candidate.kind === 'monteCarloGenerator');
    const trialAxis = generator === undefined ? undefined : axes.get(generator.id);
    const hasTrials = trialAxis !== undefined && checkResults.some((check) => check.series.axes.some((axis) => axis.id === trialAxis.id));
    if (!hasTrials) warnings.push({
      kind: 'reliabilityNoTrials',
      nodeId: node.id,
      message: 'nothing in this study is random — referenced checks do not vary along the trial axis',
    });
    const checks = checkResults.map((check) => reliabilityEstimate(check.nodeId, check.results, confidence));
    const studyAxes = unionAxes(...checkResults.map((check) => check.series.axes));
    const { perCheck, mask: combinedVerdicts } = checkResults.length === 0
      ? { perCheck: [], mask: [] }
      : feasibleMask(checkResults, studyAxes);
    const combined = checkResults.length === 0 ? undefined : reliabilityEstimate('all', combinedVerdicts, confidence);

    // Every axis but the trial axis is a design. Pooling trials across them
    // answers "how often does a random design from this sweep fail", which
    // nobody asked; each design gets its own estimate over its own trials.
    const designAxes = hasTrials && trialAxis !== undefined ? studyAxes.filter((axis) => axis.id !== trialAxis.id) : [];
    const designs = designAxes.length === 0 ? undefined : (() => {
      const designOf = indexer({ kind: 'numeric', axes: designAxes, data: [] }, studyAxes);
      const members = Array.from({ length: gridSize(designAxes) }, () => [] as number[]);
      for (let cell = 0; cell < gridSize(studyAxes); cell += 1) members[designOf(cell)]?.push(cell);
      const readouts = readAxisReadouts(resolution, values);
      return members.map((cells, design): ReliabilityDesign => {
        const pick = (verdicts: readonly boolean[]): boolean[] => cells.map((cell) => verdicts[cell] as boolean);
        return {
          at: coordinatesAt(designAxes, design, readouts),
          checks: checkResults.map((check, i) => reliabilityEstimate(check.nodeId, pick(perCheck[i] ?? []), confidence)),
          ...(checkResults.length === 0 ? {} : { combined: reliabilityEstimate('all', pick(combinedVerdicts), confidence) }),
        };
      });
    })();
    const reported = designs === undefined
      ? [...checks, ...(combined === undefined ? [] : [combined])]
      : designs.flatMap((design) => [...design.checks, ...(design.combined === undefined ? [] : [design.combined])]);
    if (reported.some((estimate) => estimate.unresolved)) {
      warnings.push({
        kind: 'reliabilityUnresolved',
        nodeId: node.id,
        message: `zero failures were observed — report Pf < 1/n and a lower bound on beta, not zero risk`,
      });
    }
    return {
      ...base,
      kind: 'reliability',
      confidence,
      checks,
      ...(combined === undefined ? {} : { combined }),
      ...(designs === undefined ? {} : { designs }),
    };
  }

  if (output.kind === 'distribution') {
    const { value, unit } = sourceOf(node, VALUE_PORT, resolution, values);
    if (value.kind !== 'numeric') throw new KernelError('a Distribution output needs numeric samples', node.id);
    const generator = resolution.document.nodes.find((candidate) => candidate.kind === 'monteCarloGenerator');
    const overNode = output.over ?? generator?.id;
    const over = overNode === undefined ? undefined : axes.get(overNode);
    if (over === undefined || !value.axes.some((axis) => axis.id === over.id)) {
      throw new KernelError('a Distribution output needs a sampled axis; connect a Monte Carlo study or choose over', node.id);
    }
    const facet = output.facet === undefined ? undefined : axes.get(output.facet);
    if (output.facet !== undefined && facet === undefined) throw new KernelError(`'${output.facet}' is not an axis`, node.id);
    const built = buildDistribution(value, over, facet, node.id, {
      ...(output.bins === undefined ? {} : { bins: output.bins }),
      ...(output.percentiles === undefined ? {} : { percentiles: output.percentiles }),
      ...(output.fit === undefined ? {} : { fit: output.fit }),
    });
    warnings.push(...built.warnings);
    return {
      ...base,
      kind: 'distribution',
      view: output.view,
      unit,
      over,
      ...(facet === undefined ? {} : { facet }),
      panels: built.panels,
    };
  }

  if (isDomainOutput(output)) {
    const { kind }: AnyDomainOutput = output;
    const domainOutput = kernelOutput(kind);
    if (domainOutput === undefined) throw new KernelError(`nothing in this build draws a '${kind}' output`, node.id);
    return { ...base, kind, ...domainOutput.evaluate(node, { resolution, values, warnings, largeGrid: LARGE_GRID }) } as OutputResult;
  }

  if (output.kind === 'sensitivity') {
    const key = endpointKey(node.id, VALUE_PORT);
    const edge = resolution.incoming.get(key)?.[0];
    if (edge === undefined) throw new KernelError("'value' is not connected", key);
    const rankings = evaluateSensitivity(resolution.document, catalogues, edge.from.node, edge.from.port, warnings);
    return {
      ...base,
      kind: 'sensitivity',
      targetUnit: displayUnit(resolution.sources.get(endpointKey(edge.from.node, edge.from.port))),
      rankings,
    };
  }

  // Plot measure ports are stable rather than positional: deleting the first
  // measure may leave `value2` as the new lead. Do not accidentally require
  // the legacy `value` port merely to reach the multi-measure branch below.
  const primaryPort = output.kind === 'plot' ? plotMeasures(output)[0]?.id ?? VALUE_PORT : VALUE_PORT;
  const { value, unit: portUnit } = sourceOf(node, primaryPort, resolution, values);

  if (output.kind === 'print') {
    return {
      ...base,
      kind: 'print',
      series: value,
      unit: output.unit ?? portUnit,
      figures: output.figures ?? 4,
    };
  }

  if (value.kind !== 'numeric') {
    throw new KernelError(
      `a ${output.kind} output needs a numeric value, not a categorical one`,
      node.id,
    );
  }

  if (output.kind === 'check') {
    // A bare, unitless default is read in the value's own display unit, not
    // its canonical one — same reasoning as `evaluateCompare`'s
    // `thresholdUnit` above. An explicit unit the student did type is never
    // overridden by this.
    const thresholdUnit =
      isDimensionless(output.threshold.unit.dimension) && !isDimensionless(portUnit.dimension)
        ? portUnit
        : output.threshold.unit;

    // `threshold` follows `CompareNode.threshold`'s rule — wired wins, else
    // the typed default — but resolves to a single value, not a per-point
    // bound: a check's badge is one line crossed or not, the scalar
    // counterpart of the reference line a plot draws (mirrors plot's own
    // threshold resolution below).
    const thresholdKey = endpointKey(node.id, THRESHOLD_PORT);
    const thresholdEdge = resolution.incoming.get(thresholdKey)?.[0];
    const threshold =
      thresholdEdge === undefined
        ? toCanonical(output.threshold.value, thresholdUnit)
        : (() => {
            const series = valueAtEdge(thresholdEdge, thresholdKey, values);
            if (series.kind !== 'numeric') {
              throw new KernelError(
                "a check's threshold needs a numeric value, not a categorical one",
                thresholdKey,
              );
            }
            if (series.data.length !== 1) {
              throw new KernelError(
                "a check's threshold needs a single value — it is one bound, not one per point",
                thresholdKey,
              );
            }
            return series.data[0] as number;
          })();

    const compare = comparator(output.comparison);
    const results = value.data.map((cell) => compare(cell, threshold));
    return {
      ...base,
      kind: 'check',
      series: value,
      comparison: output.comparison,
      threshold,
      unit: thresholdUnit,
      results,
      passed: results.every(Boolean),
    };
  }

  const plotAxis = (id: string, plotted: NumericSeries): PlotAxis => {
    const axis = axes.get(id);
    if (axis === undefined) {
      throw new KernelError(`'${id}' is not a range input node, so it introduces no axis`, node.id);
    }
    const coordinates = values.get(axisCoordinateKey(resolution, id));
    if (coordinates === undefined || !isSeries(coordinates)) {
      throw new KernelError(`'${id}' produced no coordinates to plot against`, node.id);
    }
    // Compared against the resolved axis's own `id`, not the node id passed
    // in: for an ordinary range they are the same thing, but two Monte Carlo
    // generators combined together share one axis id that is neither node's
    // own (`graph.ts`'s `Resolution.axes` doc comment), so matching against
    // the raw `id` would misfire "flat" for a value that does vary.
    if (!plotted.axes.some((own) => own.id === axis.id)) {
      warnings.push({
        kind: 'plotAxis',
        nodeId: node.id,
        message: `the plotted value does not vary along '${axis.label}' — the curve will be flat`,
      });
    }
    return {
      axis,
      coordinates,
      unit: displayUnit(resolution.sources.get(axisCoordinateKey(resolution, id))),
    };
  };

  const axisReadout = (axis: Axis, plotted: NumericSeries): PlotAxis => {
    const introducedBy = [...axes.entries()].find(([, candidate]) => candidate.id === axis.id)?.[0];
    if (introducedBy === undefined) throw new KernelError(`no coordinates were found for '${axis.label}'`, node.id);
    return plotAxis(introducedBy, plotted);
  };

  const measures = plotMeasures(output).map((measure): PlotMeasureResult => {
    const { value: plotted, unit: sourceUnit } = sourceOf(node, measure.id, resolution, values);
    if (plotted.kind !== 'numeric') {
      throw new KernelError(
        `a plot measure needs a numeric value, not a categorical one`,
        endpointKey(node.id, measure.id),
      );
    }
    if (plotted.axes.length > 3) {
      warnings.push({
        kind: 'plotAxesUnsupported',
        nodeId: node.id,
        message: `'${measure.label ?? measure.id}' varies along ${plotted.axes.length} axes; a plot panel supports at most three`,
      });
    }

    const thresholdPort = plotThresholdPort(measure.id);
    const thresholdKey = endpointKey(node.id, thresholdPort);
    const thresholdEdge = resolution.incoming.get(thresholdKey)?.[0];
    const authoredThresholdUnit = measure.threshold === undefined
      ? undefined
      : isDimensionless(measure.threshold.unit.dimension) && !isDimensionless(sourceUnit.dimension)
        ? sourceUnit
        : measure.threshold.unit;
    const threshold = thresholdEdge === undefined
      ? measure.threshold === undefined || authoredThresholdUnit === undefined
        ? undefined
        : toCanonical(measure.threshold.value, authoredThresholdUnit)
      : (() => {
          const supplied = valueAtEdge(thresholdEdge, thresholdKey, values);
          if (supplied.kind !== 'numeric') {
            throw new KernelError("a plot's threshold needs a numeric value, not a categorical one", thresholdKey);
          }
          if (supplied.data.length !== 1) {
            throw new KernelError(
              "a plot's threshold needs a single value — it draws one reference line, not one per point",
              thresholdKey,
            );
          }
          return supplied.data[0] as number;
        })();
    const edge = resolution.incoming.get(endpointKey(node.id, measure.id))?.[0];
    const sourceNode = edge === undefined
      ? undefined
      : resolution.document.nodes.find((candidate) => candidate.id === edge.from.node);
    const label = measure.label ?? sourceNode?.label ?? edge?.from.port ?? measure.id;
    return {
      id: measure.id,
      label,
      series: plotted,
      unit: measure.unit ?? sourceUnit,
      axes: plotted.axes.map((axis) => axisReadout(axis, plotted)),
      ...(threshold === undefined ? {} : { threshold }),
      ...drawnView(measure, plotted),
    };
  });

  const primary = measures[0];
  if (primary === undefined) throw new KernelError('wire at least one numeric value', node.id);
  const contour = primary.view?.type === 'contour' || (primary.view?.type === undefined && (output.contour ?? false));
  const pinned = {
    x: primary.view?.x ?? output.x,
    series: contour ? (primary.view?.y ?? output.series) : (primary.view?.series ?? output.series),
    facet: primary.view?.facet ?? output.facet,
  };
  const legacyPlot = output.measures === undefined;
  const picked = primary.series.axes.length === 0 && !legacyPlot
    ? undefined
    : pickPlotAxes(pinned, primary.series.axes, axes, node.id, warnings);
  if (contour && picked?.series === undefined) {
    warnings.push({
      kind: 'plotContourFlat',
      nodeId: node.id,
      message: 'a contour needs a second swept axis — reset its type to Auto or add another axis',
    });
  }
  if (legacyPlot && contour && picked?.facet !== undefined) {
    warnings.push({
      kind: 'plotContourFacet',
      nodeId: node.id,
      message: 'the legacy contour ignores its facet axis; reset the plot to Auto to use faceted surfaces',
    });
  }

  const scalarAxis: Axis = {
    id: `${node.id}Measure`,
    label: 'measure',
    length: measures.length,
    order: Number.MAX_SAFE_INTEGER,
  };
  const primaryX: PlotAxis = picked === undefined
    ? {
        axis: scalarAxis,
        coordinates: { kind: 'categorical', axes: [scalarAxis], data: measures.map((measure) => measure.label) },
        unit: DIMENSIONLESS_UNIT,
      }
    : plotAxis(picked.x, primary.series);

  return {
    ...base,
    kind: 'plot',
    measures,
    series: primary.series,
    unit: primary.unit,
    x: primaryX,
    ...(picked?.series === undefined ? {} : { series2: plotAxis(picked.series, primary.series) }),
    ...(picked?.facet === undefined || (legacyPlot && contour)
      ? {}
      : { facet: plotAxis(picked.facet, primary.series) }),
    contour,
    ...(primary.threshold === undefined ? {} : { threshold: primary.threshold }),
  };
}
