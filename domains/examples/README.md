# Examples domain

Public example catalogues, with no code. They show what JoveWorks does
outside machine design, and several of the documentation's worked examples
use them. Included in a build only when `JOVEWORKS_DOMAINS` names `examples` (or,
with it unset, when `VITE_EXAMPLE_CATALOGUES=on`).

| Catalogue | Covers |
|---|---|
| `machining.json` | Cutting speed, feed, material-removal rate, cutting power and torque |
| `basic-mechanics.json` | Stress and strain, Hooke's law, thermal strain, bar elongation and simple section properties |
| `running.yaml` | Pace, race-time projection, route grade and climbing rate; the example of a catalogue written in YAML |
| `tables-demo.json` | A catalogue table to pick rows from |

The milling and cantilever examples built on these catalogues are still
defined in code, in `packages/editor/src/model/samples.ts`, among the
editor's built-in examples.
