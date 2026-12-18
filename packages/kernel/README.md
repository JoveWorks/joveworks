# @joveworks/kernel

Everything that has to be right: parsing and compiling expressions, typing
and ordering a graph, evaluating it over sweeps, and the analysis behind the
decision nodes. No React and no formula content.

The path a NodeBook takes, and where to read it:

1. `parse.ts` → `compile.ts`: an expression string becomes an AST, then a
   closure compiled once per formula. There is no `eval`. `functions.ts` is
   the whitelist of callable functions, each with its dimension rule.
2. `graph.ts`, `resolveGraph`: every port's type, generic dimensions bound per
   node, a topological order, and `canConnect`, the rule the editor asks
   before a wire attaches. The answer to "why can't I wire this?" is here.
3. `evaluate.ts`, `evaluateDocument`: one forward pass producing an
   `OutputResult` per output node. Input nodes are evaluated in
   `evaluate-inputs.ts`, output kinds in `evaluate-outputs.ts`, and the
   result types live in `results.ts`.
4. `series.ts`: the value model. Every value is a series over labelled axes;
   ranges broadcast into grids by one union rule.

The analysis modules each own one idea: `select.ts` (crossings, first
passing size, extremes), `pareto.ts`, `sensitivity.ts`, `candidates.ts` (a
marked design as a coordinate), `random.ts` (seeded Monte Carlo),
`statistics.ts`, `distribution.ts`, `normal.ts` (failure probability and
intervals). `domain.ts` is how a domain adds its own kinds.

Tests build their graphs from invented formulas in `invented.fixtures.ts`,
through the real parser. Never use a real textbook formula as a fixture.
