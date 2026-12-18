# Photography domain

Depth of field, diffraction and lens choice, as a domain made of files alone:
the worked example of a domain without code (see [../README.md](../README.md)).

| Path | What |
|---|---|
| `domain.json` | Its name in the Examples menu: Photography, or Fotografie in Dutch |
| `catalogues/photography.json` | 31 formulas: thin lens, depth of field, sensor formats, exposure, flash, macro and diffraction, plus camera and lens libraries that answer several properties from one pick |
| `books/photography.html` | The book the formulas cite; each formula's **?** opens its equation |
| `samples/` | Four NodeBooks with guided tours: depth of field over aperture and focal length, a zoom lens wide open, choosing an aperture, and a wildlife camera comparison (hidden from the menu, opened by `?example=wildlife-camera-comparison`) |

The tests check the catalogue's records against each other, that every
formula's link lands on an anchor in the book, and that each sample opens
and evaluates to the numbers the documentation's examples quote.
