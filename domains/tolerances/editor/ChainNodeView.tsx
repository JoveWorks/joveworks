/**
 * A Tolerance chain node: the parts of a chain in two sections, those that
 * open the gap as they grow and those that close it, each a slot per wired
 * dimension and an open slot for the next — a pack's shape, twice. Out comes
 * the whole chain on one wire, its gap at mid-tolerance shown beside it.
 */

import type { ReactElement } from 'react';

import { formatQuantity } from '@joveworks/units';

import {
  CHAIN_PORT,
  CHAIN_PREFIXES,
  chainChannel,
  type ChainDirection,
  type ChainValue,
} from '../kernel';
import {
  type CanvasFlowNode,
  Handle,
  type NodeProps,
  NodeShell,
  Position,
  reframe,
  removeNodes,
  renameNode,
  slotHandleId,
  Symbol,
  TitleField,
  toUnitsFormat,
  useGraph,
  useSettings,
} from '@joveworks/editor/canvas';

const SECTIONS: readonly { readonly direction: ChainDirection; readonly title: string; readonly open: string; readonly hint: string }[] = [
  {
    direction: 'adds',
    title: 'opens the gap',
    open: 'add a part',
    hint: 'Parts that make the gap larger as they grow: the housing round a stack, say.',
  },
  {
    direction: 'subtracts',
    title: 'closes the gap',
    open: 'add a part',
    hint: 'Parts that make the gap smaller as they grow: the parts stacked inside, say.',
  },
];

export function ChainNodeView({ id, selected, data }: NodeProps<CanvasFlowNode>): ReactElement | null {
  const { document, analysis, edit, expanded, toggleExpanded, hovered } = useGraph();
  const { numberFormat } = useSettings();
  const format = toUnitsFormat(numberFormat);
  const node = document.nodes.find((candidate) => candidate.id === id);
  if (node === undefined || node.kind !== 'toleranceChain') return null;

  const highlightedPorts = new Set(data?.highlightedPorts ?? []);
  const problem = analysis.problems.get(id);
  const wired = document.edges
    .filter((edge) => edge.to.node === id)
    .flatMap((edge) => {
      const channel = chainChannel(edge.to.port);
      if (channel === undefined) return [];
      const source = document.nodes.find((candidate) => candidate.id === edge.from.node);
      return [{ ...channel, port: edge.to.port, label: source?.label ?? edge.from.node, source }];
    });

  const slot = (port: string, content: ReactElement, className: string, hint: string): ReactElement => {
    const highlighted = highlightedPorts.has(port);
    return (
      <li
        key={port}
        className={`port ${className}${highlighted ? ' port-highlighted' : ''}`}
        title={hint}
        onMouseEnter={() => data?.onPortHover?.({ nodeId: id, port })}
        onMouseLeave={() => data?.onPortHover?.()}
      >
        <Handle type="target" position={Position.Left} id={slotHandleId(port, 0)} className={`${className}${highlighted ? ' port-highlighted' : ''}`} />
        {content}
      </li>
    );
  };

  // The gap at mid-tolerance, in the unit the first part was typed in, from the first point of any sweep.
  // A computed sum, so it is rounded like every other reading: printed whole it shows its float residue (0.25000000000000067).
  const value = analysis.evaluation?.values.get(`${id}.${CHAIN_PORT}`) as ChainValue | undefined;
  const firstSource = wired[0]?.source;
  const unit = firstSource?.kind === 'tolerancedDimension' ? firstSource.nominal.unit : undefined;
  const gap =
    value?.kind === 'chain' && unit !== undefined
      ? value.links.reduce((sum, link) => {
          const { nominal, upper, lower } = link.dimension;
          const mean = (nominal.data[0] as number) + ((upper.data[0] as number) + (lower.data[0] as number)) / 2;
          return sum + (link.direction === 'adds' ? mean : -mean);
        }, 0)
      : undefined;
  const parts = wired.length;
  const highlighted = highlightedPorts.has(CHAIN_PORT);

  return (
    <NodeShell
      kind="toleranceChain"
      dataTour={`chain-${id}`}
      state={analysis.states.get(id) ?? 'ok'}
      {...(problem === undefined ? {} : { problem })}
      selected={selected ?? false}
      highlighted={data?.highlighted === true || hovered.has(id)}
      expanded={expanded.has(id)}
      onToggleExpanded={() => toggleExpanded(id)}
      onDelete={() => edit((current) => reframe(removeNodes(current, new Set([id]))))}
      title={<TitleField value={node.label ?? id} onCommit={(label) => edit((current) => renameNode(current, id, label))} />}
      subtitle={`${parts} part${parts === 1 ? '' : 's'}`}
      detail={
        <p className="dimension-hint">
          Wire each toleranced dimension of the chain into the side it is on: parts that open the gap as they grow, and parts
          that close it. The chain goes on one wire to the chain formulas and views.
        </p>
      }
    >
      <ul className="ports chain-ports">
        {SECTIONS.map(({ direction, title, open, hint }) => {
          const prefix = CHAIN_PREFIXES[direction];
          const side = wired.filter((entry) => entry.direction === direction).sort((a, b) => a.index - b.index);
          const next = side.length === 0 ? 0 : Math.max(...side.map((entry) => entry.index)) + 1;
          const empty = side.length === 0;
          return [
            <li key={`${direction}-title`} className="port chain-side" title={hint}>
              <span className="port-name">{title}</span>
            </li>,
            ...side.map((entry) =>
              slot(entry.port, <span className="port-unit port-arriving">{entry.label}</span>, 'chain-part', hint),
            ),
            slot(
              `${prefix}${next}`,
              <span className="port-name chain-open">{open}</span>,
              empty && direction === 'adds' ? 'missing' : 'port-open',
              hint,
            ),
          ];
        })}
      </ul>

      <div
        className="node-value"
        onMouseEnter={() => data?.onPortHover?.({ nodeId: id, port: CHAIN_PORT })}
        onMouseLeave={() => data?.onPortHover?.()}
      >
        <span className={`reading${highlighted ? ' port-highlighted' : ''}`}>
          {gap === undefined || unit === undefined ? '—' : `gap ${formatQuantity(gap, unit, 4, format)}`}
        </span>
        <span className={`port-out${highlighted ? ' port-highlighted' : ''}`}>
          <Symbol name={CHAIN_PORT} />
        </span>
        <Handle type="source" position={Position.Right} id={CHAIN_PORT} className={highlighted ? 'port-highlighted' : ''} />
      </div>
    </NodeShell>
  );
}
