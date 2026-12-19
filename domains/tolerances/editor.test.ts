/**
 * The chain views as the editor switches them (`changeOutputKind`): between
 * the three, the chain wire carries over; into or out of a core kind, the
 * domain's port goes and nothing is left on a port the new kind does not have.
 * And the kind picker offers a chain view only the other chain views.
 */

import { describe, expect, it } from 'vitest';
import { DOCUMENT_SCHEMA_VERSION, parseDocument, type GraphDocument, type JsonObject } from '@joveworks/schema';

import { analyse } from '../../packages/editor/src/model/analysis';
import { builtInCatalogues } from '../../packages/editor/src/model/catalogues';
import { changeOutputKind, defaultOutput, interchangeableDomainOutputs } from '../../packages/editor/src/model/document';

const at = { x: 0, y: 0 };
const mm = (value: number): JsonObject => ({ value, unit: 'mm' });
const dimension = (id: string, nominal: number): JsonObject => ({
  kind: 'tolerancedDimension',
  id,
  position: at,
  nominal: mm(nominal),
  tolerance: { kind: 'deviations', upper: mm(0.1), lower: mm(0) },
});
const wire = (from: string, to: string): JsonObject => {
  const [fromNode = '', fromPort = ''] = from.split('.');
  const [toNode = '', toPort = ''] = to.split('.');
  return { id: `${from}->${to}`, from: { node: fromNode, port: fromPort }, to: { node: toNode, port: toPort } };
};

const chain: GraphDocument = parseDocument({
  schemaVersion: DOCUMENT_SCHEMA_VERSION,
  id: 'chain',
  title: 'Chain',
  nodes: [
    dimension('a', 30),
    dimension('b', 20),
    { kind: 'toleranceChain', id: 'chain', position: at },
    { kind: 'output', id: 'view', position: at, output: { kind: 'chainWaterfall' } },
  ],
  edges: [wire('a.dimension', 'chain.add0'), wire('b.dimension', 'chain.sub0'), wire('chain.chain', 'view.chain')],
  frames: [],
});
const into = (document: GraphDocument, node: string): readonly string[] =>
  document.edges.filter((edge) => edge.to.node === node).map((edge) => edge.to.port).sort();
const catalogues = builtInCatalogues();

describe('switching a chain view', () => {
  it('to another chain view keeps its chain wire', () => {
    const switched = changeOutputKind(chain, 'view', defaultOutput('chainLoop'));
    expect(into(switched, 'view')).toEqual(['chain']);
    expect(analyse(switched, catalogues).states.get('view')).toBe('ok');
  });

  it('to a print drops the wires it has no port for, and resolves', () => {
    const switched = changeOutputKind(chain, 'view', defaultOutput('print'));
    expect(into(switched, 'view')).toEqual([]);
    const analysis = analyse(switched, catalogues);
    expect(analysis.message).toBeUndefined();
    expect(analysis.states.get('a')).toBe('ok');
  });

  it('from a print drops its value wire', () => {
    const printed = changeOutputKind(chain, 'view', defaultOutput('print'));
    const value = { id: 'mean', from: { node: 'a', port: 'mean' }, to: { node: 'view', port: 'value' } };
    const wired: GraphDocument = { ...printed, edges: [...printed.edges, value] };
    expect(into(wired, 'view')).toEqual(['value']);
    const back = changeOutputKind(wired, 'view', defaultOutput('chainContributions'));
    expect(into(back, 'view')).toEqual([]);
  });
});

describe('the kind picker', () => {
  it('offers a chain view the three chain views, and a core output none of them', () => {
    expect([...interchangeableDomainOutputs('chainWaterfall')].sort()).toEqual(['chainContributions', 'chainLoop', 'chainWaterfall']);
    expect(interchangeableDomainOutputs('print')).toEqual([]);
  });
});
