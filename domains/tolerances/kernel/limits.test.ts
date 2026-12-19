/**
 * The ISO 286 and ISO 2768-1 tables (`limits.ts`), checked against limits as
 * a drawing or a fit table quotes them. Each case is one the standard's own
 * rules give independently of the table it reads: a hole's deviation from
 * its shaft's mirror image plus Δ, a grade five steps coarser being ten
 * times wider (from IT7 on).
 */

import { describe, expect, it } from 'vitest';

import { generalDeviations, isoDeviations, parseIsoClass, standardTolerance } from './limits.js';

/** Deviations in µm, as fit tables print them. */
const µm = (size: number, text: string): readonly [number, number] => {
  const { upper, lower } = isoDeviations(size, text);
  return [Math.round(upper * 10000) / 10, Math.round(lower * 10000) / 10];
};

describe('ISO 286 tolerance classes', () => {
  it('reads holes in capitals and shafts in lower case', () => {
    expect(parseIsoClass('H7')).toEqual({ hole: true, letter: 'h', grade: 7 });
    expect(parseIsoClass(' g6 ')).toEqual({ hole: false, letter: 'g', grade: 6 });
    expect(parseIsoClass('JS9')).toEqual({ hole: true, letter: 'js', grade: 9 });
    expect(() => parseIsoClass('Js7')).toThrow(/mixes capitals/u);
    expect(() => parseIsoClass('H')).toThrow(/not an ISO tolerance class/u);
    expect(() => parseIsoClass('z7')).toThrow(/not a fundamental deviation tabulated here/u);
    expect(() => parseIsoClass('h19')).toThrow(/grades run from 1 to 18/u);
  });

  it('gives the standard tolerances, each grade from IT7 on ten times wider five steps further', () => {
    expect(standardTolerance(25, 7)).toBe(21);
    // The rule's one exception in the table: IT6 is 8 µm from 3 to 6 mm, IT11 75 µm.
    expect(standardTolerance(5, 11)).toBe(75);
    expect(standardTolerance(30, 6)).toBe(13);
    expect(standardTolerance(30.5, 6)).toBe(16);
    for (const size of [2, 5, 8, 15, 25, 40, 65, 100, 150, 200, 300, 350, 450]) {
      for (let grade = 7; grade <= 13; grade += 1) {
        expect(standardTolerance(size, grade + 5), `IT${grade + 5} at ${size}`).toBe(10 * standardTolerance(size, grade));
      }
    }
    expect(() => standardTolerance(0.8, 14)).toThrow(/not defined up to 1 mm/u);
    expect(() => standardTolerance(501, 7)).toThrow(/up to 500 mm/u);
  });

  it('gives the preferred hole-basis fits at 25 mm', () => {
    expect(µm(25, 'H7')).toEqual([21, 0]);
    expect(µm(25, 'H8')).toEqual([33, 0]);
    expect(µm(25, 'H11')).toEqual([130, 0]);
    expect(µm(25, 'c11')).toEqual([-110, -240]);
    expect(µm(25, 'd9')).toEqual([-65, -117]);
    expect(µm(25, 'f7')).toEqual([-20, -41]);
    expect(µm(25, 'g6')).toEqual([-7, -20]);
    expect(µm(25, 'h6')).toEqual([0, -13]);
    expect(µm(25, 'k6')).toEqual([15, 2]);
    expect(µm(25, 'n6')).toEqual([28, 15]);
    expect(µm(25, 'p6')).toEqual([35, 22]);
    expect(µm(25, 's6')).toEqual([48, 35]);
    expect(µm(25, 'u6')).toEqual([61, 48]);
  });

  it('gives the shaft-basis holes at 25 mm, with Δ where ISO 286 adds it', () => {
    expect(µm(25, 'C11')).toEqual([240, 110]);
    expect(µm(25, 'F8')).toEqual([53, 20]);
    expect(µm(25, 'G7')).toEqual([28, 7]);
    expect(µm(25, 'K7')).toEqual([6, -15]);
    expect(µm(25, 'K6')).toEqual([2, -11]);
    expect(µm(25, 'M7')).toEqual([0, -21]);
    expect(µm(25, 'N7')).toEqual([-7, -28]);
    expect(µm(25, 'N8')).toEqual([-3, -36]);
    expect(µm(25, 'N9')).toEqual([0, -52]);
    expect(µm(25, 'P7')).toEqual([-14, -35]);
    expect(µm(25, 'P9')).toEqual([-22, -74]);
    expect(µm(25, 'S7')).toEqual([-27, -48]);
    expect(µm(25, 'U7')).toEqual([-40, -61]);
  });

  it('splits the ranges where the deviations do', () => {
    expect(µm(24, 'u6')).toEqual([54, 41]);
    expect(µm(60, 'r6')).toEqual([60, 41]);
    expect(µm(70, 'r6')).toEqual([62, 43]);
    expect(µm(30, 't6')).toEqual([54, 41]);
    expect(() => isoDeviations(20, 't6')).toThrow(/starts above 24 mm/u);
  });

  it('keeps a size on a range boundary in the range it ends', () => {
    expect(µm(30, 'H7')).toEqual([21, 0]);
    expect(µm(50, 'g6')).toEqual([-9, -25]);
    expect(µm(3, 'H7')).toEqual([10, 0]);
  });

  it('centres js and JS, and tabulates j and J for the grades ISO 286 has', () => {
    expect(µm(25, 'js6')).toEqual([6.5, -6.5]);
    expect(µm(25, 'JS7')).toEqual([10.5, -10.5]);
    expect(µm(25, 'j6')).toEqual([9, -4]);
    expect(µm(60, 'j6')).toEqual([12, -7]);
    expect(µm(25, 'J7')).toEqual([12, -9]);
    expect(() => isoDeviations(25, 'j9')).toThrow(/grades 5, 6 and 7/u);
    expect(() => isoDeviations(25, 'J9')).toThrow(/grades 6, 7 and 8/u);
  });

  it('applies k only between IT4 and IT7, and the M6 exception', () => {
    expect(µm(25, 'k5')).toEqual([11, 2]);
    expect(µm(25, 'k8')).toEqual([33, 0]);
    expect(µm(2, 'k6')).toEqual([6, 0]);
    expect(µm(300, 'M6')).toEqual([-9, -41]);
    expect(µm(200, 'M6')).toEqual([-8, -37]);
  });

  it('refuses a size the tables do not cover', () => {
    expect(() => isoDeviations(0, 'H7')).toThrow(/above zero/u);
    expect(() => isoDeviations(600, 'H7')).toThrow(/up to 500 mm/u);
    expect(() => isoDeviations(0.8, 'a11')).toThrow(/not defined up to 1 mm/u);
  });
});

describe('ISO 2768-1 general tolerances', () => {
  it('gives the symmetric tolerance of each class by size', () => {
    expect(generalDeviations(20, 'm')).toEqual({ upper: 0.2, lower: -0.2 });
    expect(generalDeviations(20, 'f')).toEqual({ upper: 0.1, lower: -0.1 });
    expect(generalDeviations(52, 'c')).toEqual({ upper: 0.8, lower: -0.8 });
    expect(generalDeviations(6, 'm')).toEqual({ upper: 0.1, lower: -0.1 });
    expect(generalDeviations(0.5, 'f')).toEqual({ upper: 0.05, lower: -0.05 });
    expect(generalDeviations(3000, 'v')).toEqual({ upper: 8, lower: -8 });
  });

  it('refuses the sizes the standard leaves out', () => {
    expect(() => generalDeviations(0.4, 'm')).toThrow(/starts at 0.5 mm/u);
    expect(() => generalDeviations(2, 'v')).toThrow(/very coarse.*no tolerance/u);
    expect(() => generalDeviations(3000, 'f')).toThrow(/fine.*no tolerance/u);
    expect(() => generalDeviations(5000, 'c')).toThrow(/ends at 4000 mm/u);
  });
});
