/**
 * Every edit the canvas can make, as pure functions over a `GraphDocument`.
 *
 * The editor keeps no second model of the graph: React Flow is handed a
 * projection of the document and hands back intentions, which land here. That is
 * what stops "the graph is the calculation" from quietly becoming "the graph is
 * a picture of the calculation" — there is one document, and the kernel reads
 * the same one the canvas draws.
 *
 * Nothing here decides whether an edit is *allowed*. A connection is refused by
 * `canConnect` in the kernel before it ever reaches `connect` below, and
 * that asymmetry is deliberate: the rules live in one place, and this file is
 * only how a permitted change is applied.
 */

import { closureFormula, kernelOutput, packChannelIndices, sameCandidate, waypointChannelIndices } from '@joveworks/kernel';
import { parseUnit, type Unit } from '@joveworks/units';
import {
  VALUE_PORT,
  THRESHOLD_PORT,
  ALONG_PORT,
  BEST_PORT,
  OBJECTIVE_PORT,
  X_PORT,
  Y_PORT,
  PERCENTILE_PORT,
  localize,
  plotMeasures,
  plotThresholdPort,
  type ClosureNode,
  type Formula,
  type SelectMode,
  type SelectNode,
  type Statistic,
  type StatisticNode,
  type Edge,
  type Endpoint,
  type FormulaNode,
  type Frame,
  type GraphDocument,
  type GraphNode,
  type Candidate,
  type Output,
  type OutputKind,
  type CoreOutput,
  type OutputNode,
  type PlotMeasure,
  type Position,
  type Size,
  type ValueSpec,
} from '@joveworks/schema';

import { collapsedGroupSize, groupPorts } from './collapsedGroups';
import { GAP, NODE_HEIGHT, NODE_WIDTH } from './layout-constants';
import { editorOutput, editorOutputs } from '../domain/registry';

/** `node.port -> node.port`, which is unique because an input takes one edge. */
export function edgeId(from: Endpoint, to: Endpoint): string {
  return `${from.node}.${from.port}->${to.node}.${to.port}`;
}

/** What a node calls itself — the same text its own title field shows, not its id or port name. */
export function nodeLabel(node: GraphNode): string {
  if (node.label !== undefined) return node.label;
  return node.kind === 'formula' ? node.formula.id : node.id;
}

/**
 * The endpoint a value really comes from, followed back through the nodes
 * that only pass it on: a waypoint's or zip's `outN` is whatever is wired
 * into its `inN`, and an unpack's `outN` is the matching channel of the pack
 * that feeds it. Any other endpoint is its own source.
 */
export function valueSource(document: GraphDocument, endpoint: Endpoint, seen = new Set<string>()): Endpoint {
  const node = document.nodes.find((candidate) => candidate.id === endpoint.node);
  const channel = /^out(\d+)$/u.exec(endpoint.port);
  if (node === undefined || channel === null || seen.has(node.id)) return endpoint;
  const into = (target: Endpoint): Endpoint | undefined =>
    document.edges.find((edge) => edge.to.node === target.node && edge.to.port === target.port)?.from;
  let upstream: Endpoint | undefined;
  if (node.kind === 'waypoint' || node.kind === 'zip') {
    upstream = into({ node: node.id, port: `in${channel[1]}` });
  } else if (node.kind === 'unpack') {
    const pack = into({ node: node.id, port: 'bundle' });
    const index = pack === undefined ? undefined : packChannelIndices(document, pack.node)[Number(channel[1])];
    upstream = pack === undefined || index === undefined ? undefined : into({ node: pack.node, port: `in${index}` });
  }
  return upstream === undefined ? endpoint : valueSource(document, upstream, new Set([...seen, node.id]));
}

/**
 * What a table column or plot measure wired from `endpoint` is called: the
 * title of the node the value really comes from, so a focal length routed
 * through a zip still reads "Focal lengths", not "zip".
 */
export function endpointLabel(
  document: GraphDocument,
  endpoint: Endpoint,
  /**
   * The formula a formula node resolves to, when the caller has the
   * catalogues: a node with several outputs is named with the port as well
   * (`Shaft calculation · V`), since its name alone would give every one of
   * its wires the same label, and an unlabelled node by its formula's own
   * label rather than its id.
   */
  formulaOf?: (node: FormulaNode) => Formula | undefined,
): string {
  const source = valueSource(document, endpoint);
  const node = document.nodes.find((candidate) => candidate.id === source.node);
  if (node === undefined) return source.port;
  if (node.kind !== 'formula' || formulaOf === undefined) return nodeLabel(node);
  const formula = formulaOf(node);
  const name = node.label ?? (formula?.label === undefined ? undefined : localize(formula.label, 'en')) ?? nodeLabel(node);
  return formula !== undefined && formula.outputs.length > 1 ? `${name} · ${source.port}` : name;
}

/** A readable id that is not taken: `input`, `input2`, `input3`… */
export function uniqueId(document: GraphDocument, prefix: string): string {
  const taken = new Set([
    ...document.nodes.map((node) => node.id),
    ...document.frames.map((frame) => frame.id),
  ]);
  if (!taken.has(prefix)) return prefix;
  for (let n = 2; ; n += 1) {
    const candidate = `${prefix}${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function addNode(document: GraphDocument, node: GraphNode): GraphDocument {
  return { ...document, nodes: [...document.nodes, node] };
}

/**
 * A copy of one node, offset so it does not sit exactly on top of the
 * original, with the same inputs wired up as the source. Its outgoing wires
 * are not copied: an input port takes only one edge, so reconnecting a
 * downstream target to the duplicate would have to steal it from the
 * original, which is never what "duplicate" means.
 */
export function duplicateNode(document: GraphDocument, id: string): GraphDocument {
  const source = document.nodes.find((node) => node.id === id);
  if (source === undefined) return document;
  const copyId = uniqueId(document, source.id);
  const copy: GraphNode = {
    ...withoutAxisLabel(withoutFrame(source)),
    id: copyId,
    position: { x: source.position.x + 32, y: source.position.y + 32 },
  };
  let next = addNode(document, copy);
  for (const edge of document.edges) {
    if (edge.to.node !== id) continue;
    next = addSplicedEdge(next, edge.from, { ...edge.to, node: copyId });
  }
  return next;
}

export interface DuplicatedSelection {
  readonly document: GraphDocument;
  readonly ids: ReadonlySet<string>;
}

/**
 * Copy selected nodes from one document into another. A wire whose two
 * endpoints are both in the selection is copied between the two copies.
 *
 * With `reconnectExternalInputs`, a wire that only feeds a selected node
 * from outside the selection is copied too, so each duplicate keeps the
 * same inputs as its source — reconnected to that external node only if it
 * still exists in the target document. That flag is for Duplicate
 * specifically: Paste leaves such wires alone, since pasting is a distinct
 * action from duplicating and a clipboard's source document is very often
 * not the one being pasted into, where "the same external node" is either
 * absent or, worse, a same-named stranger.
 *
 * Either way, a wire a selected node feeds *out* to something outside the
 * selection is never copied: that target's input already has an edge, and
 * duplicating never steals it from the original. Frames are deliberately
 * not copied: a pasted cluster is free-standing until its new position puts
 * it into a section again. When `at` is supplied, the selection's top-left
 * source position lands there; without it Duplicate keeps the familiar 32 px
 * cascade away from the originals.
 */
export function duplicateSelection(
  document: GraphDocument,
  source: GraphDocument,
  selected: ReadonlySet<string>,
  reconnectExternalInputs = false,
  at?: Position,
): DuplicatedSelection {
  const sources = source.nodes.filter((node) => selected.has(node.id));
  const [first, ...rest] = sources;
  if (first === undefined) return { document, ids: new Set() };

  const sourceOrigin = rest.reduce(
    (origin, node) => ({
      x: Math.min(origin.x, node.position.x),
      y: Math.min(origin.y, node.position.y),
    }),
    first.position,
  );
  const offset = at === undefined
    ? { x: 32, y: 32 }
    : { x: at.x - sourceOrigin.x, y: at.y - sourceOrigin.y };

  let next = document;
  const ids = new Map<string, string>();
  for (const node of sources) {
    const id = uniqueId(next, node.id);
    ids.set(node.id, id);
    next = addNode(next, {
      ...withoutAxisLabel(withoutFrame(node)),
      id,
      position: { x: node.position.x + offset.x, y: node.position.y + offset.y },
    });
  }

  for (const edge of source.edges) {
    const toNode = ids.get(edge.to.node);
    if (toNode === undefined) continue;
    const fromNode = ids.get(edge.from.node);
    if (fromNode !== undefined) {
      next = addSplicedEdge(next, { ...edge.from, node: fromNode }, { ...edge.to, node: toNode });
    } else if (reconnectExternalInputs && next.nodes.some((node) => node.id === edge.from.node)) {
      next = addSplicedEdge(next, edge.from, { ...edge.to, node: toNode });
    }
  }

  return { document: reframe(next), ids: new Set(ids.values()) };
}

/** Replace one node, leaving everything else — and its identity — alone. */
export function updateNode<T extends GraphNode>(
  document: GraphDocument,
  id: string,
  change: (node: T) => T,
): GraphDocument {
  return {
    ...document,
    nodes: document.nodes.map((node) => (node.id === id ? change(node as T) : node)),
  };
}

/**
 * One port's typed-in value set, or cleared away entirely.
 *
 * Clearing removes the key rather than storing an empty one, and drops the map
 * with its last entry: a port that was typed into and then emptied must be
 * indistinguishable from one never touched, or the catalogue's own default
 * would stay overridden by a value nobody can see.
 */
export function withInputValue<T extends FormulaNode | ClosureNode>(
  node: T,
  port: string,
  value: ValueSpec | undefined,
): T {
  const next = { ...node.inputValues };
  if (value === undefined) delete next[port];
  else next[port] = value;
  if (Object.keys(next).length > 0) return { ...node, inputValues: next };
  const { inputValues: _cleared, ...rest } = node;
  return rest as T;
}

export function moveNode(document: GraphDocument, id: string, position: Position): GraphDocument {
  return updateNode(document, id, (node) => ({ ...node, position }));
}

const ROUTING_KINDS = new Set(['waypoint', 'pack', 'unpack']);

/** Attach `from -> to`, unless that exact edge already exists (a splice never duplicates). */
function addSplicedEdge(document: GraphDocument, from: Endpoint, to: Endpoint): GraphDocument {
  const id = edgeId(from, to);
  if (document.edges.some((edge) => edge.id === id)) return document;
  return { ...document, edges: [...document.edges, { id, from, to }] };
}

function spliceWaypoint(document: GraphDocument, nodeId: string): GraphDocument {
  let next = document;
  for (const channel of waypointChannelIndices(document, nodeId)) {
    const source = document.edges.find(
      (edge) => edge.to.node === nodeId && edge.to.port === `in${channel}`,
    )?.from;
    if (source === undefined) continue;
    const targets = document.edges
      .filter((edge) => edge.from.node === nodeId && edge.from.port === `out${channel}`)
      .map((edge) => edge.to);
    for (const target of targets) next = addSplicedEdge(next, source, target);
  }
  return next;
}

/**
 * For each of a pack's currently wired channels, reconnect its upstream
 * source straight to the matching output of every unpack the pack's bundle
 * feeds — "matching" meaning by *position* among the pack's wired channels,
 * not by the `inN` suffix, since `unpack`'s `outN` ports are numbered
 * positionally off the resolved bundle (`packages/kernel/src/graph.ts`),
 * while a pack's own channel suffixes may have gaps.
 */
function splicePack(document: GraphDocument, packId: string): GraphDocument {
  const indices = packChannelIndices(document, packId);
  const unpacks = document.edges
    .filter((edge) => edge.from.node === packId && edge.from.port === 'bundle')
    .map((edge) => edge.to.node)
    .filter((id) => document.nodes.find((node) => node.id === id)?.kind === 'unpack');

  let next = document;
  indices.forEach((channel, position) => {
    const inEdge = document.edges.find(
      (edge) => edge.to.node === packId && edge.to.port === `in${channel}`,
    );
    if (inEdge === undefined) return;
    for (const unpackId of unpacks) {
      const outEdges = document.edges.filter(
        (edge) => edge.from.node === unpackId && edge.from.port === `out${position}`,
      );
      for (const outEdge of outEdges) next = addSplicedEdge(next, inEdge.from, outEdge.to);
    }
  });
  return next;
}

/**
 * The inverse splice: reconnect the one pack feeding this unpack straight to
 * this unpack's own downstream edges, channel by channel. Deleting one
 * unpack out of several sharing a pack only ever touches edges *from* this
 * unpack — the pack and any sibling unpacks are untouched.
 */
function spliceUnpack(document: GraphDocument, unpackId: string): GraphDocument {
  const bundleEdge = document.edges.find(
    (edge) => edge.to.node === unpackId && edge.to.port === 'bundle',
  );
  if (bundleEdge === undefined) return document;
  const packId = bundleEdge.from.node;
  if (document.nodes.find((node) => node.id === packId)?.kind !== 'pack') return document;

  const indices = packChannelIndices(document, packId);
  let next = document;
  indices.forEach((channel, position) => {
    const inEdge = document.edges.find(
      (edge) => edge.to.node === packId && edge.to.port === `in${channel}`,
    );
    if (inEdge === undefined) return;
    const outEdges = document.edges.filter(
      (edge) => edge.from.node === unpackId && edge.from.port === `out${position}`,
    );
    for (const outEdge of outEdges) next = addSplicedEdge(next, inEdge.from, outEdge.to);
  });
  return next;
}

/**
 * Reconnect a single deleted routing node's (`waypoint`/`pack`/`unpack`)
 * neighbours directly to each other, so a wire routed through it does not
 * simply snap in two. Scoped on purpose to exactly one routing node per
 * batch: splicing several at once would mean resolving hops through each
 * other (a waypoint feeding a pack feeding another waypoint, say), which
 * is chain resolution this does not attempt — that batch falls back to the
 * ordinary no-splice delete below, same as deleting any other node.
 */
function spliceRoutingNodes(document: GraphDocument, ids: ReadonlySet<string>): GraphDocument {
  const routing = document.nodes.filter((node) => ids.has(node.id) && ROUTING_KINDS.has(node.kind));
  if (routing.length !== 1) return document;
  const [node] = routing;
  if (node === undefined) return document;
  if (node.kind === 'waypoint') return spliceWaypoint(document, node.id);
  if (node.kind === 'pack') return splicePack(document, node.id);
  return spliceUnpack(document, node.id);
}

/** Remove nodes and frames, and every edge that touched one of them. */
export function removeNodes(document: GraphDocument, ids: ReadonlySet<string>): GraphDocument {
  const spliced = spliceRoutingNodes(document, ids);
  return closeEmptyColumns({
    ...spliced,
    nodes: spliced.nodes
      .filter((node) => !ids.has(node.id))
      // A node whose frame has gone belongs to no section any more; leaving the
      // id behind would fail `parseDocument` on the next save.
      .map((node) =>
        node.frameId !== undefined && ids.has(node.frameId) ? withoutFrame(node) : node,
      ),
    edges: spliced.edges.filter((edge) => !ids.has(edge.from.node) && !ids.has(edge.to.node)),
    frames: spliced.frames
      .filter((frame) => !ids.has(frame.id))
      .map((frame) => frame.frameId !== undefined && ids.has(frame.frameId) ? withoutParentFrame(frame) : frame),
  });
}

function withoutFrame(node: GraphNode): GraphNode {
  const { frameId: _dropped, ...rest } = node;
  return rest as GraphNode;
}

function withoutParentFrame(frame: Frame): Frame {
  const { frameId: _dropped, ...rest } = frame;
  return rest;
}

/**
 * Without this, a duplicated range shows the exact same text as the
 * original in the plot's axis picker (`axisLabel ?? label ?? id`) until
 * explicitly renamed — and even then, only if the rename also clears
 * `axisLabel` (InputNodeView's title field does). Dropping it here lets the
 * copy's own label take over immediately, same as a fresh node's always
 * does.
 */
function withoutAxisLabel(node: GraphNode): GraphNode {
  if (node.kind !== 'input') return node;
  const { axisLabel: _dropped, ...rest } = node;
  return rest;
}

export function removeEdges(document: GraphDocument, ids: ReadonlySet<string>): GraphDocument {
  return closeEmptyColumns({ ...document, edges: document.edges.filter((edge) => !ids.has(edge.id)) });
}

/**
 * Attach an edge. Any edge already arriving at the target port is replaced —
 * an input takes one connection, and rewiring is the ordinary way to change
 * one's mind, not an error to report — unless `join` says the target is a
 * variadic port, where a new wire adds to what is already there.
 */
export function connect(
  document: GraphDocument,
  from: Endpoint,
  to: Endpoint,
  join = false,
): GraphDocument {
  const edge: Edge = { id: edgeId(from, to), from, to };
  const kept = join
    ? document.edges
    : document.edges.filter((existing) => !(existing.to.node === to.node && existing.to.port === to.port));
  return { ...document, edges: [...kept, edge] };
}

// --- table columns: a table output's ports ----------------------------

/**
 * A table column exists only while something is wired to it — the same rule
 * a variadic port's slots follow, just with a name and a position kept
 * across edits instead of an anonymous count. Called after every edit that
 * can drop an edge into a table, so a deleted wire closes its column with it
 * rather than leaving an empty one behind.
 */
function closeEmptyColumns(document: GraphDocument): GraphDocument {
  const wired = new Set(document.edges.map((edge) => `${edge.to.node}.${edge.to.port}`));
  const keptPlotMeasures = new Map<string, readonly PlotMeasure[]>();
  const nodes = document.nodes.map((node) => {
    if (node.kind === 'output' && node.output.kind === 'plot' && node.output.measures !== undefined) {
      const measures = node.output.measures.filter((measure) => wired.has(`${node.id}.${measure.id}`));
      keptPlotMeasures.set(node.id, measures);
      return { ...node, output: { ...node.output, measures } };
    }
    if (node.kind === 'output' && node.output.kind === 'table') {
      return {
        ...node,
        output: {
          ...node.output,
          columns: node.output.columns.filter((column) => wired.has(`${node.id}.${column}`)),
        },
      };
    }
    return node;
  });
  return {
    ...document,
    nodes,
    edges: document.edges.filter((edge) => {
      const measures = keptPlotMeasures.get(edge.to.node);
      if (measures === undefined) return true;
      return measures.some(
        (measure) => edge.to.port === measure.id || edge.to.port === plotThresholdPort(measure.id),
      );
    }),
  };
}

/**
 * Rename a table column, carrying forward whatever is wired to it — a rename
 * is a relabel, not a rewire, the same distinction a scalar's `setUnit` makes.
 */
export function renameColumn(
  document: GraphDocument,
  nodeId: string,
  from: string,
  to: string,
): GraphDocument {
  const renamed = updateNode<OutputNode>(document, nodeId, (node) => {
    if (node.output.kind !== 'table') return node;
    const { [from]: figuresForColumn, ...otherFigures } = node.output.figures ?? {};
    const { [from]: unitForColumn, ...otherUnits } = node.displayUnits ?? {};
    return {
      ...node,
      ...(unitForColumn === undefined ? {} : { displayUnits: { ...otherUnits, [to]: unitForColumn } }),
      output: {
        ...node.output,
        columns: node.output.columns.map((column) => (column === from ? to : column)),
        ...(figuresForColumn === undefined ? {} : { figures: { ...otherFigures, [to]: figuresForColumn } }),
      },
    };
  });
  return {
    ...renamed,
    edges: renamed.edges.map((edge) => {
      if (edge.to.node !== nodeId || edge.to.port !== from) return edge;
      const to_: Endpoint = { node: nodeId, port: to };
      return { id: edgeId(edge.from, to_), from: edge.from, to: to_ };
    }),
  };
}

/** Drop a table column and whatever edge fed it — the port it wired to is gone with it. */
export function removeColumn(document: GraphDocument, nodeId: string, name: string): GraphDocument {
  const dropped = updateNode<OutputNode>(document, nodeId, (node) => {
    if (node.output.kind !== 'table') return node;
    const { [name]: _dropped, ...otherFigures } = node.output.figures ?? {};
    const { figures: _current, ...withoutFigures } = node.output;
    const { [name]: _droppedUnit, ...otherUnits } = node.displayUnits ?? {};
    const { displayUnits: _currentUnits, ...withoutUnits } = node;
    return {
      ...withoutUnits,
      ...(Object.keys(otherUnits).length === 0 ? {} : { displayUnits: otherUnits }),
      output: {
        ...withoutFigures,
        columns: node.output.columns.filter((column) => column !== name),
        ...(Object.keys(otherFigures).length === 0 ? {} : { figures: otherFigures }),
      },
    };
  });
  return {
    ...dropped,
    edges: dropped.edges.filter((edge) => !(edge.to.node === nodeId && edge.to.port === name)),
  };
}

/** `base` if free, else `base2`, `base3`, … — a rewire never silently merges into an existing column. */
function uniqueColumnName(existing: readonly string[], base: string): string {
  if (!existing.includes(base)) return base;
  let n = 2;
  while (existing.includes(`${base}${n}`)) n++;
  return `${base}${n}`;
}

/**
 * The handle id a table's trailing ghost column renders (portSlots.ts's
 * suffix convention makes this collision-proof against a real column that
 * happens to share the text — a column named `open` still slots at index 0,
 * never at `__new-column__::open`).
 */
export const NEW_COLUMN = '__new-column__';
export const NEW_PLOT_MEASURE = '__new-plot-measure__';

/** Wire a Plot's trailing ghost port by creating a stable value/threshold pair. */
export function addPlotMeasure(
  document: GraphDocument,
  nodeId: string,
  label: string,
): { readonly document: GraphDocument; readonly measure: PlotMeasure } {
  const node = document.nodes.find((entry) => entry.id === nodeId);
  const existing = node?.kind === 'output' && node.output.kind === 'plot'
    ? plotMeasures(node.output)
    : [];
  const ids = new Set(existing.map((measure) => measure.id));
  let id = VALUE_PORT;
  if (ids.has(id)) {
    let index = 2;
    while (ids.has(`value${index}`)) index += 1;
    id = `value${index}`;
  }
  const measure: PlotMeasure = { id, label };
  return {
    document: updateNode<OutputNode>(document, nodeId, (entry) =>
      entry.output.kind === 'plot'
        ? { ...entry, output: { kind: 'plot', measures: [...existing, measure] } }
        : entry,
    ),
    measure,
  };
}

/** Remove one Plot measure and both of its graph ports. */
export function removePlotMeasure(document: GraphDocument, nodeId: string, measureId: string): GraphDocument {
  const threshold = plotThresholdPort(measureId);
  return {
    ...updateNode<OutputNode>(document, nodeId, (node) =>
      node.output.kind === 'plot'
        ? { ...node, output: { kind: 'plot', measures: plotMeasures(node.output).filter((measure) => measure.id !== measureId) } }
        : node,
    ),
    edges: document.edges.filter(
      (edge) => !(edge.to.node === nodeId && (edge.to.port === measureId || edge.to.port === threshold)),
    ),
  };
}

/**
 * Wiring onto the ghost slot names the column after what was wired, the way a
 * variadic port's ghost slot accepts a wire with no separate "add a
 * slot" step first — a table's columns are named and ordered where a
 * variadic port's are not, so this is the one piece a variadic port's ghost
 * slot never needed: the new port's name has to come from somewhere.
 */
export function addNamedColumn(
  document: GraphDocument,
  nodeId: string,
  base: string,
): { readonly document: GraphDocument; readonly column: string } {
  const node = document.nodes.find((entry) => entry.id === nodeId);
  const columns = node?.kind === 'output' && node.output.kind === 'table' ? node.output.columns : [];
  const column = uniqueColumnName(columns, base);
  return {
    document: updateNode<OutputNode>(document, nodeId, (entry) =>
      entry.output.kind === 'table'
        ? { ...entry, output: { ...entry.output, columns: [...entry.output.columns, column] } }
        : entry,
    ),
    column,
  };
}

/**
 * Rewiring an existing column relabels it too — a column's name follows
 * whatever is wired to it, the same rule its creation follows (`addNamedColumn`
 * above), not a one-time label frozen at the moment it was first connected.
 */
export function relabelColumn(
  document: GraphDocument,
  nodeId: string,
  columnName: string,
  base: string,
): { readonly document: GraphDocument; readonly column: string } {
  const node = document.nodes.find((entry) => entry.id === nodeId);
  const columns = node?.kind === 'output' && node.output.kind === 'table' ? node.output.columns : [];
  const column = uniqueColumnName(
    columns.filter((existing) => existing !== columnName),
    base,
  );
  return { document: renameColumn(document, nodeId, columnName, column), column };
}

/**
 * Propagate a node's rename to any table column that is still named after
 * its old label — a column named `width` because that source node was once
 * called `width` keeps tracking it as it is renamed, the same way the
 * column's name followed the source in the first place (`addNamedColumn`,
 * Canvas.tsx's ghost-slot wiring). A column renamed by hand no longer
 * equals `oldLabel`, so it is left alone — there is no separate flag for
 * "manually renamed"; a name that has already diverged is the flag.
 */
export function syncColumnLabels(
  document: GraphDocument,
  nodeId: string,
  oldLabel: string,
  newLabel: string,
): GraphDocument {
  if (oldLabel === newLabel) return document;
  let next = document;
  for (const node of document.nodes) {
    if (node.kind !== 'output' || node.output.kind !== 'table') continue;
    for (const column of node.output.columns) {
      if (column !== oldLabel) continue;
      const wiredFromRenamed = next.edges.some(
        (edge) =>
          edge.to.node === node.id && edge.to.port === column && valueSource(next, edge.from).node === nodeId,
      );
      if (wiredFromRenamed) next = relabelColumn(next, node.id, column, newLabel).document;
    }
  }
  return next;
}

/**
 * The ordinary rename: set `label`, then keep any table column that follows
 * this node's old label in sync (`syncColumnLabels`). `InputNodeView.tsx`
 * does its own variant — a rename also clears a stale `axisLabel` there —
 * and calls `syncColumnLabels` itself afterward for the same reason.
 */
export function renameNode(document: GraphDocument, nodeId: string, label: string): GraphDocument {
  const node = document.nodes.find((entry) => entry.id === nodeId);
  if (node === undefined) return document;
  const oldLabel = nodeLabel(node);
  const renamed = updateNode(document, nodeId, (entry) => ({ ...entry, label }));
  const updated = renamed.nodes.find((entry) => entry.id === nodeId) as GraphNode;
  return syncColumnLabels(renamed, nodeId, oldLabel, nodeLabel(updated));
}

/**
 * Rewrite a closure node's expression and drop every edge whose target port
 * the new expression no longer mentions — the same shape-change pruning
 * `changeOutputKind` does for a table's columns, via the same `pruneEdgesTo`.
 * An expression that fails to parse simply has no ports at all until it is
 * fixed: every existing wire is pruned, visibly, rather than kept pointing at
 * a port that may no longer mean the same thing.
 *
 * A dropped name's typed value goes with its edge, via the same
 * `withInputValue` a student's own clearing uses — `pruneEdgesTo` only drops
 * the edge, and leaving `inputValues` behind would let a value the student
 * thought they had removed come back: type `5` into `b`, change `a + b` to
 * `a + c`, then back to `a + b`, and without this the `5` reappears on a
 * port the student never retyped.
 */
export function setClosureExpression(
  document: GraphDocument,
  nodeId: string,
  expression: string,
): GraphDocument {
  let keep: ReadonlySet<string>;
  try {
    keep = new Set(closureFormula(expression).inputs.map((port) => port.name));
  } catch {
    keep = new Set();
  }
  const withExpression = updateNode<ClosureNode>(document, nodeId, (node) => {
    const dropped = Object.keys(node.inputValues ?? {}).filter((name) => !keep.has(name));
    const cleared = dropped.reduce((entry, name) => withInputValue(entry, name, undefined), node);
    return { ...cleared, expression };
  });
  return pruneEdgesTo(withExpression, nodeId, keep);
}

/** Reorder a table's columns — dropping `source` immediately before or after `target`. */
export function reorderColumn(
  document: GraphDocument,
  nodeId: string,
  source: string,
  target: string,
  position: 'before' | 'after',
): GraphDocument {
  if (source === target) return document;
  return updateNode<OutputNode>(document, nodeId, (node) => {
    if (node.output.kind !== 'table') return node;
    const columns = [...node.output.columns];
    const sourceIndex = columns.indexOf(source);
    if (sourceIndex === -1 || !columns.includes(target)) return node;
    columns.splice(sourceIndex, 1);
    // Re-found after the source is removed, so a source that sat earlier in
    // the list does not throw the target's index off by one (same as
    // reorderFrame).
    const targetIndex = columns.indexOf(target);
    columns.splice(position === 'after' ? targetIndex + 1 : targetIndex, 0, source);
    return { ...node, output: { ...node.output, columns } };
  });
}

/** Set (or, passing `undefined`, clear back to the default) a table column's decimal-figure count. */
export function setColumnFigures(
  document: GraphDocument,
  nodeId: string,
  column: string,
  figures: number | undefined,
): GraphDocument {
  return updateNode<OutputNode>(document, nodeId, (node) => {
    if (node.output.kind !== 'table') return node;
    const { [column]: _dropped, ...otherFigures } = node.output.figures ?? {};
    const next = figures === undefined ? otherFigures : { ...otherFigures, [column]: figures };
    const { figures: _current, ...withoutFigures } = node.output;
    return {
      ...node,
      output: Object.keys(next).length === 0 ? withoutFigures : { ...withoutFigures, figures: next },
    };
  });
}

/**
 * The unit a table column is read in, picked in its heading. Stored with the
 * node's other per-port display choices — a column *is* one of its ports —
 * so the kernel hands every reader of the table (the notebook, the CSV
 * export, a published NodeBook) the same unit without being told twice.
 */
export function setColumnUnit(
  document: GraphDocument,
  nodeId: string,
  column: string,
  unit: Unit,
): GraphDocument {
  return updateNode<OutputNode>(document, nodeId, (node) =>
    node.output.kind === 'table'
      ? { ...node, displayUnits: { ...node.displayUnits, [column]: unit } }
      : node,
  );
}

/**
 * Mark or unmark one design across the whole document.
 *
 * Document-level, not per-output: a marked candidate is one identity every
 * figure agrees on, so clicking the same design in a table and on a plot must
 * toggle *the same mark*, not two. Equality is by coordinate — `sameCandidate`
 * — which is also why a re-sampled range cannot silently produce a second mark
 * for a design that is already marked.
 *
 * Appending rather than inserting keeps the A/B/C letters stable: a reader who
 * has been told "candidate B" should not find that B became C because something
 * else was marked afterwards.
 */
export function toggleCandidate(document: GraphDocument, candidate: Candidate): GraphDocument {
  const marks = document.marks ?? [];
  const next = marks.some((mark) => sameCandidate(mark, candidate))
    ? marks.filter((mark) => !sameCandidate(mark, candidate))
    : [...marks, candidate];
  const { marks: _dropped, ...withoutMarks } = document;
  return next.length === 0 ? withoutMarks : { ...withoutMarks, marks: next };
}

/**
 * Unmark several designs at once — a figure's "clear" gesture, one edit and so
 * one undo step rather than a toggle per mark. Later marks keep their place in
 * the list, so their letters shift down only as far as a removal implies.
 */
export function removeCandidates(document: GraphDocument, candidates: readonly Candidate[]): GraphDocument {
  const marks = document.marks ?? [];
  const next = marks.filter((mark) => !candidates.some((candidate) => sameCandidate(mark, candidate)));
  if (next.length === marks.length) return document;
  const { marks: _dropped, ...withoutMarks } = document;
  return next.length === 0 ? withoutMarks : { ...withoutMarks, marks: next };
}

/**
 * Drop every edge into `nodeId` whose target port is not in `keep` — for when
 * an output node's port set itself changes shape, such as switching away from
 * `table`'s several named columns to a single `value` port.
 */
export function pruneEdgesTo(
  document: GraphDocument,
  nodeId: string,
  keep: ReadonlySet<string>,
): GraphDocument {
  return {
    ...document,
    edges: document.edges.filter((edge) => edge.to.node !== nodeId || keep.has(edge.to.port)),
  };
}

/**
 * The default `Output` for a freshly-chosen kind, given the context unit a
 * `check`'s typed threshold should start in (the source port's own unit,
 * where one is known) — factored out so the palette, the canvas's quick-add
 * paths and the output node's own kind `<select>` cannot drift out of sync
 * on the two newest kinds the way four independent copies of this switch
 * otherwise would.
 */
export function defaultOutput(requested: OutputKind | string, contextUnit?: Unit): Output {
  // A domain's output kind holds what its registration creates.
  const domain = editorOutput(requested);
  if (domain !== undefined) return domain.create();
  const kind = requested as CoreOutput['kind'];
  switch (kind) {
    case 'print':
      return { kind };
    case 'check':
      return { kind, comparison: '>=', threshold: { value: 1, unit: contextUnit ?? parseUnit('') } };
    case 'plot':
      return { kind, measures: [] };
    case 'table':
      return { kind, columns: [] };
    case 'equation':
      return { kind };
    case 'feasibility':
      return { kind, checks: [] };
    case 'sensitivity':
      return { kind };
    case 'stress':
      return { kind, checks: [] };
    case 'bestDesign':
      // Minimising is the default because the usual first question is "how
      // little material gets me there?" — the direction is one click away.
      return { kind, checks: [], direction: 'minimize' };
    case 'pareto':
      // Minimise both by default, for the same reason: the archetypal pair is
      // mass against cost, and a student who wants "more is better" on one axis
      // says so with one click.
      return { kind, checks: [], xDirection: 'minimize', yDirection: 'minimize' };
    case 'distribution':
      return { kind, view: 'histogram', percentiles: [5, 50, 95] };
    case 'reliability':
      return { kind, checks: [], confidence: 0.95 };
  }
}

/**
 * Switch an output node to a different kind, adapting whatever is already
 * wired rather than stranding it — an edge pointing at a port the new kind
 * does not declare is exactly the dangling-edge bug this exists to prevent.
 *
 * `table` is the one kind whose ports are not always `value`, so the
 * two directions across that boundary are asymmetric: leaving table adopts
 * its first column as `value` and drops the rest (a single-port kind has
 * nowhere else for them to go); entering table adopts whatever was on
 * `value` as a first column, named after its source the same way a fresh
 * column from the ghost slot is (Canvas.tsx). Between print,
 * check and plot — all single-`value`-port kinds — nothing needs adapting.
 * `feasibility` is the one kind that goes to *zero* ports, so entering it
 * prunes whatever was wired to `value`/`threshold` the same way leaving
 * `table` prunes everything but its adopted first column.
 */
/**
 * The output kinds a domain output may switch to: those declaring the same
 * ports, so every wire carries over — the three chain views among
 * themselves. The kind itself is always among them. Core kinds are not:
 * none takes a domain's ports.
 */
export function interchangeableDomainOutputs(kind: string): readonly string[] {
  const own = kernelOutput(kind);
  if (own === undefined) return [];
  const portsOf = (candidate: string): string => {
    const definition = editorOutput(candidate);
    const ports = definition === undefined ? undefined : kernelOutput(candidate)?.ports(definition.create() as never);
    return [...(ports ?? [])].sort().join('\u0000');
  };
  const wanted = portsOf(kind);
  return editorOutputs()
    .map((definition) => definition.kind)
    .filter((candidate) => candidate === kind || portsOf(candidate) === wanted);
}

export function changeOutputKind(document: GraphDocument, nodeId: string, next: Output): GraphDocument {
  const node = document.nodes.find((entry) => entry.id === nodeId);
  if (node?.kind !== 'output') return document;
  const current = node.output;
  if (current.kind === next.kind) return document;

  // A domain's output declares its own ports (a chain view's `adds` and
  // `subtracts`), which mean nothing to any other kind. Across a switch to
  // or from one, a wire survives only where the new kind declares its port:
  // between two chain views all of them, into or out of a print none.
  const fromDomain = kernelOutput(current.kind);
  const toDomain = kernelOutput(next.kind);
  if (fromDomain !== undefined || toDomain !== undefined) {
    const keep = new Set(toDomain === undefined ? [] : toDomain.ports(next as never));
    return updateNode<OutputNode>(pruneEdgesTo(document, nodeId, keep), nodeId, (entry) => ({ ...entry, output: next }));
  }

  // A redesigned Plot can have many value/threshold pairs. Every other output
  // kind adopts at most its first remaining measure. Its stable id need not be
  // `value` after an earlier measure was deleted, so rename that pair before
  // running the ordinary single-value conversion paths below.
  if (current.kind === 'plot') {
    const [primary] = plotMeasures(current);
    const adoptedValue = primary === undefined
      ? document
      : renamePortEdges(document, nodeId, primary.id, VALUE_PORT);
    const adoptedThreshold = primary === undefined
      ? adoptedValue
      : renamePortEdges(adoptedValue, nodeId, plotThresholdPort(primary.id), THRESHOLD_PORT);
    const keep = new Set([VALUE_PORT, ...(next.kind === 'check' ? [THRESHOLD_PORT] : [])]);
    const primaryOnly = pruneEdgesTo(adoptedThreshold, nodeId, keep);
    const asSingleValue = updateNode<OutputNode>(primaryOnly, nodeId, (entry) => ({
      ...entry,
      output: { kind: 'print' },
    }));
    return changeOutputKind(asSingleValue, nodeId, next);
  }

  // Entering Plot adopts an existing single `value` wire as its first named
  // measure; an unwired node starts with only the ghost port.
  if (next.kind === 'plot') {
    const edge = document.edges.find((candidate) => candidate.to.node === nodeId && candidate.to.port === VALUE_PORT);
    const source = edge === undefined
      ? undefined
      : document.nodes.find((candidate) => candidate.id === edge.from.node);
    const measures: readonly PlotMeasure[] = edge === undefined
      ? []
      : [{ id: VALUE_PORT, label: source === undefined ? edge.from.port : nodeLabel(source) }];
    const kept = pruneEdgesTo(document, nodeId, new Set([VALUE_PORT, THRESHOLD_PORT]));
    return updateNode<OutputNode>(kept, nodeId, (entry) => ({
      ...entry,
      output: { kind: 'plot', measures },
    }));
  }

  if (current.kind === 'table' && next.kind !== 'table') {
    const [firstColumn] = current.columns;
    const adopted =
      firstColumn === undefined ? document : renameColumn(document, nodeId, firstColumn, VALUE_PORT);
    const pruned = pruneEdgesTo(adopted, nodeId, new Set([VALUE_PORT]));
    return updateNode<OutputNode>(pruned, nodeId, (entry) => ({ ...entry, output: next }));
  }

  if (current.kind !== 'table' && next.kind === 'table') {
    const withKind = updateNode<OutputNode>(
      pruneEdgesTo(document, nodeId, new Set([VALUE_PORT])),
      nodeId,
      (entry) => ({ ...entry, output: next }),
    );
    const existing = withKind.edges.find(
      (edge) => edge.to.node === nodeId && edge.to.port === VALUE_PORT,
    );
    if (existing === undefined) return withKind;
    const source = withKind.nodes.find((entry) => entry.id === existing.from.node);
    const base = source === undefined ? existing.from.port : nodeLabel(source);
    const named = addNamedColumn(withKind, nodeId, base);
    return renameColumn(named.document, nodeId, VALUE_PORT, named.column);
  }

  // The kinds whose port set is not `value`(+`threshold`): feasibility and
  // reliability have none at all, bestDesign renames its one to `objective`,
  // and pareto takes two named for the chart axes. Each prunes whatever the old
  // kind had wired, the same way leaving `table` prunes everything but its
  // adopted first column.
  if (
    next.kind === 'feasibility' ||
    next.kind === 'reliability' ||
    next.kind === 'stress' ||
    next.kind === 'bestDesign' ||
    next.kind === 'pareto'
  ) {
    // Entering pareto from a single-value kind adopts that wire as `x`: it is
    // the quantity the student was already looking at, and making them redraw it
    // to see it traded against something else is friction for nothing.
    const adopted =
      next.kind === 'stress' && current.kind === 'bestDesign'
        ? renamePortEdges(document, nodeId, OBJECTIVE_PORT, ALONG_PORT)
        : next.kind === 'stress'
          ? renamePortEdges(document, nodeId, VALUE_PORT, ALONG_PORT)
        : next.kind === 'bestDesign' && current.kind === 'stress'
          ? renamePortEdges(document, nodeId, ALONG_PORT, OBJECTIVE_PORT)
        : next.kind === 'pareto' && current.kind !== 'bestDesign'
        ? renamePortEdges(document, nodeId, VALUE_PORT, X_PORT)
        : next.kind === 'pareto'
          ? renamePortEdges(document, nodeId, OBJECTIVE_PORT, X_PORT)
          : document;
    const keep =
      next.kind === 'bestDesign'
        ? new Set([OBJECTIVE_PORT])
        : next.kind === 'stress'
          ? new Set([ALONG_PORT])
        : next.kind === 'pareto'
          ? new Set([X_PORT, Y_PORT])
          : new Set<string>();
    const pruned = pruneEdgesTo(adopted, nodeId, keep);
    return updateNode<OutputNode>(pruned, nodeId, (entry) => ({ ...entry, output: next }));
  }

  if (current.kind === 'pareto') {
    // Back the other way: `x` is the quantity a single-value kind would show.
    const adopted = renamePortEdges(document, nodeId, X_PORT, VALUE_PORT);
    const pruned = pruneEdgesTo(adopted, nodeId, new Set([VALUE_PORT, THRESHOLD_PORT]));
    return updateNode<OutputNode>(pruned, nodeId, (entry) => ({ ...entry, output: next }));
  }

  if (current.kind === 'bestDesign') {
    // Coming back the other way: the objective is the value the new kind
    // would show, so adopt the wire rather than making it be redrawn.
    const adopted = renamePortEdges(document, nodeId, OBJECTIVE_PORT, VALUE_PORT);
    return updateNode<OutputNode>(adopted, nodeId, (entry) => ({ ...entry, output: next }));
  }

  if (current.kind === 'stress') {
    const adopted = renamePortEdges(document, nodeId, ALONG_PORT, VALUE_PORT);
    return updateNode<OutputNode>(adopted, nodeId, (entry) => ({ ...entry, output: next }));
  }

  return updateNode<OutputNode>(document, nodeId, (entry) => ({ ...entry, output: next }));
}

export function changeStatistic(
  document: GraphDocument,
  nodeId: string,
  statistic: Statistic,
): GraphDocument {
  const node = document.nodes.find((entry) => entry.id === nodeId);
  if (node?.kind !== 'statistic' || node.statistic === statistic) return document;
  const common = {
    kind: 'statistic' as const,
    id: node.id,
    position: node.position,
    ...(node.frameId === undefined ? {} : { frameId: node.frameId }),
    ...(node.label === undefined ? {} : { label: node.label }),
    ...(node.displayUnits === undefined ? {} : { displayUnits: node.displayUnits }),
    ...(node.running === undefined ? {} : { running: node.running }),
  };
  const next: StatisticNode = statistic === 'percentile'
    ? { ...common, statistic, percentile: node.statistic === 'percentile' ? node.percentile : 95 }
    : statistic === 'probability'
      ? { ...common, statistic, match: node.statistic === 'probability' ? node.match : 'pass' }
      : { ...common, statistic };
  const kept = new Set([VALUE_PORT, ALONG_PORT, ...(statistic === 'percentile' ? [PERCENTILE_PORT] : [])]);
  return updateNode<StatisticNode>(pruneEdgesTo(document, nodeId, kept), nodeId, () => next);
}

/**
 * Switch a Select node's mode, pruning only what the new mode no longer has:
 * `threshold` leaving `crossing`, and any wire *from* `best` leaving
 * `argMin`/`argMax`. `value` and `along` are the same two ports in every
 * mode, which is the whole reason the ports were kept stable — retyping a
 * mode should never cost a student the wiring they already did.
 */
export function changeSelectMode(
  document: GraphDocument,
  nodeId: string,
  mode: SelectMode,
): GraphDocument {
  const node = document.nodes.find((entry) => entry.id === nodeId);
  if (node?.kind !== 'select' || node.mode === mode) return document;

  const next: SelectNode =
    mode === 'crossing'
      ? {
          ...node,
          mode,
          // Whatever the node last carried, if it was a crossing before; else
          // a bare `1`, read in the checked value's own unit like every other
          // freshly-typed threshold.
          threshold: node.mode === 'crossing' ? node.threshold : { value: 1, unit: parseUnit('') },
          direction: node.mode === 'crossing' ? node.direction : 'any',
        }
      : { ...stripCrossingFields(node), mode };

  const keptInputs = new Set(mode === 'crossing' ? [VALUE_PORT, ALONG_PORT, THRESHOLD_PORT] : [VALUE_PORT, ALONG_PORT]);
  const pruned = pruneEdgesTo(document, nodeId, keptInputs);
  const withoutBest =
    mode === 'argMin' || mode === 'argMax'
      ? pruned
      : {
          ...pruned,
          edges: pruned.edges.filter((edge) => edge.from.node !== nodeId || edge.from.port !== BEST_PORT),
        };
  return updateNode<SelectNode>(withoutBest, nodeId, () => next);
}

/** `exactOptionalPropertyTypes` wants the two crossing-only fields gone, not undefined. */
function stripCrossingFields(node: SelectNode): Omit<SelectNode, 'mode' | 'threshold' | 'direction'> {
  const { mode: _mode, ...rest } = node;
  if ('threshold' in rest) {
    const { threshold: _threshold, direction: _direction, ...bare } = rest;
    return bare;
  }
  return rest;
}

/** Move every edge at `from` onto `to` — a port that was renamed, not removed. */
function renamePortEdges(
  document: GraphDocument,
  nodeId: string,
  from: string,
  to: string,
): GraphDocument {
  return {
    ...document,
    edges: document.edges.map((edge) => {
      if (edge.to.node !== nodeId || edge.to.port !== from) return edge;
      const target = { node: nodeId, port: to };
      return { ...edge, id: edgeId(edge.from, target), to: target };
    }),
  };
}

// --- nested canvas frames and notebook sections -------------------

export function addFrame(document: GraphDocument, frame: Frame): GraphDocument {
  if (frame.kind === 'group') return { ...document, frames: [...document.frames, frame] };
  const firstGroup = document.frames.findIndex((entry) => entry.kind === 'group');
  if (firstGroup === -1) return { ...document, frames: [...document.frames, frame] };
  return {
    ...document,
    frames: [...document.frames.slice(0, firstGroup), frame, ...document.frames.slice(firstGroup)],
  };
}

export function updateFrame(
  document: GraphDocument,
  id: string,
  change: (frame: Frame) => Frame,
): GraphDocument {
  return {
    ...document,
    frames: document.frames.map((frame) => (frame.id === id ? change(frame) : frame)),
  };
}

/**
 * Move a section earlier or later in `document.frames` — the notebook's
 * section order. A precise one-step nudge, alongside the coarser drag
 * reorder (`reorderFrame`) — useful without a pointer, and when a section is
 * already exactly where dragging would land it.
 */
export function moveFrame(
  document: GraphDocument,
  id: string,
  direction: 'up' | 'down',
): GraphDocument {
  const sections = document.frames.filter((frame) => frame.kind !== 'group');
  const groups = document.frames.filter((frame) => frame.kind === 'group');
  const sectionIndex = sections.findIndex((frame) => frame.id === id);
  const swapSection = direction === 'up' ? sectionIndex - 1 : sectionIndex + 1;
  if (sectionIndex === -1 || swapSection < 0 || swapSection >= sections.length) return document;
  [sections[sectionIndex], sections[swapSection]] = [sections[swapSection] as Frame, sections[sectionIndex] as Frame];
  return { ...document, frames: [...sections, ...groups] };
}

/**
 * Move a section to just before or after another, for dragging one to a
 * specific spot in the notebook — including the very beginning (`before` the
 * first section) or the very end (`after` the last).
 */
export function reorderFrame(
  document: GraphDocument,
  sourceId: string,
  targetId: string,
  position: 'before' | 'after',
): GraphDocument {
  if (sourceId === targetId) return document;
  const sections = document.frames.filter((frame) => frame.kind !== 'group');
  const sourceIndex = sections.findIndex((frame) => frame.id === sourceId);
  if (sourceIndex === -1 || !sections.some((frame) => frame.id === targetId)) return document;
  const [moved] = sections.splice(sourceIndex, 1);
  const targetIndex = sections.findIndex((frame) => frame.id === targetId);
  sections.splice(position === 'after' ? targetIndex + 1 : targetIndex, 0, moved as Frame);
  return { ...document, frames: [...sections, ...document.frames.filter((frame) => frame.kind === 'group')] };
}

const EMPTY_COLLAPSED_GROUPS: ReadonlySet<string> = new Set();

/**
 * A frame's on-screen size, which for a collapsed group is its small macro
 * box rather than the expanded body dimensions still on record in
 * `frame.size` — collapsing never rewrites that field. Containment checks
 * that used `frame.size` directly kept absorbing nodes dropped well outside
 * a collapsed group's visible frame, because they were still hit-testing
 * against its last expanded rectangle.
 */
function frameSize(document: GraphDocument, frame: Frame, collapsedGroups: ReadonlySet<string>): Size {
  if (frame.kind !== 'group' || !collapsedGroups.has(frame.id)) return frame.size;
  return collapsedGroupSize(groupPorts(document, frame.id));
}

function inside(position: Position, frame: Frame, size: Size): boolean {
  return (
    position.x >= frame.position.x &&
    position.y >= frame.position.y &&
    position.x <= frame.position.x + size.width &&
    position.y <= frame.position.y + size.height
  );
}

function frameInside(
  document: GraphDocument,
  child: Frame,
  parent: Frame,
  collapsedGroups: ReadonlySet<string>,
): boolean {
  if (child.id === parent.id) return false;
  const parentSize = frameSize(document, parent, collapsedGroups);
  // Groups are annotations anchored by their title.  Their expanded body may
  // intentionally extend beyond a parent group, while their compact macro
  // form still plainly belongs there; requiring the whole expanded rectangle
  // made that child detach (and stop travelling with its parent) on reframe.
  if (child.kind === 'group') return inside(child.position, parent, parentSize);
  const childSize = frameSize(document, child, collapsedGroups);
  return (
    child.position.x >= parent.position.x &&
    child.position.y >= parent.position.y &&
    child.position.x + childSize.width <= parent.position.x + parentSize.width &&
    child.position.y + childSize.height <= parent.position.y + parentSize.height &&
    childSize.width * childSize.height < parentSize.width * parentSize.height
  );
}

/** The smallest containing region; later frames win when areas tie. */
function innermost(
  document: GraphDocument,
  frames: readonly Frame[],
  collapsedGroups: ReadonlySet<string>,
): Frame | undefined {
  return frames.reduce<Frame | undefined>((best, frame) => {
    if (best === undefined) return frame;
    const frameArea = frameSize(document, frame, collapsedGroups);
    const bestArea = frameSize(document, best, collapsedGroups);
    return frameArea.width * frameArea.height <= bestArea.width * bestArea.height ? frame : best;
  }, undefined);
}

/**
 * Which section each node is in, decided by where it sits.
 *
 * Membership is *not* a thing to manage separately: the canvas layout is
 * the report outline, so dragging a node into a frame is how it joins that
 * section. The last frame wins where two overlap, which is the one drawn on top.
 */
export function reframe(
  document: GraphDocument,
  collapsedGroups: ReadonlySet<string> = EMPTY_COLLAPSED_GROUPS,
): GraphDocument {
  if (document.frames.length === 0) {
    return document.nodes.some((node) => node.frameId !== undefined)
      ? { ...document, nodes: document.nodes.map(withoutFrame) }
      : document;
  }
  let changed = false;
  const frames = document.frames.map((frame) => {
    // A section may be wrapped in an annotation group, but never nested in
    // another report section.  It keeps its own NodeBook entry either way.
    const candidates = document.frames.filter(
      (candidate) =>
        frameInside(document, frame, candidate, collapsedGroups) &&
        (frame.kind === 'group' || candidate.kind === 'group'),
    );
    const containing = innermost(document, candidates, collapsedGroups);
    if (containing?.id === frame.frameId) return frame;
    changed = true;
    return containing === undefined ? withoutParentFrame(frame) : { ...frame, frameId: containing.id };
  });
  const nodes = document.nodes.map((node) => {
    const containing = innermost(
      document,
      frames.filter((frame) => inside(node.position, frame, frameSize(document, frame, collapsedGroups))),
      collapsedGroups,
    );
    if (containing?.id === node.frameId) return node;
    changed = true;
    return containing === undefined ? withoutFrame(node) : { ...node, frameId: containing.id };
  });
  return changed ? { ...document, nodes, frames } : document;
}

/** A frame and every nested group beneath it, including the frame itself. */
export function frameDescendantIds(document: GraphDocument, frameId: string): ReadonlySet<string> {
  const descendants = new Set([frameId]);
  let found = true;
  while (found) {
    found = false;
    for (const frame of document.frames) {
      if (frame.frameId !== undefined && descendants.has(frame.frameId) && !descendants.has(frame.id)) {
        descendants.add(frame.id);
        found = true;
      }
    }
  }
  return descendants;
}

/** Move every nested group and node with its parent frame. */
export function moveFrameContents(document: GraphDocument, frameId: string, dx: number, dy: number): GraphDocument {
  const descendants = frameDescendantIds(document, frameId);
  return {
    ...document,
    frames: document.frames.map((frame) =>
      frame.id !== frameId && descendants.has(frame.id)
        ? { ...frame, position: { x: frame.position.x + dx, y: frame.position.y + dy } }
        : frame,
    ),
    nodes: document.nodes.map((node) =>
      node.frameId !== undefined && descendants.has(node.frameId)
        ? { ...node, position: { x: node.position.x + dx, y: node.position.y + dy } }
        : node,
    ),
  };
}

/** A frame drawn around the given nodes, with room for their bodies. */
export function frameAround(
  id: string,
  title: string,
  nodes: readonly GraphNode[],
  padding: number = GAP,
): Frame {
  const xs = nodes.map((node) => node.position.x);
  const ys = nodes.map((node) => node.position.y);
  const left = Math.min(...xs) - padding;
  const top = Math.min(...ys) - padding * 1.5;
  return {
    id,
    title,
    position: { x: left, y: top },
    size: {
      // Node bodies extend right and down from their position, so the far edge
      // is the furthest node plus a node's width rather than plus the padding.
      width: Math.max(...xs) + NODE_WIDTH + padding - left,
      height: Math.max(...ys) + NODE_HEIGHT + padding - top,
    },
  };
}

/** Group nesting is visible even when the same nodes are grouped repeatedly. */
const NESTED_GROUP_INSET = 12;

function commonGroupDepth(document: GraphDocument, nodes: readonly GraphNode[]): number {
  if (nodes.length === 0) return 0;
  const frames = new Map(document.frames.map((frame) => [frame.id, frame] as const));
  const ancestors = (node: GraphNode): ReadonlySet<string> => {
    const ids = new Set<string>();
    let frameId = node.frameId;
    while (frameId !== undefined) {
      const frame = frames.get(frameId);
      if (frame === undefined) break;
      if (frame.kind === 'group') ids.add(frame.id);
      frameId = frame.frameId;
    }
    return ids;
  };
  const shared = new Set(ancestors(nodes[0]!));
  for (const node of nodes.slice(1)) {
    const theirs = ancestors(node);
    for (const id of shared) if (!theirs.has(id)) shared.delete(id);
  }
  return shared.size;
}

function frameAroundSelection(
  id: string,
  title: string,
  nodes: readonly GraphNode[],
  frames: readonly Frame[],
  padding: number,
): Frame {
  if (frames.length === 0) return frameAround(id, title, nodes, padding);
  const positions = [
    ...nodes.map((node) => ({ x: node.position.x, y: node.position.y, width: NODE_WIDTH, height: NODE_HEIGHT })),
    ...frames.map((frame) => ({ x: frame.position.x, y: frame.position.y, width: frame.size.width, height: frame.size.height })),
  ];
  const left = Math.min(...positions.map((item) => item.x)) - padding;
  const top = Math.min(...positions.map((item) => item.y)) - padding * 1.5;
  return {
    id,
    title,
    position: { x: left, y: top },
    size: {
      width: Math.max(...positions.map((item) => item.x + item.width)) + padding - left,
      height: Math.max(...positions.map((item) => item.y + item.height)) + padding - top,
    },
  };
}

/**
 * "Group into new section" — around the current selection, or, with nothing
 * selected, an empty frame dropped at `at` rather than sweeping every free
 * node in the document into one. `selected` is whatever the canvas last
 * reported as selected (nodes, frames and edges alike), so it is filtered
 * against `document.nodes` here rather than trusted directly.
 */
export function groupIntoSection(
  document: GraphDocument,
  selected: ReadonlySet<string>,
  at: Position,
): GraphDocument {
  const id = uniqueId(document, 'section');
  const chosen = document.nodes.filter((node) => selected.has(node.id));
  const frame: Frame =
    chosen.length > 0
      ? frameAround(id, 'New section', chosen)
      : { id, title: 'New section', position: at, size: { width: 320, height: 220 } };
  return reframe(addFrame(document, frame));
}

/** Group nodes for canvas readability without creating a NodeBook section. */
export function groupIntoGroup(
  document: GraphDocument,
  selected: ReadonlySet<string>,
  at: Position,
): GraphDocument {
  const id = uniqueId(document, 'group');
  const chosen = document.nodes.filter((node) => selected.has(node.id));
  const chosenFrames = document.frames.filter((frame) => selected.has(frame.id));
  const padding = GAP + commonGroupDepth(document, chosen) * NESTED_GROUP_INSET;
  const base = chosen.length > 0 || chosenFrames.length > 0
    ? frameAroundSelection(id, 'New group', chosen, chosenFrames, padding)
    : { id, title: 'New group', position: at, size: { width: 320, height: 220 } };
  return reframe(addFrame(document, { ...base, kind: 'group' }));
}
