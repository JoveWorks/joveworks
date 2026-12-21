---
theme: default
title: JoveWorks
info: |
  Build engineering NodeBooks — a seminar on JoveWorks, a browser-based node
  editor for engineering calculations.
author: Thomas Van Riel
transition: slide-left
colorSchema: light
layout: cover
class: text-left
---

# JoveWorks

## Build engineering NodeBooks

Calculations you can see, sweep, and hand in

<!--
Thirty minutes: where we started, the idea, two live demos, sweeps, the report, other subjects, and how to run it for a course.
-->

---
layout: center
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

<JwEmbed example="slide-stress" embed="canvas" :height="440" />

<!--
LIVE, the real editor. σ = F / A: a force and an area into a divide, and a check, σ ≤ 120 N/mm², green. Every node is live: change the area to 80 mm² and the check turns red. Try wiring the force into a port of the wrong unit: it will not attach.

Then turn the area into a range, 50 to 400 mm² in 8 points: nothing is rewired. Sparklines appear on every node downstream, and the check reports how many points pass.
-->

---
layout: full
---

<JwEmbed example="slide-beam" embed="notebook" />

<!--
LIVE. A steel cantilever bar, 20 mm wide and 500 mm long: how tall must it be for a tip deflection ≤ L/250 = 2 mm? Two catalogue formulas, I = b·h³/12 and δ = F·L³/(3·E·I). The height is swept 15 to 40 mm; the curve crosses the limit at 23 mm. Drag the load slider in the NodeBook and watch the crossing move. Point at the NodeBook panel on the right: the report is building itself.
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

<JwEmbed example="slide-stress-grid" embed="notebook" :height="440" />

<!--
LIVE. The force is a list too, 5 to 20 kN: every force meets every area, a 4 × 8 grid, with no second node. A Feasibility output refers to the check by name and shades where it holds: 26 of 32. A bigger force needs a bigger area; the boundary is the design rule.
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

- **Section frames** on the canvas are the sections of the report: prose, values, checks, plots, in reading order
- It **updates live** while the graph is built
- A slider can be **exposed in the NodeBook**, so the reader moves the input
- **Export to PDF** to hand in; **export to Jupyter** to take the calculation further

<!--
Not a second document: a view over the graph. Arranging the canvas arranges the report.
-->

---

# Textbook formulas stay out of the hand-in

- A NodeBook refers to each formula by **id, version and content hash** — it never contains one
- The **PDF** shows the citation and the number, `R&M 17.1A`, `i = 2.478`, not the equation
- An expression appears only where a student places an **Equation** output on purpose
- The restricted catalogue lives in a **private repository**; the app and this repo contain no textbook content
- A changed formula is **detected**, and the node offers to update — never a silent recompute

<!--
This is what lets students submit and share files under a textbook licence.
-->

---

# Any subject, mostly without code

A **domain** is a folder. Name it in `JOVEWORKS_DOMAINS` and the build includes it; nothing outside the folder changes.

<div class="grid grid-cols-2 gap-8 mt-4 domain-trees">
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

The same sweeps, checks and Best Design as machine design.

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
└─ tsconfig*.json + a line in the root tsconfig
```

Code only when the subject needs a new kind of node.

</div>
</div>

A school builds JoveWorks with its own domains and nothing else.

<style>
.domain-trees h3 { margin-bottom: 0.4rem; }
.domain-trees pre { font-size: 0.75rem !important; line-height: 1.35 !important; }
.domain-trees p { font-size: 0.85rem; opacity: 0.8; }
</style>

<!--
domains/README.md is the guide. The engine and editor know nothing about machine parts.
-->

---

# Under the hood

```mermaid {scale: 0.9}
flowchart LR
  units --> schema --> kernel --> editor --> domains["domains/*"]
  schema --> nodes --> editor
```

Each package uses only those to its left: **units** and dimensions, the **schema** of the files, the **kernel** that evaluates the graph, the base **nodes**, the **editor**, and a **folder per subject**.

- **TypeScript** throughout; the kernel has no React and no browser — it is tested on its own
- Expressions are **parsed and compiled**, never `eval`; one forward pass, in topological order
- Every value is a **series over labelled axes**; a scalar is the zero-axis case
- **~1,800 tests**, with the worked examples' numbers pinned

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
