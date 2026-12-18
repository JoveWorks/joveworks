# @joveworks/catalogue-author

A small browser app for writing a formula catalogue without editing YAML.
It ships with every deployment at `/author/`.

```sh
pnpm author:dev     # from the repository root
```

It opens a catalogue file or starts an empty one, edits its formulas through
forms (ports, units, citation, status, translations), checks every record as
it changes, and exports only once the catalogue passes. It reads and writes
through `@joveworks/schema`, so what it writes is exactly what the editor
loads, and it never uploads anything.

- `src/model/draft.ts`: the editable draft, which may be incomplete, and its
  conversion to and from a real `Catalogue`.
- `src/model/validation.ts`: the checks shown while editing.
- `src/components/`: the forms.

What the forms do not yet cover (several outputs on one formula, lookup
formulas, tables) is written by hand; see the
[catalogue reference](../docs-site/docs/guide/catalogue-reference.md).
