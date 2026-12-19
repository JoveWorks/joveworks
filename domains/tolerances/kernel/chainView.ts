/**
 * The chain views: three outputs that draw a chain of toleranced dimensions
 * wired into `adds` and `subtracts`, as the chain formulas take them — a
 * tolerance waterfall, the parts' contributions, and the loop diagram. All
 * three evaluate to the same result, the chain's links in wiring order;
 * `chainSummary` works out what each draws from it.
 */

import type { Unit } from '@joveworks/units';
import { parseUnit } from '@joveworks/units';
import type { Edge, GraphDocument, OutputNode } from '@joveworks/schema';
import {
  endpointKey,
  KernelError,
  valueAtEdge,
  type NumericSeries,
  type OutputBase,
  type PortValue,
  type Resolution,
  type Warning,
} from '@joveworks/kernel';

import type { TolerancedValue } from './evaluate.js';

/** The three chain view kinds, which differ only in how they draw. */
export const CHAIN_VIEW_KINDS = ['chainWaterfall', 'chainContributions', 'chainLoop'] as const;
export type ChainViewKind = (typeof CHAIN_VIEW_KINDS)[number];

/** A chain view's two variadic ports, named as the chain formulas name theirs. */
export const ADDS_PORT = 'adds';
export const SUBTRACTS_PORT = 'subtracts';

/** One part of the chain: canonical millimetres. */
export interface ChainViewLink {
  readonly label: string;
  /** `adds` opens the gap as it grows, `subtracts` closes it. */
  readonly direction: 'adds' | 'subtracts';
  readonly nominal: number;
  readonly upper: number;
  readonly lower: number;
}

export interface ChainViewResult extends OutputBase {
  readonly kind: ChainViewKind;
  /** The unit the first part's nominal was typed in: what the figure labels lengths in. */
  readonly unit: Unit;
  /** In wiring order, across both ports. */
  readonly links: readonly ChainViewLink[];
}

/** What every chain view draws, worked out from its links. Canonical millimetres. */
export interface ChainSummary {
  /** Per link, in order: its signed mean, its half tolerance and its share of the variance (0–1). */
  readonly links: readonly {
    readonly link: ChainViewLink;
    readonly sign: 1 | -1;
    readonly mean: number;
    readonly half: number;
    readonly share: number;
  }[];
  /** The gap with every part at mid-tolerance. */
  readonly gap: number;
  /** Half the gap's worst-case band: the half tolerances added. */
  readonly worstCase: number;
  /** Half its RSS band: the half tolerances added in quadrature. */
  readonly rss: number;
}

export function chainSummary(links: readonly ChainViewLink[]): ChainSummary {
  const entries = links.map((link) => ({
    link,
    sign: link.direction === 'adds' ? (1 as const) : (-1 as const),
    mean: link.nominal + (link.upper + link.lower) / 2,
    half: (link.upper - link.lower) / 2,
  }));
  const variance = entries.reduce((sum, entry) => sum + entry.half ** 2, 0);
  return {
    links: entries.map((entry) => ({ ...entry, share: variance === 0 ? 0 : entry.half ** 2 / variance })),
    gap: entries.reduce((sum, entry) => sum + entry.sign * entry.mean, 0),
    worstCase: entries.reduce((sum, entry) => sum + entry.half, 0),
    rss: Math.sqrt(variance),
  };
}

/** The node a value really comes from, through any waypoints it passed. */
function traceSource(document: GraphDocument, from: Edge['from']): Edge['from'] {
  const node = document.nodes.find((candidate) => candidate.id === from.node);
  const match = /^out(\d+)$/u.exec(from.port);
  if (node?.kind !== 'waypoint' || match === null) return from;
  const edge = document.edges.find((candidate) => candidate.to.node === node.id && candidate.to.port === `in${match[1]}`);
  return edge === undefined ? from : traceSource(document, edge.from);
}

function labelOf(document: GraphDocument, from: Edge['from']): string {
  const source = traceSource(document, from);
  const node = document.nodes.find((candidate) => candidate.id === source.node);
  return node?.label ?? source.node;
}

/**
 * A chain view's links: every dimension wired into `adds` or `subtracts`,
 * in the order the wires were made, a pack opened into its channels.
 */
export function chainView(
  kind: ChainViewKind,
  node: OutputNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
  warnings: Warning[],
): Omit<ChainViewResult, keyof OutputBase> {
  const document = resolution.document;
  const wired = ([ADDS_PORT, SUBTRACTS_PORT] as const).flatMap((port) =>
    (resolution.incoming.get(endpointKey(node.id, port)) ?? []).map((edge) => ({ edge, port })),
  );
  // Wiring order across both ports, so the parts read in the order they were joined.
  wired.sort((a, b) => document.edges.indexOf(a.edge) - document.edges.indexOf(b.edge));
  if (!wired.some(({ port }) => port === ADDS_PORT)) {
    throw new KernelError('wire the dimensions that open the gap into adds', endpointKey(node.id, ADDS_PORT));
  }

  let swept = false;
  const first = (series: NumericSeries): number => {
    if (series.axes.length > 0) swept = true;
    return series.data[0] as number;
  };
  let unit: Unit | undefined;
  const links: ChainViewLink[] = [];
  const add = (value: TolerancedValue, from: Edge['from'], direction: ChainViewLink['direction']): void => {
    const source = document.nodes.find((candidate) => candidate.id === traceSource(document, from).node);
    if (unit === undefined && source?.kind === 'tolerancedDimension') unit = source.nominal.unit;
    links.push({ label: labelOf(document, from), direction, nominal: first(value.nominal), upper: first(value.upper), lower: first(value.lower) });
  };
  for (const { edge, port } of wired) {
    const key = endpointKey(node.id, port);
    const value = valueAtEdge(edge, key, values);
    if (value.kind === 'toleranced') {
      add(value, edge.from, port);
    } else if (value.kind === 'bundle') {
      // A pack's channels, each labelled by the node wired into it.
      const pack = traceSource(document, edge.from).node;
      const channels = document.edges
        .filter((candidate) => candidate.to.node === pack && /^in\d+$/u.test(candidate.to.port))
        .sort((a, b) => Number(a.to.port.slice(2)) - Number(b.to.port.slice(2)));
      value.values.forEach((channel, i) => {
        if (channel.kind !== 'toleranced') throw new KernelError(`'${pack}' bundles something that is not a toleranced dimension`, key);
        add(channel, channels[i]?.from ?? edge.from, port);
      });
    } else {
      throw new KernelError(`'${edge.from.node}.${edge.from.port}' is not a toleranced dimension`, key);
    }
  }

  if (swept) {
    warnings.push({
      kind: 'chainView',
      nodeId: node.id,
      message: 'a part of this chain varies across a sweep — the view shows its first point',
    });
  }
  return { kind, unit: unit ?? parseUnit('mm'), links };
}
