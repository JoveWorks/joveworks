/**
 * The shafts' canvas part (`editor.tsx`) as the editor uses it: what the
 * Jupyter export writes down for a load, which it does not translate. The
 * editor's own modules are reached by relative path, as the kernel tests
 * reach the kernel's invented fixtures.
 */

import { describe, expect, it } from 'vitest';
import { DOCUMENT_SCHEMA_VERSION, parseDocument, type GraphDocument, type JsonObject } from '@joveworks/schema';

import { analyse } from '../../packages/editor/src/model/analysis';
import { baseCatalogue } from '../../packages/editor/src/model/catalogues';
import { compileJupyter, type JupyterExport } from '../../packages/editor/src/model/jupyter';

const at = (y: number): JsonObject => ({ x: 0, y });
const wire = (from: string, to: string): JsonObject => {
  const [fromNode = '', fromPort = ''] = from.split('.');
  const [toNode = '', toPort = ''] = to.split('.');
  return { id: `${from}->${to}`, from: { node: fromNode, port: fromPort }, to: { node: toNode, port: toPort } };
};
const python = (result: JupyterExport): string =>
  result.notebook.cells.filter((cell) => cell.cell_type === 'code').map((cell) => cell.source.join('')).join('\n\n');

describe('a load node', () => {
  it('is written down as a comment, since only a beam diagram takes it and that is carried over', () => {
    const document: GraphDocument = parseDocument({
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      id: 'graph',
      title: 'Invented shaft',
      nodes: [
        { kind: 'input', id: 'F', position: at(0), label: 'F', value: { kind: 'scalar', value: -300, unit: 'N' } },
        { kind: 'load', id: 'gear', position: at(200), label: 'gear', at: { value: 40, unit: 'mm' }, Cx: { value: 2, unit: 'Nm' } },
      ],
      edges: [wire('F.value', 'gear.Fy')],
      frames: [],
    });
    const analysis = analyse(document, [baseCatalogue()]);
    expect(analysis.states.get('gear')).toBe('ok');
    const text = python(compileJupyter(document, analysis, { generatedOn: '2026-11-13' }));
    expect(text).toContain('# gear — a load: at = 40 mm, Fy wired, Cx = 2 Nm.');
    expect(text).not.toContain('JoveWorks had no value here');
  });
});
