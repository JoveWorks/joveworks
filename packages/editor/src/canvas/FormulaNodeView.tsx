/**
 * A formula node: the catalogue record, its ports, and what it produced.
 *
 * The one thing this node must get right, and it is a restriction rather
 * than a feature: **a missing required input is visible while compact**,
 * because an incomplete graph should be obvious before it is evaluated.
 *
 * The expression itself renders on expand for every formula, restricted
 * catalogues included — `source.restricted` (the same flag the palette and
 * this node's own provenance line key off of) gates export, not in-app
 * display, since a wired formula's expression is already readable from any
 * equation output node regardless of its source catalogue.
 */

import type { ReactElement } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';

import {
  appliesWhenOf,
  domainEvaluation,
  expressionOf,
  isDomainPort,
  isGenericPort,
  type AnyDomainPort,
  localize,
  type FormulaNode,
  type Port,
  type ValueSpec,
} from '@joveworks/schema';
import { parseExpression, toLatex } from '@joveworks/kernel';
import { phrase } from '../i18n';
import type { Unit } from '@joveworks/units';

import { useGraph } from '../graph-context';
import { useSettings } from '../settings-context';
import { toUnitsFormat } from '../model/numberFormat';
import { reframe, removeNodes, renameNode, updateNode, withInputValue } from '../model/document';
import { Equation } from '../Equation';
import { Symbol } from '../Symbol';
import { ParameterLabel, UnitInLabel } from '../ParameterLabel';
import { axisLabel, reading, summarise } from '../model/values';
import { display } from '../model/quantity';
import { NodeShell, formulaHelp } from './NodeShell';
import { Sparkline } from './Sparkline';
import type { CanvasFlowNode } from './node-data';
import { slotHandleId } from './portSlots';
import { TitleField, TitleText } from './TitleField';
import { DisplayUnitPicker } from './DisplayUnitPicker';
import { PORT_VALUE_HINT, PortValueField, UNCHOSEN } from './PortValueField';
import { acceptFormulaUpdate, formulaChangeText, FormulaUpdateButton } from './formulaUpdate';
import { editorEvaluator } from '../domain/registry';

export function FormulaNodeView({ id, selected, data }: NodeProps<CanvasFlowNode>): ReactElement | null {
  const { document, analysis, catalogues, edit, expanded, toggleExpanded, hovered } = useGraph();
  const { numberFormat, locale } = useSettings();
  const format = toUnitsFormat(numberFormat);
  const node = document.nodes.find((candidate) => candidate.id === id);
  if (node === undefined || node.kind !== 'formula') return null;

  const highlightedPorts = new Set(data?.highlightedPorts ?? []);
  const formula = analysis.formulas.get(id);
  const source = analysis.sources.get(id);
  const state = analysis.states.get(id) ?? 'ok';
  const problem = analysis.problems.get(id);
  const nodeWarnings = analysis.warnings.filter((entry) => entry.nodeId === id);
  const warning = nodeWarnings.map((entry) => formulaChangeText(entry, locale)).join(' ');
  const changed = nodeWarnings.find((entry) => entry.formulaUpdate !== undefined);
  const warningAction =
    changed === undefined ? undefined : (
      <FormulaUpdateButton
        warning={changed}
        locale={locale}
        onAccept={(nodeId, to) => edit((current) => acceptFormulaUpdate(current, nodeId, to))}
      />
    );

  // Without the catalogue there is no port list to draw — which is exactly what
  // a graph opened without its catalogue looks like, and saying so is better
  // than drawing an empty box.
  if (formula === undefined) {
    return (
      <NodeShell
        kind="formula"
        state="error"
        {...(problem === undefined ? {} : { problem })}
        selected={selected ?? false}
        highlighted={data?.highlighted === true || hovered.has(id)}
        expanded={expanded.has(id)}
        onToggleExpanded={() => toggleExpanded(id)}
        onDelete={() => edit((current) => reframe(removeNodes(current, new Set([id]))))}
        title={node.label ?? node.formula.id}
        subtitle={phrase(locale, 'formula not loaded')}
      >
        <div className="node-value">
          <span className="reading">—</span>
        </div>
      </NodeShell>
    );
  }

  const wired = new Set(
    document.edges.filter((edge) => edge.to.node === id).map((edge) => edge.to.port),
  );
  /** A lookup axis picked from a dropdown, e.g. "pick a camera": the choice
   * made right here is what applies, and the row reads as that choice rather
   * than as a labelled port — until something is wired in, which overrides
   * it the same way a wire overrides `CompareNode.threshold`. */
  const pickerPorts = new Set(
    formula.expressions === undefined
      ? (formula.lookup?.axes ?? []).filter((axis) => axis.kind === 'categorical').map((axis) => axis.input)
      : [],
  );

  /**
   * What a wire is actually feeding a categorical port, which is far more
   * use on the node than the domain it has to come from — a ten-body camera
   * library listed in full swamps the card, and the one name that arrived is
   * the answer to "which one is this". Several names mean a swept axis.
   */
  const arriving = (portName: string): string | undefined => {
    const edge = document.edges.find((entry) => entry.to.node === id && entry.to.port === portName);
    if (edge === undefined) return undefined;
    const series = analysis.evaluation?.values.get(`${edge.from.node}.${edge.from.port}`);
    if (series?.kind !== 'categorical') return undefined;
    const names = [...new Set(series.data)];
    return names.length > 2 ? `${names.length} choices` : names.join(' | ');
  };
  const supplied = (portName: string) => {
    const edge = document.edges.find((entry) => entry.to.node === id && entry.to.port === portName);
    return edge === undefined ? undefined : reading(analysis, edge.from.node, edge.from.port);
  };
  /** Every edge already arriving at one port — more than one only for a variadic port. */
  const edgesAt = (portName: string): number =>
    document.edges.filter((edge) => edge.to.node === id && edge.to.port === portName).length;

  /** What the k-th wire into a port comes from, by name — a domain's structured value (a load on a shaft diagram) shows this instead of a number. */
  const sourceLabel = (portName: string, k: number): string | undefined => {
    const edge = document.edges.filter((entry) => entry.to.node === id && entry.to.port === portName)[k];
    if (edge === undefined) return undefined;
    const source = document.nodes.find((entry) => entry.id === edge.from.node);
    return source?.label ?? edge.from.node;
  };

  const portUnit = (port: Port): Unit | undefined => {
    if (port.kind === 'categorical' || port.kind === 'bundle') return undefined;
    // A catalogue formula never declares a bundle port (schema/src/port.ts) —
    // kept only so `Port`'s full union type-checks here.
    // A generic port has no unit of its own until something is wired to it
    //, so what it shows is the unit the binding gave it.
    const resolved = analysis.resolution?.targets.get(`${id}.${port.name}`)?.unit;
    if (isDomainPort(port)) return undefined;
    return resolved ?? (isGenericPort(port) ? undefined : (port.preferredUnit ?? port.unit) as Unit);
  };

  /**
   * Nothing to evaluate this port with — no wire, nothing typed on the node,
   * no declared default. The same rule `analysis.tsx` decides `incomplete` by,
   * so the red handle and the node's own state always agree.
   */
  /**
   * The domain evaluator this formula carries (`shaft:`, say), with the
   * editor's hints for it (`registerEditorEvaluator`).
   */
  const evaluated = (() => {
    const formula = analysis.formulas.get(id);
    const found = formula === undefined ? undefined : domainEvaluation(formula);
    const hints = found === undefined ? undefined : editorEvaluator(found.key);
    return formula === undefined || found === undefined || hints === undefined ? undefined : { formula, spec: found.value as never, hints };
  })();

  /**
   * What an unwired port the evaluator supplies shows instead of a value — a
   * shaft diagram's position, taken from the shaft it is drawn on.
   */
  const inferredPosition = (port: Port): ReactElement | undefined => {
    if (evaluated === undefined || wired.has(port.name) || node.inputValues?.[port.name] !== undefined) return undefined;
    const unit = portUnit(port);
    const hint = evaluated.hints.unwiredHint?.(evaluated.spec, port, {
      nodeId: id,
      document,
      evaluation: analysis.evaluation,
      unit,
      display: (value, shown) => display(value, shown, 4, format),
    });
    if (hint === undefined) return undefined;
    return <span className="port-unit port-arriving" title={hint.title}>{hint.text}</span>;
  };

  /** A picker's option as shown — a shaft's plane says which way its forces point. */
  const choiceLabel = (portName: string, choice: string): string =>
    evaluated?.hints.choiceLabel?.(evaluated.spec, portName, choice) ?? choice;

  const missing = (port: Port): boolean => {
    if (evaluated?.hints.optionalPorts(evaluated.spec, evaluated.formula).includes(port.name) === true) return false;
    if (wired.has(port.name)) return false;
    if (node.inputValues?.[port.name] !== undefined) return false;
    if (port.kind === 'numeric') return port.default === undefined || isGenericPort(port);
    if (port.kind === 'categorical') return port.default === undefined;
    return true;
  };

  const outputUnitOf = (name: string): Unit | undefined =>
    analysis.resolution?.sources.get(`${id}.${name}`)?.unit;
  const setOutputDisplayUnit = (name: string, unit: Unit): void =>
    edit((current) =>
      updateNode(current, id, (entry) => ({
        ...entry,
        displayUnits: { ...entry.displayUnits, [name]: unit },
      })),
    );
  /** `undefined` clears the typed value: the catalogue default applies again, or nothing does. */
  const setInputValue = (name: string, value: ValueSpec | undefined): void =>
    edit((current) =>
      updateNode<FormulaNode>(current, id, (entry) => withInputValue(entry, name, value)),
    );

  // The title is the friendly name: a student's own label, else the catalogue's
  // citation, else the bare id. The subtitle is the provenance line underneath
  // it — always citation-or-id — shown only when it says something the title
  // doesn't already: a renamed R&M node still needs "R&M 16.19A" visible, but
  // an unrenamed one showing "R&M 16.19A" twice would not.
  const title = node.label ?? (formula.label === undefined ? formula.citation ?? formula.id : localize(formula.label, locale));
  const provenance = formula.citation ?? formula.id;

  return (
    <NodeShell
      kind="formula"
      {...formulaHelp(catalogues, formula, locale)}
      {...(pickerPorts.size === 0 ? {} : { extraClassName: 'node-picker' })}
      state={state}
      {...(problem === undefined ? {} : { problem })}
      {...(warning.length === 0 ? {} : { warning })}
      {...(warningAction === undefined ? {} : { warningAction })}
      selected={selected ?? false}
      highlighted={data?.highlighted === true || hovered.has(id)}
      expanded={expanded.has(id)}
      onToggleExpanded={() => toggleExpanded(id)}
      onDelete={() => edit((current) => reframe(removeNodes(current, new Set([id]))))}
      title={
        <TitleField
          value={title}
          onCommit={(label) => edit((current) => renameNode(current, id, label))}
        />
      }
      subtitle={
        <>{provenance === title ? null : <span className="citation">{provenance}</span>}</>
      }
      detail={
        <>
          {/* One equation per output that an expression answers for, named
              when there is more than one — a merged node states three
              relations, and an unlabelled stack of them says nothing about
              which is which. */}
          {formula.outputs.map((output) => {
            const expression = expressionOf(formula, output.name);
            if (expression === undefined) return null;
            return (
              <p key={output.name} className="formula-equation">
                {formula.outputs.length === 1 ? null : (
                  <span className="equation-name">
                    <Symbol name={output.name} />
                    {' = '}
                  </span>
                )}
                <Equation latex={toLatex(parseExpression(expression))} displayMode={false} />
              </p>
            );
          })}
          <p className="description">{localize(formula.description, locale)}</p>
          {formula.outputs.map((output) => {
            const condition = appliesWhenOf(formula, output.name);
            if (condition === undefined) return null;
            return (
              <p key={output.name} className="applies">
                {formula.outputs.length === 1 ? null : <><Symbol name={output.name} />{' '}</>}
                {phrase(locale, 'applies when')} {condition}
              </p>
            );
          })}
          {formula.variantOf === undefined ? null : (
            <p className="applies">{phrase(locale, 'same relation as')} {formula.variantOf}</p>
          )}
          <p className="provenance">
            {/* Which catalogue this formula came from — the same name the palette
                groups it under — so a restricted R&M node reads as restricted on
                the canvas too, not only in the dropdown it was dragged from. */}
            {source === undefined ? null : (
              <span
                className={source.restricted ? 'source restricted' : 'source'}
                title={source.restricted ? phrase(locale, 'Restricted content — never exported.') : undefined}
              >
                From catalogue: {localize(source.name, locale)}
              </span>
            )}
            {/* Signs off content against R&M formula by formula — see
                ROADMAP.md. Drop this once the whole catalogue is verified. */}
            {formula.status === 'verified' ? <span className="status verified">{phrase(locale, 'verified')}</span> : null}
            {formula.status === 'unverified' ? (
              <span className="status unverified" title={phrase(locale, 'No golden value exercises this yet.')}>
                unverified
              </span>
            ) : null}
          </p>
        </>
      }
    >
      <ul className="ports">
        {formula.inputs.flatMap((port) => {
          const authored = node.inputValues?.[port.name];
          // On the row itself, not just the label — a student pointing at the
          // handle or the default field should see the same description a
          // pointer over the name would.
          const description = port.description === undefined ? undefined : localize(port.description, locale);
          // An ordinary port is exactly one slot. A variadic port is one
          // slot per edge already joined to it, plus a trailing open one —
          // there is no numbered "a1, a2" identity to keep in step, since
          // every slot targets the same port name; removing a wire and
          // re-rendering from the edge list *is* the shift.
          if (port.kind === 'categorical' && pickerPorts.has(port.name) && !wired.has(port.name)) {
            return (
              <li
                key={port.name}
                className={`port port-picker${highlightedPorts.has(port.name) ? ' port-highlighted' : ''}`}
                {...(description === undefined ? {} : { title: description })}
                onMouseEnter={() => data?.onPortHover?.({ nodeId: id, port: port.name })}
                onMouseLeave={() => data?.onPortHover?.()}
              >
                {/* The dropdown is what applies while nothing is wired, and
                    the handle is how something gets wired — the same
                    typed-default-overridden-by-an-edge shape
                    `CompareNode.threshold` has, here so a photograph's own
                    camera name can drive the library it is a row of. The
                    label stays off: the choice reads as the node itself. */}
                <Handle
                  type="target"
                  position={Position.Left}
                  id={slotHandleId(port.name, 0)}
                  className={highlightedPorts.has(port.name) ? 'port-highlighted' : ''}
                />
                <select
                  className="nodrag port-picker-select"
                  aria-label={port.name}
                  value={authored?.kind === 'categorical' ? authored.value : port.default ?? port.domain[0]}
                  onChange={(event) => setInputValue(port.name, { kind: 'categorical', value: event.target.value })}
                >
                  {port.domain.map((choice) => <option key={choice} value={choice}>{choiceLabel(port.name, choice)}</option>)}
                </select>
              </li>
            );
          }

          if (!((port.kind === 'numeric' || isDomainPort(port)) && (port as { readonly variadic?: boolean }).variadic === true)) {
            return (
              <li
                key={port.name}
                className={`${missing(port) ? 'port missing' : 'port'}${highlightedPorts.has(port.name) ? ' port-highlighted' : ''}`}
                {...(description === undefined ? {} : { title: description })}
                onMouseEnter={() => data?.onPortHover?.({ nodeId: id, port: port.name })}
                onMouseLeave={() => data?.onPortHover?.()}
              >
                <Handle
                  type="target"
                  position={Position.Left}
                  id={slotHandleId(port.name, 0)}
                  className={`${missing(port) ? 'missing' : ''}${highlightedPorts.has(port.name) ? ' port-highlighted' : ''}`}
                />
                <ParameterLabel
                  name={port.name}
                  unit={portUnit(port)}
                  nameClassName="port-name"
                  unitClassName="port-unit"
                />
                {port.kind === 'categorical' ? (
                  wired.has(port.name) ? (
                    <span className="port-unit port-arriving">{arriving(port.name) ?? ''}</span>
                  ) : (
                    <select
                      className="nodrag port-default"
                      aria-label={port.name}
                      value={
                        authored?.kind === 'categorical'
                          ? authored.value
                          : port.default ?? UNCHOSEN
                      }
                      onChange={(event) =>
                        setInputValue(
                          port.name,
                          event.target.value === UNCHOSEN
                            ? undefined
                            : { kind: 'categorical', value: event.target.value },
                        )
                      }
                    >
                      {/* Only while nothing has been chosen and the catalogue
                          named no default: a dropdown showing the first entry
                          of its domain would otherwise read as a decision the
                          graph has not actually made. */}
                      {port.default === undefined ? <option value={UNCHOSEN}>—</option> : null}
                      {port.domain.map((choice) => <option key={choice} value={choice}>{choiceLabel(port.name, choice)}</option>)}
                    </select>
                  )
                ) : null}
                {port.kind === 'numeric' && inferredPosition(port) !== undefined ? inferredPosition(port) : null}
                {port.kind === 'numeric' && inferredPosition(port) === undefined ? (
                  <PortValueField
                    port={port}
                    authored={authored}
                    unit={portUnit(port)}
                    format={format}
                    title={phrase(locale, PORT_VALUE_HINT)}
                    supplied={supplied(port.name)}
                    wired={wired.has(port.name)}
                    onCommit={(value) => setInputValue(port.name, value)}
                  />
                ) : null}
              </li>
            );
          }

          const count = edgesAt(port.name);
          const filled = Array.from({ length: count }, (_unused, i) => (
            <li
              key={`${port.name}-${i}`}
              className={`port${highlightedPorts.has(port.name) ? ' port-highlighted' : ''}`}
              {...(description === undefined ? {} : { title: description })}
              onMouseEnter={() => data?.onPortHover?.({ nodeId: id, port: port.name })}
              onMouseLeave={() => data?.onPortHover?.()}
            >
              <Handle
                type="target"
                position={Position.Left}
                id={slotHandleId(port.name, i)}
                className={highlightedPorts.has(port.name) ? 'port-highlighted' : ''}
              />
              {i === 0 ? (
                <>
                  <ParameterLabel
                    name={port.name}
                    unit={portUnit(port)}
                    nameClassName="port-name"
                    unitClassName="port-unit"
                  />
                </>
              ) : (
                <UnitInLabel unit={portUnit(port)} className="port-unit" />
              )}
              {/* A structured port's wires carry no number to show, so each
                  slot says what is wired into it instead — a load or a support. */}
              {isDomainPort(port) ? <span className="port-unit port-arriving">{sourceLabel((port as AnyDomainPort).name, i) ?? ''}</span> : null}
            </li>
          ));
          return [
            ...filled,
            <li
              key={`${port.name}-open`}
              className={`${count === 0 ? 'port missing' : 'port port-open'}${highlightedPorts.has(port.name) ? ' port-highlighted' : ''}`}
              {...(description === undefined ? {} : { title: description })}
              onMouseEnter={() => data?.onPortHover?.({ nodeId: id, port: port.name })}
              onMouseLeave={() => data?.onPortHover?.()}
            >
              <Handle
                type="target"
                position={Position.Left}
                id={slotHandleId(port.name, 'open')}
                className={`${count === 0 ? 'missing' : ''}${highlightedPorts.has(port.name) ? ' port-highlighted' : ''}`}
              />
              {/* Labelled even once wires have joined, so the open slot still
                  says what another wire here would add to. */}
              <span className="port-name">
                <Symbol name={port.name} />
              </span>
            </li>,
          ];
        })}
      </ul>

      {/* One row per declared output: a table-backed node answering with a
          camera's whole spec sheet draws a reading and a pin per property.
          Several of them read as one list — a rule above the group instead
          of between every pair, and each row on a single line — since seven
          properties otherwise cost seven dividers and fourteen lines. */}
      <div className={formula.outputs.length > 1 ? 'node-values' : undefined}>
        {formula.outputs.map((output) => {
          const value = reading(analysis, id, output.name);
          const outputUnit = outputUnitOf(output.name);
          const highlighted = highlightedPorts.has(output.name);
          return (
            <div
              key={output.name}
              className="node-value"
              // On the whole row, not only on the symbol at its right end: a
              // node answering with a camera's whole spec sheet is a stack of
              // one-letter names, and the row is what the pointer is over.
              {...(output.description === undefined
                ? {}
                : { title: localize(output.description, locale) })}
              onMouseEnter={() => data?.onPortHover?.({ nodeId: id, port: output.name })}
              onMouseLeave={() => data?.onPortHover?.()}
            >
              <span className={`reading${highlighted ? ' port-highlighted' : ''}`}>
                {value === undefined ? '—' : summarise(value, 4, format)}
              </span>
              {value === undefined ? null : <Sparkline reading={value} />}
              {value === undefined ? null : (
                <span className={`axis${highlighted ? ' port-highlighted' : ''}`}>
                  <TitleText value={axisLabel(value) ?? ''} />
                </span>
              )}
              <span className={`port-out${highlighted ? ' port-highlighted' : ''}`}>
                <ParameterLabel name={output.name} />
                {outputUnit === undefined ? null : (
                  <DisplayUnitPicker unit={outputUnit} onChange={(unit) => setOutputDisplayUnit(output.name, unit)} />
                )}
              </span>
              <Handle
                type="source"
                position={Position.Right}
                id={output.name}
                className={highlighted ? 'port-highlighted' : ''}
              />
            </div>
          );
        })}
      </div>
    </NodeShell>
  );
}
