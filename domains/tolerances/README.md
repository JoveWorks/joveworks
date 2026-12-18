# Tolerance chains domain

One-dimensional tolerance stack-ups, worst case and statistical, as a domain
made of files alone (see [../README.md](../README.md)). The Monte Carlo
study uses the core's generators, Reliability and Distribution outputs; this
domain adds only the chain's formulas.

| Path | What |
|---|---|
| `domain.json` | Its name in the Examples menu: Tolerance chains, or Toleranceketens in Dutch |
| `catalogues/tolerances.yaml` | 8 formulas: the gap of a chain, worst-case and (inflated) RSS stacks, a link's share of the variance, σ from a tolerance and Cp, the statistical margin z, thermal growth of a link, and a reciprocal cost model for allocation |
| `books/tolerances.html` | The book the formulas cite; each formula's **?** opens its equation |
| `samples/` | Three NodeBooks with guided tours, all on one bearing stack (two bearings, a spacer and a circlip in a housing): closed worst case, by RSS and by 10 000 Monte Carlo assemblies; its tolerances allocated at least cost with Best Design and Pareto; and the stack in an aluminium housing from −30 °C to 100 °C, with Monte Carlo reliability per temperature |

Every link is a mean dimension with a symmetric tolerance ±t; a link's
direction is the port it is wired into (`L_plus` or `L_minus`), never a typed
sign. The tests check each formula against the numbers the book works by hand,
that every formula links to an anchor in the book, and that each sample opens
and evaluates to them, its Monte Carlo intervals containing the RSS predictions.

Not yet here: correlated links (the core draws every generator
independently), two-dimensional vector loops, and a chain node that draws
the loop diagram. Those need a `kernel.ts`, as in [`shafts/`](../shafts/).
