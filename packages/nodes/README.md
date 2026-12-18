# @joveworks/nodes

The base library every deployment has, whatever its domains: an unrestricted
catalogue of formula records, read through the same parser as any catalogue
file.

- `operations.ts`: arithmetic, powers and roots, trig, rounding, minimum and
  maximum, and the constants π and e. Signatures are generic (`$A`,
  `$A*$B`), so *add* takes two forces or two lengths but not one of each.
- `arrayNodes.ts`: reductions over several wires on one port: sum, product,
  count, mean and median.
- `iso286.ts`: ISO 286 hole and shaft limit deviations as lookup formulas.
  `iso286-data.ts` is generated from the public tables; do not edit it by
  hand.
- `generalMechanics.ts`: relations general enough for every subject: power
  and torque at a speed, factor of safety, and a round section's moments of
  area and stresses.
- `draft.ts`: the helpers `operations.ts` and `arrayNodes.ts` write their
  records with.
- `catalogue.ts`: wraps them all as `BASE_CATALOGUE`.

A base node's id, version and hash are pinned by the NodeBooks that use it.
Changing a formula's meaning means a new version, never an edit in place.
