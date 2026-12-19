# Stresses domain

Stress and strength of materials: normal, shear, bending and torsional
stress, Hooke's law, thermal strain, the second and polar moments of simple
sections, the equivalent stress, the factor of safety, and the principal
stresses of a plane stress state. Data only for now. The shafts and the
examples require it (`"requires"` in their `domain.json`), so a build with
either includes it.

| Path | What |
|---|---|
| `catalogues/stresses.json` | The Stresses catalogue |
| `catalogue.test.ts` | Pins every record's id, version and hash |

Most of the records came from elsewhere, unchanged, so NodeBooks saved
against them still resolve: the section, torsion and stress formulas and the
factor of safety from the base library, the equivalent stress from the
Shafts catalogue, and the stress, strain and section records from the
examples' Mechanics catalogue. The three plane-stress records (σ₁, σ₂ and
τmax from σx, σy and τxy) are new.
