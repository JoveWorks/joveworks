/**
 * The tolerances domain's canvas part: the Toleranced dimension node on the
 * canvas, its palette and quick-add entries, and how a formula node carrying
 * the `tolerance:` evaluator shows its ports. Loaded with the editor route
 * only, through `@joveworks/editor/canvas`.
 */

import './editor/tolerances.css';

import { registerEditorEvaluator, registerEditorNode, registerPaletteGroup } from '@joveworks/editor/canvas';

import {
  CLASS_PORT,
  DIMENSION_PORT,
  MAX_PORT,
  MEAN_PORT,
  MIN_PORT,
  TOLERANCES_CATALOGUE_ID,
  TOLERANCES_DOMAIN,
  dimensionFields,
  hasClassPort,
  type FormulaTolerance,
  type TolerancedDimensionNode,
} from './kernel';
import { DimensionNodeView, freshDimension, toleranceText } from './editor/DimensionNodeView';

registerEditorNode({
  domain: TOLERANCES_DOMAIN,
  kind: 'tolerancedDimension',
  name: { en: 'toleranced dimension', nl: 'getolereerde maat' },
  summary: { en: 'a size with its ISO or drawn tolerance', nl: 'een maat met haar ISO- of tekeningtolerantie' },
  help: 'guide/node-reference#toleranced-dimension',
  idPrefix: 'dim',
  view: DimensionNodeView,
  create: (id, position, label) => ({
    kind: 'tolerancedDimension',
    id,
    position,
    ...freshDimension(),
    ...(label === undefined ? {} : { label }),
  }),
  // A dragged length lands on `nominal`, a dragged category on `class`: the kernel's check picks.
  quickAdd: { source: ['nominal', CLASS_PORT], target: [DIMENSION_PORT, MIN_PORT, MAX_PORT, MEAN_PORT] },
  fields: (node: TolerancedDimensionNode) => (hasClassPort(node) ? [...dimensionFields(node), CLASS_PORT] : dimensionFields(node)),
  jupyter: (node: TolerancedDimensionNode, wired) =>
    `a toleranced dimension: ${wired('nominal') ? 'nominal wired' : `${node.nominal.value} ${node.nominal.unit.symbol}`} ${toleranceText(node.tolerance)}. ` +
    'Not translated: its limits are carried over as values.',
});

registerPaletteGroup({
  domain: TOLERANCES_DOMAIN,
  catalogue: TOLERANCES_CATALOGUE_ID,
  entries: [{ node: 'tolerancedDimension' }, { output: 'chainWaterfall' }, { output: 'chainContributions' }, { output: 'chainLoop' }],
});

registerEditorEvaluator({
  domain: TOLERANCES_DOMAIN,
  key: 'tolerance',
  // A chain may have nothing that closes it: the total of a stack of parts.
  optionalPorts: (spec: FormulaTolerance) => (spec.subtracts === undefined ? [] : [spec.subtracts]),
});
