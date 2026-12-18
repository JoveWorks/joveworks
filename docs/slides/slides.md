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
Thirty minutes: where we started, the idea, two live demos, how it decides, the report, other subjects, and how to run it for a course.
-->

---
layout: center
---

# The course notebook, as it was

```python
F_t = 2 * T / d
S   = sigma_allow / (F_t / A)
print(S)          # 1.73 — is that good?
```

- A chain of formulas, then one question: **what if this input changes?**
- Answered by editing a number and re-running, or by writing a loop
- Units by convention, never checked
- The interesting part — *which* size works, and *why* — happens in the student's head

<!--
Our course notebooks all have the same shape. Compute a chain, then ask what happens when an input changes. The code is the obstacle, not the engineering.
-->

---

# The graph is the calculation

<JwEmbed example="slide-stress" embed="canvas" :height="440" />

<!--
LIVE, the real editor. σ = F / A: a force and an area into a divide, and a check, σ ≤ 120 N/mm², green. Every node is live: change the area to 80 mm² and the check turns red. Try wiring the force into a port of the wrong unit: it will not attach.
-->

---

# Turn one input into a range

<JwEmbed example="slide-stress-sweep" embed="canvas" :height="440" />

<!--
LIVE. The area is now a range, 50 to 400 mm² in 8 points; nothing was rewired. Sparklines on every node downstream; the check fails at 1 of 8 points. Same graph as the last slide; only the area changed. Change the force and watch the sparklines and the check follow.
-->

---
layout: full
---

<JwEmbed example="platform-footprint" embed="notebook" />

<!--
LIVE. Choose a safe platform size. Close the tour. Show: input → divide → check → plot. Drag the width range, watch the curve and the check follow. Point at the NodeBook panel on the right: the report is building itself.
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
layout: full
---

<JwEmbed example="milling-power-envelope" embed="notebook" />

<!--
LIVE. Pocket milling. Chip load × radial engagement is a 5 × 4 grid. Show the removal-rate contour, then the power and torque limits: 18 of the 20 combinations pass both. Move the axial-depth slider in the NodeBook and watch the feasible region shrink.
-->

---
layout: two-cols-header
layoutClass: gap-x-10
---

# Why there is no solver

::left::

*"What diameter gives S = 1.5?"* keeps being asked. We measured it first:

- Across the course's **23 notebooks**, every calculation runs forwards: none inverts a formula
- R&M already prints its rearranged forms; they are catalogue data
- Anything else: **sweep and read the crossing**, with the sensitivity around it

::right::

Inversion would answer *worse*:

- the inverse is a **set**, not a value: tables, fits and applicability conditions make it piecewise
- a target **underdetermines** the inputs
- a root-finder walks happily **outside a formula's valid range**
- and it hands a student `d = 37.4` instead of the constraint that governs the design

<!--
This is the decision people push back on most, so it is worth one slide. OVERVIEW.md has the full argument.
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
layout: image-right
image: /slides/aperture-decision.png
backgroundSize: contain
---

# Choosing an aperture

A 50 mm lens at 2 m, seven f-stops:

- **Depth of field ≥ 300 mm** — stopping down helps
- **Diffraction blur ≤ 3 pixels** — stopping down hurts

Best Design maximises depth among the stops that pass both:

> **f/11 — 538.9 mm of depth.**
> 2 of 7 feasible, governed by diffraction at **4.7 %** margin.

The margin is the lesson: this shot is diffraction-limited, so f/16 buys nothing usable.

<!--
Numbers from the docs example, pinned by a test. Governing = least normalised margin at the winner.
-->

---

# Lighter *and* stiffer

A steel cantilever, 500 N over 1 m, deflection limit L/300 = 3.33 mm.
Five outer diameters × four wall thicknesses; a Pareto front over steel area and deflection.

| Section | Area | Deflection |
|---|---|---|
| 60 × 4 mm | 704 mm² | 2.86 mm |
| **80 × 2 mm** (A) | **490 mm²** | **2.13 mm** |

The bigger, thinner tube is lighter **and** stiffer — **30 % less steel**. That is why bicycles and aircraft are built from large thin tubes.

Click a point and it becomes **candidate A** on every figure and table in the report.

<!--
Marks are stored as coordinates (d = 80 mm, t = 2 mm), not row numbers, so they survive resampling.
-->

---

# How often does it fail?

Load against strength, both lognormal, 2000 Monte Carlo trials:

<div class="grid grid-cols-3 gap-6 mt-8 text-center">
<div><div class="text-5xl font-bold">2.05 %</div><div class="opacity-70">failure probability</div></div>
<div><div class="text-5xl font-bold">1.5–2.8 %</div><div class="opacity-70">95 % Wilson interval</div></div>
<div><div class="text-5xl font-bold">β 2.04</div><div class="opacity-70">reliability index</div></div>
</div>

<div class="mt-10">

- The **interval is part of the answer**; zero failures reads `Pf < 1/n`, never 0
- Every generator shares one **paired trial axis**: sample 37 of load meets sample 37 of strength
- Crossed with a diameter range, it reports **one Pf per design**

</div>

<!--
41 failures in 2000 trials. The same study is in the docs as "Load against strength".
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

A **domain** is a folder: catalogues, the book they cite, sample NodeBooks — and code only when the subject needs a new kind of node.

<div class="grid grid-cols-2 gap-8 mt-6">
<div>

### Photography — files only

31 lens and exposure formulas, an HTML book, four sample studies.
The same sweeps, checks and Best Design as machine design.

</div>
<div>

### Shafts — with code

Load, support and shaft nodes, a beam solver on any supports, and a drawing of the shaft with its loads.

</div>
</div>

A school builds JoveWorks with its own domains and nothing else.

<!--
domains/README.md is the guide. The engine and editor know nothing about machine parts.
-->

---

# Under the hood

<JwGraph :width="868" :height="250" :nodes="[
  { id: 'u', x: 10, y: 80, width: 150, title: 'units', subtitle: 'package', reading: 'dimensions, conversion' },
  { id: 's', x: 185, y: 80, width: 150, title: 'schema', subtitle: 'package', ports: [{ name: 'units' }], reading: 'the file formats' },
  { id: 'k', x: 360, y: 10, width: 155, title: 'kernel', subtitle: 'package', ports: [{ name: 'units' }, { name: 'schema' }], reading: 'graph, sweeps, analysis' },
  { id: 'n', x: 360, y: 150, width: 155, title: 'nodes', subtitle: 'package', ports: [{ name: 'schema' }], reading: 'the base library' },
  { id: 'e', x: 540, y: 80, width: 150, title: 'editor', subtitle: 'package', ports: [{ name: 'kernel' }, { name: 'nodes' }], reading: 'canvas, NodeBook' },
  { id: 'd', x: 712, y: 40, width: 145, kind: 'output', title: 'domains/*', subtitle: 'folder', ports: [{ name: 'kernel' }, { name: 'editor' }], reading: 'a subject each' },
]" :wires="[
  { from: 'u', to: 's', port: 0 }, { from: 'u', to: 'k', port: 0 }, { from: 's', to: 'k', port: 1 }, { from: 's', to: 'n', port: 0 },
  { from: 'k', to: 'e', port: 0 }, { from: 'n', to: 'e', port: 1 }, { from: 'k', to: 'd', port: 0 }, { from: 'e', to: 'd', port: 1 },
]" />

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
