/**
 * The shafts domain's canvas part (ROADMAP item 19): the Shaft, Support,
 * Load and Distributed load nodes on the canvas, their palette and quick-add
 * entries, and how a formula node carrying the `shaft:` evaluator shows its
 * ports. Loaded with the editor route only, through
 * `@joveworks/editor/canvas`.
 */

import './editor/shafts.css';

import { parseUnit } from '@joveworks/units';
import { registerEditorEvaluator, registerEditorNode, registerPaletteGroup } from '@joveworks/editor/canvas';

import {
  LOAD_PORT,
  POINT_LOAD_FIELDS,
  SHAFT_PORT,
  SHAFT_Z_PORT,
  SHAFTS_CATALOGUE_ID,
  SHAFTS_DOMAIN,
  SPAN_LOAD_FIELDS,
  SUPPORT_PORT,
  loadFieldValue,
  loadNodeFields,
  shaftNodeFields,
  type DistributedLoadNode,
  type FormulaShaft,
  type LoadNode,
  type ShaftNode,
  type SupportNode,
} from './kernel';
import { DistributedLoadNodeView, LoadNodeView } from './editor/LoadNodeView';
import { ShaftNodeView } from './editor/ShaftNodeView';
import { SupportNodeView } from './editor/SupportNodeView';

const mm = (value: number) => ({ value, unit: parseUnit('mm') });

/** `exactOptionalPropertyTypes` wants `label` absent rather than explicitly undefined. */
const labelled = (label: string | undefined): { readonly label?: string } => (label === undefined ? {} : { label });

/** A load's or support's fields as the Jupyter export writes them down: typed values, or that a wire sets them. */
function written(node: LoadNode | DistributedLoadNode, wired: (port: string) => boolean): string {
  return loadNodeFields(node)
    .flatMap((field) => {
      if (wired(field)) return [`${field} wired`];
      const typed = loadFieldValue(node, field);
      return typed === undefined ? [] : [`${field} = ${typed.value} ${typed.unit.symbol}`];
    })
    .join(', ');
}

registerEditorNode({
  domain: SHAFTS_DOMAIN,
  kind: 'shaft',
  name: { en: 'shaft', nl: 'as' },
  summary: { en: 'length, material, section', nl: 'lengte, materiaal, doorsnede' },
  help: 'guide/node-reference#shaft',
  idPrefix: 'shaft',
  view: ShaftNodeView,
  // 200 mm of solid 30 mm steel, drawn at 41 points.
  create: (id, position, label) => ({
    kind: 'shaft',
    id,
    position,
    from: mm(0),
    to: mm(200),
    count: 41,
    E: { value: 210000, unit: parseUnit('N/mm²') },
    section: { kind: 'round', d: mm(30) },
    ...labelled(label),
  }),
  quickAdd: { source: ['from', 'to', 'E', 'd', 'd_i'], target: [SHAFT_PORT, SHAFT_Z_PORT] },
  fields: (node: ShaftNode) => shaftNodeFields(node),
});

registerEditorNode({
  domain: SHAFTS_DOMAIN,
  kind: 'support',
  name: { en: 'support', nl: 'oplegging' },
  summary: { en: 'a bearing or a fixed end', nl: 'een lager of inklemming' },
  help: 'guide/node-reference#support',
  idPrefix: 'support',
  view: SupportNodeView,
  // A simple support at the shaft's start.
  create: (id, position, label) => ({ kind: 'support', id, position, at: mm(0), support: 'simple', ...labelled(label) }),
  quickAdd: { source: ['at'], target: [SUPPORT_PORT] },
  fields: () => ['at'],
  jupyter: (node: SupportNode) =>
    `a ${node.support} support at ${node.at.value} ${node.at.unit.symbol}. Not translated: the diagrams it holds are carried over as values.`,
});

registerEditorNode({
  domain: SHAFTS_DOMAIN,
  kind: 'load',
  name: { en: 'load', nl: 'belasting' },
  summary: { en: 'forces, torque and couples', nl: 'krachten, moment en koppels' },
  help: 'guide/node-reference#load',
  idPrefix: 'load',
  view: LoadNodeView,
  // At the shaft's start, applying nothing yet.
  create: (id, position, label) => ({ kind: 'load', id, position, at: mm(0), ...labelled(label) }),
  // A dragged number lands on whichever field takes its dimension — a
  // length on `at`, a force on `Fx` — the kernel's own check picks.
  quickAdd: { source: [...POINT_LOAD_FIELDS], target: [LOAD_PORT] },
  fields: (node: LoadNode) => loadNodeFields(node),
  jupyter: (node: LoadNode, wired) =>
    `a load: ${written(node, wired)}. Not translated: the diagrams it feeds are carried over as values.`,
});

registerEditorNode({
  domain: SHAFTS_DOMAIN,
  kind: 'distributedLoad',
  name: { en: 'distributed load', nl: 'verdeelde belasting' },
  summary: { en: 'a uniform load over a span', nl: 'gelijkmatig over een stuk' },
  help: 'guide/node-reference#distributed-load',
  idPrefix: 'span',
  view: DistributedLoadNodeView,
  // Over the first 100 mm, applying nothing yet.
  create: (id, position, label) => ({ kind: 'distributedLoad', id, position, from: mm(0), to: mm(100), ...labelled(label) }),
  quickAdd: { source: [...SPAN_LOAD_FIELDS], target: [LOAD_PORT] },
  fields: (node: DistributedLoadNode) => loadNodeFields(node),
  jupyter: (node: DistributedLoadNode, wired) =>
    `a distributed load: ${written(node, wired)}. Not translated: the diagrams it feeds are carried over as values.`,
});

registerPaletteGroup({
  domain: SHAFTS_DOMAIN,
  catalogue: SHAFTS_CATALOGUE_ID,
  entries: [{ node: 'shaft' }, { node: 'support' }, { output: 'shaftView' }, { node: 'load' }, { node: 'distributedLoad' }],
});

/** The stored plane values stay `x`, `y`, `resultant`; this is how the picker reads them. */
const PLANE_CHOICES: Readonly<Record<string, string>> = {
  y: 'y · vertical',
  x: 'x · horizontal',
  resultant: 'resultant √(x²+y²)',
};

registerEditorEvaluator({
  domain: SHAFTS_DOMAIN,
  key: 'shaft',
  // A diagram's position is optional: unwired, it runs along the shaft.
  optionalPorts: (spec: FormulaShaft) => (spec.axis === undefined ? [] : [spec.axis]),
  // The shaft's own z, read off the value arriving at the shaft port (a
  // waypoint in between carries it unchanged).
  unwiredHint: (spec: FormulaShaft, port, { nodeId, document, evaluation, unit, display }) => {
    if (spec.axis !== port.name) return undefined;
    const edge = document.edges.find((entry) => entry.to.node === nodeId && entry.to.port === spec.shaft);
    const shaft = edge === undefined ? undefined : evaluation?.values.get(`${edge.from.node}.${edge.from.port}`);
    const end = (series: { readonly data: readonly number[] }): string => display(series.data[0] as number, unit as never);
    return {
      text: shaft?.kind === 'shaft' && unit !== undefined ? `along the shaft (${end(shaft.from)}–${end(shaft.to)})` : 'along the shaft',
      title: 'Taken from the shaft — wire a position here to read the diagram at one place instead.',
    };
  },
  choiceLabel: (spec: FormulaShaft, port, choice) => (spec.plane === port ? PLANE_CHOICES[choice] : undefined),
});
