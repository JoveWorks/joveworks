/**
 * The stresses domain's kernel entry: everything in it that runs without
 * React — the Mohr's circle output, for the formats and the kernel —
 * registered as this module loads. A build that includes the domain imports
 * this before it opens a document or a catalogue; nothing in the core
 * packages imports it.
 *
 * The domain's formulas are catalogue data (`catalogues/stresses.json`).
 */

import './schema.js';
import './kernel/index.js';

export * from './schema.js';
export * from './kernel/index.js';

/** The id of the domain's Stresses catalogue (`catalogues/stresses.json`). */
export const STRESSES_CATALOGUE_ID = 'public-stresses';
