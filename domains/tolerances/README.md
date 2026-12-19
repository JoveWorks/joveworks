# Tolerance chains domain

One-dimensional tolerance stack-ups, worst case and statistical, and the
fits and ISO classes a drawing gives sizes in. A domain with a little code
(see [../README.md](../README.md)): two node kinds, a formula evaluator and
three chain views,
beside a catalogue that is otherwise plain data. The Monte Carlo studies use
the core's generators, Reliability and Distribution outputs.

| Path | What |
|---|---|
| `domain.json` | Its name in the Examples menu: Tolerance chains, or Toleranceketens in Dutch |
| `schema.ts` | The Toleranced dimension and Tolerance chain nodes, the `toleranced` and `chain` port kinds, the chain views and the `tolerance:` formula evaluator, in the file formats |
| `kernel.ts`, `kernel/` | Typing and evaluation; `limits.ts` holds the ISO 286 and ISO 2768-1 tables |
| `present.tsx`, `present/` | The three chain views — waterfall, contributions, loop — wherever a NodeBook is drawn |
| `editor.tsx`, `editor/` | The two nodes' canvas views and the palette entries |
| `catalogues/tolerances.yaml` | 12 formulas. From a mean and a ±t: the gap of a chain, worst-case and (inflated) RSS stacks, a link's share of the variance, σ from a tolerance and Cp, the statistical margin z, thermal growth of a link, and a reciprocal cost model for allocation. From the drawing, taking Toleranced dimension nodes: a chain worst case and by RSS, a fit, and a dimension's μ and σ |
| `books/tolerances.html` | The book the formulas cite; each formula's **?** opens its equation |
| `samples/` | One NodeBook with a guided tour: a bearing stack (two bearings, a spacer and a circlip in a housing) from the drawing, its five sizes joined in a chain and closed worst case and by RSS, with a waterfall of the gap's band |

A link's direction is always the port it is wired into (`L_plus` or
`L_minus`, or a chain node's opening or closing side), never a typed sign.
The tests check each formula against the numbers the book works by hand,
that every formula links to an anchor in the book, that the ISO tables give
the limits fit tables quote, and that the sample opens and evaluates to
them.

ISO 286 is tabulated up to 500 mm, grades IT1 to IT18, letters a–u and
A–U: every fit ISO 286 recommends. Not yet here: correlated links (the core
draws every generator independently) and two-dimensional vector loops. The
studies the book works through (Monte Carlo, temperature, allocation, fits)
are to be rebuilt as samples on the chain node; see the roadmap.
