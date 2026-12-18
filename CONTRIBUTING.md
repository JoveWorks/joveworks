# Contributing to JoveWorks

This is for anyone changing JoveWorks itself: the editor, the kernel, the
documentation, or a domain. If you only want to run JoveWorks for a course,
[README.md](README.md) and [HOSTING.md](HOSTING.md) are enough. Coding agents
also follow [AGENTS.md](AGENTS.md), which adds rules on top of this file.

## Before you change anything

**Textbook content must not enter this repository.** The engine is MIT and
public; the Roloff & Matek formula catalogue is not redistributable and lives
in a separate private repository. Never paste a real R&M expression into
code, tests, fixtures, issues or commit messages. Tests use invented formulas
(`y = a*b + c`) or the public example catalogues.

**Saved NodeBooks and published catalogues must keep opening.** Hundreds of
students hold files nobody can reach in to rewrite. Grow a format by adding
optional fields whose absence means the old behaviour. Renaming, removing or
changing the meaning of a persisted field needs a schema version bump and a
migration step with a fixture; see
[ARCHITECTURE.md § Compatibility](ARCHITECTURE.md#compatibility).

**Some questions are settled.** The kernel evaluates forwards only, with no
solver and no computer algebra; units are canonical inside (mm, N, s, rad, K)
and an undeclared unit is an error; expressions are parsed, never passed to
`eval`. [OVERVIEW.md](OVERVIEW.md) explains why. Raise a disagreement as an
issue before writing code against it.

## Setup

You need Node 22 or later and pnpm 11 (the version is pinned in
`package.json`; `corepack enable` picks it up).

```sh
pnpm install
pnpm dev        # the editor, at http://localhost:5173/, with the example domains
```

| Command | What it does |
|---|---|
| `pnpm dev` | The editor with hot reload |
| `pnpm docs:dev` | The documentation site (VitePress) |
| `pnpm author:dev` | The catalogue-author app |
| `pnpm dev:all` | All three at once |
| `pnpm build` | `tsc -b` over every package and domain. Also enforces the dependency direction: importing a package that is not in the importer's `dependencies` fails here |
| `pnpm test` | Vitest, once. `pnpm test:watch` keeps it running |
| `pnpm build:bundle` | The complete static site in `packages/editor/build/`, as a release builds it. Its settings are in [HOSTING.md](HOSTING.md) |
| `pnpm slides:dev` | The seminar deck (Slidev, `docs/slides/`), at http://localhost:3030/. Its live slides embed the public site; `VITE_JOVEWORKS_URL=http://localhost:5173` embeds `pnpm dev` instead |
| `pnpm build:site` | `build:bundle` plus the deck at `/slidev/`: the public site as Netlify builds it |

Before you push, `pnpm build && pnpm test` must pass; CI runs the same two
commands on every push and pull request to `main`.

## Where things are

| Path | What |
|---|---|
| `packages/units/` | Units, dimension algebra, quantity parsing and formatting |
| `packages/schema/` | The data contract: formulas, catalogues, documents, their parsers and migrations |
| `packages/kernel/` | Expression parsing and evaluation, graph evaluation, sweeps, analysis |
| `packages/nodes/` | The base node library that every deployment has |
| `packages/editor/` | The React app: canvas, NodeBook panel, figures, file handling |
| `packages/docs-site/` | The user documentation, served at `/docs/` |
| `packages/catalogue-author/` | The browser app for writing catalogues, served at `/author/` |
| `domains/` | Subject-specific content: catalogues, books, samples, and optional code |
| `test/` | Tests that cross packages, including the catalogue-gated ones |
| `tools/` | The screenshot script, and the retired Python extraction scripts |

[ARCHITECTURE.md](ARCHITECTURE.md) explains how these fit together and why
the layering is strict.

## Tests

Tests are Vitest, next to the code they test (`foo.ts` → `foo.test.ts`), and
run against source, so no build is needed first. When fixing a bug, write the
test that fails before the fix.

A few tests check against the private catalogue and skip when it is absent,
which is the normal state outside the course team. To run them, point
`JOVEWORKS_CATALOGUE` at a catalogue file:

```sh
JOVEWORKS_CATALOGUE=/path/to/catalogue.yaml pnpm test
```

## Documentation

- **User-facing** documentation (how to do something in the app) goes in the
  docs site, `packages/docs-site/docs/`. Each node kind has an entry in
  `guide/node-reference.md`.
- **Design reasoning** goes in a comment at the code it explains. There is no
  decisions log; a reader of the code should find the why beside the what.
- **Top-level files** cover the project as a whole: README for course staff,
  OVERVIEW for the design, ARCHITECTURE for the code, HOSTING for deployment,
  ROADMAP for what is open.

The README screenshots are generated, not hand-made. After a visible change,
regenerate them:

```sh
node tools/screenshots/screenshot.ts                                   # docs/images/editor-overview.png
node tools/screenshots/screenshot.ts --example aperture-decision \
  --out docs/images/photography-domain.png
```

The script builds the editor, opens the example in light and dark mode and
joins the two along a diagonal. It uses Playwright's Chromium; install it
once with `pnpm exec playwright-core install chromium`.

## Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org/):
`type(scope): subject`, with the subject saying what the change does for its
reader.

- `feat`, `fix`, `perf`, `refactor` and `docs` appear in the changelog;
  `test`, `build`, `ci`, `chore` and `style` do not.
- The scope is the package when one package is affected (`schema`, `units`,
  `kernel`, `nodes`, `editor`, `tools`); leave it out for a change across the
  repository.
- Mark a breaking change with `!` (`feat(schema)!: …`) or a
  `BREAKING CHANGE:` footer.

The changelog and version numbers are generated from these messages, so the
type matters.

## Branches and releases

- `main` is the development branch. Work lands there, directly or by pull
  request.
- `production` is a deployment pointer, not a branch to work on: a school
  deploys it. Only the release workflow moves it.
- A release is cut from `main` by the **Release** GitHub workflow, or
  `./release.sh [patch|minor]`, which starts it. The workflow bumps the
  version, writes `CHANGELOG.md`, tags, fast-forwards `production`, and
  attaches the stable bundle zip to a GitHub release.

A school running its own fork contributes back as described in
[HOSTING.md § Contributing changes back](HOSTING.md#contributing-changes-back).
