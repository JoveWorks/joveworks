/**
 * A tolerance chain on one wire: what a Tolerance chain node makes of the
 * toleranced dimensions wired into it, each remembered with the side of the
 * gap it is on and the node it came from. The chain formulas and the chain
 * views take it whole, so a chain is wired once however many things read it.
 *
 * The node's inputs are numbered ports, `add0`, `add1`, … and `sub0`,
 * `sub1`, …, as a pack's are `in0`, `in1`, …: every wire lands on a port of
 * its own, and the next free number is the node's open slot.
 */

import type { Edge, GraphDocument } from '@joveworks/schema';
import {
  endpointKey,
  KernelError,
  valueAtEdge,
  type NumericSeries,
  type PortValue,
  type Resolution,
} from '@joveworks/kernel';

import { chainChannel, type ChainDirection, type ToleranceChainNode } from '../schema.js';
import { tolerancedSeries, type TolerancedValue } from './evaluate.js';

/** One part of a chain: its dimension, which side of the gap it is on, and what its node is called. */
export interface ChainLinkValue {
  readonly direction: ChainDirection;
  readonly label: string;
  readonly dimension: TolerancedValue;
}

/** What a Tolerance chain node produces: its parts, in the order they were wired. */
export interface ChainValue {
  readonly kind: 'chain';
  readonly links: readonly ChainLinkValue[];
}

export function chainSeries(value: ChainValue): readonly NumericSeries[] {
  return value.links.flatMap((link) => tolerancedSeries(link.dimension));
}

/** The node a value really comes from, through any waypoints it passed. */
export function traceSource(document: GraphDocument, from: Edge['from']): Edge['from'] {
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

/** The node a chain part was made by, for the unit it was typed in. */
export function sourceNode(document: GraphDocument, from: Edge['from']): GraphDocument['nodes'][number] | undefined {
  const source = traceSource(document, from);
  return document.nodes.find((candidate) => candidate.id === source.node);
}

/**
 * A Tolerance chain node's value: every dimension wired into it, in the
 * order the wires were made, a pack opened into its channels.
 */
export function evaluateChain(node: ToleranceChainNode, resolution: Resolution, values: ReadonlyMap<string, PortValue>): ChainValue {
  const document = resolution.document;
  const links: ChainLinkValue[] = [];
  for (const edge of document.edges) {
    if (edge.to.node !== node.id) continue;
    const channel = chainChannel(edge.to.port);
    if (channel === undefined) continue;
    const key = endpointKey(node.id, edge.to.port);
    const value = valueAtEdge(edge, key, values);
    if (value.kind === 'toleranced') {
      links.push({ direction: channel.direction, label: labelOf(document, edge.from), dimension: value });
    } else if (value.kind === 'bundle') {
      // A pack's channels, each labelled by the node wired into it.
      const pack = traceSource(document, edge.from).node;
      const into = document.edges
        .filter((candidate) => candidate.to.node === pack && /^in\d+$/u.test(candidate.to.port))
        .sort((a, b) => Number(a.to.port.slice(2)) - Number(b.to.port.slice(2)));
      value.values.forEach((entry, i) => {
        if (entry.kind !== 'toleranced') throw new KernelError(`'${pack}' bundles something that is not a toleranced dimension`, key);
        links.push({ direction: channel.direction, label: labelOf(document, into[i]?.from ?? edge.from), dimension: entry });
      });
    } else {
      throw new KernelError(`'${edge.from.node}.${edge.from.port}' is not a toleranced dimension`, key);
    }
  }
  return { kind: 'chain', links };
}

/** The one chain wired into a port, with at least one part that opens the gap. */
export function wiredChain(nodeId: string, port: string, resolution: Resolution, values: ReadonlyMap<string, PortValue>): ChainValue {
  const key = endpointKey(nodeId, port);
  const edge = resolution.incoming.get(key)?.[0];
  if (edge === undefined) throw new KernelError(`wire a Tolerance chain into '${port}'`, key);
  const value = valueAtEdge(edge, key, values);
  if (value.kind !== 'chain') throw new KernelError(`'${port}' needs a tolerance chain`, key);
  if (!value.links.some((link) => link.direction === 'adds')) {
    throw new KernelError('the chain has nothing that opens the gap — wire a dimension into its adds', key);
  }
  return value;
}
