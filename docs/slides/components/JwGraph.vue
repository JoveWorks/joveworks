<script setup lang="ts">
/**
 * A JoveWorks canvas, drawn: nodes, wires and section frames in the editor's
 * own style, built up one click at a time. A node, wire or frame with `at`
 * appears on that click; a node's `steps` change what it shows from a given
 * click on (an input turning into a sweep, a reading becoming a range).
 */
import { computed } from 'vue';
import { useSlideContext } from '@slidev/client';
import './jw.css';

export interface Port { name: string; unit?: string }
export interface NodeState {
  subtitle?: string;
  ports?: Port[];
  reading?: string;
  verdict?: 'pass' | 'fail';
  note?: string;
  partial?: boolean;
  spark?: number[];
}
export interface GraphNode extends NodeState {
  id: string;
  x: number;
  y: number;
  width?: number;
  kind?: 'input' | 'output' | 'formula';
  title: string;
  at?: number;
  steps?: (NodeState & { at: number })[];
}
export interface Wire { from: string; to: string; port?: number; at?: number }
export interface Frame { title: string; x: number; y: number; w: number; h: number; at?: number }

const props = withDefaults(defineProps<{
  nodes: GraphNode[];
  wires?: Wire[];
  frames?: Frame[];
  width?: number;
  height?: number;
}>(), { wires: () => [], frames: () => [], width: 880, height: 360 });

const { $clicks } = useSlideContext();
const shown = (at?: number) => at === undefined || $clicks.value >= at;

// Every node as it looks at the current click.
const current = computed(() => props.nodes.map((node) => {
  const steps = (node.steps ?? []).filter((step) => $clicks.value >= step.at);
  return Object.assign({ width: 190, kind: 'formula', ports: [] }, node, ...steps) as Required<Pick<GraphNode, 'width' | 'kind' | 'ports'>> & GraphNode;
}));

// Fixed row heights, the same as jw.css, so handles can be placed by arithmetic:
// PAD is the card's 1px border and 6px padding; a handle's centre sits 7.5px
// inside the card's left or right edge; the output handle is level with the
// reading, 18px below the end of the ports.
const PAD = 7, TITLE = 18, SUB = 15, PORTS_GAP = 4, ROW = 18, READING = 18, EDGE = 7.5;
const byId = computed(() => new Map(current.value.map((node) => [node.id, node])));
function inAt(node: GraphNode & { ports: Port[] }, port: number) {
  return { x: node.x + EDGE, y: node.y + PAD + TITLE + SUB + PORTS_GAP + port * ROW + ROW / 2 };
}
function outAt(node: GraphNode & { ports: Port[]; width: number }) {
  const ports = node.ports.length === 0 ? 0 : PORTS_GAP + node.ports.length * ROW;
  return { x: node.x + node.width - EDGE, y: node.y + PAD + TITLE + SUB + ports + READING };
}
const paths = computed(() => props.wires.map((wire) => {
  const from = byId.value.get(wire.from);
  const to = byId.value.get(wire.to);
  if (from === undefined || to === undefined) return { d: '', visible: false };
  const a = outAt(from as never);
  const b = inAt(to as never, wire.port ?? 0);
  const dx = Math.max(Math.abs(b.x - a.x) / 2, 25);
  return {
    d: `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`,
    visible: shown(wire.at) && shown(from.at) && shown(to.at),
  };
}));

function sparkPath(values: number[]): string {
  const low = Math.min(...values), high = Math.max(...values);
  const span = high - low || 1;
  return values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${(i / (values.length - 1)) * 150} ${18 - ((v - low) / span) * 16}`).join(' ');
}
</script>

<template>
  <div class="jw jw-canvas" :style="{ width: `${width}px`, height: `${height}px` }">
    <div
      v-for="frame in frames"
      :key="frame.title"
      class="jw-frame"
      :class="{ 'jw-hidden': !shown(frame.at) }"
      :style="{ left: `${frame.x}px`, top: `${frame.y}px`, width: `${frame.w}px`, height: `${frame.h}px` }"
    >
      <div class="jw-frame-title">{{ frame.title }}</div>
    </div>
    <svg class="jw-wires" :width="width" :height="height">
      <path v-for="(path, i) in paths" :key="i" :d="path.d" :style="{ opacity: path.visible ? 1 : 0 }" />
    </svg>
    <div
      v-for="node in current"
      :key="node.id"
      class="jw-node"
      :class="[node.kind, { 'jw-hidden': !shown(node.at) }]"
      :style="{ left: `${node.x}px`, top: `${node.y}px`, width: `${node.width}px` }"
    >
      <div class="jw-title">{{ node.title }}</div>
      <div class="jw-subtitle">{{ node.subtitle }}</div>
      <div v-if="node.ports.length > 0" class="jw-ports">
        <div v-for="port in node.ports" :key="port.name" class="jw-port">
          <span class="jw-handle in" />
          <span>{{ port.name }}</span>
          <span class="jw-port-unit">{{ port.unit ? `(${port.unit})` : '' }}</span>
        </div>
      </div>
      <div v-if="node.reading !== undefined" class="jw-value">
        <div class="jw-reading" :class="node.verdict">{{ node.reading }}</div>
        <svg v-if="node.spark" class="jw-spark" width="150" height="20"><path :d="sparkPath(node.spark)" /></svg>
        <div v-if="node.note" class="jw-note" :class="{ partial: node.partial }">{{ node.note }}</div>
        <span v-if="node.kind !== 'output'" class="jw-handle out" />
      </div>
    </div>
  </div>
</template>
