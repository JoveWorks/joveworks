/**
 * The loaded catalogues, and the palette that lists them.
 *
 * The base node library and the array node library are always present, and a
 * restricted catalogue arrives as a file through the LMS or the Hub — so the
 * palette has two or more sources and one kind of entry once a catalogue is
 * actually loaded. Nothing here treats a restricted catalogue differently
 * from an unrestricted one *for computing*; the `restricted` flag is what an
 * export must honour, and it is carried through so the UI can say where a
 * formula came from.
 */

import {
  localize,
  migrateCatalogue,
  loadCatalogue,
  isRelativeLink,
  ports,
  catalogueTables,
  referable,
  tableFormula,
  type CatalogueTable,
  sourceHref,
  type Catalogue,
  type Formula,
  type JsonValue,
} from '@joveworks/schema';
import type { AppLocale } from './editorSettings';
import {
  ARRAY_CATALOGUE_ID,
  BASE_CATALOGUE_ID,
  arrayCatalogueJson,
  baseCatalogueJson,
} from '@joveworks/nodes';
import { DOCS_BASE_URL } from '../help-links';
import { fuzzySearch } from './fuzzy';
// The chosen domains' catalogue files, as text (`domain-selection.ts`); a domain
// the build leaves out (`JOVEWORKS_DOMAINS`) is not in the bundle at all.
import domainCatalogueFiles from 'virtual:joveworks-domains/catalogues';

export interface PaletteEntry {
  /** For a table, its formula form (`tableFormula`): what a reference to it resolves to. */
  readonly formula: Formula;
  readonly catalogue: Catalogue;
  /** Set when the entry is one of the catalogue's tables, which drops a table node, not a formula node. */
  readonly table?: CatalogueTable;
}

/** The base library, parsed the same way a loaded file is. */
export function baseCatalogue(): Catalogue {
  return loadCatalogue(baseCatalogueJson());
}

/** The array-node library, parsed the same way a loaded file is. */
export function arrayCatalogue(): Catalogue {
  return loadCatalogue(arrayCatalogueJson());
}

/**
 * A relative source link made absolute. A bundled catalogue's book ships
 * in its domain's `books/` folder and is published by the docs site at `<docs>/books/` (see
 * packages/docs-site/docs/.vitepress/books.ts): `photography.html#eq-1.1`
 * becomes `<docs>/books/photography.html#eq-1.1`, and a book of several pages,
 * `rm/ch02.html#eq-2.1`, keeps its own folder. A loaded file cannot bring its
 * book along, so its relative link resolves to nothing and the "?" falls back
 * to the ordinary help.
 */
function hostedLink(catalogue: Catalogue, link: string): string | undefined {
  if (!isRelativeLink(link)) return link;
  if (!bundledCatalogueIds().has(catalogue.id)) return undefined;
  return new URL(link, `${DOCS_BASE_URL}/books/`).href;
}

let bundledIds: ReadonlySet<string> | undefined;

function bundledCatalogueIds(): ReadonlySet<string> {
  bundledIds ??= new Set(bundledCatalogues().map(({ id }) => id));
  return bundledIds;
}

/**
 * Every catalogue that ships with the app alongside the base nodes: the
 * catalogues of each domain the build includes — textbook-independent, `restricted: false`, hand-authored (see the docs site's
 * catalogue reference) rather than extracted from a source. Unlike
 * the R&M catalogue these need no LMS handout — nothing in them is
 * restricted, so there is no reason to make a student import them by hand.
 */
export function bundledCatalogues(): readonly Catalogue[] {
  const found = domainCatalogueFiles.map(({ domain, format, text }) => ({
    domain,
    catalogue: format === 'json' ? migrateCatalogue(JSON.parse(text) as JsonValue) : loadCatalogue(text, 'yaml'),
  }));
  checkDomainCatalogues(found);
  return found.map(({ catalogue }) => catalogue);
}

/**
 * Refuse two domains shipping the same catalogue id, or the same formula
 * or table id — the data counterpart of a kind belonging to one domain
 * (`claim` in the schema's `domain.ts`). A school that copies a domain into
 * its own folder while the original is still built in would otherwise get
 * two Shafts sections, and every saved NodeBook resolving to whichever copy
 * matched its hash. Within one domain, a catalogue may share ids with
 * another of its own on purpose.
 */
export function checkDomainCatalogues(found: readonly { readonly domain: string; readonly catalogue: Catalogue }[]): void {
  const owners = new Map<string, string>();
  const claim = (what: string, id: string, domain: string): void => {
    const key = `${what}\u0000${id}`;
    const owner = owners.get(key);
    if (owner !== undefined && owner !== domain) {
      throw new Error(
        `the ${what} '${id}' is in both the '${owner}' and the '${domain}' domains — ` +
          'build only one of them, or give the copy its own ids',
      );
    }
    owners.set(key, domain);
  };
  for (const { domain, catalogue } of found) {
    claim('catalogue', catalogue.id, domain);
    for (const formula of catalogue.formulas) claim('formula', formula.id, domain);
    for (const table of catalogueTables(catalogue)) claim('table', table.id, domain);
  }
}

/**
 * The libraries that are always present, before anything is loaded.
 *
 * Every one of these ships `restricted: false` and is compiled into the app
 * rather than fetched, so a graph that uses a base or array node evaluates
 * anywhere the app runs. The published-NodeBook viewer needs
 * exactly the same set when it activates interactive controls: the Hub pins
 * only the catalogues a document *imported*, so re-evaluating against those
 * alone drops every base-library node — and with it every output downstream
 * of one.
 */
export function builtInCatalogues(): readonly Catalogue[] {
  return [baseCatalogue(), arrayCatalogue(), ...bundledCatalogues()];
}

/**
 * Add or replace a catalogue by id. Loading the same file twice is a normal
 * thing to do — a corrected catalogue lands the same way the first one did
 * — and it must not leave two copies lying around to trip over.
 */
export function withCatalogue(
  catalogues: readonly Catalogue[],
  loaded: Catalogue,
): readonly Catalogue[] {
  const replaced = catalogues.map((existing) => (existing.id === loaded.id ? loaded : existing));
  return replaced.some((existing) => existing.id === loaded.id) ? replaced : [...replaced, loaded];
}

/** Base and Array are always present — neither can be removed. */
const PERMANENT_CATALOGUE_IDS = new Set([BASE_CATALOGUE_ID, ARRAY_CATALOGUE_ID]);

export function removeCatalogue(
  catalogues: readonly Catalogue[],
  id: string,
): readonly Catalogue[] {
  return catalogues.filter((catalogue) => catalogue.id !== id || PERMANENT_CATALOGUE_IDS.has(catalogue.id));
}

/**
 * Where a formula's "?" opens, when its catalogue links into the book it
 * cites, and the tooltip that says so. Found by identity rather than id —
 * ids are only unique within one catalogue, and the formulas a graph
 * resolves to are the very objects its catalogues were parsed into.
 */
export function formulaSource(
  catalogues: readonly Catalogue[],
  formula: Formula,
  locale: AppLocale,
): { readonly href: string; readonly title?: string } | undefined {
  const catalogue = catalogues.find((candidate) => referable(candidate).includes(formula));
  if (catalogue === undefined) return undefined;
  const link = sourceHref(catalogue, formula);
  const href = link === undefined ? undefined : hostedLink(catalogue, link);
  if (href === undefined) return undefined;
  const title = catalogue.source?.title;
  return title === undefined ? { href } : { href, title: localize(title, locale) };
}

export function entries(catalogues: readonly Catalogue[]): readonly PaletteEntry[] {
  // A catalogue's tables after its formulas, which is where the palette
  // lists them: below the expressions, in the catalogue that declares them.
  return catalogues.flatMap((catalogue) => [
    ...catalogue.formulas.map((formula) => ({ formula, catalogue })),
    ...catalogueTables(catalogue).map((table) => ({ formula: tableFormula(table), catalogue, table })),
  ]);
}

/**
 * Find a formula the way a student looks for one: fuzzy-matched by equation
 * number, symbol, description, citation, or port metadata.
 */
export function search(list: readonly PaletteEntry[], query: string, locale: AppLocale = 'en'): readonly PaletteEntry[] {
  return fuzzySearch(query, list, ({ formula }) =>
    [
      formula.id,
      formula.citation ?? '',
      formula.label === undefined ? '' : localize(formula.label, locale),
      localize(formula.description, locale),
      ...ports(formula).map((port) => `${port.name} ${port.description === undefined ? '' : localize(port.description, locale)}`),
    ]
      .join(' ')
      .toLowerCase(),
  );
}
