/**
 * A Toleranced dimension node: a nominal size (typed or wired) and its
 * tolerance, picked as an ISO 286 class, an ISO 2768-1 general tolerance or
 * the two deviations a drawing writes. The deviations a class gives are
 * shown under the picker. Out come the dimension itself, for a chain or a
 * fit, and its smallest, largest and mean size as plain lengths.
 */

import type { ReactElement } from 'react';

import { formatPlainNumber, fromCanonical, parseUnit, type Unit } from '@joveworks/units';
import type { Quantity } from '@joveworks/schema';

import {
  CLASS_PORT,
  DIMENSION_FIELD_UNIT,
  DIMENSION_PORT,
  GENERAL_CLASS_NAMES,
  GENERAL_CLASSES,
  LimitsError,
  MAX_PORT,
  MEAN_PORT,
  MIN_PORT,
  parseIsoClass,
  type GeneralClass,
  type Tolerance,
  type TolerancedDimensionNode,
} from '../kernel';
import {
  type CanvasFlowNode,
  Handle,
  type NodeProps,
  NodeShell,
  ParameterLabel,
  Position,
  QuantityPortRow,
  reading,
  reframe,
  removeNodes,
  renameNode,
  slotHandleId,
  summarise,
  Symbol,
  TextField,
  TitleField,
  toUnitsFormat,
  updateNode,
  useGraph,
  useSettings,
} from '@joveworks/editor/canvas';

const TOLERANCE_LABELS: Readonly<Record<Tolerance['kind'], string>> = {
  iso286: 'ISO 286 class',
  iso2768: 'ISO 2768-1 general',
  deviations: 'deviations',
};

const TOLERANCE_HINTS: Readonly<Record<Tolerance['kind'], string>> = {
  iso286: 'A tolerance class: capitals for a hole (H7), lower case for a shaft (g6). Looked up at the nominal size, up to 500 mm.',
  iso2768: "A general tolerance, as a drawing's title block gives every size it does not tolerance itself.",
  deviations: 'The upper and lower deviation as the drawing writes them: 20 +0.10/−0.05.',
};

/** How the node names its tolerance in its subtitle: `H7`, `ISO 2768-m`, `+0.1/−0.05 mm`. */
export function toleranceText(tolerance: Tolerance): string {
  if (tolerance.kind === 'iso286') return tolerance.class;
  if (tolerance.kind === 'iso2768') return `ISO 2768-${tolerance.class}`;
  const signed = (quantity: Quantity): string => `${quantity.value > 0 ? '+' : quantity.value < 0 ? '−' : ''}${Math.abs(quantity.value)}`;
  return `${signed(tolerance.upper)}/${signed(tolerance.lower)} ${tolerance.upper.unit.symbol}`;
}

/** The tolerance a picker change leads to, keeping what carries over. */
function switchTolerance(current: Tolerance, kind: Tolerance['kind'], nominal: Quantity): Tolerance {
  if (kind === current.kind) return current;
  if (kind === 'iso286') return { kind, class: 'H7' };
  if (kind === 'iso2768') return { kind, class: 'm' };
  return { kind, upper: { value: 0.1, unit: nominal.unit }, lower: { value: -0.1, unit: nominal.unit } };
}

export function DimensionNodeView({ id, selected, data }: NodeProps<CanvasFlowNode>): ReactElement | null {
  const { document, analysis, edit, expanded, toggleExpanded, hovered } = useGraph();
  const { numberFormat } = useSettings();
  const format = toUnitsFormat(numberFormat);
  const node = document.nodes.find((candidate) => candidate.id === id);
  if (node === undefined || node.kind !== 'tolerancedDimension') return null;

  const highlightedPorts = new Set(data?.highlightedPorts ?? []);
  const problem = analysis.problems.get(id);
  const update = (change: (entry: TolerancedDimensionNode) => TolerancedDimensionNode): void =>
    edit((current) => updateNode<TolerancedDimensionNode>(current, id, change));
  const setTolerance = (tolerance: Tolerance): void => update((entry) => ({ ...entry, tolerance }));
  const tolerance = node.tolerance;

  // The deviations as evaluated: what the class gives at this nominal, in the nominal's unit.
  const value = analysis.evaluation?.values.get(`${id}.${DIMENSION_PORT}`);
  const unit: Unit = node.nominal.unit;
  const signed = (canonical: number): string => {
    const shown = fromCanonical(canonical, unit);
    return `${shown > 0 ? '+' : shown < 0 ? '−' : ''}${formatPlainNumber(Math.abs(shown), format)}`;
  };
  const evaluated =
    value?.kind === 'toleranced' && value.upper.data.length > 0
      ? `${signed(value.upper.data[0] as number)} / ${signed(value.lower.data[0] as number)} ${unit.symbol}${
          value.upper.data.length > 1 ? ', at the first point' : ''
        }`
      : undefined;

  // A wired class: what the wire carries, shown in place of the picker.
  const classEdge = document.edges.find((edge) => edge.to.node === id && edge.to.port === CLASS_PORT);
  const wiredClass = classEdge === undefined ? undefined : reading(analysis, classEdge.from.node, classEdge.from.port);

  const deviationRow = (field: 'upper' | 'lower'): ReactElement | null =>
    tolerance.kind !== 'deviations' ? null : (
      <QuantityPortRow
        key={field}
        nodeId={id}
        port={field}
        symbol={field === 'upper' ? 'es' : 'ei'}
        typed={tolerance[field]}
        reference={DIMENSION_FIELD_UNIT}
        hint={field === 'upper' ? 'Upper deviation from the nominal size.' : 'Lower deviation from the nominal size.'}
        mandatory
        data={data}
        onCommit={(quantity) => {
          if (quantity !== undefined) setTolerance({ ...tolerance, [field]: quantity });
        }}
      />
    );

  const outputRow = (port: string): ReactElement => {
    const highlighted = highlightedPorts.has(port);
    const shown = port === DIMENSION_PORT ? undefined : reading(analysis, id, port);
    return (
      <div
        key={port}
        className="node-value"
        onMouseEnter={() => data?.onPortHover?.({ nodeId: id, port })}
        onMouseLeave={() => data?.onPortHover?.()}
      >
        <span className={`reading${highlighted ? ' port-highlighted' : ''}`}>
          {port === DIMENSION_PORT
            ? `${formatPlainNumber(node.nominal.value, format)} ${toleranceText(tolerance)}`
            : shown === undefined
              ? '—'
              : summarise(shown, 5, format)}
        </span>
        <span className={`port-out${highlighted ? ' port-highlighted' : ''}`}>
          {port === DIMENSION_PORT ? <Symbol name={port} /> : <ParameterLabel name={port} />}
        </span>
        <Handle type="source" position={Position.Right} id={port} className={highlighted ? 'port-highlighted' : ''} />
      </div>
    );
  };

  return (
    <NodeShell
      kind="tolerancedDimension"
      dataTour={`dimension-${id}`}
      state={analysis.states.get(id) ?? 'ok'}
      {...(problem === undefined ? {} : { problem })}
      selected={selected ?? false}
      highlighted={data?.highlighted === true || hovered.has(id)}
      expanded={expanded.has(id)}
      onToggleExpanded={() => toggleExpanded(id)}
      onDelete={() => edit((current) => reframe(removeNodes(current, new Set([id]))))}
      title={<TitleField value={node.label ?? id} onCommit={(label) => edit((current) => renameNode(current, id, label))} />}
      subtitle={`${formatPlainNumber(node.nominal.value, format)} ${node.nominal.unit.symbol} ${toleranceText(tolerance)}`}
      detail={<p className="dimension-hint">{TOLERANCE_HINTS[tolerance.kind]}</p>}
    >
      <ul className="ports">
        <QuantityPortRow
          nodeId={id}
          port="nominal"
          symbol="nominal"
          typed={node.nominal}
          reference={DIMENSION_FIELD_UNIT}
          hint="The nominal size, as the drawing gives it."
          mandatory
          data={data}
          onCommit={(nominal) => {
            if (nominal !== undefined) update((entry) => ({ ...entry, nominal }));
          }}
        />
        <li className="port dimension-setting">
          <span className="port-name">tolerance</span>
          <select
            className="nodrag"
            value={tolerance.kind}
            title={TOLERANCE_HINTS[tolerance.kind]}
            onChange={(event) => {
              const next = switchTolerance(tolerance, event.target.value as Tolerance['kind'], node.nominal);
              // The ports the new tolerance has no more — `class`, or `upper` and `lower` — lose their wires.
              const gone = next.kind === 'deviations' ? [CLASS_PORT] : ['upper', 'lower'];
              edit((current) => {
                const updated = updateNode<TolerancedDimensionNode>(current, id, (entry) => ({ ...entry, tolerance: next }));
                return { ...updated, edges: updated.edges.filter((edge) => !(edge.to.node === id && gone.includes(edge.to.port))) };
              });
            }}
          >
            {(['iso286', 'iso2768', 'deviations'] as const).map((kind) => (
              <option key={kind} value={kind} title={TOLERANCE_HINTS[kind]}>
                {TOLERANCE_LABELS[kind]}
              </option>
            ))}
          </select>
        </li>
        {tolerance.kind === 'deviations' ? null : (
          <li
            className={`port dimension-setting${highlightedPorts.has(CLASS_PORT) ? ' port-highlighted' : ''}`}
            title={TOLERANCE_HINTS[tolerance.kind]}
            onMouseEnter={() => data?.onPortHover?.({ nodeId: id, port: CLASS_PORT })}
            onMouseLeave={() => data?.onPortHover?.()}
          >
            <Handle
              type="target"
              position={Position.Left}
              id={slotHandleId(CLASS_PORT, 0)}
              className={highlightedPorts.has(CLASS_PORT) ? 'port-highlighted' : ''}
            />
            <span className="port-name">class</span>
            {classEdge !== undefined ? (
              <TextField
                className="quantity"
                value={wiredClass === undefined ? '' : summarise(wiredClass, 4, format)}
                autoSize={3}
                disabled
                title="Set by the wire — unplug it to pick a class by hand again."
                onCommit={() => undefined}
              />
            ) : tolerance.kind === 'iso286' ? (
              <TextField
                className="quantity"
                value={tolerance.class}
                autoSize={3}
                selectOnFocus
                title={`${TOLERANCE_HINTS.iso286} Or wire a category: one class, or a list of them to compare.`}
                onCommit={(text) => {
                  try {
                    parseIsoClass(text);
                    setTolerance({ kind: 'iso286', class: text.trim() });
                  } catch (error) {
                    // A class that does not read is ignored and the field reverts.
                    if (!(error instanceof LimitsError)) throw error;
                  }
                }}
              />
            ) : (
              <select
                className="nodrag"
                value={tolerance.class}
                onChange={(event) => setTolerance({ kind: 'iso2768', class: event.target.value as GeneralClass })}
              >
                {GENERAL_CLASSES.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry} · {GENERAL_CLASS_NAMES[entry]}
                  </option>
                ))}
              </select>
            )}
          </li>
        )}
        {deviationRow('upper')}
        {deviationRow('lower')}
        {tolerance.kind !== 'deviations' && evaluated !== undefined ? (
          <li className="port dimension-setting dimension-deviations" title="The deviations the class gives at this nominal size.">
            <span className="port-name">es / ei</span>
            <span className="dimension-deviations-value">{evaluated}</span>
          </li>
        ) : null}
      </ul>

      <div className="node-values">
        {outputRow(DIMENSION_PORT)}
        {outputRow(MIN_PORT)}
        {outputRow(MAX_PORT)}
        {outputRow(MEAN_PORT)}
      </div>
    </NodeShell>
  );
}

/**
 * A fresh node: 25 mm at ISO 2768-m, the general tolerance a drawing's
 * title block most often names — what an untoleranced size on a drawing
 * already means.
 */
export function freshDimension(): Pick<TolerancedDimensionNode, 'nominal' | 'tolerance'> {
  return { nominal: { value: 25, unit: parseUnit('mm') }, tolerance: { kind: 'iso2768', class: 'm' } };
}
