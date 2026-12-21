---
theme: default
title: JoveWorks
info: |
  Build engineering NodeBooks — a seminar on JoveWorks, a browser-based node
  editor for engineering calculations.
author: Thomas Van Riel
transition: slide-left
colorSchema: light
fonts:
  sans: ui-sans-serif, system-ui, -apple-system, Segoe UI
  local: ui-sans-serif, system-ui, -apple-system, Segoe UI
  mono: JetBrains Mono
  weights: '400,600'
layout: cover
class: text-left
---

# JoveWorks

## Build engineering NodeBooks

Calculations you can see, sweep, and hand in

<!--
Thirty minutes: where we started, the idea, three live demos, sweeps, the report, other subjects, and how to run it for a course.
-->

---

# Where we started: Python notebooks

```python
for d in range(20, 62, 2):            # try every diameter
    S = safety_factor(T, d)
    results.append((d, S))
plot(results); axhline(1.5)           # where does it cross?
```

- The course explored its calculations in **Jupyter**, on a shared formula library
- Every notebook took the same shape: a chain of formulas, then **what if this input changes?**
- One swept 14 key lengths × 8 diameters into a contour
- The answer was read where a curve crosses the limit

That shape is the idea JoveWorks is built on: **the sweep is the study**.

<!--
Our Python notebooks taught us what the course actually does: compute a chain, then vary an input and look for the crossing. JoveWorks keeps that, and makes the chain itself visible.
-->

---

# The graph is the calculation

<JwEmbed example="slide-beam-start" embed="canvas" :height="410" />

<!--
LIVE, the real editor, at the start of a study. A steel cantilever bar, 20 mm wide and 500 mm long, with 200 N at its tip: two catalogue formulas, I = b·h³/12 and δ = F·L³/(3·E·I), and a check, δ ≤ L/250 = 2 mm. At a 20 mm height the check is red, 2.976 mm. Every node is live: change the height to 25 mm and it turns green.

Try a wire of the wrong unit: drag the tip load onto the check node, and the check refuses it, newtons into a length.

Then turn the height into a range, 15 to 40 mm in 26 points: nothing is rewired. Sparklines appear on every node downstream, and the check reports how many points pass. The next slide is this same bar, finished.

Steps:
1. Follow the chain left to right: five inputs, the moment of inertia, the tip deflection, the check. The check is red: 2.976 mm against 2 mm.
2. On Bar height h, click the 20 and type 25, Enter. The deflection drops to 1.524 mm and the check turns green.
3. Drag from Tip load F's output dot onto the check's value port. The wire will not attach: newtons are not a length.
4. Hover Bar height h and switch its kind from "value" to "linear range". Set it from 15 to 40 mm, 26 points.
5. Point at the sparklines on the two formulas, and at the check: fails at 8 of 26 points.
-->

---
layout: full
---

<JwEmbed example="slide-beam" embed="notebook" />

<!--
LIVE. The same bar, finished: a section frame, a plot, and the tip load exposed as a slider. A steel cantilever bar, 20 mm wide and 500 mm long: how tall must it be for a tip deflection ≤ L/250 = 2 mm? Two catalogue formulas, I = b·h³/12 and δ = F·L³/(3·E·I). The height is swept 15 to 40 mm; the curve crosses the limit at 23 mm. Drag the load slider in the NodeBook and watch the crossing move. Point at the NodeBook panel on the right: the report is building itself.

Steps:
1. Point at the frame on the canvas, "A steel cantilever", and at the same section in the NodeBook: its note is the prose, its outputs are the results.
2. In the NodeBook, drag the Tip load F slider from 200 N to 400 N. The plot's crossing moves from 23 mm to about 29 mm, and the check fails at more points.
3. Drag it back to 200 N.
4. Point at the printer icon in the NodeBook header: Export PDF, the hand-in.
-->

---

# Sweep, don't solve

Set any input to a **range** and everything downstream becomes a series. Nothing is rewired.

| Range | Use |
|---|---|
| Linear — 20 to 60 mm, 21 points | How does it behave? |
| Logarithmic — 10⁴ to 10⁸ | Power laws, fatigue, bearing life |
| List — 25, 30, 35, 40 | The sizes you can buy |
| Renard series — R10, 10 to 100 | Preferred numbers |
| Categories — H7, H8, K7 | Fit classes |

Two swept inputs give a **grid**: a contour of the design space.

<!--
Point count, not step size. Sweeping the sizes you can actually buy is usually the question worth asking.
-->

---

# Two sweeps make a grid

<JwEmbed example="slide-stress-grid" embed="notebook" :height="410" />

<!--
LIVE. The force is a list too, 5 to 20 kN: every force meets every area, a 4 × 8 grid, with no second node. A Feasibility output refers to the check by name and shades where it holds: 26 of 32. A bigger force needs a bigger area; the boundary is the design rule.

Steps:
1. Hover Force F: a list, 5, 10, 15 and 20 kN. Hover Area A: a linear range, 50 to 400 mm² in 8 points.
2. Point at the Stress σ node: "4 along force F × 8 along area A", one node, a whole grid.
3. In the NodeBook, read the check, fails at 6 of 32 points, and the Where it holds map below it: passes at 26.
4. Trace the boundary in the map: each step up in force needs the next area up.
-->

---
layout: two-cols-header
layoutClass: gap-x-10
---

# Why there is no solver

::left::

*"What diameter gives S = 1.5?"* is a fair question. In a course, a sweep answers it better:

- The curve shows the answer **and how sensitive it is** around it
- The student sees **which limit governs**, not just a number
- Several open inputs make a **design study**, not an equation
- Where a textbook prints a rearranged form, the catalogue offers it

::right::

Inversion would answer *worse*:

- the inverse is a **set**, not a value: tables, fits and applicability conditions make it piecewise
- a target **underdetermines** the inputs
- a root-finder walks happily **outside a formula's valid range**
- and it hands a student `d = 37.4` instead of the constraint that governs the design

<!--
This is the decision people ask about most. The point for teaching: a solver hands over a number; a sweep shows the design. OVERVIEW.md has the full argument.
-->

---

# From a study to a decision

| Question | Node |
|---|---|
| Does it pass? | **Check** — `S ≥ 1.5` at every point |
| Where is the limit? | **Select** — threshold crossing, first passing size |
| Where does everything pass at once? | **Feasibility** map |
| Which design, and what governs it? | **Best Design** |
| What is the trade-off? | **Pareto** front |
| Which input matters most? | **Sensitivity** tornado, **Assumption Stress** |
| How often does it fail? | **Monte Carlo** → **Reliability** |

<!--
These nodes read the sweep the graph already computed. Nothing is solved; everything is searched.
-->

---

# The NodeBook is the report

<div class="text-figure">
<div>

- **Section frames** on the canvas are the sections of the report: prose, values, checks, plots, in reading order
- It **updates live** while the graph is built
- A slider can be **exposed in the NodeBook**, so the reader moves the input
- **Export to PDF** to hand in; **export to Jupyter** to take the calculation further

</div>
<div>

<div class="figure fade"><img src="/notebook-report.png" alt="The NodeBook panel of the pocket-milling example: two sections of prose, a value, an exposed slider and a contour plot"></div>
<p class="figure-caption">The pocket-milling example's NodeBook, as the editor shows it</p>

</div>
</div>

<!--
Not a second document: a view over the graph. Arranging the canvas arranges the report.
-->

---

# Textbook formulas stay out of the hand-in

<div class="text-figure">
<div>

- A NodeBook refers to each formula by **id, version and content hash** — it never contains one
- The **PDF** shows the citation and the number, `R&M 17.1A`, `i = 2.478`, not the equation
- In the PDF, an expression appears only where a student places an **Equation** output on purpose. The **Jupyter export** recomputes, so it does contain the expressions
- The restricted catalogue lives in a **private repository**; the app and this repo contain no textbook content
- A changed formula is **detected**, and the node offers to update — never a silent recompute

</div>
<div>

<div class="figure placeholder">A crop of an exported PDF</div>

</div>
</div>

<!--
This is what lets students submit and share files under a textbook licence.
-->

---

# Any subject, mostly without code

A **domain** is a folder. Name it in `JOVEWORKS_DOMAINS` and the build includes it; a domain without code changes nothing outside its folder.

<div class="two-trees">
<div>

### Photography — files only

```text
photography/
├─ domain.json         its name in the menu
├─ catalogues/
│  └─ photography.json 31 formulas
├─ books/
│  └─ photography.html the book they cite
└─ samples/
   ├─ depth-of-field.nodebook.json
   ├─ depth-of-field.sample.json  menu, tour
   └─ … three more studies
```

<p class="note">The same sweeps, checks and Best Design as machine design.</p>

</div>
<div>

### Shafts — files and code

```text
shafts/
├─ domain.json    requires: stresses
├─ catalogues/    as on the left
├─ samples/       as on the left
├─ schema.ts      new node kinds in the file
├─ kernel.ts      typing, the beam solver
├─ present.tsx    the shaft drawing
├─ editor.tsx     load, support, shaft nodes
└─ tsconfig*.json + two lines in the root tsconfig
```

<p class="note">Code only when the subject needs a new kind of node.</p>

</div>
</div>

A school builds JoveWorks with its own domains and nothing else.

<!--
domains/README.md is the guide. The engine and editor know nothing about machine parts.
-->

---

# Under the hood

```mermaid {scale: 0.9}
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif", "fontSize": "15px", "primaryColor": "#ffffff", "primaryBorderColor": "#d9dde3", "primaryTextColor": "#1b1f24", "lineColor": "#6b7280", "dropShadow": "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.08))"}}}%%
flowchart LR
  units(units) --> schema(schema) --> kernel(kernel) --> editor(editor) --> domains("domains/*")
  schema --> nodes(nodes) --> editor
  classDef default font-weight:600
```

Each package uses only those to its left: **units** and dimensions, the **schema** of the files, the **kernel** that evaluates the graph, the base **nodes**, the **editor**, and a **folder per subject**.

- **TypeScript** throughout; the kernel has no React and no browser — it is tested on its own
- Expressions are **parsed and compiled**, never `eval`; one forward pass, in topological order
- Every value is a **series over labelled axes**; a scalar is the zero-axis case
- **~1,900 tests**, with the worked examples' numbers pinned

<!--
ARCHITECTURE.md walks through this. The layering is enforced by the build, and a test checks that the enforcement holds.
-->

---

# Running it for a course

- A **static web app**: no server code, no database, no student accounts
- Deploy a **prebuilt release** on any web server, a container, a Netlify-like platform, or a **fork in your own GitLab** (recommended)
- Course content is **files you own**: catalogues written in the bundled author app or YAML, and an optional course book
- Student work **autosaves in the browser** and saves to a file
- English and Dutch

<div class="compact">

| Option | Who runs the build | To update | Restricted content stays on your infrastructure |
|---|---|---|---|
| Static web server | Nobody — a prebuilt zip | Replace the folder | Yes |
| Docker container | Your pipeline, in the image | Rebuild, redeploy | Yes |
| Netlify-like platform | The platform, on every push | `git push` | **No** |
| **Fork in self-hosted GitLab** (recommended) | Your GitLab CI | Merge the release tag | Yes |

</div>

<!--
HOSTING.md compares the four options. Choose the URL before announcing it: browser-saved work belongs to one address.
-->

---
layout: center
class: text-center
---

# Try it

## [joveworks.thomasvanriel.com](https://joveworks.thomasvanriel.com)

Help → Examples opens a complete study with a short tour

<div class="mt-10 opacity-70">

MIT-licensed · free to use · github.com/JoveWorks/joveworks

</div>

<!--
Questions. If time allows: open a blank NodeBook and build the platform study from scratch.
-->
