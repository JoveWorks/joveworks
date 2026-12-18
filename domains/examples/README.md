# Examples domain

Public example catalogues, with no code. They show what JoveWorks does
outside machine design and are what the documentation's worked examples
use. Included in a build only when `JOVEWORKS_DOMAINS` names `examples` (or,
with it unset, when `VITE_EXAMPLE_CATALOGUES=on`).

| Catalogue | Covers |
|---|---|
| `photography.json` | Thin lens, depth of field, sensor formats, exposure, flash, macro and diffraction; cites `books/photography.html` |
| `machining.json` | Cutting speed, feed, material-removal rate, cutting power and torque |
| `basic-mechanics.json` | Stress and strain, Hooke's law, thermal strain, bar elongation and simple section properties |
| `running.yaml` | Pace, race-time projection, route grade and climbing rate; the example of a catalogue written in YAML |
| `tables-demo.json` | A catalogue table to pick rows from |

The sample NodeBooks built on these catalogues are still defined in the
editor (`packages/editor/src/model/samples.ts`); moving the photography ones
into a domain of their own is on the [roadmap](../../ROADMAP.md).
