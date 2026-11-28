/**
 * What a domain adds to the editor (ROADMAP item 19) — the counterpart of
 * the schema's and kernel's `domain.ts`. The editor knows its own node and
 * output kinds; a domain registers, per kind, how the editor shows it: a
 * canvas view, a fresh node, quick-add and palette entries, help, the
 * figure a result is drawn with, and hints for its formula evaluator.
 *
 * Two halves, kept apart so the published-NodeBook viewer never loads the
 * canvas: a domain's *presentation* part (`present.tsx`: output figures and
 * names) registers in every route, its *canvas* part (`editor.tsx`: node
 * views, palette, quick-add, evaluator hints) only with the editor. This
 * module itself imports neither React Flow nor anything that does, so both
 * halves and the viewer can use it.
 *
 * A kind belongs to one domain here too: a second domain registering one is
 * refused, naming both, as in the schema.
 */

import type { ComponentType, ReactElement } from 'react';
import type { NodeProps } from '@xyflow/react';
import { checkEnteredDomain } from '@joveworks/schema';
import type { DomainOwned, Formula, GraphDocument, GraphNode, LocalizedText, Output, Port } from '@joveworks/schema';
import type { Evaluation } from '@joveworks/kernel';
import type { Unit } from '@joveworks/units';

import type { CanvasFlowNode } from '../canvas/node-data';

/** A domain node kind's canvas side. */
export interface EditorNodeDefinition extends DomainOwned {
  readonly kind: string;
  /** What the node is called — the quick-add menu, the palette, the Jupyter export. */
  readonly name: LocalizedText;
  /** One line on what it is for, under its name in the palette. */
  readonly summary: LocalizedText;
  /** Where its "?" leads, relative to the docs site (`guide/node-reference#shaft`). */
  readonly help: string;
  /** The prefix a fresh node's id starts from (`shaft`, `shaft2`, …). */
  readonly idPrefix: string;
  readonly view: ComponentType<NodeProps<CanvasFlowNode>>;
  /** A fresh node, as the palette and the quick-add menu drop it. */
  create(id: string, position: { readonly x: number; readonly y: number }, label?: string): GraphNode;
  /**
   * The ports a wire dragged out of the quick-add menu may complete: an
   * input (`source`, the wire's far end is a value) or an output (`target`).
   */
  readonly quickAdd: { readonly source: readonly string[]; readonly target: readonly string[] };
  /**
   * The node's wireable fields. Each has a typed value, so none is ever
   * "not connected"; the node is only blocked while one is wired to
   * something not yet ready.
   */
  fields(node: never): readonly string[];
  /**
   * What the Jupyter export writes down for the node, which it does not
   * translate (`wired` says whether a field takes a wire). Absent, its
   * outputs are carried over as values, like any node the export cannot
   * translate.
   */
  readonly jupyter?: (node: never, wired: (port: string) => boolean) => string;
}

/** A domain output kind: its presentation half, registered in every route. */
export interface EditorOutputDefinition extends DomainOwned {
  readonly kind: string;
  readonly name: LocalizedText;
  readonly summary: LocalizedText;
  readonly help: string;
  /** The output a fresh node of this kind holds. */
  create(): Output;
  /** The port a wire dragged out of the quick-add menu lands on. */
  readonly quickAddPort: string;
  /** The ports that must be wired before it can draw anything. */
  readonly required: readonly string[];
  /** The result, drawn — `compact` on the canvas node, full size in the NodeBook. */
  readonly Figure: ComponentType<{ readonly result: never; readonly compact?: boolean }>;
}

/** What a domain evaluator's hints are given about the formula node they are for. */
export interface EvaluatorHintContext {
  readonly nodeId: string;
  readonly document: GraphDocument;
  readonly evaluation: Evaluation | undefined;
  /** The port's display unit, when it has one. */
  readonly unit: Unit | undefined;
  /** A canonical value in `unit`, as the node displays numbers. */
  readonly display: (value: number, unit: Unit) => string;
}

/** How a formula node carrying a domain evaluator (`shaft:`) shows its ports. */
export interface EditorEvaluatorDefinition extends DomainOwned {
  readonly key: string;
  /** Inputs that may stay unwired and untyped: the evaluator supplies them. */
  optionalPorts(spec: never, formula: Formula): readonly string[];
  /** What an unwired optional port shows instead of a value. */
  readonly unwiredHint?: (spec: never, port: Port, context: EvaluatorHintContext) => { readonly text: string; readonly title: string } | undefined;
  /** A categorical input's option as shown, when the evaluator names it better. */
  readonly choiceLabel?: (spec: never, port: string, choice: string) => string | undefined;
}

/**
 * Node and output kinds offered at the head of one catalogue's palette
 * section — the shafts' nodes above the Shafts catalogue's formulas. The
 * section only exists while the catalogue is loaded.
 */
export interface EditorPaletteGroup extends DomainOwned {
  readonly catalogue: string;
  readonly entries: readonly ({ readonly node: string } | { readonly output: string })[];
}

const nodes = new Map<string, EditorNodeDefinition>();
const outputs = new Map<string, EditorOutputDefinition>();
const evaluators = new Map<string, EditorEvaluatorDefinition>();
const paletteGroups = new Map<string, EditorPaletteGroup>();

function claim<T extends DomainOwned>(registry: Map<string, T>, what: string, name: string, definition: T): void {
  checkEnteredDomain(what, name, definition.domain);
  const existing = registry.get(name);
  if (existing !== undefined && existing.domain !== definition.domain) {
    throw new Error(
      `'${name}' is a ${what} of both the '${existing.domain}' and the '${definition.domain}' domains — ` +
        'a kind belongs to one domain, so build only one of them',
    );
  }
  registry.set(name, definition);
}

export function registerEditorNode(definition: EditorNodeDefinition): void {
  claim(nodes, 'node kind', definition.kind, definition);
}

export function registerEditorOutput(definition: EditorOutputDefinition): void {
  claim(outputs, 'output kind', definition.kind, definition);
}

export function registerEditorEvaluator(definition: EditorEvaluatorDefinition): void {
  claim(evaluators, 'formula evaluator', definition.key, definition);
}

export function registerPaletteGroup(definition: EditorPaletteGroup): void {
  claim(paletteGroups, 'palette section', definition.catalogue, definition);
}

export function editorNode(kind: string): EditorNodeDefinition | undefined {
  return nodes.get(kind);
}

export function editorNodes(): readonly EditorNodeDefinition[] {
  return [...nodes.values()];
}

export function editorOutput(kind: string): EditorOutputDefinition | undefined {
  return outputs.get(kind);
}

export function editorOutputs(): readonly EditorOutputDefinition[] {
  return [...outputs.values()];
}

export function editorEvaluator(key: string): EditorEvaluatorDefinition | undefined {
  return evaluators.get(key);
}

export function paletteGroup(catalogue: string): EditorPaletteGroup | undefined {
  return paletteGroups.get(catalogue);
}

/** A domain figure for an output result, drawn — or undefined for a core result. */
export function domainFigure(result: { readonly kind: string }, compact = false): ReactElement | undefined {
  const definition = outputs.get(result.kind);
  if (definition === undefined) return undefined;
  const { Figure } = definition;
  return <Figure result={result as never} compact={compact} />;
}
