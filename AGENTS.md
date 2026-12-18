# AGENTS.md

Rules for coding agents working in this repository. They add to
[CONTRIBUTING.md](CONTRIBUTING.md), which covers setup, commands, tests and
commit conventions for everyone; read it too.

## Read first

- [OVERVIEW.md](OVERVIEW.md): what JoveWorks is and why it works this way.
- [ARCHITECTURE.md](ARCHITECTURE.md): the packages, the evaluation pipeline,
  domains and the compatibility rules.
- [ROADMAP.md](ROADMAP.md): open questions. An item there is undecided; do
  not settle it in code without asking.

## Restricted content

This repository is MIT and public. Roloff & Matek (R&M) formula content is
restricted and lives only in the separate private catalogue repository.

- Never add, paste, log or publish a real R&M expression in this repository,
  its tests, generated files, issues, commit messages or any external output,
  unless the user explicitly asks.
- Never use a real R&M formula as a test fixture. Use invented formulas such
  as `y = a*b + c`, or the public example catalogues.
- Restricted content never goes in a domain: everything in `domains/` is sent
  to every visitor of a deployment that includes it.
- The Python scripts in `tools/extract/` seeded the earliest catalogue
  records and are kept for provenance only. They are not how catalogue data
  is produced now (it is maintained by hand in the private repository), and
  they must never import or execute the old course code they read.
- The course's earlier Python code is reference material for transcription
  only. Do not reuse its architecture, its SymPy symbol layer, its unit-tag
  convention or its helpers.

## Formula content

R&M is the authority. If a formula, unit tag, defect or meaning is
ambiguous, stop and ask the user rather than guessing. Do not silently fix a
known source defect, and do not silently carry one forward.

Golden values establish faithful transcription, not correctness. A formula
without a reference result stays `unverified`; keep a quarantine until its
content question is signed off.

## Invariants

These are decided. Changing one is a product decision for the user, not an
implementation detail. [ARCHITECTURE.md](ARCHITECTURE.md) explains each.

- **Layering.** `units → schema → kernel/nodes → editor`, with domains
  beside the editor. No React or browser code below the editor, and nothing
  in the core packages names a domain. `pnpm build` enforces the direction.
- **Forward evaluation only.** No solver, no computer algebra, no iteration
  to hit a target. Cycles are rejected when the wire is made. Rearranged
  forms are catalogue data (`variantOf`).
- **Expressions are parsed, never executed.** Strings parse to an AST and
  compile to closures. Never use `eval` or `new Function`.
- **Units.** Canonical inside: `mm`, `N`, `s`, `rad`, `K`; mass is tonnes and
  density `t/mm³`. Convert only at boundaries. An undeclared unit is an
  error. Dimension checking cannot catch a scale error, so check conversions
  by hand.
- **Angles** are a dimension, stored in radians and shown in degrees.
- **Dimensions are port types**, checked when a wire is made. Ports are
  numeric with a dimension, categorical with an enumerated set, or generic
  (`$A`, `$A*$B`).
- **Sweeps** use only the defined range kinds; values carry labelled axes and
  broadcast into grids. Do not add ad hoc stepping.
- **Formula metadata is load-bearing.** Applicability belongs in
  `appliesWhen`, not in expression conditionals. Valid ranges, status and
  citations are data, not decoration.
- **Documents reference formulas** by id, version and content hash, and
  never embed a formula body. The NodeBook is a view of the graph's frames,
  not a second document.
- **The editor is desktop-only.** Keep the palette / canvas / NodeBook
  layout. Values are edited on the node; do not add a properties panel or
  inspector without an explicit product decision.

## Compatibility

Hundreds of students hold NodeBooks and cached catalogues nobody can rewrite
for them. Follow [ARCHITECTURE.md § Compatibility](ARCHITECTURE.md#compatibility):

- Grow a format by adding optional fields whose absence means the old
  behaviour.
- Never rename, remove or change the meaning of a persisted field without a
  `DOCUMENT_SCHEMA_VERSION` bump, a step in
  `packages/schema/src/migration.ts`, and a fixture under
  `packages/schema/fixtures/documents/`.
- A non-additive catalogue change (`CATALOGUE_SCHEMA_VERSION`,
  `CATALOGUE_MIGRATIONS`) needs the user's decision first: the build that
  reads it must ship before any catalogue in that version is published.

## Working rules

- Work on `main` unless the task gives you a worktree. Never develop on or
  push to `production`; only the release workflow moves it. Do not discard
  or overwrite unrelated working-tree changes.
- Do not start, stop or drive `pnpm dev`. The user runs the editor and checks
  it in the browser; report what they should verify. To see the editor
  yourself, use `tools/screenshots/screenshot.ts`, which captures a
  production build.
- Validate with `pnpm build && pnpm test`. Tests that need the private
  catalogue skip without `JOVEWORKS_CATALOGUE`; that is expected.
- Keep rationale in a comment at the code it explains. Do not add plan,
  decision or process documents, and do not cite ROADMAP item numbers in
  code: items are renumbered and removed when they are done.
- JoveWorks Hub (the `cloud/`, `hub/` and `viewer/` code) is work in
  progress and not working. Do not extend it or document it beyond saying
  so unless asked.

### Worktrees and `node_modules`

A new worktree has no `node_modules`, and pnpm may be unable to write its
global store from a sandbox. For a quick check, symlink the main checkout's
`node_modules` into the worktree. Package links in that install still point
at the main checkout, so React resolution and the project-reference tests
can fail from the worktree: report that shape of failure as an environment
artefact rather than chasing it, and use a proper `pnpm install
--frozen-lockfile` in the worktree before relying on full `pnpm build` and
`pnpm test` results.
