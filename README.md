# JoveWorks

> Build engineering **NodeBooks**: calculations you can see, sweep, and hand in.

JoveWorks is a browser-based node editor for engineering calculations. A
student wires inputs, formulas and outputs together on a canvas, and **the
graph is the calculation**. Set an input to a range and the same graph becomes
a design study; frame part of the canvas as a section and it becomes a page of
the report. It was built for a university course on dimensioning machine
parts, and works for any subject whose formulas can be written down.

![The JoveWorks editor: formula palette, node graph, and the NodeBook report beside it](docs/images/editor-overview.png)

## Try it

**Live demo: <https://joveworks.thomasvanriel.com>**. Nothing to install and
no account. **Help → Examples** opens a complete study, such as the milling
envelope above, with a short tour of how it is built. The user documentation
is at [/docs/](https://joveworks.thomasvanriel.com/docs/).

This README is for **course staff** deciding whether to use JoveWorks and how
to run it. Students start in the built-in documentation (the **?** in the
app, or `/docs/` on any deployment). Developers start at
[CONTRIBUTING.md](CONTRIBUTING.md).

## What students do with it

**Build a calculation from formulas.** Formulas come from *catalogues*,
libraries of equations that each carry their source citation (`R&M 16.4`),
typed ports, valid range and verification status. A student searches by
equation number or by what a formula computes, drops it on the canvas, and
wires it up. Units are explicit (`250 kW`, `1450 rpm`) and dimensions are
checked when a wire is made: a force will not connect to a length.

**Turn a calculation into a study.** Any input can be a linear or logarithmic
range, a list of standard sizes, a Renard series, or a set of categories such
as fit classes. Everything downstream follows with no rewiring. Two swept
inputs give a grid drawn as a heatmap or contour.

**Decide, not just compute.** Check nodes turn requirements into pass/fail
verdicts over the whole sweep, and the analysis nodes answer the design
question directly:

| Question | Nodes |
|---|---|
| Which sizes pass? Where does the curve cross the limit? | Check, Feasibility map, threshold crossing, first passing size |
| Which design is best, and which constraint governs it? | Best Design, smallest/largest at |
| What is the trade-off between two objectives? | Pareto front, with candidates marked across every figure |
| Which input matters most? | Sensitivity (tornado), Assumption Stress |
| How often does it fail when inputs scatter? | Monte Carlo generators, Distribution, Reliability (failure probability with a confidence interval) |

Subject-specific nodes live in *domains*. The `shafts` domain, for example,
adds loads, supports, a drawing of the shaft, and its shear, moment and
deflection along the length.

**Hand in a NodeBook.** Section frames on the canvas are the sections of a
live report: prose, values, checks, tables and plots in reading order,
updating as the graph changes. It exports to PDF. A student who wants to take
the work further can export the graph as a Jupyter notebook or Python script.
The interface and the report are available in English and Dutch.

### What it deliberately is not

JoveWorks evaluates forwards only. It is not a computer algebra system and it
never solves for an input. "What diameter gives a safety factor of 1.5?" is
answered by sweeping the diameter and reading where the curve crosses 1.5,
which also shows how sensitive that answer is. [OVERVIEW.md](OVERVIEW.md)
explains why this was chosen over a solver.

## Running it for a course

**It is a static web app.** There is no server-side code, no database and no
student accounts. Students open a link; their work autosaves in the browser
and saves to a file. Any web server that can serve files can host it.

[HOSTING.md](HOSTING.md) compares the four ways to deploy it, from unzipping a
prebuilt release on an existing web server to keeping a fork in your own
GitLab, and lists every build setting.

### Your course content

Everything specific to one course lives in data you supply, not in the app:

- **Catalogues** are JSON or YAML files of formulas and tables. Write them with
  the catalogue-author tool that ships with every deployment (at `/author/`),
  or by hand. Students load one with **File → Load catalogue…**, or you build
  it into your deployment so it is always there. The
  [catalogue-authoring guide](packages/docs-site/docs/guide/catalogue-authoring.md)
  covers both.
- **Domains** are folders under [`domains/`](domains/) that bundle catalogues,
  sample NodeBooks, an HTML course book that formula nodes link into, and,
  optionally, code for new node kinds. A deployment chooses which domains it
  includes.

Most of a subject needs no code at all. The photography material in
[`domains/examples/`](domains/examples/) is one catalogue file of 31 lens and
exposure formulas plus the HTML book they cite, and with it a student can
weigh depth of field against diffraction and let a Best Design node pick the
aperture:

![A photography NodeBook choosing an aperture, built only from a catalogue file](docs/images/photography-domain.png)

**Restricted content stays out of the public app.** A textbook's formulas may
not be redistributable. The public repository contains none: the course's
Roloff & Matek catalogue is kept in a separate private repository and reaches
students through the course LMS, or is built only into a deployment on your
own infrastructure.

### What to tell students about their files

A saved NodeBook refers to each formula by ID, version and content hash, and
never contains the formula itself. That keeps hand-ins free of restricted
content, but it means a NodeBook opens only where its catalogue is available.
If a formula changes, NodeBooks that used the old version say so and offer to
update rather than silently recomputing. Locally saved work belongs to one
browser at one address, so decide your deployment's URL before announcing it.

### Optional services

- **JoveWorks Hub** is a separate service for short course links, published
  NodeBooks (with interactive sliders) and cloud-saved workspaces. Without it
  the cloud features are compiled out and the app makes no outbound requests.
  See [HOSTING.md § Cloud features](HOSTING.md#cloud-features).
- **Analytics** are off unless enabled at build time; they are aggregate and
  cookieless. See [docs/analytics.md](docs/analytics.md).

## Documentation

| Read | For |
|---|---|
| The docs site ([`packages/docs-site/docs/`](packages/docs-site/docs/)), served at `/docs/` | Students and authors: guides, node reference, worked examples |
| [OVERVIEW.md](OVERVIEW.md) | The design and the reasoning behind it |
| [HOSTING.md](HOSTING.md) | Deploying and updating JoveWorks |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Building from source, tests, the content rules, commits |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the packages and domains fit together |
| [ROADMAP.md](ROADMAP.md) | Open questions and planned work |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each release |

## Licence

The engine, editor and documentation are **MIT**-licensed, and stay free to
use: no paid tier is planned. This repository contains no restricted textbook
content.

Questions about using JoveWorks in a course: thomas.van.riel@gmail.com.
