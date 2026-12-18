# Architecture

How the code is organised, how a value travels from a catalogue file to a
figure in a NodeBook, and which rules hold the structure together. For what
JoveWorks is and why it works this way, read [OVERVIEW.md](OVERVIEW.md) first;
for setup and conventions, [CONTRIBUTING.md](CONTRIBUTING.md).

This page names the files that carry the design. The reasoning for a
particular choice lives in a comment at that file, not here.

## Layers

```
                 units          dimensions, unit parsing, formatting
                   │
                 schema         the file formats: catalogues, documents,
                   │            their parsers, hashes and migrations
          ┌────────┼────────┐
        nodes    kernel     │   base formula library  /  expressions, graph
          │        │        │   typing, evaluation, sweeps, analysis
          └────┬───┴────┐   │
             editor   catalogue-author
               │
        domains/<name>  (kernel part: units, schema, kernel only;
                         editor part: also the editor's domain API)
```

A package can import only the workspace packages its `package.json` lists
as dependencies: pnpm installs each package's dependencies in isolation, so
any other import fails to resolve and `pnpm build` (`tsc -b`) reports it.
`test/project-references.test.ts` checks that this enforcement still holds.
A domain is a folder rather than a package, and the `paths` in its
`tsconfig.json` are the only packages it can reach. The rule the layering protects: **nothing below the
editor knows about React, the browser, or any domain.** The kernel can be
tested, and a NodeBook evaluated, with no interface at all.

| Package | Owns | Start reading at |
|---|---|---|
| `units` | The five base dimensions (force, length, time, angle, temperature), unit symbols and prefixes, parsing `250 kW`, number formatting | `dimension.ts`, `convert.ts` |
| `schema` | What a catalogue or NodeBook may contain, how it is read from untrusted JSON/YAML and written back, content hashes, version migrations | `document.ts`, `formula.ts`, `migration.ts` |
| `kernel` | Expression parsing and compiling, the graph's typing and connection rules, evaluation over sweeps, the analysis maths (selection, Pareto, statistics, reliability) | `graph.ts`, `evaluate.ts`, `series.ts` |
| `nodes` | The base library every deployment has: arithmetic, trig, rounding, ISO 286 fits, general mechanics | `operations.ts` |
| `editor` | The React app: canvas, NodeBook panel, figures, files | `App.tsx`, `model/analysis.tsx`, `present/ResultView.tsx` |
| `catalogue-author` | A separate small app for writing catalogue files in the browser | `src/` |
| `docs-site` | The VitePress user documentation, plus each domain's HTML book | `docs/guide/` |

## Two files: a catalogue and a NodeBook

Everything the app reads comes in one of two files, both defined in `schema`.

A **catalogue** (`formula.ts`, `table.ts`) is a library: formula records and
tables. A formula carries its expression, typed ports with units and valid
ranges, a citation, a status (`verified`, `unverified`, `quarantined`), and
optionally `appliesWhen` and `variantOf`. A quarantined formula is listed but
refuses to evaluate.

A **NodeBook** (`document.ts`, type `GraphDocument`) is a graph: nodes,
edges between their ports, and frames. It never contains a formula. A formula
node holds a `FormulaRef` (id, version and content hash), and `matchRef`
finds it in whatever catalogues are loaded. A changed hash means the catalogue
moved under the document; the editor says so and offers the update rather
than recomputing silently. This is what lets a NodeBook be handed in or
shared without carrying restricted content.

Section frames on the canvas are the NodeBook's sections. There is no
separate report document: the notebook panel is a view computed from the
frames and the outputs inside them.

## From graph to figure

```
 catalogue text ─┐
                 ├─ schema: migrate, parse ──▶ Catalogue[], GraphDocument
 NodeBook text ──┘                                     │
                                       kernel: resolveGraph (graph.ts)
                                       types every port, binds generic
                                       dimensions, orders the nodes
                                                       │
                                       kernel: evaluateDocument (evaluate.ts)
                                       one pass in topological order;
                                       every value is a series over axes
                                                       │
                                               OutputResult[]
                                                       │
                       editor: present/ draws each result; the notebook
                       panel arranges them by frame
```

**Resolution** (`resolveGraph`) answers "is this graph well-formed?" before
any number is computed: each port's dimension, generic variables such as `$A`
bound per node instance, and a topological order. `canConnect` uses the same
rules when a wire is dropped, so a force cannot reach a length input and a
wire that would close a cycle never attaches. There is no solver: evaluation
is one forward pass.

**Evaluation** (`evaluateDocument`) walks that order once. Each node kind has
its own rule; formula and closure nodes run expressions compiled once from an
AST (`parse.ts` → `compile.ts`), never through `eval`. Values are canonical
(mm, N, s, rad, K) inside the kernel; conversion to and from display units
happens only at the edges (`units/convert.ts`, `editor/model/quantity.ts`).

**The editor never evaluates the raw document.** A graph being built is
mostly incomplete, so `model/analysis.tsx` runs the kernel, reads which nodes
failed, and retries with them set aside. Every node view reads its state
(`ok`, `incomplete`, `quarantined`, `blocked`, `error`) and its problem text
from that one `analyse()` result.

### Sweeps are the value model

Every value the kernel carries is a series over zero or more **axes**
(`series.ts`). A scalar is the zero-axis case. A range input introduces an
axis identified by its node; values that vary along the same axis line up,
and values along different axes broadcast into a grid. That union rule is the
only rule, so adding a second range to a finished graph changes nothing
downstream except the shape of the answer. A study past `MAX_GRID` (a million
cells) is refused rather than freezing the browser.

Ranges come in a fixed set of kinds (`schema/value.ts`): linear,
logarithmic, list, Renard series, table column and categorical list. Monte
Carlo generators add a trial axis of random samples, seeded from the
document and node ids so a replay draws the same numbers (`random.ts`).

### Marking a design

A marked candidate is a coordinate per axis (`d = 40 mm`), not a row index
(`kernel/candidates.ts`). Every figure resolves the document's marks against
its own axes through one resolver (`editor/present/marks.ts`), which is why
candidate A is the same design on the plot, the table, the feasibility map
and the Pareto front, and still the same design after a range is resampled.

## The editor

`App.tsx` owns the document, the loaded catalogues and the undo history, and
lays out palette, canvas and notebook. Below it:

| Folder | Holds | Rule |
|---|---|---|
| `model/` | Pure functions over the document: every edit (`document.ts`), analysis, layout, undo, samples, plot inference | No rendering, so it is tested without a DOM |
| `canvas/` | React Flow node views, wires, the quick-add and context menus, the value editor | A node's values are edited on the node; there is no properties panel |
| `present/` | Figures and cards that draw an `OutputResult`: plots, feasibility, Pareto, distributions, reliability, best design | Reads no document, node or catalogue, so the panel, print and any other view of a NodeBook draw the same report |
| `notebook/` | The NodeBook panel: sections from frames, exposed sliders, editing around the figures | Wraps `present/`, never reimplements it |
| `io/`, `files/` | File open/save, autosave, catalogue cache, recent list; the File node's readers (image EXIF so far) | The only code that touches storage |
| `cloud/`, `hub/`, `viewer/` | The client for JoveWorks Hub, a sharing and publishing service that is work in progress | Left out of builds unless `VITE_CLOUD=hub` |
| `palette/`, `tutorial/`, `settings/`, `analytics/` | What their names say | Analytics is a closed event list that carries no graph content |

All styling is in `styles.css`, including the dark theme and the print rules
the PDF export relies on.

## Domains

A domain is a folder under `domains/` holding everything specific to one
subject: `catalogues/` (JSON or YAML), `books/` (the HTML book the
catalogues cite), `samples/` (NodeBooks offered under Help → Examples), and
optionally code. A build includes the domains named in `JOVEWORKS_DOMAINS`
(`packages/editor/domain-selection.ts`), and nothing of the others.

Data-only domains need no code and no build knowledge; the catalogues and
samples are found by glob. A domain with code has up to three entry points,
loaded at build time through virtual modules, never fetched at runtime:

| Entry | Imports from | Registers |
|---|---|---|
| `kernel.ts` | units, schema, kernel | New node, output and port kinds in the formats (`schema/src/domain.ts`), and their typing and evaluation (`kernel/src/domain.ts`) |
| `present.tsx` | the editor's `@joveworks/editor/present` API | How the domain's results are drawn; kept apart from `editor.tsx` so a read-only view of a NodeBook needs no canvas code |
| `editor.tsx` | the editor's `@joveworks/editor/canvas` API | Canvas views, palette entries, quick-add (`editor/src/domain/registry.tsx`) |

A domain's kinds join the core unions (`GraphNode`, `Output`, `Port`) by
TypeScript declaration merging, so the core files never name a domain kind.
Every kind, catalogue id, formula id, sample id and book name belongs to one
domain, and a second domain claiming the same one is refused with an error
naming both. A school
that wants different shafts copies the folder under a new name rather than
editing it.

[`domains/shafts/`](domains/shafts/) is the worked example of a domain with
code: loads, supports, a beam solver, the shaft drawing, and their tests.
[`domains/README.md`](domains/README.md) is the guide to writing one.

## Compatibility

Students keep NodeBooks and cached catalogues that nobody can update for them,
so files written today must open in every later build.

- Both formats carry an integer schema version (`schema/src/version.ts`).
  A file is migrated step by step (`migration.ts`) before it is parsed.
- The parsers ignore unknown keys. A change that only **adds an optional
  field**, whose absence means the old behaviour, needs no version bump, and
  an older build still opens the newer file.
- A new node, output or port kind is not forward-compatible: an older build
  refuses that document and says it came from a newer JoveWorks.
- Renaming, removing or changing the meaning of a persisted field needs a
  version bump, a migration step, and a fixture under
  `packages/schema/fixtures/documents/` that the migration is tested against.
- A non-additive catalogue change also needs the build that reads it to ship
  before any catalogue in the new version is published.

## Tests

Tests run against source through the aliases in `vitest.config.ts`, so no
build is needed first. Unit tests sit beside their module. `test/` holds the
tests that cross packages: end-to-end evaluation of the base nodes, the
project-reference check that keeps the layering honest, and the tests that
need the private catalogue (`JOVEWORKS_CATALOGUE`), which skip without it.
Kernel tests build their graphs from invented formulas in
`kernel/src/invented.fixtures.ts`, through the real parser.
