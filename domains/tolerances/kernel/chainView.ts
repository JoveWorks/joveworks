/**
 * The chain views: three outputs that draw the tolerance chain wired into
 * `chain`, as the chain formulas take it — a
 * tolerance waterfall, the parts' contributions, and the loop diagram. All
 * three evaluate to the same result, the chain's links in wiring order;
 * `chainSummary` works out what each draws from it.
 */

import type { Unit } from '@joveworks/units';
import { parseUnit } from '@joveworks/units';
import type { OutputNode } from '@joveworks/schema';
import {
  endpointKey,
  type NumericSeries,
  type OutputBase,
  type PortValue,
  type Resolution,
  type Warning,
} from '@joveworks/kernel';

import { CHAIN_PORT, chainChannel } from '../schema.js';
import { sourceNode, wiredChain } from './chain.js';

/** The three chain view kinds, which differ only in how they draw. */
export const CHAIN_VIEW_KINDS = ['chainWaterfall', 'chainContributions', 'chainLoop'] as const;
export type ChainViewKind = (typeof CHAIN_VIEW_KINDS)[number];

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
  /** In the order they were wired into the chain node, across both sides. */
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

/** A chain view's links: the chain wired into it, each part at the first point of any sweep. */
export function chainView(
  kind: ChainViewKind,
  node: OutputNode,
  resolution: Resolution,
  values: ReadonlyMap<string, PortValue>,
  warnings: Warning[],
): Omit<ChainViewResult, keyof OutputBase> {
  const chain = wiredChain(node.id, CHAIN_PORT, resolution, values);
  let swept = false;
  const first = (series: NumericSeries): number => {
    if (series.axes.length > 0) swept = true;
    return series.data[0] as number;
  };
  const links = chain.links.map((link): ChainViewLink => ({
    label: link.label,
    direction: link.direction,
    nominal: first(link.dimension.nominal),
    upper: first(link.dimension.upper),
    lower: first(link.dimension.lower),
  }));
  // The figure labels lengths in the unit the first part's nominal was typed in.
  const edge = resolution.incoming.get(endpointKey(node.id, CHAIN_PORT))?.[0];
  const chainNode = edge === undefined ? undefined : sourceNode(resolution.document, edge.from);
  const firstPart = chainNode === undefined
    ? undefined
    : resolution.document.edges.find((candidate) => candidate.to.node === chainNode.id && chainChannel(candidate.to.port) !== undefined);
  const dimensionNode = firstPart === undefined ? undefined : sourceNode(resolution.document, firstPart.from);
  const unit = dimensionNode?.kind === 'tolerancedDimension' ? dimensionNode.nominal.unit : parseUnit('mm');

  if (swept) {
    warnings.push({
      kind: 'chainView',
      nodeId: node.id,
      message: 'a part of this chain varies across a sweep — the view shows its first point',
    });
  }
  return { kind, unit, links };
}
