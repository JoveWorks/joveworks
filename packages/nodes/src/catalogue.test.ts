/**
 * Tests for the base node library.
 *
 * The dimension *checker* is the kernel's, so what is checked here is that each
 * record's declared output dimension is what its expression produces once the
 * inputs are bound — done by resolving the signature against invented bindings,
 * not by evaluating anything. No R&M formula appears, here or anywhere in this
 * package.
 */

import { describe, expect, it } from 'vitest';
import {
  AREA,
  DIMENSIONLESS,
  FORCE,
  LENGTH,
  STRESS,
  TIME,
  VELOCITY,
  dimensionsEqual,
  isGenericDimension,
  parseUnit,
  resolveGeneric,
  type Dimension,
} from '@joveworks/units';
import {
  CATALOGUE_SCHEMA_VERSION,
  formulaHash,
  formulaRef,
  isEvaluable,
  loadCatalogue,
  parseCatalogue,
  serializeCatalogue,
  type Formula,
  type Port,
  soleExpression,
} from '@joveworks/schema';

import {
  ARRAY_CATALOGUE,
  ARRAY_OPERATIONS,
  BASE_CATALOGUE,
  GENERAL_MECHANICS_OPERATIONS,
  OPERATIONS,
  arrayCatalogueJson,
  baseCatalogueJson,
  iso286Limits,
} from './index.js';

/**
 * Every hand-authored base node, across both catalogues — less the three
 * general mechanics records (`generalMechanics.ts`), which kept the
 * citations they shipped with in the Shafts catalogue: a citation is part
 * of the hash, so dropping it would change every saved reference.
 */
const HAND_AUTHORED: readonly Formula[] = [...OPERATIONS, ...ARRAY_OPERATIONS].filter(
  (formula) => !GENERAL_MECHANICS_OPERATIONS.includes(formula),
);

const MATH = 'base.math.';
const ARRAY = 'base.array.';
const CONSTANTS = 'base.constants.';
const canonicalId = (id: string): string => {
  if (id === 'pi' || id === 'e') return `${CONSTANTS}${id}`;
  if (['sum', 'product', 'count', 'mean', 'median', 'standardDeviation', 'valueAt'].includes(id)) {
    return `${ARRAY}${id.replace(/([A-Z])/gu, '-$1').toLowerCase()}`;
  }
  return `${MATH}${id.replace(/([A-Z])/gu, '-$1').toLowerCase()}`;
};

describe('ISO 286 tolerance lookups', () => {
  it('returns lower and upper deviations for common hole and shaft classes', () => {
    expect(iso286Limits('hole', 100, 'H', '7')).toEqual([0, 35]);
    expect(iso286Limits('shaft', 100, 'h', '6')).toEqual([-22, 0]);
    // −m + Δ: −13 + (IT6 − IT5 = 22 − 15) = −6.
    expect(iso286Limits('hole', 100, 'M', '6')).toEqual([-28, -6]);
    expect(iso286Limits('shaft', 100, 'p', '6')).toEqual([37, 59]);
  });

  it('adds Δ to the holes K to ZA where ISO 286 does, and not above IT8 or IT7', () => {
    expect(iso286Limits('hole', 25, 'K', '7')).toEqual([-15, 6]);
    expect(iso286Limits('hole', 25, 'K', '9')).toEqual([-52, 0]);
    expect(iso286Limits('hole', 25, 'M', '7')).toEqual([-21, 0]);
    expect(iso286Limits('hole', 25, 'N', '7')).toEqual([-28, -7]);
    expect(iso286Limits('hole', 25, 'N', '8')).toEqual([-36, -3]);
    expect(iso286Limits('hole', 25, 'N', '9')).toEqual([-52, 0]);
    expect(iso286Limits('hole', 25, 'P', '7')).toEqual([-35, -14]);
    expect(iso286Limits('hole', 25, 'P', '9')).toEqual([-74, -22]);
    expect(iso286Limits('hole', 25, 'S', '7')).toEqual([-48, -27]);
    expect(iso286Limits('hole', 2, 'P', '7')).toEqual([-16, -6]);
    expect(iso286Limits('hole', 300, 'M', '6')).toEqual([-41, -9]);
    expect(iso286Limits('hole', 260, 'M', '6')).toEqual([-41, -9]);
  });

  it('puts J’s band through the zero line, its column being the upper deviation', () => {
    expect(iso286Limits('hole', 25, 'J', '7')).toEqual([-9, 12]);
    expect(iso286Limits('hole', 25, 'J', '6')).toEqual([-5, 8]);
  });

  it('reads 14 to 18 mm in the 10–18 mm grade range', () => {
    expect(iso286Limits('hole', 16, 'H', '7')).toEqual([0, 18]);
    expect(iso286Limits('shaft', 16, 'g', '6')).toEqual([-17, -6]);
  });

  it('keeps grade-specific positions strict', () => {
    expect(iso286Limits('hole', 100, 'J', '5')).toBeUndefined();
    expect(iso286Limits('shaft', 100, 'k', '9')).toBeUndefined();
  });

  it('quarantines the non-monotonic IT16 source cell instead of guessing a correction', () => {
    expect(iso286Limits('hole', 2400, 'H', '16')).toBeUndefined();
  });
});

describe('ISO 286 formula records', () => {
  it("expose both limit deviations as outputs, not one gated behind a 'limit' input", () => {
    const hole = OPERATIONS.find((formula) => formula.id === 'base.iso286.hole-deviation');
    if (hole === undefined) throw new Error('no base.iso286.hole-deviation formula');
    expect(hole.outputs.map((output) => output.name)).toEqual(['lower', 'upper']);
    expect(hole.inputs.map((input) => input.name)).toEqual(['diameter', 'letter', 'grade']);
    expect(hole.lookup?.axes.map((axis) => axis.input)).toEqual(['diameter', 'letter', 'grade']);
  });

  it('reads the same lower/upper deviations off the formula record as iso286Limits does directly', () => {
    const hole = OPERATIONS.find((formula) => formula.id === 'base.iso286.hole-deviation');
    if (hole === undefined) throw new Error('no base.iso286.hole-deviation formula');
    const axes = hole.lookup?.axes ?? [];
    const diameterIndex = (axes[0]?.values as readonly number[]).findIndex((bound) => 100 <= bound);
    const letterIndex = (axes[1]?.values as readonly string[]).indexOf('H');
    const gradeIndex = (axes[2]?.values as readonly string[]).indexOf('7');
    const flat =
      diameterIndex * (axes[1]?.values.length as number) * (axes[2]?.values.length as number) +
      letterIndex * (axes[2]?.values.length as number) +
      gradeIndex;
    expect([hole.lookup?.columns['lower']?.[flat], hole.lookup?.columns['upper']?.[flat]]).toEqual(
      iso286Limits('hole', 100, 'H', '7'),
    );
  });
});

const byId = (id: string): Formula => {
  const found = HAND_AUTHORED.find((formula) => formula.id === canonicalId(id));
  if (found === undefined) throw new Error(`no base node '${id}'`);
  return found;
};

describe.each([
  { name: 'base', catalogue: BASE_CATALOGUE, json: baseCatalogueJson, id: 'base' },
  { name: 'array', catalogue: ARRAY_CATALOGUE, json: arrayCatalogueJson, id: 'array' },
])('the $name catalogue as a file', ({ catalogue, json, id }) => {
  it('parses', () => {
    const loaded = loadCatalogue(json());
    expect(loaded.id).toBe(id);
    expect(loaded.restricted).toBe(false);
    expect(loaded.schemaVersion).toBe(CATALOGUE_SCHEMA_VERSION);
    expect(loaded.formulas).toHaveLength(catalogue.formulas.length);
  });

  it('round-trips — authored, serialized, parsed and serialized again', () => {
    const once = serializeCatalogue(catalogue);
    expect(serializeCatalogue(parseCatalogue(once))).toEqual(once);
  });

  it('gives every record the same hash after a round trip', () => {
    const reloaded = loadCatalogue(json());
    for (const [i, formula] of catalogue.formulas.entries()) {
      expect(formulaHash(reloaded.formulas[i] as Formula)).toBe(formulaHash(formula));
    }
  });
});

describe('the general mechanics records', () => {
  // Moved from the Shafts catalogue when the shafts became a domain (ROADMAP
  // item 19); pinned as they shipped, so saved NodeBooks resolve exactly.
  it('keep the id, version and hash they shipped with', () => {
    expect(GENERAL_MECHANICS_OPERATIONS.map((formula) => formulaRef(formula))).toEqual([
      { id: 'mechanics.rotation.power-from-torque', version: 1, hash: '179fe27117903227' },
      { id: 'mechanics.rotation.torque-from-power', version: 1, hash: '449bc00bc24b1866' },
      { id: 'mechanics.stress.factor-of-safety', version: 1, hash: '630d5d9b89524eed' },
      { id: 'mechanics.beam.bending-stress', version: 1, hash: 'b4bf773478143cff' },
      { id: 'mechanics.torsion.polar-moment-solid', version: 1, hash: 'baa85bb3032d36c6' },
      { id: 'mechanics.torsion.polar-moment-hollow', version: 1, hash: '7714f5d161220b85' },
      { id: 'mechanics.torsion.shear-stress', version: 1, hash: '5d51301ed43b17f0' },
      { id: 'mechanics.stress.shear', version: 1, hash: 'e1a2e12febc54ecb' },
      { id: 'mechanics.beam.moment-of-inertia-circle', version: 1, hash: '2c8d97cf8e9d9370' },
      { id: 'mechanics.beam.moment-of-inertia-hollow-circle', version: 1, hash: 'ea8f90077578aa6e' },
    ]);
  });

  it('are in the base library', () => {
    for (const formula of GENERAL_MECHANICS_OPERATIONS) expect(BASE_CATALOGUE.formulas).toContain(formula);
  });
});

describe('what the library carries', () => {
  it('cites nothing — arithmetic is not textbook content', () => {
    for (const formula of HAND_AUTHORED) {
      expect(formula.citation).toBeUndefined();
    }
  });

  it('claims nothing is verified until a golden value says so', () => {
    for (const formula of HAND_AUTHORED) {
      expect(formula.status).toBe('unverified');
      expect(isEvaluable(formula)).toBe(true);
    }
  });

  it('covers the function whitelist and the reductions', () => {
    const ids = new Set(HAND_AUTHORED.map((formula) => formula.id));
    for (const id of [
      'add',
      'subtract',
      'multiply',
      'divide',
      'power',
      'squareRoot',
      'cubeRoot',
      'absolute',
      'minimum',
      'maximum',
      'floor',
      'ceiling',
      'round',
      'sine',
      'cosine',
      'tangent',
      'arcSine',
      'arcCosine',
      'arcTangent',
      'hyperbolicSine',
      'hyperbolicCosine',
      'hyperbolicTangent',
      'naturalLogarithm',
      'exponential',
      'pi',
      'e',
      'sum',
      'product',
      'count',
      'mean',
      'median',
      'standardDeviation',
      'valueAt',
    ]) {
      expect(ids, id).toContain(canonicalId(id));
    }
  });

  // `variadic` is the general "this port takes several wires" flag — not
  // reduction-specific — so the honest invariant here is two-way and scoped
  // to what `HAND_AUTHORED` actually covers (`operations.ts`/`arrayNodes.ts`
  // built through `draft.ts`): every reduction in this pair of catalogues
  // has one, and nothing else in them does.
  it('has a variadic input on each reduction and nowhere else', () => {
    const reductions = new Set([
      'sum',
      'product',
      'minimum',
      'maximum',
      'count',
      'mean',
      'median',
      'standardDeviation',
      'valueAt',
    ]);
    for (const formula of HAND_AUTHORED) {
      const variadic = formula.inputs.some((port) => port.kind === 'numeric' && port.variadic === true);
      expect(variadic, formula.id).toBe(reductions.has(formula.id.split('.').at(-1)?.replace(/-([a-z])/gu, (_match, letter: string) => letter.toUpperCase()) ?? formula.id));
    }
  });

  it('names every port used by its expression, and uses every port it names', () => {
    for (const formula of HAND_AUTHORED) {
      if (formula.lookup !== undefined) continue;
      // Every base node states one relation, so one expression — but read it
      // through the per-output map either way, since that is where a record
      // answering with several would keep them.
      const expression = soleExpression(formula) as string;
      for (const port of formula.inputs) {
        expect(expression, formula.id).toContain(port.name);
      }
      // A typed literal's unit (`1[rad]`) is not a name the expression reads.
      const names = expression.replace(/\[[^\]]*\]/gu, '');
      const identifiers = new Set(names.match(/[A-Za-z_][A-Za-z0-9_]*/gu) ?? []);
      const inputs = new Set(formula.inputs.map((port) => port.name));
      for (const name of identifiers) {
        if (FUNCTIONS.has(name)) continue;
        expect(inputs, `${formula.id}: '${name}'`).toContain(name);
      }
    }
  });
});

/** The function whitelist, plus the constants an expression may name. */
const FUNCTIONS = new Set([
  'abs',
  'sqrt',
  'cbrt',
  'min',
  'max',
  'floor',
  'ceil',
  'round',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'exp',
  'sum',
  'prod',
  'least',
  'greatest',
  'count',
  'mean',
  'median',
  'sdev',
  'at',
  'pi',
]);

/**
 * The dimension a port would carry, given bindings for its variables. A concrete
 * port ignores them, which is exactly the point: `sin`'s argument is an angle
 * whatever is wired near it.
 */
function resolved(port: Port, bindings: Readonly<Record<string, Dimension>>): Dimension {
  if (port.kind === 'categorical') return DIMENSIONLESS;
  return isGenericDimension(port.unit) ? resolveGeneric(port.unit, bindings) : port.unit.dimension;
}

describe('constants keep the case of their symbol', () => {
  it.each([
    ['pi', 'π'],
    ['e', 'e'],
  ])('labels %s as %s in every language', (id, label) => {
    const formula = byId(id);
    expect(formula.label.en).toBe(label);
    expect(formula.label.nl).toBe(label);
  });
});

describe('rotational speed and angular velocity', () => {
  const formula = (id: string): Formula => {
    const found = OPERATIONS.find((entry) => entry.id === id);
    if (found === undefined) throw new Error(`no base node '${id}'`);
    return found;
  };

  it('takes rpm to rad/s and back, as a frequency and an angle per time', () => {
    const toOmega = formula('base.convert.angular-velocity');
    const toN = formula('base.convert.rotational-speed');
    expect(toOmega.label.en).toBe('rpm → rad/s');
    expect(toN.label.en).toBe('rad/s → rpm');
    expect(resolved(toOmega.inputs[0] as Port, {})).toEqual(parseUnit('rpm').dimension);
    expect(resolved(toOmega.outputs[0]!, {})).toEqual(parseUnit('rad/s').dimension);
    expect(resolved(toN.inputs[0] as Port, {})).toEqual(parseUnit('rad/s').dimension);
    expect(resolved(toN.outputs[0]!, {})).toEqual(parseUnit('rpm').dimension);
  });

  it('keeps rpm and rad/s different dimensions, which is why the nodes exist', () => {
    expect(dimensionsEqual(parseUnit('rpm').dimension, parseUnit('rad/s').dimension)).toBe(false);
  });
});

describe('dimensions are consistent with the expression, by inspection', () => {
  /**
   * Each case binds the generic inputs to invented dimensions and states what
   * the output must then be. Nothing here is evaluated — this is the arithmetic
   * of the exponents, which is the part a wrong record would get wrong.
   */
  const cases: ReadonlyArray<
    readonly [string, Readonly<Record<string, Dimension>>, Dimension]
  > = [
    ['add', { A: FORCE }, FORCE],
    ['subtract', { A: LENGTH }, LENGTH],
    ['negate', { A: STRESS }, STRESS],
    ['absolute', { A: FORCE }, FORCE],
    ['minimum', { A: TIME }, TIME],
    ['maximum', { A: TIME }, TIME],
    ['multiply', { A: LENGTH, B: LENGTH }, AREA],
    ['multiply', { A: FORCE, B: LENGTH }, parseUnit('Nm').dimension],
    ['divide', { A: FORCE, B: AREA }, STRESS],
    ['divide', { A: LENGTH, B: TIME }, VELOCITY],
    ['square', { A: LENGTH }, AREA],
    ['squareRoot', { A: AREA }, LENGTH],
    ['floor', { A: LENGTH }, LENGTH],
    ['ceiling', { A: LENGTH }, LENGTH],
    ['round', { A: LENGTH }, LENGTH],
    ['sum', { A: FORCE }, FORCE],
    ['mean', { A: FORCE }, FORCE],
    ['median', { A: LENGTH }, LENGTH],
    ['standardDeviation', { A: STRESS }, STRESS],
    ['valueAt', { A: TIME }, TIME],
    // Concrete ports: the bindings are irrelevant and must stay so.
    ['power', {}, DIMENSIONLESS],
    ['sine', {}, DIMENSIONLESS],
    ['arcSine', {}, parseUnit('rad').dimension],
    ['naturalLogarithm', {}, DIMENSIONLESS],
    ['exponential', {}, DIMENSIONLESS],
    ['pi', {}, DIMENSIONLESS],
    ['product', {}, DIMENSIONLESS],
    ['count', { A: FORCE }, DIMENSIONLESS],
  ];

  for (const [id, bindings, expected] of cases) {
    it(`${id} with ${JSON.stringify(Object.keys(bindings))}`, () => {
      const formula = byId(id);
      expect(resolved(formula.outputs[0]!, bindings)).toEqual(expected);
    });
  }

  it('gives the same-dimension operations inputs that agree with their output', () => {
    for (const id of ['add', 'subtract', 'minimum', 'maximum', 'absolute', 'negate']) {
      const formula = byId(id);
      const output = resolved(formula.outputs[0]!, { A: STRESS });
      for (const port of formula.inputs) {
        expect(dimensionsEqual(resolved(port, { A: STRESS }), output), `${id}.${port.name}`).toBe(
          true,
        );
      }
    }
  });

  it('takes trig from an angle to a pure number and back', () => {
    for (const id of ['sine', 'cosine', 'tangent']) {
      const formula = byId(id);
      expect(resolved(formula.inputs[0] as Port, {})).toEqual(parseUnit('rad').dimension);
      expect(resolved(formula.outputs[0]!, {})).toEqual(DIMENSIONLESS);
    }
    for (const id of ['arcSine', 'arcCosine', 'arcTangent']) {
      const formula = byId(id);
      expect(resolved(formula.inputs[0] as Port, {})).toEqual(DIMENSIONLESS);
      expect(resolved(formula.outputs[0]!, {})).toEqual(parseUnit('rad').dimension);
    }
  });

  it('keeps every generic input a bare variable, so binding is an assignment', () => {
    for (const formula of HAND_AUTHORED) {
      for (const port of formula.inputs) {
        if (port.kind === 'categorical' || !isGenericDimension(port.unit)) continue;
        expect(port.unit.symbol, `${formula.id}.${port.name}`).toMatch(/^\$[A-Za-z][A-Za-z0-9]*$/u);
      }
    }
  });
});
