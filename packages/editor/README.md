# @joveworks/editor

The JoveWorks app: React 19, React Flow for the canvas, Observable Plot and
KaTeX for figures and equations. Desktop only.

```sh
pnpm dev            # from the repository root
```

| Folder | Holds |
|---|---|
| `src/App.tsx` | The shell: document, catalogues, undo history, menus, panel layout |
| `src/model/` | Pure logic over the document: edits, `analyse()`, layout, plot inference, samples, Jupyter export |
| `src/canvas/` | Node views, wires, menus, the value editor where sweeps are set |
| `src/present/` | Figures and cards that draw an evaluated result and read nothing else |
| `src/notebook/` | The NodeBook panel and PDF export |
| `src/io/`, `src/files/` | Save, open, autosave, catalogue cache; readers for the File node |
| `src/domain/` | The registry a domain's `editor.tsx` and `present.tsx` add to |
| `src/cloud/`, `src/hub/`, `src/viewer/` | The JoveWorks Hub client: work in progress, left out unless `VITE_CLOUD=hub` |
| `domain-selection.ts` | Which domains a build includes, and the Vite plugin that loads them |

[ARCHITECTURE.md](../../ARCHITECTURE.md) explains how these fit together.

Two rules the structure keeps:

- **Values are edited on the node.** There is no properties panel.
- **A NodeBook never shows an expression** unless the student places an
  Equation output. `notebook/Notebook.expressions.test.tsx` guards this.

All styling is in `src/styles.css`, including dark mode and the print rules.
To see the app without running the dev server, use
`tools/screenshots/screenshot.ts`.
