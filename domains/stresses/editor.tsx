/**
 * The stresses domain's canvas part: Mohr's circle at the head of the
 * Stresses catalogue's palette section, beside the formulas whose stresses
 * it draws.
 */

import { registerPaletteGroup } from '@joveworks/editor/canvas';

import { STRESSES_CATALOGUE_ID, STRESSES_DOMAIN } from './kernel';

registerPaletteGroup({
  domain: STRESSES_DOMAIN,
  catalogue: STRESSES_CATALOGUE_ID,
  entries: [{ output: 'mohrCircle' }],
});
