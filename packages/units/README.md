# @joveworks/units

Dimensions and units: the bottom layer, with no dependencies of its own and no
idea of formulas, documents or graphs.

- **Dimensions** (`dimension.ts`) are exponents over five bases: force,
  length, time, angle and temperature. The system is force-based, so mass is
  derived (tonnes, with density in `t/mm³`). Angle is a dimension of its own,
  so a trig function can refuse a length.
- **Units** (`unit.ts`, `parse.ts`) parse from text such as `N/mm²`,
  `kg/dm³` or `kN·m`, with SI prefixes. An unknown symbol is an error.
- **Conversion and formatting** (`convert.ts`) is the boundary between what a
  person types or reads and the canonical values inside: mm, N, s, rad, K.
  `parseQuantity` reads `250 kW`; `formatQuantity` writes a value under the
  app's number format.
- **Generic dimensions** (`generic.ts`): `$A`, `$A*$B`, `$A**2`, which let a
  base node such as *add* accept whatever dimension is wired in, as long as
  both inputs agree.

Dimension checking cannot catch a scale error (mm against m), so
`convert.test.ts` checks conversions against known values. Tests sit beside
each module.
