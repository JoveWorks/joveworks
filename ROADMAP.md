# Roadmap

What is still open. Finished work is recorded in [CHANGELOG.md](CHANGELOG.md),
not here. An item in the questions section is undecided: it needs a decision
before anyone writes code for it.

## Bugs

**1. The convergence plot is unreadable at 2000 trials.** The running
failure-probability plot in the load-against-strength sample draws a tangle
rather than a curve settling. It plots a Monte Carlo running estimate against
a swept axis, and the two do not compose the way the output assumes. Decide
what the plot is meant to show before it is taught with.

## Planned

**2. More visualization nodes.** The shafts domain draws a shaft with its
loads and supports, and the stresses domain Mohr's circle. Free-body
diagrams, cantilevers and cross-sections would follow the same path, as
nodes in the domain that needs them rather than one component per picture
in the editor; a cross-section belongs with the stresses.

**3. Suggest a sweep range from a target.** Setting up a study means
guessing a range before knowing where the answer sits. Given a target on an
output, probe forwards and widen until the target is straddled, then propose
that range for the input. Forward-only and deterministic; no solver.

**4. Rebuild the tolerance studies on the chain node.** The tolerances
domain ships one sample, a bearing stack from the drawing closed worst case
and by RSS. The studies it had before were built on means and ±t typed by
hand, and should come back on Toleranced dimension and Tolerance chain
nodes, one idea per sample. The book's chapters 2 to 6 work their numbers:

- *Monte Carlo against RSS.* Each part's μ and σ from its tolerance and Cp
  into a generator, 10 000 assemblies, and the reliability index β landing
  on the z that RSS predicts; raising Cp to 1.33 removes the failures.
- *Hot and cold.* The stack in an aluminium housing from −30 °C to 100 °C:
  the play closes when cold, RSS fails from 25 K below room temperature,
  and Monte Carlo reliability is given per temperature.
- *Allocating the tolerances.* Sweep the tolerances of the parts that own
  the variance, price them with the reciprocal cost model, keep the
  allocations that still fit the play by inflated RSS, and let Best Design
  pick the cheapest; a Pareto chart shows what more margin costs.
- *The bearing's fits.* The rotating inner ring on a k5 seat is an
  interference fit, the stationary outer ring in an H7 bore a clearance
  fit, beside the chain they sit in.
- *All three chain views*, waterfall, contributions and loop, side by side
  on one chain.

## Questions

**5. SI prefixes for compound units.** Under the `si` number format a single
unit picks its prefix (`12500 N` reads `12.50 kN`), but a compound one never
does: a moment reads `1000000 N·mm` rather than `1 kN·m`. Which atom of a
product takes the prefix, and whether `N/mm²` should become `MPa` (R&M
writes `N/mm²`), is a rule the course has to set before `formatQuantity` or
`siAxisUnit` changes.

**6. Should print and plot outputs combine?** A value and the curve it sits
on are two nodes and two NodeBook entries, so the report reads a number and
then, separately, a chart of the same quantity. One output could show both,
the NodeBook could pair them, or the section frame may already be enough.
Decide before a Plot node gains another configuration.

**7. Data export from every output.** Tables and plots export CSV, and plots
PNG. Print outputs, distributions and Monte Carlo samples have no way out of
the app. Decide whether export stays a button per output kind or becomes one
NodeBook-wide "export data" before adding more buttons.

**8. What happens when students collaborate?** Everything is single-author:
a NodeBook is a file, autosave is per browser, and two students on one
assignment can only pass a file around with nothing to detect that both
edited it. Decide what is promised (shared editing, a merge, or one owner
with readers) before building any of it.

**9. JoveWorks Hub.** The companion service for sharing and publishing
NodeBooks is work in progress and not working. Its design questions are
settled with that work, not here.

## Course content

**10. R&M tables into catalogue tables.** Catalogues can declare `tables`
(catalogue schema version 2), each a palette entry that drops a table node.
The R&M tables in the private catalogue are still lookup formulas; moving
them is work in that repository, and the migration step 1 → 2
(`CATALOGUE_MIGRATIONS[1]`) can do it once it knows which lookups are
tables.
