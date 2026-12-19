# Node reference

Every node on the canvas is one of several kinds. This page is what the "?"
button on a node's header links to, and it's organized the same way the
palette on the left of the editor is: **Input**, **Output**, **General**,
the formula catalogues (**Base nodes**, **Array nodes**, **Shafts**, and
whatever restricted course catalogue you've loaded), and
**Analysis**.

## Input

A value you set directly, rather than one computed from a wire. Inputs are
where a design study starts, and every one of them holds exactly one
`kind` of value at a time — switchable from the dropdown in the node's own
panel any time afterward, so the four shortcuts the palette offers only
save the first click:

- **value** — a plain scalar.
- **range** — a swept series; starts as **linear**, switchable to
  **logarithmic**, **list**, or **renard**.
- **list** — hand-typed standard sizes, swept.
- **category** — a named choice from an enumerated domain.

Two more kinds exist only as a later switch, not a palette shortcut,
because starting one from scratch needs nothing typed yet: **slider**
(a scalar with drag bounds) and **categorical list** (a swept series of
named choices). An older **table column** kind still opens in saved
NodeBooks, but new work uses a [catalogue table](#catalogue-table) instead —
see below.

### Value and slider — a single number

**Value** is the plain case: type `250 N/mm²` for a yield strength, `1450
rpm` for a shaft speed — a design parameter you're treating as fixed for
this run, not something you're studying the effect of. Every unit is
explicit and converted to canonical form at the boundary (see
[Units](./units)); there's no "assume SI."

**Slider** is the same single number with its own `min`/`max` travel
bounds, for dragging rather than retyping. Reach for it when you want to
*feel around* a value interactively — drag a fillet radius back and forth
and watch a stress-concentration factor respond live — rather than typing
a series of candidate numbers by hand. The typed field next to the slider
still accepts an exact value, including one outside the slider's own
bounds (the thumb just pins at whichever end it overshoots); dragging
rounds to a chosen number of significant figures so the document only
ever holds numbers a student could plausibly have read off the slider.

### Range vs. list

Both carry several numbers and both turn the graph into a study: every node
downstream is evaluated once per value. They differ in where the values come
from.

| Kind | Values | Use it for |
|---|---|---|
| **Range** (linear, logarithmic, renard) | Generated from a start, a stop and a count, or a preferred-number series | "What happens as this varies?" — a plot's x-axis |
| **List** | Typed by hand, in any spacing | "Which of *these specific* sizes works?" — standard sizes, stock diameters |

Concretely:

- Set a shaft diameter to a **linear** range from 20 to 60 mm in 21 points
  to plot a safety factor curve against diameter: 21 evaluations, one per
  point, which is exactly what a **Plot** output needs on its x-axis. Reach
  for **logarithmic** instead whenever the quantity spans decades and the
  relationship is a power law — cycles to failure on a Wöhler S–N curve,
  10⁴ to 10⁸ in 40 points — since a linear sample would crowd every point at
  one end and hide the interesting part. **Renard** answers "sweep across the
  standard sizes near this range" by formula rather than by hand — `R20` from
  6 to 30 mm produces every preferred bolt diameter in that band. See
  [Sweeps](./sweeps) for the full range-kind reference.
- Set a shaft diameter to a **list** `{25, 30, 35, 40}` when the realistic
  question isn't "every diameter from 20 to 60" but "which of the sizes we
  actually stock works".

A range **answers "how does this behave as X varies"**; a list answers
**"which of these options works."** To combine several values into one
number instead — the mean of a duty cycle's load levels — reduce them: wire
each value into an [array node](#array-nodes), or reduce a swept series with
a [Statistic](#statistic).

### Category and categorical list

**Category** is a single named choice from an enumerated domain — an ISO
fit letter like `H7`, wired into the [ISO 286 lookup](#base-nodes) to read
off a hole's limit deviation. **Categorical list** switches that into a
swept, ordinal axis — `{H7, H8, K7}` — the only way a categorical value
sweeps, since a range and a "spacing" between fit classes have no
meaning. Use it to compare interference across a handful of named fits in
one plot or table rather than rebuilding the graph for each.

### Catalogue table

A table from a catalogue — motor frame sizes, belt profiles, standard
bores — drawn on the node, with the rows you want picked by clicking them.
Each table a catalogue declares is its own entry in the palette, listed
under that catalogue below its formulas, and searchable by name or by the
book's table number. Dropping one binds the node to that table for good.

**The table is the interface.** Hover the node, select it, or pin it open,
and the whole table is drawn; a table with nothing picked yet stays open
until you pick something. Clicking never closes it.

| Click | Rows | Columns |
|---|---|---|
| a cell or a row's key | picks **only** that row | makes the cell's column an output |
| Ctrl/Cmd-click a row's key | adds or drops that row | — |
| Ctrl/Cmd-click a cell in a picked row | — | adds or drops that cell's column |
| Ctrl/Cmd-click a cell in another row | adds that row | makes the cell's column an output |
| Shift-click | adds every row from the last one clicked | the same |
| the key column's heading, or Ctrl/Cmd+A | picks **all** rows | — |
| a column's heading | — | adds or drops that column as an output |

A row is one part, so its columns always travel together: one row picked
gives a single value on every output, several rows give one sweep, and the
width and height read in the same point always come from the same part. The
rows run in the table's own order, whatever order you clicked them in — the
order an engineer means by "the next size up". Every picked row × every
output column is highlighted, because those are exactly the values the node
answers with.

**All rows** means every row the table has, including rows a later version
of the catalogue adds. Picking rows one by one freezes the list instead.

A column with a wire leaving it shows a lock and cannot be dropped, from a
cell or from its heading; take the wire off first.

Folded away, the node shows what is picked (`3 of 25 rows · 132S…200L`),
the row key and one output per column, like any other input.

**Picked by you, never by a wire.** A catalogue table has no inputs. When a
value computed elsewhere should choose the row — a shaft diameter fetching
its key width — pick all rows and read them through an
[Interpolate](#interpolate) node, or use the catalogue's lookup formula
instead.

### Table column

The older way to sweep a catalogue table: an input whose values are every
key of a table. It still opens and evaluates in a NodeBook that has one, but
it is no longer offered for new inputs — a [catalogue table](#catalogue-table)
with all rows picked does the same and shows you the table.

### File

Reads a file you pick and offers what it found as ports. Today one reader
is available: a **photograph**, from a Canon CR3 raw. It answers with the
settings the frame was taken at — focal length `f`, aperture `N`, exposure
time `t`, `ISO`, focus distance `s`, the pixel counts `px`/`py`, the sensor
size `w`/`h`, and the names the body gives itself and its lens as `camera`
and `lens`. Those last two wire straight into the [camera and lens
libraries](#formula): the library knows the name a body writes into its own
files, so a photograph selects its own row. With `f`, `N` and `s` all read
from the frame, a depth-of-field graph needs nothing typed in at all.

Two things to know about it:

- **The file is not stored in your NodeBook — the values are.** Picking a
  file reads it and keeps what it found; the file itself is never held or
  saved. Hand the NodeBook to someone else and every number still
  evaluates, but the node names a file they do not have. Re-pick to follow
  a different frame.
- **Only these fields are read.** A raw file also carries body and lens
  serial numbers, and — if the camera had a fix — where the frame was taken.
  What keeps those out of a NodeBook you share is the fixed field list: it
  names the tags it wants and reads nothing else. The location block is held
  out structurally as well, and is never opened at all.

Two readings come with a caveat. Sensor size is derived from the
focal-plane resolution rather than recorded outright, so it is close but
not exact — the camera library answers the same question from published
figures if you need it precise. And focus distance is a bracket rather than
a measurement: the camera records the interval its focus encoder believes
the subject sits in, and `s` is the middle of it. A subject further away
than that encoder can report leaves `s` empty rather than guessing; wire an
input node for it when the exact distance matters.

Pick several files at once and the node becomes a sweep: one point per
file, and every field an axis you can plot against — how depth of field
moved across a bracket, straight from the frames.

### Lookup table

A table you type in yourself: shaft diameter against key width, your own
supplier's sizes, anything a catalogue does not carry. Every column is a
port. The header of each column holds its name and its unit — type `names`
as the unit for a column of names (a profile, a key designation) rather than
numbers. The first column names the rows.

You can paste a block straight out of a spreadsheet into any cell: the table
grows to fit. Leave a cell empty where the table has no value.

Wired straight into a formula, the rows are a sweep, exactly like a
[list](#range-vs-list): the columns travel together, so a width
and a height read in the same point always come from the same row. Wired
into an [Interpolate](#interpolate) node, the table becomes a function of
some other quantity.

### Range

Like the linear/logarithmic range on an Input node, except `start`, `stop`
and `count` are also ports: wire in numbers computed elsewhere in the graph
instead of retyping them by hand whenever an upstream dimension changes.
Each is still a typed field too — that is what applies while its port is
unwired, and what a wire overrides the moment one is attached, the same
shape a Monte Carlo generator's own draw parameters use.

`count` is not quite like the other two: it decides how many points the
sweep it introduces actually has, so whatever feeds it has to settle to one
plain number before the graph can be swept at all — it cannot itself come
from something that is already varying across a sweep. Wiring `count` from
something that traces back to another range, a Monte Carlo generator, or a
multi-file node is refused for exactly that reason: the axis being sized
cannot size itself. `start` and `stop` carry no such restriction.

## Output

Where a graph's result surfaces — in the node itself, and as an entry in
the notebook panel. Pick its kind from the dropdown in the node's own
panel; the five kinds below all read their subject from the same `value`
port, so switching between them keeps the wire. (Best Design reads an
`objective` port instead, and switching in or out of it carries the wire
across.) The node's own "?" button always opens the paragraph for
whichever kind is currently selected.

### Print

A scalar, in a unit and figure count you choose. The everyday case: wire
a computed safety factor in and get `S = 2.31` in the notebook. Use this
whenever the number itself, not a pass/fail judgement or a curve, is what
belongs in the report.

### Check

A `value` against a `comparison` and `threshold`, typed directly on this
node — `S ≥ 1.5`, `pressure ≤ 200 N/mm²` — rendered as pass/fail. This is
the everyday way to gate a design: wire the same safety-factor node into
a Check instead of a Print when the report needs a verdict, not just a
figure. See [Compare](#compare) for the same idea as a wireable value
rather than a node you read directly, [Feasibility](#feasibility) for
combining several Checks into one multi-constraint answer, and
[Best Design](#best-design) for picking a winner from among the points
several Checks all pass at — both of those reference Check nodes by name,
so a Check you build once is reused rather than retyped.

### Plot

One figure for one or more values, drawn from what is wired in. Sweep a
shaft diameter and wire a safety-factor result in to get "S versus
diameter"; type `1.5` into its threshold to draw the line that marks where
the design first passes. Wire a second value into the empty slot below the
first and it joins the same figure, with its own threshold, on a second
axis if its unit differs.

**The plot decides how to draw itself.** It picks the figure from the
shape of what is wired: a line over a numeric sweep, dots over a list of
categories, a heatmap or contour when two inputs are swept, small multiples
(facets) for a third. The NodeBook shows what it chose (*Auto · line for a
numeric sweep*). Open **Plot settings** under the figure to change the
type, which swept input goes on `x`, `series` or `facet`, or a scale; the
plot then keeps your choice (*Pinned*) until you press **Auto** again. A
change of wiring re-infers an Auto plot and leaves a pinned one alone.

Plots export their data as CSV and the figure as PNG from the NodeBook.

Reading *where* the curve meets that line is a job for a
[Select](#select) node, which turns "somewhere around 38 mm" into a value
on a wire instead of a number read off the picture by eye.

**Click the curve to mark a design.** The point under the cursor becomes a
[candidate](./candidates): a ring and a letter here, the same letter on
every other figure in the NodeBook, and a highlighted row in every table
that shares an axis with it. Click it again to unmark. On a contour the
ring sits at the grid point it identifies — x from the first swept axis, y
from the *second*, since a contour puts the plotted value on colour rather
than on the y axis — so the marked design's value is the colour under the
ring, read against the colourbar or off a table row beside it.

One thing is worth knowing before you mark from a plot: a mark records only
the axes **this plot** sweeps. Mark a point on a curve of deflection against
diameter and you have marked a diameter, not a design — a feasibility map
over diameter *and* temperature will light that whole column, correctly.
Mark from a [Table](#table), [Feasibility](#feasibility) or
[Pareto](#pareto) figure when you want one design pinned.

### Table

Several swept series as rows, one column per wire — the natural home for
an explicit-list sweep: stock diameters down the left column, the
resulting safety factor and mass in the columns beside them, so a
student can read off which stocked size to actually buy. Wire a value into
the empty slot to add a column; the NodeBook exports the table as CSV.

**Click a row to mark it.** A row *is* a design — every column is broadcast
onto the same grid before the table is drawn — so clicking one highlights
the row, puts its letter in the first column, and calls the same design out
on every plot, feasibility map and Pareto front in the document. Click again
to unmark. A table is the most precise place to mark from, because its rows
know every swept axis in the study: a mark made here pins one design rather
than a slice of the grid, which is also what makes a per-candidate reading
appear under your [Check](#check) and [Print](#print) outputs. See
[Candidates and marks](./candidates) for the whole of it.

### Equation

No `value` to configure at all: shows the wired formula's or closure's
own expression, typeset, instead of a number. Use it in a notebook to
show the reader *which* equation produced a result, right next to the
Print output that shows what it evaluated to.

The other output kinds — [Feasibility](#feasibility),
[Best Design](#best-design), [Pareto](#pareto),
[Sensitivity](#sensitivity), [Assumption Stress](#assumption-stress),
[Distribution](#distribution) and [Reliability](#reliability) — live under
the palette's **[Analysis](#analysis)** heading, because each one looks
across several other nodes rather than presenting one wired value. Their
own "?" button opens their own section.

## General

Domain-free operations: routing and comparison nodes that aren't formulas
but read like one by shape, so the palette groups them together rather
than filing them under Input or Output.

### Compare

Checks a `value` against a `threshold` and emits a pass/fail verdict **as
a wire**, not just a badge on the node — the difference from a
**Check** output, whose verdict is a display, dead-ends there. Reach for
Compare instead of Check whenever the pass/fail result itself needs to go
somewhere else — into a **Table** column so a swept design's rows each
show pass/fail alongside their numbers, or into a Closure that combines
several verdicts with its own logic. Note that a
[Feasibility](#feasibility) output references **Check** *outputs* by
name, not Compare nodes — build the acceptance criteria you want to
combine as Check outputs, even if a Compare node elsewhere already
produces the same verdict as a wire. If the verdict only needs to be read
on the canvas, a Check output alone is simpler — one node instead of two.

A Compare node is also what feeds a [Select](#select) node's **first
passing size** mode: the verdict says which swept sizes are acceptable,
and Select reports the first one that is.

### Closure

Listed as **custom equation** in the palette. A student-typed equation, not a catalogue formula — its ports are whatever
names the expression mentions. Drop one to combine values with plain
algebra that doesn't need its own catalogue entry — `margin = allowable -
applied`, or `factor = min(s1, s2) / required` combining two safety
factors already on the canvas — without reaching for a Base node per
operation. Save a finished equation from its right-click menu to reuse it
from **My equations**, a section that appears in the palette once you
have at least one saved. Saved equations can be imported and exported
from the File menu; removing one from the palette does not affect copies
already embedded in graphs.

### Waypoint

A redirect on the canvas, not an operation. Each `inN` port passes unchanged
to its matching `outN`, and every pair keeps its own dimension. Use one waypoint
to bend several unrelated connections around other nodes without merging them
or touching a single number along the way — for instance, routing a shared
`E` (Young's modulus) wire around a dense cluster of formula nodes so the
canvas stays readable, without turning it into a bundle the way Pack would.

### Pack

Bundles any number of independently-dimensioned wires into one — a length,
a force and an angle can travel together as a single edge instead of three
parallel wires. Reach for it when several values conceptually belong
together and travel the same route across a busy canvas — a load case's
force, its position and its angle, bundled into one wire that crosses a
crowded region and is split apart again with an Unpack right where each
value is actually needed, instead of three parallel wires all making the
same trip. Pairs with [Unpack](#unpack) at the other end; a pack's
bundle may feed more than one unpack.

A pack can also hold a shaft's loads and supports. Wire that bundle straight
into a Shaft calculation's, Support reaction's or Shaft view's `acting` port,
and it acts as every load in it — one wire from the pack instead of one per
load, to every node that needs them.

### Unpack

The inverse of [Pack](#pack): one bundle in, and as many outputs as the
bundle carries — each with the dimension its matching pack channel had.
Use it right where a bundled value is actually consumed — after a Pack has
carried a load case's force, position and angle across a crowded canvas,
an Unpack at the destination exposes all three again, and you only need
to wire the `outN` ports the formulas there actually use.

### Zip

Pairs lists by position instead of crossing them. Two lists wired straight
into a formula combine every value with every other, giving a grid. That is
right for independent choices, and wrong when the lists describe the same
things. A lens's focal length belongs with *that* lens's minimum aperture,
not with every lens's.

Wire each list into the zip (`in0`, `in1`, … appear as you wire them), then
wire the matching `outN` into the formula, exactly where the list would have
gone:

| Into the zip | Out of it, into the hyperfocal formula |
|---|---|
| focal length `{12, 25, 45, 75} mm` | `out0` → `f` |
| minimum aperture `{2.8, 1.7, 1.8, 1.8}` | `out1` → `N` |
| lens name `{12-35, 25, 45, 75}` | `out2` (wire it only if you need it) |

`H = f²/(N·c)` then gives four distances, one per lens, instead of sixteen.
The formula needs no changes. A single value wired straight in, such as the
circle of confusion `c`, applies to every lens as usual. A range wired
straight in still adds a dimension: sweeping `c` gives a lens × `c` grid.

Rules worth knowing:

- Every list wired in must be the same length. The zip says which one
  disagrees.
- The zip's **first** input gives the axis its coordinates, so a plot over
  the zip runs along focal length in the table above. Wire the lens names
  into `in0` instead and the plot gets one labelled tick per lens.
- Once a list goes into a zip, take it from the zip everywhere downstream.
  Mixing the raw focal lengths with a value computed from the zipped ones
  would cross them back into a grid, so JoveWorks refuses it and names the
  formula where they meet.
- A [Select](#select) can search along a zip: wire one of its outputs into
  `along`, and the answer is that output's value for the winning lens.

When one list follows from the other, such as a zoom's widest aperture from
its focal length, a [lookup table](#lookup-table) read through
[Interpolate](#interpolate) is the better tool: see
[A zoom lens wide open](/examples/zoom-lens-depth-of-field).

### Interpolate

Reads a table column at a point. Wire a table's key column into `xs`, the
column you want answered into `ys`, and the point to look up into `x`; the
answer comes out on `y`, in `ys`'s own unit. The table can come from a
[lookup table](#lookup-table), a [catalogue table](#catalogue-table) with all
rows picked, or anything else that
varies along one set of rows. Sweep `x` and the answer is swept too.

The `mode` picks how a point becomes a row:

| Mode | Takes | Reads like |
|---|---|---|
| linear | a straight line between the rows either side | a material curve |
| next row up | the first row whose key is at or above `x` | "over 10 up to 12 → 4" |
| next row down | the last row whose key is at or below `x` | "from 10 → 4" |
| exact match | only a row whose key is exactly `x` | a list of standard sizes |

A standard written as bands — "over 10 up to 12" — is **next row up**, with
each band keyed by its upper limit. To say where the first band *starts*,
add a row for the lower limit and leave its value empty: `10 → —, 12 → 4,
17 → 5` refuses anything at or below 10. A key column of names only matches
exactly, and a column of names in `ys` can be stepped through but not
interpolated.

A point outside the table is refused by default, because a key width read off
the end of its table is not a key width. The node's settings can hold the
end row instead, or — in linear mode — extrapolate along the end segment.
`mode` is also a port: wire a categorical list such as `{linear, nextUp}` into
it to compare two readings of one table on one graph.

## Formula

A catalogue expression with typed ports — inputs on one side, results on
the other. Each formula carries a citation back to its source, a display
unit per port, and (where the source numbers a rearranged form) alternate
"solved for…" variants of the same equation.

A formula's `status` tells you how much to trust it:

- **verified** — an independent numeric example has been pinned as a
  golden test.
- **unverified** — transcribed and dimensionally consistent, but not yet
  checked against a worked example. Faithful transcription, not a claim
  of correctness.
- **quarantined** — dragged in anyway (quarantine is *visible and not
  silently usable*, not hidden), but flagged as ambiguous or defective and
  cannot be evaluated until the underlying question is resolved. Its
  reason for quarantine shows in the palette and on the node itself.

Every formula the loaded catalogues carry appears in the palette, grouped
by catalogue — one section per catalogue, in the same order as the
palette. The catalogues that ship with JoveWorks itself are below; a
restricted course or project catalogue is distributed separately and loaded
the same way. See [Using catalogues](./catalogues) for the complete workflow.

### Base nodes

Ordinary arithmetic and the trigonometric/rounding function whitelist —
unrestricted, citation-free, and evaluated through the exact same path as
any other formula. All of these nodes are bundled and unrestricted:

- **Arithmetic** — add, subtract, negate, double, half, absolute value,
  minimum, maximum, multiply, divide, square, square root, cube root,
  power. Dimension-preserving nodes (add, negate, absolute, min/max, …)
  require every input to share one dimension; dimension-combining ones
  (multiply, divide, square, …) derive the output dimension from the
  inputs algebraically, so `multiply` on a length and a force gives a
  moment, not an error.
- **Rounding** — floor, ceiling, round. All keep the input's dimension.
- **Trigonometry** — sine, cosine, tangent and their inverses take or
  return an angle; hyperbolic sine/cosine/tangent, natural logarithm and
  exponential all require a dimensionless argument.
- **Constants** — π and e, as nodes so they can be wired rather than
  retyped.
- **ISO 286 deviation lookups** — hole and shaft limit deviation for a
  nominal diameter, tolerance letter and IT grade, read from the ISO 286
  table rather than computed from an expression. Wire a shaft diameter's
  **category** input set to `k6` and grade `6`, for instance, to get the
  upper and lower deviation for that fit without looking the table up by
  hand.

A worked example that touches several Base nodes at once: to get a
safety factor's reciprocal expressed as a percentage margin, wire the
factor into `divide` as the denominator with `1` as numerator (`1/S`),
then into `subtract` against `1`, then `multiply` by `100` — three Base
nodes chained instead of one Closure, useful when each intermediate
value (the reciprocal, the margin) is itself worth its own Print output
in the notebook.

The base library also carries **Power from torque and speed** and
**Torque from power and speed**, `P = 2π·n·T`, two variants of one relation
every rotating subject meets. The stress and section formulas (moments of
area, bending, torsional and shear stress, the factor of safety) are in the
Stresses catalogue, which the shafts and the examples bring with them.

### Array nodes

Reductions over several values at once: sum, product, count, mean, median,
standard deviation (sample, n − 1 in the denominator), and value-at-position.
Each has one port that takes **any number of wires**: wire a value in and a
fresh empty slot appears below it for the next. Every reduction preserves the
values' dimension except `count`, which is always dimensionless, and
`product`, whose inputs must be dimensionless (the dimension of a product of
*n* terms depends on *n*, which is a value, not a type).

For example, wire a duty cycle's load levels, one input each, into **Mean**
and **Standard deviation** to summarize it with two numbers for a report, or
into **valueAt** with `i = 0` to pull out the first one.

The reduction runs across the wires, not along a sweep. If a wire carries a
range or a list, the node reduces once per point of the study, exactly as any
other node is evaluated once per point. To reduce *along* a swept axis — the
mean over every diameter in a range — use [Statistic](#statistic) instead.

`minimum` and `maximum` take several wires the same way but live under
[Base nodes](#base-nodes), since they read as ordinary arithmetic.

### Shafts

The shafts domain: generic shaft calculations, not tied to any particular
textbook and marked `unverified` throughout. They appear when the deployment
includes the `shafts` domain, as the public site does. The calculations take
two things:

- **`acting`** — everything acting on the shaft: wire every
  [Load](#load), [Distributed load](#distributed-load) and
  [Support](#support) node into it.
- **`shaft`** — the [Shaft](#shaft) node: its length, Young's modulus and
  section.

The diagrams solve the support reactions themselves, for any arrangement:
two bearings, a cantilever on one fixed support, or a statically
indeterminate shaft on three bearings or a fixed end and a bearing. For
the last kind the reactions depend on the shaft's stiffness, and the
diagrams use its real one, section by section.

- **Shaft calculation** — everything along the shaft from one node:
  shear V(z), bending moment M(z) (positive when the shaft sags),
  deflection y(z) (zero at every support, level at a fixed one), slope
  θ(z) = dy/dz, and torque T(z), the running total of each load's torque,
  taken as already balanced. Distributed loads included throughout.
- **Support reaction** — the force `R` and moment `M_R` at one support: wire
  that Support node into `support` as well as into `acting`. Only a fixed
  support takes a moment.

z runs along the shaft, y is vertical and x horizontal. The `plane` picker
chooses which forces to follow: **y · vertical** (the default — gravity
and most gear forces), **x · horizontal**, or **resultant** — √(x² + y²)
of the two, which is what a sizing step wants. Forces are positive along
+x or +y; couples are positive clockwise with z to the right, seen from
the side for y and from above for x.

Leave `z` unwired and the quantities run along the whole shaft; wire a
position into it to read them at one section — a shoulder, a keyway, a
bearing seat — or a list of positions for one row per section.

A shaft that nothing holds, or that one simple support leaves free to
rotate, is refused on the node rather than drawn.

Four formulas take a shaft from its moments to a size, statically (no
fatigue factors):

- **Section moduli of a round shaft** — `W_b` for bending and `W_p = 2·W_b`
  for torsion, from the outer diameter `d` and an optional bore `d_i`.
- **Equivalent moment (von Mises)** — `M_v = √(M² + 0.75·T²)`.
- **Required diameter of a solid shaft** — `d = ∛(32·M_v/(π·σ_allow))`.
  Wire it a moment *magnitude*: a signed moment gives a negative diameter.
- **Equivalent stress (von Mises)** — `σ_v = √(σ_b² + 3·τ_t²)`.

The torque, section and stress formulas around them are in the base
library; see [Base nodes](#base-nodes).

### Load

One physical load on a shaft, on one wire. The shaft runs along `z`, so the
loads act in the two transverse planes, x and y:

| Field | What it is |
|---|---|
| `at` | position along the shaft |
| `Fx`, `Fy` | transverse force in the x and y plane, signed |
| `torque` | torque applied at that position |
| `Cx`, `Cy` | a concentrated bending couple, named by the plane whose moment diagram it enters — a helical gear's axial force times its radius |

Every field can be typed on the node or wired from another node: a gear
force computed from a torque goes straight into `Fy`. A field left empty is
zero. Wire a range into `at` and the load moves along the shaft, one load
per point of the sweep.

The `load` output goes into a [shaft diagram](#shafts)'s `acting` port and nowhere else
— not into a formula's number port, an output or a compare. A
[waypoint](#waypoint) can route it.

### Support

Where the shaft is held, and how. `at` is its position, typed or wired; the
type is one of:

- **simple** — a pin or roller: takes a force, free to rotate.
- **fixed** — clamped: takes a force and a moment. One alone holds a
  cantilever.
- **locating bearing**, **floating bearing** — rolling bearings, simple
  supports in bending. Their roles differ only along the shaft's axis,
  which the diagrams do not model; more than one locating bearing gets a
  warning, since axially that over-constrains the shaft.

Its output goes into a diagram's `acting` port, alongside the loads.

### Shaft

The shaft the diagrams are drawn on: from `from` to `to` along z, Young's
modulus `E`, and its section — one of:

- **round** — a solid shaft of diameter `d`, or a hollow one with bore `d_i`;
- **second moment** — any section, given by its `I`;
- **stepped** — a table of steps, each with where it starts, its `d` and an
  optional bore `d_i`. A step runs to the next one's start.

Like a [range](#range), it introduces the z axis: its `z` output holds the
positions the diagrams are drawn at, and `I` the second moment of area at
each of them. A round or stepped shaft also outputs `profile`, its outer
diameter at each position, to plot against what the diagrams require. `from`, `to`, `E`, and a round or second-moment
section's values can be typed or wired; a swept `d` gives one diagram per
diameter.

### Shaft view

An output that draws the shaft: wire the [Shaft](#shaft) node into `shaft`,
and the same loads and supports a Shaft calculation takes into `acting`.
It shows the shaft twice: from the side,
the vertical (y–z) plane, and from above, the horizontal (x–z) plane, each
with a small axis marker. Each view has the outline (steps and bore to scale, diameters shrunk
together when the shaft would otherwise be very tall), the supports by type,
and that plane's forces, couples and distributed loads; torques sit in a
strip above both. To see the shear, moment or deflection along the shaft,
wire the Shaft calculation into a Plot.
Only `shaft` has to be wired. If something it draws varies across another
sweep, the view shows its first point and says so.

### Distributed load

A uniform load over part of the shaft, from `from` to `to`, as a force per
length `qx` and `qy` in each plane. It produces the same `load` wire as a
[Load](#load), so a diagram takes both on one port. `to` must not lie before
`from`, also when one of them is wired.

### Stresses

The stresses domain: normal, shear, bending and torsional stress, Hooke's
law and thermal strain, the second and polar moments of simple sections,
the equivalent stress, the factor of safety, and the principal stresses of
a plane stress state. Generic strength-of-materials formulas, marked
`unverified`. The shafts and the examples are built on it, so a deployment
with either has it.

The plane-stress formulas, **Major principal stress** `σ₁`, **Minor
principal stress** `σ₂` and **Largest in-plane shear stress** `τmax`, take
the state as `sigma_x`, `sigma_y` and `tau_xy`, with `sigma_y` and `tau_xy`
zero until wired: a normal stress is positive in tension, and `tau_xy` is
positive when it acts along +y on the face whose normal is +x.

### Mohr's circle

An output that draws a plane stress state as Mohr's circle: wire the
stresses into `sigma_x`, `sigma_y` and `tau_xy`, as the plane-stress
formulas take them. Only `sigma_x` has to be wired; the other two read as
zero, and the figure says which were left unwired. The surface of a shaft
in bending and torsion, for instance, is the bending stress in `sigma_x`
and the torsional shear stress in `tau_xy`.

The circle is drawn with σ to the right and τ positive *downwards*, so
point X, the x face's (σx, τxy), turns towards σ₁ the same way the element
turns towards its principal direction, through twice the angle: 2θp on the
circle, θp on the element. Beside it are the stress element as wired and
the principal element, turned through θp, with σ₁ and σ₂ on its faces.
Below it are σ₁, σ₂, τmax and θp. If a stress varies across a sweep, the
circle shows its first point and says so.

### Tolerances

The tolerances domain: tolerance chains, fits and the processes behind
them, from the book *Tolerance chains*. They appear when the deployment
includes the `tolerances` domain. Two ways in:

- **From a mean and a ±t** — the chain formulas of the book's chapters 1
  to 5 (gap, worst case, RSS, a link's share of the variance, σ from Cp,
  thermal growth, a cost model). Every link is two numbers you type.
- **From the drawing** — a [Toleranced dimension](#toleranced-dimension)
  node per size, joined into a [Tolerance chain](#tolerance-chain) where
  a chain needs them, and wired whole into these four:
  - **Chain, worst case** and **Chain, RSS** — wire the chain into
    `chain`. Out come the gap `G` with every part at mid-tolerance, and its
    smallest and largest, `G_min` and `G_max`: worst case adds the half
    tolerances, RSS adds them in quadrature.
  - **Fit** — a hole and a shaft: the smallest and largest clearance
    `C_min` and `C_max` (negative is interference), and `fit`, which says
    clearance, transition or interference.
  - **Dimension to μ and σ** — the mean and standard deviation of a
    centred normal process making the dimension with capability `C_p`
    (default 1, so the band is ±3σ). Wire them into a
    [Monte Carlo generator](#monte-carlo-generator)'s `mean` and `stddev`,
    and the generators into **Gap of a chain**, for the gap of every trial.

The sample *A bearing stack from the drawing* joins five dimensions in a chain and closes it worst case and by RSS.

### Toleranced dimension

One size as a drawing gives it: a `nominal` size and its tolerance, on
one wire. The tolerance is one of:

- **ISO 286 class** — a letter and a grade, capitals for a hole (`H7`)
  and lower case for a shaft (`g6`). The node looks the deviations up at
  the nominal size and shows them under the class. Tabulated up to
  500 mm, grades IT1 to IT18, letters a to u and A to U.
- **ISO 2768-1 general** — f (fine), m (medium), c (coarse) or v (very
  coarse): the ± a drawing's title block gives every size it does not
  tolerance itself. From 0.5 to 4000 mm. A new node starts at ISO 2768-m.
- **deviations** — the upper and lower deviation, `es` and `ei`, as the
  drawing writes them: 20 +0.10/−0.05, or a bought part's catalogue
  tolerance such as a bearing's width.

`nominal`, and `es` and `ei` when given, can be typed or wired; a swept
nominal looks its class up at every point. So can the class: wire a
category into `class` (`H7`, or `m` for ISO 2768-1), or a list of them to
compare several classes side by side, one set of limits each. The `dimension` output goes into
the chain, fit and distribution formulas above and nowhere else. `min`,
`max` and `mean` are the same size as plain lengths, for anything that
takes a number.

### Tolerance chain

The parts of a chain, joined onto one `chain` wire. It has two sections:
wire each [Toleranced dimension](#toleranced-dimension) that opens the gap
as it grows into **opens the gap**, and each that closes it into **closes
the gap**. Each section grows a new slot as the last one is used, as a
[Pack](#pack) does, and a pack of dimensions can go into one slot. The
node shows the gap with every part at mid-tolerance.

The `chain` output goes into the chain formulas and the chain views, as
many as you like, so a chain is wired once however many things read it.
A chain with nothing that closes the gap is the total length of a stack of
parts. One with nothing that opens it is refused by whatever reads it.

### Chain views

Three outputs that draw a chain: wire the same
[Tolerance chain](#tolerance-chain) into `chain` as into a chain formula.
The output's kind picker switches between them and keeps the wire.

- **Chain waterfall** — the gap's band, widened part by part: each column
  adds that part's ± half tolerance, until the band is the worst case. The
  RSS band stands beside it, and the zero line turns red when the worst
  case crosses it. The tallest step is the part to tighten; each part's
  share of the variance is printed under it.
- **Chain contributions** — one bar per part, its share of the gap's
  variance, largest first, over the gap's worst-case and RSS ranges.
- **Chain loop** — the chain as drawn on paper: each part an arrow to
  scale, right where it opens the gap and left where it closes it, with
  its tolerance as the drawing writes it. The gap, too small to see at
  that scale, is magnified underneath.

The parts appear in the order they were wired into the chain, each named
by its node's label. If a part varies across a sweep, the view shows its first point and
says so.

### Restricted catalogues

A restricted catalogue is distributed separately through its course or
project, not bundled with the app. Restricted expressions stay inside the
loaded catalogue: graph documents reference formulas by id, version, and hash
rather than embedding their bodies. This reference intentionally describes
only the common JoveWorks behaviour, not the contents of any supplied
catalogue.

## Statistics

::: tip Advanced nodes
Most nodes in this section and the next appear in the palette only with
**Settings → Show advanced nodes in the palette** turned on: Statistic, the
Monte Carlo generator and receiver, Distribution, Reliability, Best Design,
Pareto, Sensitivity, Assumption Stress, and Select's first passing size and
smallest / largest at. Feasibility and threshold crossing are always there.
A NodeBook that already uses a hidden node works either way.
:::

### Statistic

Reduces a swept series to a wireable number. Available statistics are mean,
median, sample standard deviation (n − 1), minimum, maximum, percentile,
probability, and count. Percentiles use linear interpolation between order
statistics (R type 7, also NumPy's default).

Leave `along` unwired to collapse every axis the value varies along. Wire a
range or generator into `along` to reduce only that axis and keep every other
axis. In a diameter × trial study, wire any generator's `value` to `along` to
obtain one result per diameter. Leaving it unwired pools diameter and trial
into one meaningless number, so JoveWorks warns and names the pooled axes.

Turn on `running` to emit the statistic over the first 1, 2, … samples while
keeping the reduced axis. Plot that result against the trial generator to see
whether a mean or failure probability has settled. Running mode requires
exactly one reduced axis.

`probability` reads categorical verdicts, normally a Compare node. Its `match`
field defaults to `pass`; set it to `fail` for a wireable failure probability.

## Analysis

Graph-level tools that look across several other nodes already on the
canvas, rather than reading one wired value the way a Print or Plot does.

Four of them turn a finished sweep into an answer rather than a picture:
[Select](#select) reads a coordinate off a study (where a limit is
crossed, which stocked size passes first, where a value is least), and
[Best Design](#best-design) picks the winning candidate and names the
constraint that governs it. [Feasibility](#feasibility) shades where
every check passes at once, and [Sensitivity](#sensitivity) ranks which
input moves a result the most.

### Monte Carlo generator

Draws a value from a distribution, sample by sample, instead of taking
one you typed — a **uniform** draw between a low and high bound, or a
**normal** draw around a mean with a standard deviation. It also supports:

- **triangular**, with minimum, most-likely mode, and maximum;
- **lognormal**, parameterised by the mean and standard deviation of the
  variable itself—not the mean and standard deviation of its logarithm;
- **discrete**, with values and optional weights, each on a port that takes
  any number of wires. Here, unlike anywhere else, a wire carrying a list
  counts as that many values rather than a sweep, so one list or several
  single values give the same distribution. Unwired weights mean equal
  weighting, which is also empirical resampling of a measured dataset.

It introduces a
sweepable axis exactly like a range input does: everything wired
downstream becomes a series over its samples, with no separate "trial"
node to add. The sample count is the axis length, and (unusually) is
meant to change over a session — see the Monte Carlo receiver below for
why.

Reach for it instead of a range input whenever the question is
statistical rather than "how does this vary" — a bolt's diameter and a
hole's diameter each measured with manufacturing tolerance, both wired
as **normal** generators around their nominal size, feeding a clearance
formula and a downstream **Print** or histogram of the resulting
clearance's spread, instead of a single worst-case number.

Sampling is deterministic per document: reopening the same NodeBook
reproduces the same draws, and raising the count only ever appends new
samples rather than reshuffling the ones already drawn.

Each distribution parameter (`min`/`max`, or `mean`/`stddev`) is also a
port: typed on the node, and wireable like a check or plot's threshold — an
edge into it overrides the typed value, which still applies once the edge is
removed. Wiring one takes a single value, not a swept series, since nothing
on the axis this node introduces exists yet for it to line up against.

### Monte Carlo receiver

Watches a wired series accumulate and an aggregate converge, sample by
sample, rather than only ever seeing a finished result. Wire anything
downstream of a Monte Carlo generator into a receiver's one input and
use its playback controls to reveal samples progressively; the mean band
and histogram it draws update as playback advances, and can each be
hidden from the receiver's own settings icon if you only want the other.

Playback position is session state — reopening a NodeBook always starts
a receiver back at the beginning. The notebook export always shows the
aggregate at the sample limit you set, regardless of where playback
happens to be paused on the canvas.

### Feasibility

Shades where several existing **Check** nodes all pass at once — the
multi-constraint question a single check can't answer on its own. A part
is rarely gated by one number: a shaft might need a safety factor of at
least 1.5 *and* a bearing pressure under some limit *and* a diameter that
still fits in an assembly. Build each of those as its own Check node
first (as always: a value wired to `value`, a comparison, a threshold),
then add a Feasibility output and tick every check it should require —
the tick list is in the node's own panel, not on the canvas.

There is deliberately **no wire** from a Feasibility node to the checks
it uses — it references them by name from a checklist instead, the same
"pick it from a list, don't wire it" pattern a plot's x/series/facet
axis picker already uses for range inputs. Hovering a row in the
checklist highlights the Check node it names on the canvas, so the
reference stays visible even without a wire; hovering that Check
elsewhere (its own entry in the notebook, say) lights the row back up
the same way.

What you get depends on how many of the checks' inputs are swept:

- **One swept input** — a single shaded band along it: green where every
  ticked check passes, red where at least one fails.
- **Two swept inputs** — a two-colour heatmap, one axis each (pick which
  with the same `x`/`series`/`facet` pickers a plot uses; left unset,
  they are filled in automatically from whichever inputs the checks
  actually vary along).

A Feasibility node needs at least one swept input somewhere in the
checks it references — with everything held at a single value there is
only one cell to shade, which is just what the checks themselves already
show.

Feasibility shows you *where* a design works. To turn that region into a
choice — which of those points to build, and which check is holding it
back — add a [Best Design](#best-design) output over the same checks.

### Select

Reads an answer *off* a sweep instead of leaving you to read it off the
curve by eye. A plot can show that depth of field reaches what you need
somewhere around f/6; a Select node turns that into `f/6.186` as a
**value on a wire** — one you can print, compare, feed into another
formula, or record in the notebook as the setting you chose.

Worked end to end in
[Choosing an aperture](/examples/choosing-an-aperture), which every
example below is drawn from.

Nothing here solves anything. It searches the points the graph has
already evaluated, in the order they were swept, exactly as
[Sensitivity](#sensitivity) does. If the answer lies between two samples,
a crossing interpolates between them; every other mode lands on a sample.

#### The two wires it always needs

- **`value`** — what to search: a swept numeric series, or (for **first
  passing**) a [Compare](#compare) node's verdict.
- **`along`** — *which axis to search it over*, and the unit the answer
  comes back in. Wire the swept range input itself here.

`along` is what makes this node work, and it is the one wire people
forget. A Select node has no dropdown asking which axis you mean: the
wire says it. Wire the f-stop range into `along` and the answer is an
f-number; wire a subject-distance range in instead and the same `value`
gives you a distance. If you type a plain number on `along` instead of
wiring a range, the node says so — "wire the swept range into `along`" —
rather than guessing.

Because the axis comes from a wire, the **`at`** output carries `along`'s
dimension, never `value`'s. Searching a *depth of field* for where it
crosses `300 mm`, with an *aperture* wired into `along`, gives you a
dimensionless f-number — which is the whole point.

#### Four modes, one node

Switch mode from the node's own panel; `value` and `along` stay wired
across the switch, so trying a different question costs nothing.

- **threshold crossing** — where a value meets a bound, interpolated
  between the two samples that bracket it. *Sweep the aperture, wire the
  computed depth of field into `value` and the f-stop input into `along`,
  set the threshold to the depth the shot needs: the answer is f/6.186.*
  A `direction` setting ("either way", "rising", "falling") picks which
  way the value has to be travelling through the bound to count — useful
  when a curve dips below a limit and comes back.
- **first passing size** — the first coordinate where a wired verdict
  reads `pass`, taken **from the samples, never between them**. That is
  exactly what makes it a *settable* answer: f/6.186 is not a stop on any
  lens. Build a **list** (or **Renard**) input of the values you can
  actually set, run them through a [Compare](#compare) against your
  acceptance criterion, and the answer is one of them — `f/8`, not
  `f/6.186`.
- **smallest at** / **largest at** — where a value reaches its minimum or
  maximum along the axis, plus a second output, **`best`**, carrying the
  value it takes there. *Wire depth of field into `value` and maximise:
  `at` is the stop with the most depth, `best` is that depth.* Ties go to
  the first point in sweep order, so the answer never moves between
  re-evaluations.

  Watch for an answer landing on the **end** of the sweep. Depth of field
  only grows as you stop down, so "largest at" alone answers f/22 — the
  last point, not a peak. That is not a fault: it is the node telling you
  the objective on its own does not decide this, and a constraint has to.
  [Best Design](#best-design) is where that goes.

#### What it tells you when the answer is doubtful

- **More than one crossing.** All of them are found. A series has one
  value per point, so only the first can be the value on the wire — the
  node lists the others underneath ("also crosses at …") and warns, so a
  curve that meets its limit twice never quietly reports only half the
  story.
- **A sweep too coarse to interpolate on.** The straight-line estimate
  between the bracketing samples is checked against a curve through one
  extra neighbouring sample. When the two disagree by more than a small
  fraction of the step, the node warns that the answer will move if you
  add points. This is a numerical test, not a point count: three points
  across a gentle curve are fine, and thirty across a knee are not.
- **Nothing found.** No crossing anywhere, or nothing that passes, is an
  ordinary state of a study that isn't sized yet — the node answers with
  a blank and a warning rather than failing. In a two-axis study it says
  *how many* of the columns came up empty ("at 1 of 2 points").

#### Two swept inputs

A Select node collapses only the axis wired into `along`, and keeps every
other axis intact. Sweep aperture *and* subject distance, wire aperture
into `along`, and the answer is a **required f-number per distance** — a
series you can plot against distance like any other, not a single number.
That is the same broadcasting rule the rest of the editor uses; nothing
about a Select node is special-cased for one dimension.

### Best Design

The decision, written into the notebook. Among the candidates where every
referenced **Check** passes, it picks the one where a wired objective is
smallest (or largest), reports the coordinates it sits at, and names
**which check is the reason it can't go further**.

This is the step past [Feasibility](#feasibility). Feasibility shades
*where* a design works; Best Design says *which point to build* and
*what's stopping it improving* — the question a report actually has to
answer.

Wiring it takes one wire and one checklist:

- **`objective`** — the quantity being minimised or maximised: mass,
  cost, depth of field, blur. Set the direction ("smallest" / "largest")
  in the node's panel.
- **checks** — tick the existing **Check** nodes that define feasibility,
  from the same checklist [Feasibility](#feasibility) uses, and for the
  same reason: the bounds you already built *are* the constraints, and
  retyping them here would be a second copy that drifts.

A worked shape, from
[Choosing an aperture](/examples/choosing-an-aperture): sweep the f-stops
a lens can be set to, build a Check for "depth of field ≥ 300 mm" and
another for "diffraction blur ≤ the circle of confusion", wire **depth of
field** into `objective`, tick both checks, and set the direction to
largest. The card reads:

> **f-number 11 — largest at 538.9 mm.**
> 2 of 7 candidates feasible, governed by sharp enough at 4.7% margin.

The last clause is the one that earns the node. **Governing** means the
check with the least *normalised* margin at the winning point —
`(value − threshold) / |threshold|`, sign-corrected so more room is
always a bigger number. Normalising is what makes the comparison mean
anything: at f/11 the blur has 0.72 µm of room and the depth of field has
239 mm of it, and only as percentages (4.7% against 80%) do those two say
anything about each other. A governing margin of 4.7% says the design is
genuinely up against that constraint — this shot is diffraction-limited,
so stopping down further will not buy usable depth. One of 60% would say
the winner is limited by something else, or by the sweep's own bounds.

Two kinds of check are left out of that ranking and reported as being
left out: `==` and `!=` assert equality rather than a bound, so there is
no margin to speak of, and a threshold of zero has no scale for a ratio
to be taken against.

**No feasible candidate is an answer here, not a failure.** When nothing
passes everything, the card says so and names the check that fails at the
most candidates — which is where to look next. A study whose every
constraint is impossible is a real finding worth recording, and it lands
in the notebook like any other.

**No checks at all is legal too**, and means a plain unconstrained
minimum or maximum: "the deepest of these seven stops", with nothing
saying whether any of them is usable.

Notice there is no `along` port here, unlike [Select](#select). A
selection reduces one named axis; a decision reports the winning
coordinate on *every* axis the study varies along — sweep aperture and
subject distance and the card names both — so there is no single wire that could
say which one to answer with.

### Pareto

Some questions have two answers pulling against each other, and no single
best design. Lighter or stiffer. Cheaper or longer-lived. Faster to
machine or better finished. A Pareto output draws every candidate as a
point and joins the ones **no other candidate beats on both objectives at
once** — the front.

That is the honest answer to a two-objective question: not "build this
one", but "these six are worth arguing about, and the rest are simply
worse". [Best Design](#best-design) answers the single-objective version;
this answers the version where you have to choose.

Wiring it takes two wires and one checklist:

- **`x`** and **`y`** — the two objectives. Each gets its own direction
  ("smallest" / "largest") in the node's panel, so *lighter and stiffer*
  and *cheaper and longer-lived* are the same node with different
  settings.
- **checks** — the same checklist [Feasibility](#feasibility) and
  [Best Design](#best-design) use. A candidate that fails a bound you
  already wrote should not be allowed to win a trade-off.

Every candidate is drawn, and how it is drawn says what happened to it:

| Drawn as | Meaning |
| --- | --- |
| filled, joined by the line | on the front — nothing beats it on both |
| faded | dominated: something is better on *both* objectives |
| hollow | fails a referenced check, so it never competed |

Keeping the beaten points visible is deliberate. Seeing *why* the front
stops where it does is most of what the chart is for — and a front that
runs into a wall of hollow points is telling you the constraint is what
is limiting the design, not the trade-off.

**The line is a staircase, not a straight join.** A straight line between
two candidates would imply designs in between that were never evaluated.
The step turns through the corner that is worse on both objectives, which
is the actual boundary of the region the front dominates, and it keeps
the front looking like what it is: a handful of discrete designs.

**Two objectives, not more.** Two is what a scatter can show, and a front
whose dominance the picture cannot explain is worse than no picture.

**Ties both survive.** Two designs with identical scores beat each other
on neither count, so both stay on the front. That is the right answer —
dropping one would hide a real alternative.

Click a point to mark it. That is the same document-wide mark every other
figure understands, so the design you pick off the front is identified by
letter on the plots, the table and the feasibility map too — see
[Candidates and marks](./candidates.md).

### Sensitivity

"Which input actually matters?" — a tornado diagram, without hand-sweeping
every input in turn to find out. Wire a Sensitivity output to whatever
value you want to explain (a formula's result, same as any other output's
`value` port). It then finds every input in the document that has a
bracket to swing across:

- a **range** input (linear, logarithmic, list or Renard) uses its own
  start/stop — a categorical sweep (`{H7, K7, …}`) is
  left out, since a numeric swing has no meaning on an unordered axis;
- an ordinary **scalar** input can still take part if the formula port
  it's wired to declares a valid range in the catalogue (its bracket
  comes from there instead).

For each candidate, every *other* input is held at a representative
value, the candidate itself is set to its low bound and then its high
bound, and the wired value is read at both. The bar for each candidate
spans those two readings; inputs are ranked by how far apart they are,
so the widest bar at the top is the one to focus on first if you only
have time to refine one measurement.

This is plain forward evaluation, repeated — never a solver, and never
approximate. It runs live as the document changes, the same as every
other output.

For example, wire a Sensitivity output to a shaft's computed safety
factor in a graph with five range/scalar inputs — diameter, applied
torque, fillet radius, material strength, required factor — and the
tornado ranks which of the five is worth tightening a tolerance on or
measuring more carefully; a narrow bar for material strength but a wide
one for fillet radius says the stress concentration, not the material
choice, is what's actually driving the design's margin.

### Assumption Stress

Use this after selecting a design when the question is **how much room the
assumption has**, not which input matters most. Wire one deterministic,
monotonic range to **`along`** and select the existing Check nodes it should
watch. The range's first point is the authored assumption; its later points
challenge that assumption in order.

For a marked design, the NodeBook overlays every one-sided Check as a
normalised margin. Zero is failure, so a safety factor check `S ≥ 1.5` and a
deflection check `δ ≤ 3 mm` can share one picture even though their raw units
are different. The table keeps the raw readings visible: authored value,
tested-end value, and the first failure coordinate.

Sweep a load factor from 1.20 to 1.80, mark the diameter you chose, and the
report can say “candidate A reaches the deflection limit at 1.46.” This is a
deterministic robustness statement, not a failure probability. For the short
comparison with Sensitivity, Best Design, and Reliability, see
[Analysis](./analysis.md).

### Distribution

A report-stable histogram or empirical cumulative distribution function
(ECDF) over a sampled value. The `over` axis defaults to the shared Monte Carlo
trial axis; `facet` makes one panel per value of a second axis. Further axes are
never silently pooled: a warning says which were dropped.

Histogram bins default to the Freedman–Diaconis rule, falling back to Sturges
when the interquartile range is zero. This is intentionally independent of
canvas pixel width, so a report looks the same on screen and in print. The CDF
is an empirical step curve. Requested percentile rules use the exact same
type-7 calculation as a Statistic node, and an optional fitted normal curve
can be overlaid in either view.

### Reliability

References existing Check nodes and reports trials, observed failures, failure
probability Pf, a Wilson confidence interval, reliability index β, and a
convergence indication for each check and their combined AND. Wilson intervals
remain informative at zero observed failures. Over a design sweep (Monte Carlo
trials crossed with a diameter range, say) it reports one block per design,
headed by its coordinates, rather than one figure pooled across designs.

Zero failures never means zero risk: with n trials the report says `Pf < 1/n`
and `β > Φ⁻¹(1 − 1/n)` instead of infinity. If the checks do not vary along the
trial axis, the card says that nothing in the study is random rather than
presenting a confident but meaningless Pf of zero or one.
