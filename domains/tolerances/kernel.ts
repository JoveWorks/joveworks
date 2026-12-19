/**
 * The tolerances domain's kernel entry: everything in it that runs without
 * React — the Toleranced dimension node, the `toleranced` port kind and the
 * `tolerance:` evaluator, for the formats and the kernel — registered as
 * this module loads. A build that includes the domain imports this before
 * it opens a document or a catalogue; nothing in the core packages imports
 * it.
 *
 * The chain formulas themselves are catalogue data
 * (`catalogues/tolerances.yaml`), as the rest of the domain's formulas are.
 */

import './schema.js';
import './kernel/index.js';

export * from './schema.js';
export * from './kernel/index.js';

/** The id of the domain's catalogue (`catalogues/tolerances.yaml`). */
export const TOLERANCES_CATALOGUE_ID = 'public-tolerances';
