# @joveworks/docs-site

The user documentation, built with VitePress and served at `/docs/` beside the
editor. Every **?** in the app links into it.

```sh
pnpm docs:dev       # from the repository root
pnpm docs:build
```

- `docs/guide/`: how to use JoveWorks. `node-reference.md` has an entry per
  node kind, and the editor's help links point at its headings, so renaming
  a heading breaks a link.
- `docs/examples/`: worked studies, each matching a sample in the editor.
- `docs/.vitepress/config.ts`: navigation and sidebar.
- `docs/.vitepress/books.ts`: publishes each included domain's `books/` under
  `/docs/books/`, so formula nodes can link into the book they cite.

The build fails on a dead link. Link to repository files (README, HOSTING) by
their GitHub URL, since only this folder is published. The YAML catalogue
examples in the catalogue guides are loaded by `test/catalogue-docs.test.ts`.
