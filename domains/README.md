# Domains

A domain is everything JoveWorks knows about one subject, in one folder. The
engine and editor stay generic; a build includes the domains it is given and
nothing of the others. Copying a domain's folder to another deployment moves
the whole subject.

| Folder | What it is |
|---|---|
| [`examples/`](examples/) | Public example catalogues (machining, running, basic mechanics, a tables demo) and two sample NodeBooks built on them. Data only |
| [`photography/`](photography/) | Lens and exposure formulas, the book they cite, and four sample NodeBooks. The worked example of a domain without code |
| [`tolerances/`](tolerances/) | Tolerance chains: worst-case, RSS and Monte Carlo stack-ups, fits, a toleranced dimension node with ISO 286 and ISO 2768-1 classes, chain views, the book they cite, and a sample bearing stack |
| [`stresses/`](stresses/) | Stress and strength of materials: normal, shear, bending and torsional stress, sections, the equivalent and principal stresses, and Mohr's circle. Required by the shafts and the examples |
| [`shafts/`](shafts/) | Shaft design: load, support and shaft nodes, a beam solver, the shaft drawing. The worked example of a domain with code |

**Restricted content never goes in a domain.** Everything in a domain is
sent to every visitor of a deployment that includes it. A licensed textbook
catalogue belongs in a private fork or a private deployment (see
[HOSTING.md](../HOSTING.md)), never in a public repository.

## Choosing domains

`JOVEWORKS_DOMAINS` names the domains a build includes, comma-separated:

```sh
JOVEWORKS_DOMAINS=examples,photography,shafts,tolerances pnpm build:bundle
```

Unset, every folder is included except `examples`, which then needs
`VITE_EXAMPLE_CATALOGUES=on`. A name with no folder stops the build. Set the
same list for `pnpm dev` and `pnpm test`, so you work against what you
deploy.

A saved NodeBook records the domains its nodes come from; opened in a build
without one of them, it says which it needs.

## A domain without code

Most subjects need nothing but files:

```
domains/your-subject/
  domain.json          its name in the Examples menu (optional)
  catalogues/          formulas and tables, *.json, *.yaml or *.yml
  books/               the HTML book the formulas cite (optional)
  samples/             example NodeBooks offered under Help → Examples (optional)
```

- **Catalogues** are found by glob and loaded at startup. Write them in the
  catalogue author app or by hand; the
  [catalogue reference](../packages/docs-site/docs/guide/catalogue-reference.md)
  lists every field.
- **Books** are published with the documentation at `/docs/books/<name>/`.
  A book is a folder containing `index.html`, or a single `.html` file.
  [HOSTING.md § Adding your course book](../HOSTING.md#adding-your-course-book)
  explains how formulas link into it.
- **`domain.json`** names the domain where students see it: the Examples
  menu lists each domain's samples under that name,
  `{ "name": { "en": "Photography", "nl": "Fotografie" } }`. Without it the
  heading is the folder name. It also lists the domains this one is built
  on, `"requires": ["stresses"]`: a build that includes it includes those
  too, loaded ahead of it, as installing a package installs its
  dependencies. A requirement with no folder, or domains requiring each
  other in a circle, stop the build.
- **Samples** are saved NodeBooks: save one from the editor and rename it
  `<id>.nodebook.json`. A sample is offered only while every formula it uses
  is loaded. Optional files beside it:
  - `<id>.sample.json`: its menu name, a one-line summary, a guided tour,
    `"hidden": true` to keep it out of the menu while `?example=<id>`
    still opens it, and `"order": 1` to place it among the domain's
    samples, lowest first; samples without one follow, by file name (see
    [`photography/samples/`](photography/samples/));
  - `translations.json`, one per domain: `{ "nl": { "English text": "Dutch
    text" } }` for the samples' titles, notes and labels.

## Ownership

Every catalogue id, formula id, sample id, book name and node, output or port
kind belongs to exactly one domain. Two domains claiming the same one are
refused with an error naming both, rather than one silently replacing the
other.

So to change a domain, do not edit it in place in a fork. Copy the folder
under a new name, rename what it owns (its domain constant, such as
`SHAFTS_DOMAIN`, and its catalogue, formula and sample ids), and build the
copy instead of the original. A copy that still calls itself by the
original's name is refused when it loads, naming the constant to change.

## A domain with code

Code is needed only for something a catalogue cannot express: a new kind of
node, output or port, or a formula evaluator other than an expression or a
lookup table. [`shafts/`](shafts/) is the example to read alongside this
section.

### Entry points

A domain has up to three, each found by name at the top of its folder and
imported by the build through virtual modules
(`packages/editor/domain-selection.ts`). Nothing in the core packages imports
a domain.

| File | May import | Loaded | Registers |
|---|---|---|---|
| `kernel.ts` | `@joveworks/units`, `schema`, `kernel` | Everywhere, first | The kinds in the file formats, and their typing and evaluation |
| `present.tsx` | also `@joveworks/editor/present` | Everywhere | How the domain's outputs are drawn |
| `editor.tsx` | also `@joveworks/editor/canvas` | The editor only | Canvas views, palette and quick-add entries |

The split keeps each layer's rule: `kernel.ts` has no React, so documents
with the domain's nodes can be read and evaluated anywhere, and `present.tsx`
has no canvas code, so a read-only view of a NodeBook stays small.

### The formats (`schema`)

A domain's types join the core unions by TypeScript declaration merging, and
its parsers join by registration:

```ts
export const YOUR_DOMAIN = 'your-subject';   // must equal the folder name

declare module '@joveworks/schema' {
  interface DomainNodeTypes {
    gauge: GaugeNode;                         // now part of GraphNode
  }
}

registerDomainNode({
  domain: YOUR_DOMAIN,
  kind: 'gauge',
  parse: (object, path) => ({ /* read your fields */ }),
  serialize: (node) => ({ /* write them back */ }),
});
```

`registerDomainOutput`, `registerDomainPort` and `registerDomainEvaluator`
work the same way, with `DomainOutputTypes` and `DomainPortTypes` to merge
into. The kinds are saved in NodeBooks, so the
[compatibility rules](../ARCHITECTURE.md#compatibility) apply to them as to
the core's: add optional fields, never rename one.

### Typing and evaluation (`kernel`)

`registerKernelNode` says how a node's ports are typed (through a
`ResolveContext`) and how it evaluates; `registerKernelOutput`,
`registerKernelPortKind` and `registerKernelEvaluator` do the same for the
other kinds. A structured port kind (the shafts' `load` and `shaft`) is
carried whole through wires, waypoints and packs by the core; the domain
says only what is inside it. See `packages/kernel/src/domain.ts` for every
field.

### Drawing and editing (`editor`)

`registerEditorOutput` (from `@joveworks/editor/present`) gives an output
kind its name, its required ports and the React component that draws its
result. `registerEditorNode`, `registerEditorEvaluator` and
`registerPaletteGroup` (from `@joveworks/editor/canvas`) give node kinds their
canvas view and their place in the palette. `@joveworks/editor/canvas`
re-exports React Flow, so a domain needs no dependencies of its own.

### Build and test

A domain is a folder, not a package, so it has no `node_modules`. Its
`tsconfig.json` (for `kernel.ts` and what it imports) and
`tsconfig.editor.json` (for the `.tsx` entries) map the `@joveworks/*`
imports with `paths`; copy both from `shafts/` and adjust the `include`
lists. Then add both to the `references` in the root `tsconfig.json`, so
`pnpm build` type-checks the domain.

Tests sit beside the code as `*.test.ts` or `*.test.tsx` and run with the
rest of the suite. A node kind also needs an entry in the docs site's
`guide/node-reference.md`, which its `help` link points into.
