# Tolerance chains domain

One-dimensional tolerance stack-ups, worst case and statistical, and the
fits and ISO classes a drawing gives sizes in. A domain with a little code
(see [../README.md](../README.md)): one node kind, a formula evaluator and
three chain views,
beside a catalogue that is otherwise plain data. The Monte Carlo studies use
the core's generators, Reliability and Distribution outputs.

| Path | What |
|---|---|
| `domain.json` | Its name in the Examples menu: Tolerance chains, or Toleranceketens in Dutch |
| `schema.ts` | The Toleranced dimension node, the `toleranced` port kind and the `tolerance:` formula evaluator, in the file formats |
| `kernel.ts`, `kernel/` | Typing and evaluation; `limits.ts` holds the ISO 286 and ISO 2768-1 tables |
| `present.tsx`, `present/` | The three chain views — waterfall, contributions, loop — wherever a NodeBook is drawn |
| `editor.tsx`, `editor/` | The node's canvas view and palette entries |
| `catalogues/tolerances.yaml` | 12 formulas. From a mean and a ±t: the gap of a chain, worst-case and (inflated) RSS stacks, a link's share of the variance, σ from a tolerance and Cp, the statistical margin z, thermal growth of a link, and a reciprocal cost model for allocation. From the drawing, taking Toleranced dimension nodes: a chain worst case and by RSS, a fit, and a dimension's μ and σ |
| `books/tolerances.html` | The book the formulas cite; each formula's **?** opens its equation |
| `samples/` | Five NodeBooks with guided tours, all on one bearing stack (two bearings, a spacer and a circlip in a housing): closed worst case, by RSS and by 10 000 Monte Carlo assemblies; its tolerances allocated at least cost with Best Design and Pareto; the stack in an aluminium housing from −30 °C to 100 °C, with Monte Carlo reliability per temperature; and the stack from the drawing, every size drawn deviations, a catalogue tolerance or ISO 2768-m: once simply, worst case and RSS alone, and once with Monte Carlo and the bearing's two fits, toleranced by ISO 286 classes |

The first three samples write every link as a mean with a symmetric ±t;
the two from the drawing take each size as the drawing does and let the
node centre it.
A link's direction is always the port it is wired into (`L_plus` or
`L_minus`, `adds` or `subtracts`), never a typed sign. The tests check each
formula against the numbers the book works by hand, that every formula
links to an anchor in the book, that the ISO tables give the limits fit
tables quote, and that each sample opens and evaluates to them, its Monte
Carlo intervals containing the RSS predictions.

ISO 286 is tabulated up to 500 mm, grades IT1 to IT18, letters a–u and
A–U: every fit ISO 286 recommends. Not yet here: correlated links (the core
draws every generator independently), two-dimensional vector loops, and a
chain node that draws the loop diagram.
