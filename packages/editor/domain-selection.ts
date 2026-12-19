/*
 * Which domains a build includes, and the Vite plugin that brings in only
 * those. Runs under Node at config time, for the editor,
 * the tests (`vitest.config.ts`), the docs site (its books) and the
 * catalogue author.
 *
 * `JOVEWORKS_DOMAINS` names them, comma-separated: `examples,photography,shafts,tolerances` on the
 * public build, a school's own list in its fork. Unset, every folder under
 * `domains/` is included except `examples`, which follows
 * `VITE_EXAMPLE_CATALOGUES=on` as it always has. Naming a folder that is not
 * there stops the build, rather than leaving a domain out without a word.
 * A domain may require others (`"requires"` in its `domain.json`), which
 * are then built too, ahead of it.
 *
 * `import.meta.glob` cannot follow a setting — its patterns must be literal
 * — and a glob of every domain would run every domain's registrations, so a
 * school's copy of the shafts beside the original would refuse to start even
 * when only one is wanted. So this plugin writes the imports itself, as
 * virtual modules naming the chosen domains' files and nothing else:
 *
 * - `virtual:joveworks-domains` — every chosen domain's `kernel.ts` and
 *   `present.tsx`, which register its kinds and figures; `DOMAINS` lists
 *   them. Loaded first, in every route.
 * - `virtual:joveworks-domains/kernel` — their `kernel.ts` alone, for a tool
 *   that only reads and writes the formats (the catalogue author).
 * - `virtual:joveworks-domains/editor` — their `editor.tsx`, for the editor
 *   route only, so the published-NodeBook viewer never carries a canvas.
 * - `virtual:joveworks-domains/catalogues` — their catalogue files, as text.
 *   A module of their own: the viewer's bundle guard refuses any catalogue.
 * - `virtual:joveworks-domains/samples` — their sample NodeBooks, with each
 *   one's `.sample.json` and the domain's `translations.json`.
 *
 * Adding or removing a file under `domains/` while the dev server runs
 * reloads the page with the new set; editing one hot-reloads as usual.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, ViteDevServer } from 'vite';

export const DOMAINS_ROOT = fileURLToPath(new URL('../../domains/', import.meta.url));

type Env = Readonly<Record<string, string | undefined>>;

/**
 * The domain folders a build includes: those `JOVEWORKS_DOMAINS` names (else
 * every folder, alphabetically), together with every domain they require.
 */
export function selectedDomains(env: Env = process.env, root: string = DOMAINS_ROOT): readonly string[] {
  const present = readdirSync(root)
    .filter((name) => statSync(join(root, name)).isDirectory())
    .sort();
  const listed = env['JOVEWORKS_DOMAINS']?.trim();
  let names: readonly string[];
  if (listed === undefined || listed === '') {
    names = present.filter((name) => name !== 'examples' || env['VITE_EXAMPLE_CATALOGUES'] === 'on');
  } else {
    names = [...new Set(listed.split(',').map((name) => name.trim()).filter((name) => name !== ''))];
    const missing = names.filter((name) => !present.includes(name));
    if (missing.length > 0) {
      throw new Error(
        `JOVEWORKS_DOMAINS names ${missing.map((name) => `'${name}'`).join(', ')}, which domains/ does not have ` +
          `(it has ${present.map((name) => `'${name}'`).join(', ')})`,
      );
    }
  }
  return withRequirements(names, present, (domain) => domainRequires(root, domain));
}

/** A domain's `requires` in its `domain.json`: the domains it is built on. None without one. */
function domainRequires(root: string, domain: string): readonly string[] {
  const path = join(root, domain, 'domain.json');
  if (!existsSync(path)) return [];
  const requires: unknown = (JSON.parse(readFileSync(path, 'utf8')) as { readonly requires?: unknown }).requires;
  if (requires === undefined) return [];
  if (!Array.isArray(requires) || !requires.every((name): name is string => typeof name === 'string')) {
    throw new Error(`domains/${domain}/domain.json: 'requires' must be a list of domain folder names`);
  }
  return requires;
}

/**
 * The chosen domains with what they require, as installing a package brings
 * its dependencies: a domain built on another — the shafts on the stresses'
 * formulas — pulls it in, whether or not the list named it. Each comes after
 * the domains it requires, so their kinds and catalogues are registered
 * first; otherwise the chosen order holds. A requirement with no folder, or
 * domains requiring each other round in a circle, stop the build.
 */
export function withRequirements(
  chosen: readonly string[],
  present: readonly string[],
  requiresOf: (domain: string) => readonly string[],
): readonly string[] {
  const ordered: string[] = [];
  const visiting: string[] = [];
  const visit = (domain: string): void => {
    if (ordered.includes(domain)) return;
    if (visiting.includes(domain)) {
      const cycle = [...visiting.slice(visiting.indexOf(domain)), domain];
      throw new Error(`the domains ${cycle.map((name) => `'${name}'`).join(' → ')} require each other in a circle`);
    }
    visiting.push(domain);
    for (const required of requiresOf(domain)) {
      if (!present.includes(required)) {
        throw new Error(`the '${domain}' domain requires '${required}', which domains/ does not have`);
      }
      visit(required);
    }
    visiting.pop();
    ordered.push(domain);
  };
  for (const domain of chosen) visit(domain);
  return ordered;
}

/** The files of `folder` (relative to one domain) whose names match `pattern`, as absolute paths. */
function filesIn(domain: string, folder: string, pattern: RegExp): readonly string[] {
  const directory = join(DOMAINS_ROOT, domain, folder);
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => pattern.test(name))
    .sort()
    .map((name) => join(directory, name));
}

const ID = 'virtual:joveworks-domains';
/** `${ENTER}<folder>` tells the registries whose files load next (`enterDomain` in the schema); `${ENTER}` alone, nobody's. */
const ENTER = `${ID}/enter/`;
const MODULES = [ID, `${ID}/kernel`, `${ID}/editor`, `${ID}/catalogues`, `${ID}/samples`] as const;

function moduleSource(id: (typeof MODULES)[number], domains: readonly string[]): string {
  const at = (path: string): string => JSON.stringify(path);
  const raw = (path: string): string => JSON.stringify(`${path}?raw`);
  const entry = (domain: string, name: string): readonly string[] => {
    const path = join(DOMAINS_ROOT, domain, name);
    return existsSync(path) ? [path] : [];
  };
  // Each domain's files after a module naming its folder, so the registries
  // can tell whose code is registering; ES modules run their imports in
  // order. Nobody's, once they are all in.
  const entered = (files: (domain: string) => readonly string[]): string =>
    [
      ...domains.flatMap((domain) => {
        const paths = files(domain);
        return paths.length === 0 ? [] : [`import ${at(`${ENTER}${domain}`)};`, ...paths.map((path) => `import ${at(path)};`)];
      }),
      `import ${at(ENTER)};`,
    ].join('\n');
  if (id === ID) {
    return `${entered((domain) => [...entry(domain, 'kernel.ts'), ...entry(domain, 'present.tsx')])}\nexport const DOMAINS = ${JSON.stringify(domains)};`;
  }
  if (id === `${ID}/kernel`) return `${entered((domain) => entry(domain, 'kernel.ts'))}\nexport {};`;
  if (id === `${ID}/editor`) return `${entered((domain) => entry(domain, 'editor.tsx'))}\nexport {};`;
  if (id === `${ID}/catalogues`) {
    const files = domains.flatMap((domain) =>
      filesIn(domain, 'catalogues', /\.(?:json|ya?ml)$/u).map((path) => ({ domain, path })),
    );
    return [
      ...files.map(({ path }, i) => `import c${i} from ${raw(path)};`),
      `export default [${files
        .map(({ domain, path }, i) => `{ domain: ${at(domain)}, path: ${at(path)}, format: ${at(path.endsWith('.json') ? 'json' : 'yaml')}, text: c${i} }`)
        .join(', ')}];`,
    ].join('\n');
  }
  const samples = domains.flatMap((domain) =>
    filesIn(domain, 'samples', /\.nodebook\.json$/u).map((path) => {
      const sidecar = path.replace(/\.nodebook\.json$/u, '.sample.json');
      const translations = join(DOMAINS_ROOT, domain, 'samples', 'translations.json');
      return {
        domain,
        id: basename(path, '.nodebook.json'),
        path,
        sidecar: existsSync(sidecar) ? sidecar : undefined,
        translations: existsSync(translations) ? translations : undefined,
      };
    }),
  );
  // Each domain's optional `domain.json` (its display name), for the Examples
  // menu's headings. Listed for every chosen domain, in build order, so the
  // menu can follow `JOVEWORKS_DOMAINS`.
  const described = domains.map((domain) => {
    const path = join(DOMAINS_ROOT, domain, 'domain.json');
    return { domain, path: existsSync(path) ? path : undefined };
  });
  return [
    ...described.flatMap(({ path }, i) => (path === undefined ? [] : [`import d${i} from ${raw(path)};`])),
    `export const domains = [${described
      .map(({ domain, path }, i) => `{ domain: ${at(domain)}, description: ${path === undefined ? 'undefined' : `d${i}`} }`)
      .join(', ')}];`,
    ...samples.flatMap((sample, i) => [
      `import n${i} from ${raw(sample.path)};`,
      ...(sample.sidecar === undefined ? [] : [`import s${i} from ${raw(sample.sidecar)};`]),
      ...(sample.translations === undefined ? [] : [`import t${i} from ${raw(sample.translations)};`]),
    ]),
    `export default [${samples
      .map(
        (sample, i) =>
          `{ domain: ${at(sample.domain)}, id: ${at(sample.id)}, notebook: n${i}, sample: ${sample.sidecar === undefined ? 'undefined' : `s${i}`}, translations: ${sample.translations === undefined ? 'undefined' : `t${i}`} }`,
      )
      .join(', ')}];`,
  ].join('\n');
}

/**
 * The plugin. `env` is read once, when the config loads — pass one
 * explicitly where the process environment is not the build's (the tests).
 */
export function domainsPlugin(env: Env = process.env): Plugin {
  const domains = selectedDomains(env);
  return {
    name: 'joveworks-domains',
    resolveId(id) {
      return (MODULES as readonly string[]).includes(id) || id.startsWith(ENTER) ? `\0${id}` : undefined;
    },
    load(id) {
      if (!id.startsWith('\0')) return undefined;
      const name = id.slice(1);
      if (name.startsWith(ENTER)) {
        const folder = name.slice(ENTER.length);
        return `import { enterDomain } from '@joveworks/schema';\nenterDomain(${folder === '' ? 'undefined' : JSON.stringify(folder)});`;
      }
      return (MODULES as readonly string[]).includes(name) ? moduleSource(name as (typeof MODULES)[number], domains) : undefined;
    },
    configureServer(server: ViteDevServer) {
      server.watcher.add(DOMAINS_ROOT);
      const changed = (path: string): void => {
        if (!path.startsWith(DOMAINS_ROOT)) return;
        for (const name of MODULES) {
          const module = server.moduleGraph.getModuleById(`\0${name}`);
          if (module !== undefined) server.moduleGraph.invalidateModule(module);
        }
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', changed);
      server.watcher.on('unlink', changed);
    },
  };
}

/**
 * How a bundle resolves a domain's imports. A domain is a folder, not a
 * workspace package, so nothing links `@joveworks/*` into it: these point
 * them at the packages themselves — the same files an app's own imports
 * reach through its workspace links, so a domain and the core share one
 * module, and one registry, rather than each loading a copy. The editor's
 * API for a domain's React code (`@joveworks/editor/present`, `/canvas`)
 * resolves the same way, and React and React Flow are deduplicated to the
 * app's own copy: two Reacts in one page would break every hook.
 */
export function domainResolution(): { readonly alias: Record<string, string>; readonly dedupe: string[] } {
  const packages = fileURLToPath(new URL('../', import.meta.url));
  return {
    alias: {
      '@joveworks/editor/present': join(packages, 'editor/src/domain-present-api.ts'),
      '@joveworks/editor/canvas': join(packages, 'editor/src/domain-canvas-api.ts'),
      ...Object.fromEntries(['units', 'schema', 'kernel', 'nodes'].map((name) => [`@joveworks/${name}`, join(packages, name)])),
    },
    dedupe: ['react', 'react-dom', '@xyflow/react'],
  };
}
