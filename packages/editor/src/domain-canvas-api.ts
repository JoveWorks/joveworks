/**
 * The editor's canvas API for a domain: what a domain's
 * `editor.tsx` — its node views, palette and quick-add entries, evaluator
 * hints — may use. Loaded with the editor route only, never in the
 * published-NodeBook viewer. A domain imports it as `@joveworks/editor/canvas`;
 * React and React Flow come through here too, so a domain folder needs no
 * dependencies of its own.
 */

export { Handle, Position } from '@xyflow/react';
export type { NodeProps } from '@xyflow/react';

export { registerEditorEvaluator, registerEditorNode, registerPaletteGroup } from './domain/registry';
export type {
  EditorEvaluatorDefinition,
  EditorNodeDefinition,
  EditorPaletteGroup,
  EvaluatorHintContext,
} from './domain/registry';

export { useGraph } from './graph-context';
export { useSettings } from './settings-context';
export { reframe, removeNodes, renameNode, updateNode } from './model/document';
export { toUnitsFormat } from './model/numberFormat';
export { axisLabel, reading, summarise } from './model/values';
export { parseAuthored } from './model/quantity';
export { Symbol } from './Symbol';
export { ParameterLabel } from './ParameterLabel';
export { NodeShell } from './canvas/NodeShell';
export { QuantityPortRow } from './canvas/QuantityPortRow';
export { slotHandleId } from './canvas/portSlots';
export { Sparkline } from './canvas/Sparkline';
export { NumberField, TextField } from './canvas/fields';
export { TitleField, TitleText } from './canvas/TitleField';
export type { CanvasFlowNode } from './canvas/node-data';
