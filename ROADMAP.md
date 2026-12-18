# Roadmap

What is still open. Finished work is recorded in [CHANGELOG.md](CHANGELOG.md),
not here. An item in the questions section is undecided: it needs a decision
before anyone writes code for it.

## Bugs

**1. A plot axis can print its unit twice.** The platform sample's x axis
reads `platform width (mm) (mm)`: the authored axis label already carries
the unit and `PlotFigure` appends it again. Either authored labels lose their
unit or the figure stops appending one; the choice governs every authored
axis label.

**2. A plot axis can name two different units.** The milling power
envelope's contour x axis reads `chip load f_z (mm/tooth) (μm)`: the
authored label says mm/tooth while the axis is drawn in μm, so the reader
cannot tell which unit the ticks are in. Settle it together with item 1.

**3. Floating-point residue in printed values.** The shaft-sizing sample's
bending-moment node reads `-16880 Nmm … 0.000000000001819 Nmm` where the
moment at the free end is zero. A value that is zero up to the rounding of
the sweep's own magnitude should print as `0`.

**4. The convergence plot is unreadable at 2000 trials.** The running
failure-probability plot in the load-against-strength sample draws a tangle
rather than a curve settling. It plots a Monte Carlo running estimate against
a swept axis, and the two do not compose the way the output assumes. Decide
what the plot is meant to show before it is taught with.

## Planned

**5. Photography as a domain of its own.** Move the photography catalogue
and book from `domains/examples/` to `domains/photography/`, and its sample
NodeBooks out of `packages/editor/src/model/samples.ts` into that domain's
`samples/` as saved files, the way the shafts ship theirs. It then shows what
a domain without code is: a catalogue, a book and samples.

**6. More visualization nodes.** The shafts domain draws a shaft with its
loads and supports. Free-body diagrams, cantilevers, cross-sections and
Mohr's circle would follow the same path, as nodes in the domain that needs
them rather than one component per picture in the editor.

**7. Suggest a sweep range from a target.** Setting up a study means
guessing a range before knowing where the answer sits. Given a target on an
output, probe forwards and widen until the target is straddled, then propose
that range for the input. Forward-only and deterministic; no solver.

## Questions

**8. SI prefixes for compound units.** Under the `si` number format a single
unit picks its prefix (`12500 N` reads `12.50 kN`), but a compound one never
does: a moment reads `1000000 N·mm` rather than `1 kN·m`. Which atom of a
product takes the prefix, and whether `N/mm²` should become `MPa` (R&M
writes `N/mm²`), is a rule the course has to set before `formatQuantity` or
`siAxisUnit` changes.

**9. Should print and plot outputs combine?** A value and the curve it sits
on are two nodes and two NodeBook entries, so the report reads a number and
then, separately, a chart of the same quantity. One output could show both,
the NodeBook could pair them, or the section frame may already be enough.
Decide before a Plot node gains another configuration.

**10. Data export from every output.** Tables and plots export CSV, and plots
PNG. Print outputs, distributions and Monte Carlo samples have no way out of
the app. Decide whether export stays a button per output kind or becomes one
NodeBook-wide "export data" before adding more buttons.

**11. What happens when students collaborate?** Everything is single-author:
a NodeBook is a file, autosave is per browser, and two students on one
assignment can only pass a file around with nothing to detect that both
edited it. Decide what is promised (shared editing, a merge, or one owner
with readers) before building any of it.

**12. JoveWorks Hub.** The companion service for sharing and publishing
NodeBooks is work in progress and not working. Its design questions are
settled with that work, not here.

## Course content

**13. R&M tables into catalogue tables.** Catalogues can declare `tables`
(catalogue schema version 2), each a palette entry that drops a table node.
The R&M tables in the private catalogue are still lookup formulas; moving
them is work in that repository, and the migration step 1 → 2
(`CATALOGUE_MIGRATIONS[1]`) can do it once it knows which lookups are
tables.
