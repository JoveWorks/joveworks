/**
 * Which domains a build includes once domains require one another: a chosen
 * domain brings what it requires, ahead of itself, as installing a package
 * brings its dependencies.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { selectedDomains, withRequirements } from '../packages/editor/domain-selection';

const requires = (table: Readonly<Record<string, readonly string[]>>) => (domain: string): readonly string[] => table[domain] ?? [];

describe('a domain’s requirements', () => {
  const present = ['a', 'b', 'c', 'd'];

  it('are pulled in ahead of the domain, whether or not they were chosen', () => {
    expect(withRequirements(['c'], present, requires({ c: ['a'] }))).toEqual(['a', 'c']);
  });

  it('are followed through requirements of their own, each domain once', () => {
    expect(withRequirements(['d', 'c'], present, requires({ d: ['c', 'b'], c: ['a'], b: ['a'] }))).toEqual(['a', 'c', 'b', 'd']);
  });

  it('leave the chosen order alone where nothing requires a reorder', () => {
    expect(withRequirements(['d', 'b'], present, requires({}))).toEqual(['d', 'b']);
  });

  it('stop the build when one has no folder', () => {
    expect(() => withRequirements(['c'], present, requires({ c: ['stresses'] }))).toThrow(/'c' domain requires 'stresses'/u);
  });

  it('stop the build when they go round in a circle', () => {
    expect(() => withRequirements(['a'], present, requires({ a: ['b'], b: ['c'], c: ['a'] }))).toThrow(/'a' → 'b' → 'c' → 'a'/u);
  });
});

describe('selectedDomains', () => {
  let root: string | undefined;
  afterEach(() => {
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  });

  const domains = (files: Readonly<Record<string, object | undefined>>): string => {
    root = mkdtempSync(join(tmpdir(), 'joveworks-domains-'));
    for (const [name, description] of Object.entries(files)) {
      mkdirSync(join(root, name));
      if (description !== undefined) writeFileSync(join(root, name, 'domain.json'), JSON.stringify(description));
    }
    return root;
  };

  it('reads `requires` from domain.json and builds the required domain first', () => {
    const at = domains({ shafts: { requires: ['stresses'] }, stresses: {}, photography: undefined });
    expect(selectedDomains({ JOVEWORKS_DOMAINS: 'shafts,photography' }, at)).toEqual(['stresses', 'shafts', 'photography']);
  });

  it('builds a required domain even when the examples’ switch would leave it out by default', () => {
    const at = domains({ examples: { requires: ['stresses'] }, stresses: {} });
    expect(selectedDomains({ VITE_EXAMPLE_CATALOGUES: 'on' }, at)).toEqual(['stresses', 'examples']);
    expect(selectedDomains({}, at)).toEqual(['stresses']);
  });

  it('refuses a `requires` that is not a list of names', () => {
    const at = domains({ shafts: { requires: 'stresses' } });
    expect(() => selectedDomains({ JOVEWORKS_DOMAINS: 'shafts' }, at)).toThrow(/must be a list/u);
  });
});
