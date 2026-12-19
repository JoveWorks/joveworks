# Stresses domain

Stress and strength of materials: normal, shear, bending and torsional
stress, Hooke's law, thermal strain, the second and polar moments of simple
sections, the equivalent stress, the factor of safety, the principal
stresses of a plane stress state, and Mohr's circle to draw one. The shafts
and the examples require it (`"requires"` in their `domain.json`), so a
build with either includes it.

| Path | What |
|---|---|
| `catalogues/stresses.json` | The Stresses catalogue |
| `schema.ts`, `kernel.ts`, `kernel/` | The Mohr's circle output in the formats, typed and evaluated |
| `present.tsx`, `present/` | Its figure: the circle, the stress element and the principal element |
| `editor.tsx` | Mohr's circle at the head of the catalogue's palette section |
| `samples/` | Mohr's circle at a shaft's surface under bending and torsion, with a tour and Dutch translations |

Most of the records came from elsewhere, unchanged, so NodeBooks saved
against them still resolve: the section, torsion and stress formulas and the
factor of safety from the base library, the equivalent stress from the
Shafts catalogue, and the stress, strain and section records from the
examples' Mechanics catalogue. `catalogue.test.ts` pins them. The three
plane-stress records (σ₁, σ₂ and τmax from σx, σy and τxy) are new.
