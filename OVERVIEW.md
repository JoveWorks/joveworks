# JoveWorks — overview

What JoveWorks is, how a student uses it, and the reasoning behind its
design. For how the code is built, see [ARCHITECTURE.md](ARCHITECTURE.md).

A student wires inputs, formulas and outputs together on a canvas, and **the
graph is the calculation**. It was built for a university course on
dimensioning machine parts, whose formulas come from *Roloff & Matek*, and
every formula carries a citation back to its source.

The point is not to compute a number once. It is to **sweep a design space**:
try every shaft diameter in a standard series, see which ones satisfy every
constraint at once, and look at the result as a graph.

**Learning is free.** The engine and editor are open source and stay that
way, with no paid tier planned for the core tool.

---

## How a student works with it

1. **Open a link.** It is a static web app: nothing to install, no account.
2. **Load the course catalogue**, a file handed out through the course LMS,
   unless the deployment already includes it. A loaded catalogue stays in
   the browser; this is a first-run step, not a per-session chore.
3. **Drag in formulas** by equation number or by what they compute. Each
   arrives as a node with typed ports: inputs on one side, the result on the
   other.
4. **Wire them up.** Bad connections do not attach: a force output will not
   enter a length input, and neither will a wire that would create a cycle.
5. **Set the knowns.** Type `250 kW` or `1450 rpm`. Units are explicit and
   converted at the boundary; an undeclared unit is an error, never a guess.
6. **Turn an input into a range** and the whole graph becomes a study. This
   is the part that matters; see below.
7. **Frame related nodes into sections.** Section frames become the sections
   of the report. Lighter group frames organise the canvas without adding a
   heading; they nest, and collapse to show only their incoming and outgoing
   wires.
8. **Export the NodeBook**: prose, values, checks and plots in reading order,
   as a PDF to hand in. The graph itself saves as a `.jove.json` file, and
   autosaves in the browser.

---

## Sweeps: the part that matters

The course's earlier Python notebooks all do the same thing. They compute a
chain of formulas, then ask *what happens if this input changes?*, plotting
safety factor against key length or surface pressure against diameter. One
sweeps 14 key lengths × 8 diameters and draws a contour.

That is the primary use, not an add-on.

### How it works

**Set any input to a range instead of a value.** Everything downstream
becomes a series automatically: no rewiring, no loop to write. The graph you
already built is the study.

```
  ┌──────────────┐
  │ d = 20…60 mm │──┐          ┌───────────────┐      ┌─────────────┐
  │   21 points  │  ├─────────▶│  R&M 11.14    │─────▶│   S  (—)    │
  └──────────────┘  │          │  τ_t = …      │      │ safety fact.│
                    │          └───────────────┘      └──────┬──────┘
  ┌──────────────┐  │                                        │
  │  T = 1.2 kNm │──┘                                        ▼
  └──────────────┘                                    ┌─────────────┐
         scalar                                       │  plot vs d  │
                                                      │  ─── S=1.5  │
                                                      └─────────────┘
```

**Sweep two inputs and you get a grid**: a surface over the design space,
drawn as a contour or heatmap. The key-design notebook, without the nested
loop.

**Overlay the acceptance threshold.** A line at `S = 1.5` turns a curve into
an answer: every size past the crossing works. This is the step the
notebooks did by eye, and it is what makes the graph a design tool rather
than a plot.

### Range kinds

| Range kind | Use |
|---|---|
| **Linear**: 20 to 60 mm, 21 points | The default. A fixed **number of points**, both ends included |
| **Logarithmic**: 10⁴ to 10⁸, 40 points | Power laws and anything spanning decades |
| **List**: 25, 30, 35, 40 | **Standard sizes**, the realistic design case |
| **Renard series**: R10 from 10 to 100 | Preferred numbers, the steps stock parts come in |
| **Catalogue table** | Rows picked from a catalogue table, through a node of its own |
| **Categorical list**: H7, H8, K7 | Fit classes and other named values, on an ordinal axis |

**Logarithmic ranges are not optional for this course.** Fatigue S–N curves
are log–log by construction, and bearing life is a power law
(`L₁₀ ∝ (C/P)^p`). Sampling a decade-spanning quantity linearly puts nearly
every point at one end and leaves the knee unresolved. A logarithmic sweep
also defaults its plot axis to log, so the straight line a student is meant
to recognise looks straight.

**Point count, not step size, is the primary control.** "21 points from 20
to 60" says what is meant; "20 to 60 in steps of 2" invites the question of
whether 60 is included. A point count makes a sweep's cost predictable, and
a two-input grid is simply `n × m`.

**Sweeping the sizes you can buy is usually the question worth asking.**
Linear and logarithmic ranges are for understanding behaviour; lists and
standard series are for choosing a part.

**Not everything swept is a number.** Fit classes are categorical values with
a declared set of allowed entries, so a typo is rejected rather than
computed. Sweep diameter numerically and fit class categorically, and you get
one curve per fit class on a shared axis.

### From a study to a decision

A sweep shows the design space; the analysis nodes read it.

| Question | Nodes |
|---|---|
| Does it pass? | **Check** (`S ≥ 1.5`, pass or fail at every point), **Compare** for a verdict to wire onward |
| Where is the limit? | **Threshold crossing**, **first passing size**, **smallest / largest at** |
| Where does everything pass at once? | **Feasibility**: the region of a grid where every referenced check passes |
| Which design is best, and why? | **Best Design**: the feasible point that wins an objective, the check that governs it, and the runners-up |
| What is the trade-off? | **Pareto**: the candidates no other candidate beats on both objectives |
| Which input matters? | **Sensitivity** (a tornado of one-at-a-time swings), **Assumption Stress** (how far an assumption can move before a marked design fails) |
| How often does it fail? | **Monte Carlo** generators, **Distribution**, **Reliability**: failure probability with a confidence interval and reliability index |

**A study can name the design you chose.** Click a design on any figure and
it is marked across the whole NodeBook: the same lettered candidate on the
plot, the table row, the feasibility map and the Pareto front. A mark is
stored as a coordinate (`d = 40 mm`), not a row number, so it survives
resampling the range and reads correctly in the report: *candidate A:
d = 40 mm, 2.47 kg*.

### Why this replaces solving for an input

The kernel only evaluates **forwards**; it never rearranges a formula to
solve for an unknown. That was measured, not assumed. In the course's 23
earlier notebooks, the one function doing genuine symbolic algebra, equation
reordering, had **zero calls**, and it raised an error on every invocation
without anyone noticing. Computer algebra was a habit, not a requirement
anyone exercised.

That sounds like a limitation and mostly is not:

- **Rearranged forms are catalogue content.** R&M numbers its own
  (`17.1A`/`B`/`C` are one relation in three arrangements); the catalogue
  links them with `variantOf` and the editor offers *same equation, solved
  for…*.
- **Where no rearrangement exists, sweep and read off.** "What diameter gives
  a safety factor of 1.5?" is answered by a curve crossing a threshold, and
  the curve shows the sensitivity around the answer that a single returned
  number hides.
- **Where several inputs are open, it is a design study, not a solve**:
  checks over a swept grid, a feasibility map, and a Best Design card naming
  the governing constraint. The question behind "solve for the input" is
  nearly always this one.

### Why inversion would answer worse

The request keeps coming back, so the reasoning is worth stating in full.

- **The inverse is not a function.** Catalogue lookups, fit tables,
  categorical ports and `appliesWhen` variants make the graph piecewise and
  partly discrete. The preimage of a target is a set, sometimes an interval,
  sometimes empty. A solver returns one number and hides which it was, and
  silently picks one root of a formula that has two; the graph shows both.
- **A target underdetermines the inputs.** A real graph has many free
  inputs, so a target picks out a region, not a point. Goal seek becomes
  well-posed only once every input but one is pinned, and by then the
  remaining one-dimensional question is exactly what a sweep answers, with
  its neighbourhood attached.
- **Valid ranges are load-bearing data.** A root-finder converges happily to
  a design outside a formula's declared range, or into a region where a
  different variant applies. Forward evaluation re-checks `appliesWhen` at
  every point of the grid.
- **It would dissolve the invariants underneath everything else.** Dimensions
  are checked when a wire is made because port direction is fixed. One
  topological pass works because the graph is acyclic and deterministic. A
  solver adds initial guesses, tolerances, non-convergence as a value state,
  and cost multiplied by every sweep cell; candidates and the notebook
  assume one deterministic value per node.
- **It teaches the wrong thing.** Handing a student `d = 37.4` from a black
  box is the opposite of showing them the constraint that governs the
  design, which the Best Design card already does.

If a genuine need ever survives all of that, the only form that fits is an
explicit **solver node**: one declared free input, a declared bracket,
bisection over the existing forward pass, contained in its own subgraph,
never a reversal of the graph's direction. Nothing has argued for it yet.

---

## What it looks like

Three columns: palette, canvas, NodeBook. The canvas is always in the middle
and always dominant; both side panels collapse.

```
┌──────────────────────────────────────────────────────────────┐
│ File Edit View Help                                          │
├────────────┬──────────────────────────────┬──────────────────┤
│ ┌────────┐ │  ┌─ Belt forces ──────────┐  │ ## Belt forces   │
│ │search  │ │  │  ┌──────────────────┐  │  │ Sizing for the   │
│ └────────┘ │  │  │ F_t    R&M 16.4  │  │  │ lab rig…         │
│ 16.1 speed │  │  │ 2457 N           │  │  │                  │
│ 16.4 force │  │  └──────────────────┘  │  │ F_t = 2457 N     │
│ 16.7 power │  │  ┌──────────────────┐  │  │ ✓ S = 1.8 ≥ 1.5  │
│ 16.9 …     │  │  │ S      R&M 16.9  │  │  │                  │
│            │  │  │ ▁▂▃▅▆█  d        │  │  │ ▁▂▃▅▆█           │
│            │  │  └──────────────────┘  │  │ Fig 2: S rises   │
│            │  └────────────────────────┘  │ past 1.5 at 38mm │
└────────────┴──────────────────────────────┴──────────────────┘
```

**There is no properties panel.** Values, units and ranges are edited on the
node itself. Otherwise the canvas would show a diagram while the real work
happened beside it, and the graph would stop being the calculation.

**Nodes are compact by default**: name, citation, result. They open on
selection or hover, can be pinned open, and a node missing a required input
says so even while compact.

**A swept value shows a sparkline** where a scalar shows a number, labelled
with the axis it varies along, so a sweep can be watched propagating through
the graph.

**Units are text on the port; colour means state.** One chapter alone uses
`N`, `mm`, `N/mm²`, `W`, `Nm`, `m/s`, `rpm` and `%`, so colour-coding
dimensions would produce a palette nobody could learn. Colour is spent where
it earns its keep: quarantined, outside its `appliesWhen` condition, failing
check, error.

---

## The NodeBook

The graph replaces the *calculation*. It does not replace the *document*:
what a student hands in is still prose, results and plots in reading order.
So the notebook comes back, not as a second tool but as a **view over the
graph**.

**Section frames are the NodeBook's sections.** Give a frame a title and a
note, put output nodes inside it, and it renders as a section: prose first,
then its results. Arranging the canvas arranges the report.

```
canvas                              NodeBook panel
┌─ Establish gear ratio ──────┐     ## Establish gear ratio
│  "We need an initial…"      │     We need an initial estimate…
│   [n₁]→[R&M 17.1A]→[i]      │     i = 2.478  (—)
│         ▣ i                 │
└─────────────────────────────┘     ## Chain forces
┌─ Chain forces ──────────────┐     F_t = 2457 N
│   [P]→[R&M 16.4]→[F_t]      │     ✓ S = 1.8 ≥ 1.5
│      ▣ F_t  ▣ S  ▣ plot     │     [plot: F_t vs d]
└─────────────────────────────┘
```

The panel **updates live**, so the document takes shape while the graph is
built rather than being discovered at export time.

**Important inputs can be exposed in the NodeBook.** Turn on *Expose in
NodeBook* on a slider, and every section holding a result that depends on it
gets a compact slider of its own, placed once between the section's prose
and its results. These are views of the one input, not copies: moving any of
them updates the canvas and every result downstream.

### Output nodes

| Kind | What it shows |
|---|---|
| **Print** | A value with its unit, label and significant figures |
| **Check** | An assertion, `S ≥ 1.5`, as pass or fail at every point |
| **Plot** | One figure inferred from what is wired in: lines, dots, heatmaps, contours, facets, with threshold overlays |
| **Table** | A swept series as rows: standard sizes against results, exportable as CSV |
| **Equation** | A wired formula's own expression, typeset; the opt-in way to show one |

The analysis nodes above draw their own figures and cards in the same panel.
The **check** is what makes the NodeBook a *dimensioning report* rather than
a list of numbers: it is the scalar counterpart of the threshold line on a
curve, and a section full of green checks is the actual deliverable.

### Exporting

Export produces the submittable artefact, a PDF through the browser's print
dialog. It carries **the citation and the numbers, not the expressions**:
`R&M 17.1A` and `i = 2.478`, not the equation itself.

That is deliberate. Saved graphs never embed formulas, but an exported PDF
showing `τ_t = T/W_t` would put textbook content back into a file that
circulates. The only way an expression reaches the NodeBook is an Equation
output that the student places on purpose.

The **Jupyter export** goes the other way: the graph compiled to a notebook,
or a plain Python script, for a student who wants to take a calculation
further than the editor goes. It recomputes, so it must contain the
expressions. When a restricted catalogue is involved, the editor says so
before saving and the notebook states on its first page that it is for
personal study and may not be shared.

---

## Formulas are data

A formula is a record (expression, ports, units, citation) that the kernel
reads. None is written as code.

| Field | Purpose |
|---|---|
| Expression | The equation itself, as text the kernel parses |
| Ports | Each with a **dimension** and a display unit |
| Citation | `R&M 17.1B`, traceable to the source |
| Description | What it computes, and when it applies |
| Valid range | Where the formula holds; Sensitivity sweeps an input across it |
| `appliesWhen` | The condition under which this formula is the right one |
| `variantOf` | Links the rearranged forms of one relation |
| Status | Verified, unverified, or **quarantined** |

Formulas are written in the **catalogue-author app** that ships with
JoveWorks, or by hand in YAML. A student can also type an equation of their
own into a custom-equation node, save it, and reuse it.

**Units are canonical inside**: mm, N, s, rad, K, converted at the
boundary. Angles are radians inside and degrees on screen. Dimensions are
port types, so an error is caught when the wire is made, not when someone
reads a wrong answer.

**Quarantine protects correctness.** The course's earlier formula library
silently computed wrong answers: about a dozen confirmed defective formulas,
and no tests. Here, a formula whose correctness is not signed off, or whose
unit could not be resolved, is marked and **cannot be evaluated**. It stays
visible, neither silently usable nor silently dropped.

---

## One tool, many subjects

Nothing in the kernel or editor knows about machine parts. Everything
specific to a subject lives in a **domain**: a folder of catalogues, sample
NodeBooks, the HTML book the formulas cite, and, only when the subject needs
new kinds of node, code.

Most subjects need no code. The photography material in the examples domain
is one catalogue of lens and exposure formulas and its book, and it supports the same sweeps, checks
and Best Design decisions as machine design. The shafts domain is the
example of a domain with code: load and support nodes, a beam solver and a
drawing of the shaft.

A deployment chooses which domains it includes, so a school builds
JoveWorks with its own course content and nothing else.

---

## How catalogues are shared

This is shaped by a hard constraint: **the Roloff & Matek expressions may not
be redistributed.**

| Piece | Distribution |
|---|---|
| Editor and kernel | Public. They contain **no textbook content** |
| R&M catalogue | **Restricted.** Reaches students as a file through the course LMS, or is built into a deployment the school controls |
| Other sources, own formulas | Unrestricted; a catalogue is just a file |

Several catalogues can be loaded at once, so a course pack, a standards set
and a student's own formulas coexist, told apart by their citations.

**Saved graphs never embed formulas.** A graph references each formula by
ID, version and content hash. Three consequences:

- A graph file can be shared, submitted or committed **without carrying
  restricted content**.
- Opening a graph against a changed formula **says so** and offers to update
  the node, instead of quietly recomputing different numbers.
- A graph needs its catalogue present to open. That is the deliberate trade.

The restricted catalogue lives in a separate private repository: a
repository boundary rather than a `.gitignore`, so the restriction cannot be
lost to a stray `git add -A`.

---

## Where the numbers come from

Correctness is checked against the course's earlier notebooks, whose results
are frozen as test fixtures: the belt lab's `i = 4.444`, `v = 7.069 m/s` and
`F_t = 435.7 N`, or the chain drive's `i = 2.478` and `a = 1007 mm`. The
formulas themselves are transcribed by hand from the textbook.

Reproducing those numbers proves the transcription is *faithful*. It does not
prove a formula is *correct*: a defect in the source survives it. Hence
sign-off, hence quarantine, and hence formulas without a reference result
stay marked unverified rather than assumed sound.

---

## Read next

| Document | For |
|---|---|
| [README.md](README.md) | Running JoveWorks for a course |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the code is organised |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Building, testing and changing it |
| [ROADMAP.md](ROADMAP.md) | Open questions and planned work |
