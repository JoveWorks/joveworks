/**
 * The limits a toleranced dimension's class gives it: ISO 286 tolerance
 * classes (`H7`, `g6`, `JS9`) and ISO 2768-1 general tolerances (f, m, c, v).
 * Plain functions of the nominal size, in millimetres, so a swept nominal
 * looks its class up cell by cell. Nothing here knows about the graph.
 *
 * ISO 286 is tabulated here for nominal sizes up to 500 mm, grades IT1 to
 * IT18, and the fundamental deviations a–u (shafts) and A–U (holes), which
 * cover every fit ISO 286 itself recommends. Values are the standard's
 * tables in micrometres, not its formulas: the tables are rounded by rules
 * the formulas do not reproduce, and a drawing quotes the table.
 */

/** A malformed class, or a size or class the tables do not cover. The kernel turns it into an error on the node. */
export class LimitsError extends Error {}

/** The upper and lower deviation from the nominal size, in millimetres. */
export interface Deviations {
  readonly upper: number;
  readonly lower: number;
}

// --- size ranges ---------------------------------------------------------------

/**
 * The upper bound of each IT grade's size range, "over the previous bound up
 * to and including this one". The first range starts above 0.
 */
const IT_RANGES = [3, 6, 10, 18, 30, 50, 80, 120, 180, 250, 315, 400, 500] as const;

/** The finer ranges some fundamental deviations split into. Each lies inside one of `IT_RANGES`. */
const FINE_RANGES = [
  3, 6, 10, 14, 18, 24, 30, 40, 50, 65, 80, 100, 120, 140, 160, 180, 200, 225, 250, 280, 315, 355, 400, 450, 500,
] as const;

/** Sizes at a range's upper bound belong to it; a little slack keeps 30.000000001 from a unit conversion there too. */
const SLACK = 1e-9;

function rangeIndex(bounds: readonly number[], size: number): number {
  return bounds.findIndex((bound) => size <= bound + SLACK);
}

// --- ISO 286: standard tolerance grades ------------------------------------------

/** IT1–IT18 in µm, one row per grade, one column per `IT_RANGES` entry. */
const IT: Readonly<Record<number, readonly number[]>> = {
  1: [0.8, 1, 1, 1.2, 1.5, 1.5, 2, 2.5, 3.5, 4.5, 6, 7, 8],
  2: [1.2, 1.5, 1.5, 2, 2.5, 2.5, 3, 4, 5, 7, 8, 9, 10],
  3: [2, 2.5, 2.5, 3, 4, 4, 5, 6, 8, 10, 12, 13, 15],
  4: [3, 4, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20],
  5: [4, 5, 6, 8, 9, 11, 13, 15, 18, 20, 23, 25, 27],
  6: [6, 8, 9, 11, 13, 16, 19, 22, 25, 29, 32, 36, 40],
  7: [10, 12, 15, 18, 21, 25, 30, 35, 40, 46, 52, 57, 63],
  8: [14, 18, 22, 27, 33, 39, 46, 54, 63, 72, 81, 89, 97],
  9: [25, 30, 36, 43, 52, 62, 74, 87, 100, 115, 130, 140, 155],
  10: [40, 48, 58, 70, 84, 100, 120, 140, 160, 185, 210, 230, 250],
  11: [60, 75, 90, 110, 130, 160, 190, 220, 250, 290, 320, 360, 400],
  12: [100, 120, 150, 180, 210, 250, 300, 350, 400, 460, 520, 570, 630],
  13: [140, 180, 220, 270, 330, 390, 460, 540, 630, 720, 810, 890, 970],
  14: [250, 300, 360, 430, 520, 620, 740, 870, 1000, 1150, 1300, 1400, 1550],
  15: [400, 480, 580, 700, 840, 1000, 1200, 1400, 1600, 1850, 2100, 2300, 2500],
  16: [600, 750, 900, 1100, 1300, 1600, 1900, 2200, 2500, 2900, 3200, 3600, 4000],
  17: [1000, 1200, 1500, 1800, 2100, 2500, 3000, 3500, 4000, 4600, 5200, 5700, 6300],
  18: [1400, 1800, 2200, 2700, 3300, 3900, 4600, 5400, 6300, 7200, 8100, 8900, 9700],
};

// --- ISO 286: fundamental deviations of shafts -----------------------------------

/** Per `IT_RANGES` column: the letters that do not split a range. */
type Coarse = readonly number[];
/** Per `FINE_RANGES` row. */
type Fine = readonly number[];

/** Upper deviations es of the shafts below the zero line, in µm, per `FINE_RANGES` row. */
const ES_SHAFT: Readonly<Record<string, Fine>> = {
  a: [-270, -270, -280, -290, -290, -300, -300, -310, -320, -340, -360, -380, -410, -460, -520, -580, -660, -740, -820, -920, -1050, -1200, -1350, -1500, -1650],
  b: [-140, -140, -150, -150, -150, -160, -160, -170, -180, -190, -200, -220, -240, -260, -280, -310, -340, -380, -420, -480, -540, -600, -680, -760, -840],
  c: [-60, -70, -80, -95, -95, -110, -110, -120, -130, -140, -150, -170, -180, -200, -210, -230, -240, -260, -280, -300, -330, -360, -400, -440, -480],
};

/** The same for the letters whose value is one per `IT_RANGES` column. */
const ES_SHAFT_COARSE: Readonly<Record<string, Coarse>> = {
  d: [-20, -30, -40, -50, -65, -80, -100, -120, -145, -170, -190, -210, -230],
  e: [-14, -20, -25, -32, -40, -50, -60, -72, -85, -100, -110, -125, -135],
  f: [-6, -10, -13, -16, -20, -25, -30, -36, -43, -50, -56, -62, -68],
  g: [-2, -4, -5, -6, -7, -9, -10, -12, -14, -15, -17, -18, -20],
  h: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

/** Lower deviations ei of `j`, in µm, per `IT_RANGES` column — defined for grades 5, 6 and 7 only. */
const EI_J: Readonly<Record<number, Coarse>> = {
  5: [-2, -2, -2, -3, -4, -5, -7, -9, -11, -13, -16, -18, -20],
  6: [-2, -2, -2, -3, -4, -5, -7, -9, -11, -13, -16, -18, -20],
  7: [-4, -4, -5, -6, -8, -10, -12, -15, -18, -21, -26, -28, -32],
};

/** `k`'s lower deviation for grades 4 to 7, in µm, per `IT_RANGES` column; every other grade has ei = 0. */
const EI_K: Coarse = [0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4, 5];

/** Lower deviations ei of the shafts above the zero line, in µm, per `IT_RANGES` column. */
const EI_SHAFT_COARSE: Readonly<Record<string, Coarse>> = {
  m: [2, 4, 6, 7, 8, 9, 11, 13, 15, 17, 20, 21, 23],
  n: [4, 8, 10, 12, 15, 17, 20, 23, 27, 31, 34, 37, 40],
  p: [6, 12, 15, 18, 22, 26, 32, 37, 43, 50, 56, 62, 68],
};

/** The same, per `FINE_RANGES` row; `NaN` where the standard defines none (`t` up to 24 mm). */
const EI_SHAFT: Readonly<Record<string, Fine>> = {
  r: [10, 15, 19, 23, 23, 28, 28, 34, 34, 41, 43, 51, 54, 63, 65, 68, 77, 80, 84, 94, 98, 108, 114, 126, 132],
  s: [14, 19, 23, 28, 28, 35, 35, 43, 43, 53, 59, 71, 79, 92, 100, 108, 122, 130, 140, 158, 170, 190, 208, 232, 252],
  t: [NaN, NaN, NaN, NaN, NaN, NaN, 41, 48, 54, 66, 75, 91, 104, 122, 134, 146, 166, 180, 196, 218, 240, 268, 294, 330, 360],
  u: [18, 23, 28, 33, 33, 41, 48, 60, 70, 87, 102, 124, 144, 170, 190, 210, 236, 258, 284, 315, 350, 390, 435, 490, 540],
};

/** Upper deviations ES of hole `J`, in µm, per `IT_RANGES` column — defined for grades 6, 7 and 8 only. */
const ES_J: Readonly<Record<number, Coarse>> = {
  6: [2, 5, 5, 6, 8, 10, 13, 16, 18, 22, 25, 29, 33],
  7: [4, 6, 8, 10, 12, 14, 18, 22, 26, 30, 36, 39, 43],
  8: [6, 10, 12, 15, 20, 24, 28, 34, 41, 47, 55, 60, 66],
};

const SHAFT_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'js', 'j', 'k', 'm', 'n', 'p', 'r', 's', 't', 'u'] as const;

/** A parsed ISO 286 tolerance class: a hole (capital letters) or a shaft, its fundamental deviation and its grade. */
export interface IsoClass {
  readonly hole: boolean;
  /** Lower case, whichever it is: `js`, `h`, `k`. */
  readonly letter: string;
  readonly grade: number;
}

/**
 * Read a tolerance class as a drawing writes it: `H7`, `g6`, `JS9`, `k5`.
 * Capitals are holes, lower case shafts; `Js` and `jS` are neither.
 */
export function parseIsoClass(text: string): IsoClass {
  const match = /^([A-Za-z]{1,2})(\d{1,2})$/u.exec(text.trim());
  if (match === null) throw new LimitsError(`'${text}' is not an ISO tolerance class — write a letter and a grade, such as H7 or g6`);
  const [, letters = '', digits = ''] = match;
  const hole = letters === letters.toUpperCase();
  if (!hole && letters !== letters.toLowerCase()) throw new LimitsError(`'${text}' mixes capitals and lower case — H7 is a hole, h7 a shaft`);
  const letter = letters.toLowerCase();
  if (!(SHAFT_LETTERS as readonly string[]).includes(letter)) {
    throw new LimitsError(`'${letters}' is not a fundamental deviation tabulated here — use ${hole ? 'A to U' : 'a to u'}`);
  }
  const grade = Number(digits);
  if (grade < 1 || grade > 18) throw new LimitsError(`IT${grade} is not a tolerance grade — the grades run from 1 to 18`);
  return { hole, letter, grade };
}

/** The standard tolerance of grade IT`grade` at `size` mm, in µm. */
export function standardTolerance(size: number, grade: number): number {
  const column = itColumn(size);
  if (grade >= 14 && size <= 1) throw new LimitsError(`IT${grade} is not defined up to 1 mm`);
  const row = IT[grade];
  if (row === undefined) throw new LimitsError(`IT${grade} is not a tolerance grade — the grades run from 1 to 18`);
  return row[column] as number;
}

function itColumn(size: number): number {
  if (!(size > 0)) throw new LimitsError('an ISO tolerance class needs a nominal size above zero');
  const column = rangeIndex(IT_RANGES, size);
  if (column < 0) throw new LimitsError('ISO 286 classes are tabulated here up to 500 mm');
  return column;
}

/**
 * Δ, what a hole's upper deviation gains over its shaft's mirror image for
 * K, M and N up to IT8 and P to U up to IT7: the step from the grade below.
 * Zero up to 3 mm.
 */
function delta(size: number, grade: number): number {
  if (size <= 3 + SLACK) return 0;
  if (grade < 3) throw new LimitsError(`grade ${grade} is not tabulated here for this letter — use IT3 or coarser`);
  return standardTolerance(size, grade) - standardTolerance(size, grade - 1);
}

/** A shaft's fundamental deviation in µm: es for a–h, ei for k–u. */
function shaftFundamental(letter: string, size: number, grade: number): { readonly es?: number; readonly ei?: number } {
  const column = itColumn(size);
  const fine = rangeIndex(FINE_RANGES, size);
  if ((letter === 'a' || letter === 'b') && size <= 1) throw new LimitsError(`'${letter}' is not defined up to 1 mm`);
  const below = ES_SHAFT[letter]?.[fine] ?? ES_SHAFT_COARSE[letter]?.[column];
  if (below !== undefined) return { es: below };
  if (letter === 'k') return { ei: grade >= 4 && grade <= 7 ? (EI_K[column] as number) : 0 };
  const above = EI_SHAFT_COARSE[letter]?.[column] ?? EI_SHAFT[letter]?.[fine];
  if (above === undefined) throw new LimitsError(`'${letter}' is not tabulated here`);
  if (Number.isNaN(above)) throw new LimitsError(`'${letter}' is not defined at this size — t starts above 24 mm`);
  return { ei: above };
}

/** The deviations of an ISO 286 class at `size` mm, in mm. */
export function isoDeviations(size: number, text: string): Deviations {
  const { hole, letter, grade } = parseIsoClass(text);
  const tolerance = standardTolerance(size, grade);
  const column = itColumn(size);
  // `+ 0` turns the −0 that mirroring a zero shaft deviation gives into 0.
  const µm = (upper: number, lower: number): Deviations => ({ upper: upper / 1000 + 0, lower: lower / 1000 + 0 });

  if (letter === 'js') return µm(tolerance / 2, -tolerance / 2);

  if (!hole) {
    if (letter === 'j') {
      const ei = EI_J[grade]?.[column];
      if (ei === undefined) throw new LimitsError('j is defined for grades 5, 6 and 7 only — use js for the others');
      return µm(ei + tolerance, ei);
    }
    const { es, ei } = shaftFundamental(letter, size, grade);
    return es !== undefined ? µm(es, es - tolerance) : µm((ei as number) + tolerance, ei as number);
  }

  // Holes mirror the shafts about the zero line, with the exceptions ISO 286 lists.
  if (letter === 'j') {
    const es = ES_J[grade]?.[column];
    if (es === undefined) throw new LimitsError('J is defined for grades 6, 7 and 8 only — use JS for the others');
    return µm(es, es - tolerance);
  }
  if (['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].includes(letter)) {
    const ei = -(shaftFundamental(letter, size, grade).es as number);
    return µm(ei + tolerance, ei);
  }
  let es: number;
  if (letter === 'k') {
    es = grade <= 8 ? -(EI_K[column] as number) + delta(size, grade) : 0;
  } else if (letter === 'm') {
    const m = EI_SHAFT_COARSE['m']?.[column] as number;
    // ISO 286's one listed exception: M6 from 250 to 315 mm is −9 µm, not −11.
    es = grade === 6 && size > 250 + SLACK && size <= 315 + SLACK ? -9 : grade <= 8 ? -m + delta(size, grade) : -m;
  } else if (letter === 'n') {
    const n = EI_SHAFT_COARSE['n']?.[column] as number;
    es = grade <= 8 ? -n + delta(size, grade) : size <= 3 + SLACK ? -n : 0;
  } else {
    const ei = shaftFundamental(letter, size, grade).ei as number;
    es = grade <= 7 ? -ei + delta(size, grade) : -ei;
  }
  return µm(es, es - tolerance);
}

// --- ISO 2768-1: general tolerances ----------------------------------------------

export const GENERAL_CLASSES = ['f', 'm', 'c', 'v'] as const;
export type GeneralClass = (typeof GENERAL_CLASSES)[number];

export const GENERAL_CLASS_NAMES: Readonly<Record<GeneralClass, string>> = {
  f: 'fine',
  m: 'medium',
  c: 'coarse',
  v: 'very coarse',
};

/** The upper bound of each ISO 2768-1 range; the first starts at 0.5 mm, inclusive. */
const GENERAL_RANGES = [3, 6, 30, 120, 400, 1000, 2000, 4000] as const;

/** ±t in mm per `GENERAL_RANGES` entry; `NaN` where the standard gives none. */
const GENERAL: Readonly<Record<GeneralClass, readonly number[]>> = {
  f: [0.05, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, NaN],
  m: [0.1, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2, 2],
  c: [0.2, 0.3, 0.5, 0.8, 1.2, 2, 3, 4],
  v: [NaN, 0.5, 1, 1.5, 2.5, 4, 6, 8],
};

/** The symmetric deviations ISO 2768-1 gives a linear size of `size` mm in class `generalClass`, in mm. */
export function generalDeviations(size: number, generalClass: GeneralClass): Deviations {
  if (size < 0.5 - SLACK) throw new LimitsError('ISO 2768-1 starts at 0.5 mm — tolerance a smaller size on the drawing');
  const column = rangeIndex(GENERAL_RANGES, size);
  if (column < 0) throw new LimitsError('ISO 2768-1 ends at 4000 mm');
  const t = GENERAL[generalClass][column] as number;
  if (Number.isNaN(t)) {
    throw new LimitsError(`ISO 2768-${generalClass} (${GENERAL_CLASS_NAMES[generalClass]}) gives no tolerance at this size`);
  }
  return { upper: t, lower: -t };
}
