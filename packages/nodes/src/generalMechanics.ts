/**
 * Mechanics relations general enough for the base library: power and torque
 * at a rotational speed, both ways round; the factor of safety against
 * yield; and the strength-of-materials steps of any round section — second
 * moments of area, polar moments, and the bending, torsional and direct
 * shear stresses. They shipped in the Shafts catalogue until the shafts
 * became a domain of their own (ROADMAP item 19), and both the shafts and
 * the examples' cantilever use them, so they belong to neither. Their ids,
 * versions and hashes are unchanged (pinned in `catalogue.test.ts`), so a
 * NodeBook saved against them still resolves exactly.
 */

import type { Formula, LocalizedText } from '@joveworks/schema';
import { parseUnit } from '@joveworks/units';

function tr(en: string, nl: string): LocalizedText {
  return { en, nl };
}

const rotationPowerFromTorque: Formula = {
  id: 'mechanics.rotation.power-from-torque',
  version: 1,
  description: tr('Transmitted power from torque and rotational speed.', 'Overgedragen vermogen uit koppel en toerental.'),
  outputs: [{ kind: 'numeric', name: 'P', unit: parseUnit('W') }],
  inputs: [
    { kind: 'numeric', name: 'T', unit: parseUnit('Nm') },
    { kind: 'numeric', name: 'n', unit: parseUnit('rpm'), validRange: { min: 0 } },
  ],
  expressions: { P: '2 * pi * n * T' },
  citation: 'Power from torque and speed',
  variantOf: 'mechanics.rotation.power-torque-relation',
  status: 'unverified',
};

const rotationTorqueFromPower: Formula = {
  id: 'mechanics.rotation.torque-from-power',
  version: 1,
  description: tr('Torque from transmitted power and rotational speed — same relation, solved for T.', 'Koppel van overgedragen vermogen en rotatiesnelheid - dezelfde relatie, opgelost voor T.'),
  outputs: [{ kind: 'numeric', name: 'T', unit: parseUnit('Nm') }],
  inputs: [
    { kind: 'numeric', name: 'P', unit: parseUnit('W'), validRange: { min: 0 } },
    { kind: 'numeric', name: 'n', unit: parseUnit('rpm'), validRange: { min: 0 } },
  ],
  expressions: { T: 'P / (2 * pi * n)' },
  citation: 'Torque from power and speed',
  variantOf: 'mechanics.rotation.power-torque-relation',
  status: 'unverified',
};

const stressFactorOfSafety: Formula = {
  id: 'mechanics.stress.factor-of-safety',
  version: 1,
  description: tr('Design factor of safety against yield.', 'Ontwerpfactor van veiligheid tegen opbrengst.'),
  outputs: [{ kind: 'numeric', name: 'n', unit: parseUnit('') }],
  inputs: [
    { kind: 'numeric', name: 'sigma_yield', unit: parseUnit('MPa'), validRange: { min: 0 } },
    { kind: 'numeric', name: 'sigma_allow', unit: parseUnit('MPa'), validRange: { min: 0 } },
  ],
  expressions: { n: 'sigma_yield / sigma_allow' },
  citation: 'Factor of safety',
  status: 'unverified',
};

/**
 * σ = M·c/I, as the example Mechanics catalogue shipped it — the citation
 * and the `Nm` moment unit included, since both are part of its hash.
 */
const beamBendingStress: Formula = {
  id: 'mechanics.beam.bending-stress',
  version: 1,
  description: tr('Bending stress at distance c from the neutral axis.', 'Buigspanning op afstand c van de neutrale as.'),
  outputs: [{ kind: 'numeric', name: 'sigma', unit: parseUnit('MPa') }],
  inputs: [
    { kind: 'numeric', name: 'M', unit: parseUnit('Nm') },
    { kind: 'numeric', name: 'c', unit: parseUnit('mm'), validRange: { min: 0 } },
    { kind: 'numeric', name: 'I', unit: parseUnit('mm⁴'), validRange: { min: 0 } },
  ],
  expressions: { sigma: 'M * c / I' },
  citation: 'Bending stress',
  status: 'unverified',
};

const torsionPolarMomentSolid: Formula = {
  id: 'mechanics.torsion.polar-moment-solid',
  version: 1,
  description: tr('Polar moment of area of a solid circular shaft.', 'Polair oppervlaktemoment van een massieve cirkelvormige as.'),
  outputs: [{ kind: 'numeric', name: 'J', unit: parseUnit('mm⁴') }],
  inputs: [
    { kind: 'numeric', name: 'd', unit: parseUnit('mm'), validRange: { min: 0 } },
  ],
  expressions: { J: 'pi * d**4 / 32' },
  citation: 'Solid shaft — polar moment',
  status: 'unverified',
};

const torsionPolarMomentHollow: Formula = {
  id: 'mechanics.torsion.polar-moment-hollow',
  version: 1,
  description: tr('Polar moment of area of a hollow circular shaft.', 'Polair oppervlaktemoment van een holle cirkelvormige as.'),
  outputs: [{ kind: 'numeric', name: 'J', unit: parseUnit('mm⁴') }],
  inputs: [
    { kind: 'numeric', name: 'd_o', unit: parseUnit('mm'), validRange: { min: 0 } },
    { kind: 'numeric', name: 'd_i', unit: parseUnit('mm'), validRange: { min: 0 } },
  ],
  expressions: { J: 'pi * (d_o**4 - d_i**4) / 32' },
  citation: 'Hollow shaft — polar moment',
  status: 'unverified',
};

const torsionShearStress: Formula = {
  id: 'mechanics.torsion.shear-stress',
  version: 1,
  description: tr('Torsional shear stress at radius r from the shaft axis.', 'Torsieschuifspanning bij straal r vanaf de as van de as.'),
  outputs: [{ kind: 'numeric', name: 'tau', unit: parseUnit('MPa') }],
  inputs: [
    { kind: 'numeric', name: 'T', unit: parseUnit('Nm') },
    { kind: 'numeric', name: 'r', unit: parseUnit('mm'), validRange: { min: 0 } },
    { kind: 'numeric', name: 'J', unit: parseUnit('mm⁴'), validRange: { min: 0 } },
  ],
  expressions: { tau: 'T * r / J' },
  citation: 'Torsional shear stress',
  status: 'unverified',
};

const stressShear: Formula = {
  id: 'mechanics.stress.shear',
  version: 1,
  description: tr('Average shear stress over a loaded cross-section.', 'Gemiddelde schuifspanning over een belaste doorsnede.'),
  outputs: [{ kind: 'numeric', name: 'tau', unit: parseUnit('MPa') }],
  inputs: [
    { kind: 'numeric', name: 'F', unit: parseUnit('N'), validRange: { min: 0 } },
    { kind: 'numeric', name: 'A', unit: parseUnit('mm²'), validRange: { min: 0 } },
  ],
  expressions: { tau: 'F / A' },
  citation: 'Shear stress',
  status: 'unverified',
};

const beamMomentOfInertiaCircle: Formula = {
  id: 'mechanics.beam.moment-of-inertia-circle',
  version: 1,
  description: tr('Second moment of area of a solid circular cross-section about its centroid.', 'Tweede oppervlaktemoment van een massieve cirkelvormige dwarsdoorsnede rond zijn zwaartepunt.'),
  outputs: [{ kind: 'numeric', name: 'I', unit: parseUnit('mm⁴') }],
  inputs: [
    { kind: 'numeric', name: 'd', unit: parseUnit('mm'), validRange: { min: 0 } },
  ],
  expressions: { I: 'pi * d**4 / 64' },
  citation: 'Circular section — moment of inertia',
  status: 'unverified',
};

const beamMomentOfInertiaHollowCircle: Formula = {
  id: 'mechanics.beam.moment-of-inertia-hollow-circle',
  version: 1,
  description: tr('Second moment of area of a hollow circular (tube) cross-section about its centroid.', 'Tweede oppervlaktemoment van een holle cirkelvormige (buis) dwarsdoorsnede rond zijn zwaartepunt.'),
  outputs: [{ kind: 'numeric', name: 'I', unit: parseUnit('mm⁴') }],
  inputs: [
    { kind: 'numeric', name: 'd_o', unit: parseUnit('mm'), validRange: { min: 0 } },
    { kind: 'numeric', name: 'd_i', unit: parseUnit('mm'), validRange: { min: 0 } },
  ],
  expressions: { I: 'pi * (d_o**4 - d_i**4) / 64' },
  citation: 'Hollow circular section — moment of inertia',
  status: 'unverified',
};

export const GENERAL_MECHANICS_OPERATIONS: readonly Formula[] = [
  rotationPowerFromTorque, rotationTorqueFromPower, stressFactorOfSafety,
  beamBendingStress, torsionPolarMomentSolid, torsionPolarMomentHollow, torsionShearStress, stressShear, beamMomentOfInertiaCircle, beamMomentOfInertiaHollowCircle,
];
