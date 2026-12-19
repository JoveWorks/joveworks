/**
 * Mechanics relations general enough for the base library: power and torque
 * at a rotational speed, both ways round. They shipped in the Shafts
 * catalogue until the shafts became a domain of their own; their ids,
 * versions and hashes are unchanged (pinned in `catalogue.test.ts`), so a
 * NodeBook saved against them still resolves exactly.
 *
 * The strength-of-materials records that sat beside them — the factor of
 * safety, the round sections' moments, the bending, torsional and direct
 * shear stresses — are the stresses domain's now
 * (`domains/stresses/catalogues/stresses.json`), with the same hashes.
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

export const GENERAL_MECHANICS_OPERATIONS: readonly Formula[] = [rotationPowerFromTorque, rotationTorqueFromPower];
