/**
 * What evaluating a graph produces: one result per output node, and the
 * `Evaluation` that carries them with every port's value. Types only; the
 * rules that build them are in `evaluate-outputs.ts`.
 */

import { type Unit } from '@joveworks/units';
import {
  type Candidate,
  type GraphDocument,
  type Comparison,
  type ObjectiveDirection,
  type PlotViewOverride,
} from '@joveworks/schema';
import { type AxisCoordinate, type AxisReadout } from './candidates.js';
import { type Resolution } from './graph.js';
import { type SensitivityRankingResult } from './sensitivity.js';
import { type SelectResult } from './select.js';
import { type DomainResult } from './domain.js';
import { type DistributionPanel } from './distribution.js';
import {
  type Axis,
  type NumericSeries,
  type PortValue,
  type Series,
} from './series.js';
import type { Warning } from './warnings.js';

export interface EvaluationOptions {
  /** Cell count at which the large-grid guard warns. */
  readonly largeGrid?: number;
  /**
   * Node ids whose computation is skipped entirely — `seed` stands in for
   * whatever they would have produced. Nothing here changes what a fresh
   * `evaluateDocument(document, catalogues)` call computes; it only lets a
   * caller who already knows part of the graph cannot have changed (a
   * Monte Carlo playback tick, most usefully — a generator's revealed count
   * is the only thing that differs between ticks, so everything not
   * downstream of a generator is invariant across them) skip redoing that
   * part's work. A node skipped without every one of its output ports
   * present in `seed` fails exactly the way an unwired required input does,
   * once something downstream tries to read it.
   */
  readonly skip?: ReadonlySet<string>;
  /** Prior port values, read for any node id in `skip` instead of recomputed. */
  readonly seed?: ReadonlyMap<string, PortValue>;
}

export interface OutputBase {
  readonly nodeId: string;
  readonly label?: string;
  readonly caption?: string;
  readonly frameId?: string;
}

export interface PrintResult extends OutputBase {
  readonly kind: 'print';
  readonly series: Series;
  /** What to display in. Canonical when the source port has no unit of its own. */
  readonly unit: Unit;
  readonly figures: number;
}

/** The assertion that makes a notebook a dimensioning report. */
export interface CheckResult extends OutputBase {
  readonly kind: 'check';
  readonly series: NumericSeries;
  readonly comparison: Comparison;
  /** In canonical units — from a wire if one is connected, else the typed default. */
  readonly threshold: number;
  /** The typed default's unit, or the value's own display unit for a bare unitless default. */
  readonly unit: Unit;
  /** One verdict per cell of the swept grid. */
  readonly results: readonly boolean[];
  /** Whether every cell passes — the badge a scalar check shows. */
  readonly passed: boolean;
}

/**
 * An axis, its coordinates and its unit. Defined in `candidates.ts` as
 * `AxisReadout` because a figure and a marked candidate want exactly the same
 * three things about an axis; kept under this name because that is what every
 * plot result has always called it.
 */
export type PlotAxis = AxisReadout;

export interface PlotMeasureResult {
  readonly id: string;
  readonly label: string;
  readonly series: NumericSeries;
  readonly unit: Unit;
  readonly axes: readonly PlotAxis[];
  readonly threshold?: number;
  /** The view this measure is drawn with: the student's, or a stored inference with their labels over it. */
  readonly view?: PlotViewOverride;
  /** The view came from inference, not from the student — only the reason line cares. */
  readonly viewInferred?: true;
}

export interface PlotResult extends OutputBase {
  readonly kind: 'plot';
  /** New multi-measure result. Optional only for source compatibility with older fixtures. */
  readonly measures?: readonly PlotMeasureResult[];
  /** Legacy primary-measure projection retained while version-1 documents are accepted. */
  readonly series: NumericSeries;
  readonly unit: Unit;
  readonly x: PlotAxis;
  readonly series2?: PlotAxis;
  readonly facet?: PlotAxis;
  readonly contour: boolean;
  readonly threshold?: number;
}

export interface TableColumnResult {
  readonly name: string;
  readonly series: Series;
  readonly unit: Unit;
}

export interface TableResult extends OutputBase {
  readonly kind: 'table';
  readonly columns: readonly TableColumnResult[];
  readonly axes: readonly Axis[];
}

/** Shows the wired formula's own expression, typeset — not its value. */
export interface EquationResult extends OutputBase {
  readonly kind: 'equation';
  readonly expression: string;
  readonly citation?: string;
}

/** Shades where every referenced Check node's verdict passes at once. */
export interface FeasibilityResult extends OutputBase {
  readonly kind: 'feasibility';
  readonly checks: readonly string[];
  /** The union of every referenced check's own axes. */
  readonly axes: readonly Axis[];
  /** One AND'd verdict per cell of `axes`. */
  readonly mask: readonly boolean[];
  /** One verdict grid per entry of `checks`, same order — the inputs `mask` was AND'd from. */
  readonly perCheck: readonly (readonly boolean[])[];
  readonly x: PlotAxis;
  readonly series2?: PlotAxis;
  readonly facet?: PlotAxis;
}

/** A tornado: every candidate input, ranked by how much the target moves across its bracket. */
export interface SensitivityResult extends OutputBase {
  readonly kind: 'sensitivity';
  readonly targetUnit: Unit;
  readonly rankings: readonly SensitivityRankingResult[];
}

/** One existing Check, read over the challenge range. */
export interface StressTrace {
  readonly checkId: string;
  readonly unit: Unit;
  readonly comparison: Comparison;
  readonly threshold: number;
  /** Check readings broadcast onto the complete design × challenge grid. */
  readonly series: NumericSeries;
  /** True when there is a shared, percentage-like margin to plot and rank. */
  readonly rankable: boolean;
  /** Normalised margin over `series.axes`; NaN where a margin has no meaning. */
  readonly margins: NumericSeries;
  /** One verdict per cell of `series.axes`. */
  readonly verdicts: readonly boolean[];
  /** First pass-to-fail coordinate for every retained design cell; NaN when none was sampled. */
  readonly firstFailure: NumericSeries;
}

/**
 * A deterministic challenge of one assumption. The output deliberately keeps
 * every non-challenge axis: the notebook projects a document mark onto these
 * design axes rather than letting the range choose a favourable design.
 */
export interface StressResult extends OutputBase {
  readonly kind: 'stress';
  readonly checks: readonly string[];
  readonly along: PlotAxis;
  readonly axes: readonly Axis[];
  readonly designAxes: readonly Axis[];
  readonly traces: readonly StressTrace[];
}

/** One axis of the study, and the coordinate the winning cell sits at on it. */
/**
 * One axis of the winner's position. `AxisCoordinate` from `candidates.ts` —
 * the same "where is this cell" question a marked candidate asks, so the same
 * shape answers both.
 */
export type BestDesignCoordinate = AxisCoordinate;

/**
 * How much room a check still had at the winner, as a fraction of its own
 * bound — the number the checks are ranked by to name the governing one.
 */
export interface BestDesignMargin {
  readonly checkId: string;
  readonly margin: number;
}

/**
 * The decision: the feasible point where a wired objective is smallest (or
 * largest), the coordinates it sits at, and which constraint is the reason it
 * cannot go further.
 */
export interface BestDesignResult extends OutputBase {
  readonly kind: 'bestDesign';
  readonly checks: readonly string[];
  readonly direction: 'minimize' | 'maximize';
  /** The union of the objective's axes and every referenced check's. */
  readonly axes: readonly Axis[];
  /** One AND'd verdict per cell of `axes` — all true when `checks` is empty. */
  readonly feasible: readonly boolean[];
  /** The objective, broadcast onto `axes`. */
  readonly objective: NumericSeries;
  readonly unit: Unit;
  /** Absent exactly when no cell is feasible — a first-class answer, not a failure. */
  readonly winner?: {
    readonly cell: number;
    readonly objective: number;
    readonly at: readonly BestDesignCoordinate[];
    /** The least-margin check at the winner, where any check could be ranked. */
    readonly governing?: BestDesignMargin;
    /** Every rankable check's margin at the winner, least first. */
    readonly margins: readonly BestDesignMargin[];
  };
  /** With nothing feasible: the check that fails at the most candidates. */
  readonly blocking?: { readonly checkId: string; readonly failures: number };
  readonly feasibleCount: number;
}

/** One candidate on a Pareto chart: its scores, its standing, and where it sits. */
export interface ParetoPoint {
  readonly cell: number;
  /** Canonical, in the objective's own direction — not normalised. */
  readonly x: number;
  readonly y: number;
  readonly feasible: boolean;
  /** Feasible, and beaten by nothing on both objectives at once. */
  readonly onFront: boolean;
  /**
   * The design this point *is*, ready to become a mark.
   *
   * Carried on the result rather than looked up when a point is clicked: the
   * scatter already knows every axis of the union grid, so resolving it here
   * once is both cheaper and the only place with the coordinates to hand.
   */
  readonly candidate: Candidate;
  /** Its position on every axis of the study, ready to print in a tip. */
  readonly at: readonly AxisCoordinate[];
}

/**
 * The candidates worth arguing about, and the ones that were beaten.
 *
 * Every cell is returned, not just the front: an infeasible or dominated point
 * is still drawn — muted, or hollow — because seeing *why* the front stops
 * where it does is most of what the chart is for.
 */
export interface ParetoResult extends OutputBase {
  readonly kind: 'pareto';
  readonly checks: readonly string[];
  /** The union of both objectives' axes and every referenced check's. */
  readonly axes: readonly Axis[];
  readonly points: readonly ParetoPoint[];
  readonly xUnit: Unit;
  readonly yUnit: Unit;
  readonly xDirection: ObjectiveDirection;
  readonly yDirection: ObjectiveDirection;
  /** What to write on each axis: the wired source node's own label. */
  readonly xLabel: string;
  readonly yLabel: string;
  readonly frontCount: number;
  readonly feasibleCount: number;
}

export interface DistributionResult extends OutputBase {
  readonly kind: 'distribution';
  readonly view: 'histogram' | 'cdf';
  readonly unit: Unit;
  readonly over: Axis;
  readonly facet?: Axis;
  readonly panels: readonly DistributionPanel[];
}

export interface ReliabilityEstimate {
  readonly checkId: string;
  readonly trials: number;
  readonly failures: number;
  readonly probability: number;
  readonly interval: readonly [number, number];
  readonly beta: number;
  readonly unresolved: boolean;
  readonly converged: boolean;
}

export interface ReliabilityResult extends OutputBase {
  readonly kind: 'reliability';
  readonly confidence: number;
  /**
   * Over every trial. When the checks also vary along a design axis these
   * pool the designs — a failure probability that describes no design — so
   * a reader should show `designs` instead whenever it is present.
   */
  readonly checks: readonly ReliabilityEstimate[];
  readonly combined?: ReliabilityEstimate;
  /**
   * One set of estimates per design cell, over that design's trials only:
   * present when the referenced checks vary along any axis besides the trial
   * axis. `at` names the design on each of those axes.
   */
  readonly designs?: readonly ReliabilityDesign[];
}

export interface ReliabilityDesign {
  readonly at: readonly AxisCoordinate[];
  readonly checks: readonly ReliabilityEstimate[];
  readonly combined?: ReliabilityEstimate;
}

export type OutputResult =
  | PrintResult
  | CheckResult
  | PlotResult
  | TableResult
  | EquationResult
  | FeasibilityResult
  | SensitivityResult
  | StressResult
  | BestDesignResult
  | ParetoResult
  | DistributionResult
  | ReliabilityResult
  | DomainResult;

export interface Evaluation {
  readonly document: GraphDocument;
  readonly resolution: Resolution;
  /** `node.port` → the value it produced. */
  readonly values: ReadonlyMap<string, PortValue>;
  readonly outputs: readonly OutputResult[];
  /**
   * What each Select node found, by node id — the wired `at`/`best` values
   * are in `values` like any other port, but the full crossing list has no
   * port to live on (a series has a fixed shape; a variable number of roots
   * per cell does not fit one), and the canvas readout wants it.
   */
  readonly selections: ReadonlyMap<string, SelectResult>;
  /**
   * Every axis in the document, keyed by axis id, with the coordinates and unit
   * to read a position off it.
   *
   * Exposed because a marked candidate is a document-wide identity: the
   * notebook has to resolve one against a table, which carries axes but no
   * coordinates of its own, and against figures that each carry only the axes
   * they happen to draw. One map, built once, is what lets every surface answer
   * the same question the same way.
   */
  readonly axisReadouts: ReadonlyMap<string, AxisReadout>;
  readonly warnings: readonly Warning[];
}
