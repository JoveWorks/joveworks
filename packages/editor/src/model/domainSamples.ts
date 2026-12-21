/**
 * The sample NodeBooks the domains ship: saved NodeBook
 * files a teacher drops into `domains/<name>/samples/` rather than code.
 *
 * - `<id>.nodebook.json` — the NodeBook, exactly as the app saves one. Its
 *   file name is the sample's id, which `?example=<id>` opens.
 * - `<id>.sample.json`, optional — `menu` (its name in the Examples menu,
 *   per language), `summary`, `tour`, the example tutorial's copy
 *   (`ExampleTutorialCopy` in `tutorial/steps.ts`), `hidden`, which keeps
 *   it out of the menu while `?example=<id>` still opens it, and `order`, a
 *   number placing it among its domain's samples. Without the file the menu
 *   shows the NodeBook's title and the tutorial is the general one.
 * - `translations.json`, optional — `{ "nl": { "<English>": "<Dutch>" } }`
 *   for the labels, frame titles, notes and captions of the domain's samples,
 *   applied the way the built-in examples are translated.
 *
 * The menu lists each domain's samples under the domain's name, from an
 * optional `domains/<name>/domain.json` (`{ "name": { "en": …, "nl": … } }`),
 * else the folder name.
 *
 * A sample is offered only while every formula it uses is loaded, so a
 * domain's samples come and go with its catalogues. One domain's sample id
 * clashing with another's, or with a built-in example's, is refused, naming
 * both — the same rule a kind follows.
 */

import { loadDocument, localize, type GraphDocument, type LocalizedText, type Catalogue } from '@joveworks/schema';

import { EXAMPLE_IDS } from '../exampleUrl';
import type { ExampleTutorialCopy } from '../tutorial/steps';
import type { AppLocale } from './editorSettings';
import { localizeExample, provides } from './samples';
// The chosen domains' samples, as text (`domain-selection.ts`).
import sampleFiles, { domains as domainFiles } from 'virtual:joveworks-domains/samples';

export interface DomainSample {
  readonly id: string;
  readonly domain: string;
  /** Where it stands among its domain's samples, lowest first; `Infinity` when the sample does not say. */
  readonly order: number;
  readonly menu: LocalizedText | undefined;
  readonly summary: LocalizedText | undefined;
  readonly tour: ExampleTutorialCopy | undefined;
  /** Left out of the Examples menu; `?example=<id>` still opens it. */
  readonly hidden: boolean;
  /** Every formula id the sample uses — it is offered only while all of them are loaded. */
  readonly formulas: readonly string[];
  /** The NodeBook in `locale`. */
  document(locale: AppLocale): GraphDocument;
}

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
  const found = sampleFiles.map(({ domain, id, notebook, sample, translations }): DomainSample => {
    const english = loadDocument(notebook);
    const sidecar = (sample === undefined ? {} : JSON.parse(sample)) as {
      readonly menu?: LocalizedText;
      readonly summary?: LocalizedText;
      readonly tour?: ExampleTutorialCopy;
      readonly hidden?: boolean;
      readonly order?: number;
    };
    const table = (translations === undefined ? {} : JSON.parse(translations)) as Readonly<
      Partial<Record<AppLocale, Readonly<Record<string, string>>>>
    >;
    return {
      id,
      domain,
      order: typeof sidecar.order === 'number' ? sidecar.order : Number.POSITIVE_INFINITY,
      menu: sidecar.menu,
      summary: sidecar.summary,
      tour: sidecar.tour,
      hidden: sidecar.hidden === true,
      formulas: [...new Set(english.nodes.flatMap((node) => (node.kind === 'formula' ? [node.formula.id] : [])))],
      document: (locale) => localizeExample(english, locale, table[locale] ?? {}),
    };
  });
  checkSampleIds(found);
  // A sample's id is its file name, and a shared `?example=` link names it,
  // so the menu cannot be reordered by renaming: `order` places a sample
  // among its domain's, lowest first. The sort is stable, so samples
  // without one keep the build's alphabetical order, after those with one.
  return [...found].sort((a, b) => (a.order === b.order ? 0 : a.order < b.order ? -1 : 1));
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

/** The samples whose formulas are all loaded, hidden ones included. */
export function availableDomainSamples(catalogues: readonly Catalogue[]): readonly DomainSample[] {
  return domainSamples().filter((sample) => provides(catalogues, sample.formulas));
}

/**
 * The Examples menu's domain sections: every domain with a sample on offer,
 * in build order, under its name. Hidden samples are left out.
 */
export function domainSampleSections(
  catalogues: readonly Catalogue[],
  locale: AppLocale,
): readonly { readonly domain: string; readonly heading: string; readonly samples: readonly DomainSample[] }[] {
  const offered = availableDomainSamples(catalogues).filter((sample) => !sample.hidden);
  return domainFiles.flatMap(({ domain, description }) => {
    const samples = offered.filter((sample) => sample.domain === domain);
    if (samples.length === 0) return [];
    const name = description === undefined ? undefined : (JSON.parse(description) as { readonly name?: LocalizedText }).name;
    const heading = name === undefined ? domain.charAt(0).toUpperCase() + domain.slice(1) : localize(name, locale);
    return [{ domain, heading, samples }];
  });
}

/** A sample's name in the Examples menu: its own, or its NodeBook's title. */
export function sampleMenuLabel(sample: DomainSample, locale: AppLocale): string {
  return sample.menu === undefined ? sample.document(locale).title : localize(sample.menu, locale);
}

export function domainSample(id: string): DomainSample | undefined {
  return domainSamples().find((sample) => sample.id === id);
}
