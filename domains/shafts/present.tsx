/**
 * The shafts domain's presentation part (ROADMAP item 19): the Shaft view
 * output's name and figure. Registered in every route — the published-
 * NodeBook viewer draws shaft views too — so it imports nothing of the
 * canvas, only `@joveworks/editor/present`.
 */

import './present/shafts.css';

import { registerEditorOutput } from '@joveworks/editor/present';

import { SHAFT_PORT, SHAFTS_DOMAIN } from './kernel';
import { ShaftFigure } from './present/ShaftFigure';

registerEditorOutput({
  domain: SHAFTS_DOMAIN,
  kind: 'shaftView',
  name: { en: 'shaft view', nl: 'asweergave' },
  summary: { en: 'draw the shaft and its loads', nl: 'teken de as en belastingen' },
  help: 'guide/node-reference#shaft-view',
  create: () => ({ kind: 'shaftView' }),
  quickAddPort: SHAFT_PORT,
  // Only the shaft is needed; the loads and supports are drawn as wired.
  required: [SHAFT_PORT],
  Figure: ShaftFigure,
});
