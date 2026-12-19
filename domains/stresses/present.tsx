/**
 * The stresses domain's presentation part: the Mohr's circle output's name
 * and figure. Registered in every route — the published-NodeBook viewer
 * draws the circle too — so it imports nothing of the canvas, only
 * `@joveworks/editor/present`.
 */

import './present/stresses.css';

import { registerEditorOutput } from '@joveworks/editor/present';

import { SIGMA_X_PORT, STRESSES_DOMAIN } from './kernel';
import { MohrFigure } from './present/MohrFigure';

registerEditorOutput({
  domain: STRESSES_DOMAIN,
  kind: 'mohrCircle',
  name: { en: 'Mohr’s circle', nl: 'cirkel van Mohr' },
  summary: { en: 'principal stresses of a plane stress state', nl: 'hoofdspanningen van een vlakke spanningstoestand' },
  help: 'guide/node-reference#mohr-s-circle',
  create: () => ({ kind: 'mohrCircle' }),
  quickAddPort: SIGMA_X_PORT,
  // σy and τxy read as zero until they are wired.
  required: [SIGMA_X_PORT],
  Figure: MohrFigure,
});
