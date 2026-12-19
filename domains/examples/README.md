# Examples domain

Public example catalogues, with no code. They show what JoveWorks does
outside machine design, and several of the documentation's worked examples
use them. They require the [stresses](../stresses/) domain, whose
catalogue has the stress, strain and section formulas the samples use.
Included in a build only when `JOVEWORKS_DOMAINS` names `examples` (or,
with it unset, when `VITE_EXAMPLE_CATALOGUES=on`).

| Catalogue | Covers |
|---|---|
| `machining.json` | Cutting speed, feed, material-removal rate, cutting power and torque |
| `basic-mechanics.json` | Beam deflections, columns, springs, dynamics and simple machines |
| `running.yaml` | Pace, race-time projection, route grade and climbing rate; the example of a catalogue written in YAML |
| `tables-demo.json` | A catalogue table to pick rows from |

`samples/` holds two NodeBooks built on them, listed under **More examples**
in the Help menu (`domain.json` names the section): a pocket-milling power
envelope over a chip-load × engagement grid, and a cantilever trade-off
between material and deflection with a Pareto front. Their tests are in
`samples.test.ts`.
