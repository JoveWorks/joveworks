/**
 * The tolerances domain's presentation part: the three chain views' names
 * and figures. Registered in every route — the published-NodeBook viewer
 * draws chain views too — so it imports nothing of the canvas, only
 * `@joveworks/editor/present`.
 *
 * Three output kinds rather than one with a setting: the output node's kind
 * picker then switches between the pictures, and the wires stay, since all
 * three take the same `adds` and `subtracts`.
 */

import './present/chains.css';

import { registerEditorOutput } from '@joveworks/editor/present';

import { ADDS_PORT, TOLERANCES_DOMAIN } from './kernel';
import { ChainContributionsFigure, ChainLoopFigure, ChainWaterfallFigure } from './present/ChainFigures';

registerEditorOutput({
  domain: TOLERANCES_DOMAIN,
  kind: 'chainWaterfall',
  name: { en: 'chain waterfall', nl: 'ketenwaterval' },
  summary: { en: 'the gap’s band, part by part', nl: 'het veld van de spleet, deel per deel' },
  help: 'guide/node-reference#chain-views',
  create: () => ({ kind: 'chainWaterfall' }),
  quickAddPort: ADDS_PORT,
  required: [ADDS_PORT],
  Figure: ChainWaterfallFigure,
});

registerEditorOutput({
  domain: TOLERANCES_DOMAIN,
  kind: 'chainContributions',
  name: { en: 'chain contributions', nl: 'ketenbijdragen' },
  summary: { en: 'which part owns the variance', nl: 'welk deel de spreiding bepaalt' },
  help: 'guide/node-reference#chain-views',
  create: () => ({ kind: 'chainContributions' }),
  quickAddPort: ADDS_PORT,
  required: [ADDS_PORT],
  Figure: ChainContributionsFigure,
});

registerEditorOutput({
  domain: TOLERANCES_DOMAIN,
  kind: 'chainLoop',
  name: { en: 'chain loop', nl: 'ketenlus' },
  summary: { en: 'the chain to scale, gap magnified', nl: 'de keten op schaal, spleet vergroot' },
  help: 'guide/node-reference#chain-views',
  create: () => ({ kind: 'chainLoop' }),
  quickAddPort: ADDS_PORT,
  required: [ADDS_PORT],
  Figure: ChainLoopFigure,
});
