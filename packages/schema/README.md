# @joveworks/schema

The file formats: what a catalogue and a NodeBook may contain, how they are
read from untrusted text and written back. No evaluation happens here.

| Entry point | Does |
|---|---|
| `loadCatalogue(text, format)` / `saveCatalogue` | A catalogue file (JSON or YAML) ↔ `Catalogue` |
| `loadDocument(text)` / `saveDocument` | A NodeBook file ↔ `GraphDocument` |

Where to look:

- `formula.ts`, `table.ts`, `port.ts`: what a catalogue record can carry, and
  `FormulaRef`, the id + version + hash a document uses to point at a formula
  without containing it.
- `document.ts`: every node kind, output kind and frame of a NodeBook. The
  largest file here, and the one to change when adding a kind.
- `value.ts`: what an input can hold, including every range kind.
- `version.ts`, `migration.ts`: schema versions and the step-by-step upgrade
  a file walks before it is parsed. `fixtures/documents/` holds a saved
  document per version that the migrations are tested against.
- `domain.ts`: how a domain adds node, output and port kinds (see
  [domains/README.md](../../domains/README.md)).
- `json.ts`: the small readers every parser is built from. A parser reports
  the dotted path of the field it refuses.

**Every change here is a change to files students keep.** Read
[ARCHITECTURE.md § Compatibility](../../ARCHITECTURE.md#compatibility) before
touching a persisted field.
