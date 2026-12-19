# Shafts domain

Shaft design from loads to a diameter: load, distributed load, support and
shaft nodes, a solver for the reactions and the shear, moment, torque and
deflection along the shaft, and an output that draws the shaft. It is also
the worked example of a domain with code; read it with
[../README.md](../README.md).

| Path | What |
|---|---|
| `schema.ts` | The node, output and port kinds in the file formats, and the `shaft:` formula evaluator |
| `kernel.ts`, `kernel/` | Typing and evaluation; `solver.ts` solves the beam on any supports |
| `present.tsx`, `present/` | The Shaft view figure, available wherever a NodeBook is drawn |
| `editor.tsx`, `editor/` | The canvas views and palette entries |
| `catalogues/shafts.json` | Round-shaft sizing formulas that use the solver |
| `samples/` | Two NodeBooks (a gear shaft sized from its loads, and a stepped shaft's stresses), with tours and Dutch translations |

`end-to-end.test.ts` checks the solver against closed-form beam results; the
other tests cover the catalogue, the samples, the formats and the editor
views. The general formulas the shafts build on (moments of area, bending
and torsional stress, the equivalent stress) live in the
[stresses](../stresses/) domain, which `domain.json` requires, so a build
with the shafts always has them.
