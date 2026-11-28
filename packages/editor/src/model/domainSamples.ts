/**
 * The sample NodeBooks the domains ship (ROADMAP item 19): saved NodeBook
 * files a teacher drops into `domains/<name>/samples/` rather than code.
 *
 * - `<id>.nodebook.json` — the NodeBook, exactly as the app saves one. Its
 *   file name is the sample's id, which `?example=<id>` opens.
 * - `<id>.sample.json`, optional — `menu` (its name in the Examples menu,
 *   per language), `summary`, and `tour`, the example tutorial's copy
 *   (`ExampleTutorialCopy` in `tutorial/steps.ts`). Without it the menu shows
 *   the NodeBook's title and the tutorial is the general one.
 * - `translations.json`, optional — `{ "nl": { "<English>": "<Dutch>" } }`
 *   for the labels, frame titles, notes and captions of the domain's samples,
 *   applied the way the built-in examples are translated.
 *
 * A sample is offered only while every formula it uses is loaded, so a
 * domain's samples come and go with its catalogues. One domain's sample id
 * clashing with another's, or with a built-in example's, is refused, naming
 * both — the same rule a kind follows.
 */

import { loadDocument, localize, type GraphDocument, type JsonValue, type LocalizedText, type Catalogue } from '@joveworks/schema';

import { EXAMPLE_IDS } from '../exampleUrl';
import type { ExampleTutorialCopy } from '../tutorial/steps';
import type { AppLocale } from './editorSettings';
import { localizeExample, provides } from './samples';

/** The upstream examples domain follows `VITE_EXAMPLE_CATALOGUES`, as its catalogues do (`catalogues.ts`). */
const EXAMPLES_ENABLED = import.meta.env.VITE_EXAMPLE_CATALOGUES === 'on';

const notebooks = import.meta.glob<string>('../../../../domains/*/samples/*.nodebook.json', {
  eager: true,
  import: 'default',
  query: '?raw',
});

const sidecars = import.meta.glob<JsonValue>('../../../../domains/*/samples/*.sample.json', {
  eager: true,
  import: 'default',
});

const translationTables = import.meta.glob<JsonValue>('../../../../domains/*/samples/translations.json', {
  eager: true,
  import: 'default',
});

export interface DomainSample {
  readonly id: string;
  readonly domain: string;
  readonly menu: LocalizedText | undefined;
  readonly summary: LocalizedText | undefined;
  readonly tour: ExampleTutorialCopy | undefined;
  /** Every formula id the sample uses — it is offered only while all of them are loaded. */
  readonly formulas: readonly string[];
  /** The NodeBook in `locale`. */
  document(locale: AppLocale): GraphDocument;
}

const PATH = /domains\/([^/]+)\/samples\/([^/]+?)\.(?:nodebook|sample)\.json$/u;

let cached: readonly DomainSample[] | undefined;

/**
 * Every domain sample in the build. Read on first use, not at import: a
 * sample's nodes are a domain's kinds, which its registration must have
 * added first (`domains.ts` loads every domain before anything asks).
 */
export function domainSamples(): readonly DomainSample[] {
  cached ??= readSamples();
  return cached;
}

function readSamples(): readonly DomainSample[] {
  const found: DomainSample[] = [];
  for (const [path, text] of Object.entries(notebooks)) {
    const match = PATH.exec(path);
    if (match === null) continue;
    const [, domain = '', id = ''] = match;
    if (domain === 'examples' && !EXAMPLES_ENABLED) continue;
    const english = loadDocument(text);
    const sidecar = (sidecars[path.replace(/\.nodebook\.json$/u, '.sample.json')] ?? {}) as {
      readonly menu?: LocalizedText;
      readonly summary?: LocalizedText;
      readonly tour?: ExampleTutorialCopy;
    };
    const table = (translationTables[path.replace(/[^/]+\.nodebook\.json$/u, 'translations.json')] ?? {}) as Readonly<
      Partial<Record<AppLocale, Readonly<Record<string, string>>>>
    >;
    found.push({
      id,
      domain,
      menu: sidecar.menu,
      summary: sidecar.summary,
      tour: sidecar.tour,
      formulas: [...new Set(english.nodes.flatMap((node) => (node.kind === 'formula' ? [node.formula.id] : [])))],
      document: (locale) => localizeExample(english, locale, table[locale] ?? {}),
    });
  }
  checkSampleIds(found);
  return found;
}

/** A domain's sample may not take a built-in example's id, nor another domain's. */
function checkSampleIds(found: readonly DomainSample[]): void {
  const owners = new Map<string, string>(EXAMPLE_IDS.map((id) => [id, 'built-in examples']));
  for (const sample of found) {
    const owner = owners.get(sample.id);
    if (owner !== undefined) {
      throw new Error(
        `the sample '${sample.id}' is in both the ${owner === 'built-in examples' ? owner : `'${owner}' domain`} and the '${sample.domain}' domain — rename one of them`,
      );
    }
    owners.set(sample.id, sample.domain);
  }
}

/** The samples whose formulas are all loaded, as the Examples menu offers them. */
export function availableDomainSamples(catalogues: readonly Catalogue[]): readonly DomainSample[] {
  return domainSamples().filter((sample) => provides(catalogues, sample.formulas));
}

/** A sample's name in the Examples menu: its own, or its NodeBook's title. */
export function sampleMenuLabel(sample: DomainSample, locale: AppLocale): string {
  return sample.menu === undefined ? sample.document(locale).title : localize(sample.menu, locale);
}

export function domainSample(id: string): DomainSample | undefined {
  return domainSamples().find((sample) => sample.id === id);
}
