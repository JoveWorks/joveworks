# Tools

Scripts that are not part of the app.

## `screenshots/screenshot.ts`

Regenerates the README screenshots: builds the editor, opens an example in
light and dark mode, and joins the two along a diagonal. Usage and options
are in the file's header; [CONTRIBUTING.md](../CONTRIBUTING.md#documentation)
lists the commands for the current images.

## `extract/`

Python scripts that seeded the earliest catalogue records from the course's
earlier Python code, reading it with the standard library's `ast` module and
never executing it. They are kept for provenance and are not run any more:
catalogue data is maintained by hand in the private catalogue repository.
`iso286_public.py` generated `packages/nodes/src/iso286-data.ts` from public
ISO 286 tables.
