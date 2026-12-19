/**
 * The three chain views (`ChainViewResult`), each a picture of the same
 * chain of toleranced dimensions:
 *
 * - the **waterfall**: the gap's band, widened part by part by each part's
 *   ± half tolerance until it is the worst case, beside the narrower RSS
 *   band, against the zero line below which the stack cannot be built. The
 *   tallest step is the part to tighten.
 * - the **contributions**: each part's share of the gap's variance, largest
 *   first, over the gap's worst-case and RSS ranges.
 * - the **loop**: the chain as drawn on paper, each part an arrow to scale,
 *   with the gap — too small to see at that scale — magnified underneath.
 *
 * The sizes themselves are never bars: a 52 mm part would flatten a
 * 0.25 mm gap to nothing. Every view scales to the gap and its tolerances
 * except the loop, which is to scale on purpose and magnifies the gap apart.
 */

import type { ReactElement } from 'react';

import { display, useDisplay } from '@joveworks/editor/present';

import { chainSummary, type ChainSummary, type ChainViewResult } from '../kernel';

const WIDTH = 640;

interface Props {
  readonly result: ChainViewResult;
  /** A smaller, label-free drawing for the canvas node. */
  readonly compact?: boolean;
}

/** A node's label without the "(opens the gap)" a sample adds to it, cut to fit a column. */
function shortLabel(label: string, room: number): string {
  const bare = label.replace(/\s*\(.*\)\s*$/u, '');
  return bare.length <= room ? bare : `${bare.slice(0, room - 1)}…`;
}

/** A label over at most two lines of `room` characters, word by word; the second cut if it must be. */
function wrapped(label: string, room: number): readonly string[] {
  const words = label.replace(/\s*\(.*\)\s*$/u, '').split(/\s+/u);
  const lines: string[] = [''];
  for (const word of words) {
    const last = lines[lines.length - 1] as string;
    if (last.length === 0 || last.length + 1 + word.length <= room || lines.length === 2) {
      lines[lines.length - 1] = last.length === 0 ? word : `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines.map((line) => shortLabel(line, room));
}

/** Formatting in the chain's own unit. */
function useLengths(result: ChainViewResult): { readonly length: (value: number) => string; readonly signed: (value: number) => string } {
  const { format } = useDisplay();
  const length = (value: number): string => display(value, result.unit, 3, format);
  const signed = (value: number): string => (value > 0 ? `+${length(value)}` : value < 0 ? `−${length(-value)}` : '0');
  return { length, signed };
}

/** A part's tolerance as a drawing writes it: `52 +0.1/0`. */
function drawn(link: ChainSummary['links'][number]['link'], length: (value: number) => string, signed: (value: number) => string): string {
  return `${length(link.nominal)} ${signed(link.upper)}/${signed(link.lower)}`;
}

/** The figure's frame: the theme's classes and an accessible name. */
function Frame({ height, label, compact, children }: { readonly height: number; readonly label: string; readonly compact: boolean; readonly children: ReactElement | readonly ReactElement[] }): ReactElement {
  return (
    <svg className={`chain-figure${compact ? ' compact' : ''}`} viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={label}>
      <defs>
        <marker id="chain-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 8 4 L 0 8 z" className="arrowhead" />
        </marker>
      </defs>
      {children}
    </svg>
  );
}

/**
 * The gap's worst-case and RSS ranges on one axis, with the zero line and
 * the mean gap marked — under the contributions, and as the loop's inset.
 */
function GapBands({ summary, top, left, right, compact, length }: {
  readonly summary: ChainSummary;
  readonly top: number;
  readonly left: number;
  readonly right: number;
  readonly compact: boolean;
  readonly length: (value: number) => string;
}): ReactElement {
  const { gap, worstCase, rss } = summary;
  const lo = Math.min(0, gap - worstCase);
  const hi = Math.max(0, gap + worstCase);
  const pad = (hi - lo) * 0.06 || 1;
  const x = (value: number): number => left + ((value - (lo - pad)) / (hi - lo + 2 * pad)) * (right - left);
  const row = (name: string, half: number, y: number, className: string): ReactElement => {
    const jams = gap - half < 0;
    return (
      <g className={`gap-row ${className}${jams ? ' jams' : ''}`}>
        {compact ? null : <text className="row-label" x={left - 8} y={y + 4} textAnchor="end">{name}</text>}
        <line className="range" x1={x(gap - half)} x2={x(gap + half)} y1={y} y2={y} />
        <line className="end" x1={x(gap - half)} x2={x(gap - half)} y1={y - 6} y2={y + 6} />
        <line className="end" x1={x(gap + half)} x2={x(gap + half)} y1={y - 6} y2={y + 6} />
        {compact ? null : (
          <>
            <text x={x(gap - half) + 4} y={y - 4}>{length(gap - half)}</text>
            <text x={x(gap + half) - 4} y={y - 4} textAnchor="end">{length(gap + half)}</text>
          </>
        )}
      </g>
    );
  };
  const bottom = top + 56;
  return (
    <g className="gap-bands">
      <line className={`zero${gap - worstCase < 0 ? ' jams' : ''}`} x1={x(0)} x2={x(0)} y1={top - 4} y2={bottom} />
      <line className="mean" x1={x(gap)} x2={x(gap)} y1={top - 4} y2={bottom} />
      {row('worst case', worstCase, top + 14, 'worst-case')}
      {row('RSS', rss, top + 40, 'rss')}
      {compact ? null : (
        <>
          <text className="axis-note" x={x(0)} y={bottom + 12} textAnchor="middle">0</text>
          <text className="axis-note mean-note" x={x(gap)} y={bottom + 12} textAnchor="middle">gap {length(gap)}</text>
        </>
      )}
    </g>
  );
}

export function ChainWaterfallFigure({ result, compact = false }: Props): ReactElement {
  const { length, signed } = useLengths(result);
  const summary = chainSummary(result.links);
  const { gap, worstCase, rss } = summary;
  // The gutter holds the notes on the gap and zero lines, clear of the first column.
  const LEFT = compact ? 8 : 78;
  const RIGHT = 16;
  const TOP = 30;
  const PLOT_HEIGHT = 200;
  const columns = summary.links.length + 2;
  const slot = (WIDTH - LEFT - RIGHT) / (columns + 0.5);
  const bar = slot * 0.62;
  const left = (i: number): number => LEFT + slot * i + (i >= summary.links.length ? slot * 0.5 : 0) + (slot - bar) / 2;

  const lo = Math.min(0, gap - worstCase);
  const hi = Math.max(0, gap + worstCase);
  const pad = (hi - lo) * 0.08 || 1;
  const y = (value: number): number => TOP + ((hi + pad - value) / (hi - lo + 2 * pad)) * PLOT_HEIGHT;
  const rect = (from: number, to: number, x: number, className: string, key: string): ReactElement => (
    <rect key={key} className={className} x={x} width={bar} y={y(Math.max(from, to))} height={Math.max(1, Math.abs(y(from) - y(to)))} />
  );

  let spread = 0;
  const steps = summary.links.map((entry, i) => {
    const before = spread;
    spread += entry.half;
    return { entry, before, after: spread, x: left(i) };
  });
  const labelsTop = TOP + PLOT_HEIGHT + 16;
  const height = compact ? TOP + PLOT_HEIGHT + 8 : labelsTop + 44;
  const room = Math.max(6, Math.floor(slot / 6.2));
  const wc = left(summary.links.length);
  const rs = left(summary.links.length + 1);

  return (
    <Frame height={height} compact={compact} label="The gap's tolerance band, widened part by part to the worst case, beside the RSS band">
      <g className="waterfall">
        <line className="mean" x1={LEFT - 4} x2={WIDTH - RIGHT} y1={y(gap)} y2={y(gap)} />
        <line className={`zero${gap - worstCase < 0 ? ' jams' : ''}`} x1={LEFT - 4} x2={WIDTH - RIGHT} y1={y(0)} y2={y(0)} />
        {steps.map(({ entry, before, after, x }, i) => (
          <g key={i} className="step">
            {before > 0 ? rect(gap - before, gap + before, x, 'so-far', 'band') : null}
            {rect(gap + before, gap + after, x, 'added', 'up')}
            {rect(gap - after, gap - before, x, 'added', 'down')}
            {/* The band carries on into the next column, the last into the worst case. */}
            <line className="connector" x1={x + bar} x2={steps[i + 1]?.x ?? wc} y1={y(gap + after)} y2={y(gap + after)} />
            <line className="connector" x1={x + bar} x2={steps[i + 1]?.x ?? wc} y1={y(gap - after)} y2={y(gap - after)} />
            {compact ? null : (
              <>
                <text className="value" x={x + bar / 2} y={y(gap + after) - 5} textAnchor="middle">±{length(entry.half)}</text>
                <text className="column-label" x={x + bar / 2} y={labelsTop} textAnchor="middle">
                  <title>{`${entry.link.label}: ${drawn(entry.link, length, signed)}, ${entry.link.direction === 'adds' ? 'opens' : 'closes'} the gap`}</title>
                  {wrapped(entry.link.label, room).map((line, k) => (
                    <tspan key={k} x={x + bar / 2} dy={k === 0 ? 0 : 13}>
                      {line}
                    </tspan>
                  ))}
                </text>
                <text className="share" x={x + bar / 2} y={labelsTop + 30} textAnchor="middle">{Math.round(entry.share * 100)} %</text>
              </>
            )}
          </g>
        ))}
        <g className="total worst-case">
          {rect(gap - worstCase, gap + worstCase, wc, 'total', 'wc')}
          {compact ? null : (
            <>
              <text className="value" x={wc + bar / 2} y={y(gap + worstCase) - 5} textAnchor="middle">{length(gap + worstCase)}</text>
              <text className="value" x={wc + bar / 2} y={y(gap - worstCase) + 13} textAnchor="middle">{length(gap - worstCase)}</text>
              <text className="column-label strong" x={wc + bar / 2} y={labelsTop} textAnchor="middle">worst case</text>
            </>
          )}
        </g>
        <g className="total rss">
          {rect(gap - rss, gap + rss, rs, 'total', 'rss')}
          {compact ? null : (
            <>
              <text className="value" x={rs + bar / 2} y={y(gap + rss) - 5} textAnchor="middle">{length(gap + rss)}</text>
              <text className="value" x={rs + bar / 2} y={y(gap - rss) + 13} textAnchor="middle">{length(gap - rss)}</text>
              <text className="column-label strong" x={rs + bar / 2} y={labelsTop} textAnchor="middle">RSS</text>
            </>
          )}
        </g>
        {compact ? null : (
          <>
            <text className="axis-note mean-note" x={LEFT - 8} y={y(gap) + 4} textAnchor="end">gap {length(gap)}</text>
            <text className={`axis-note${gap - worstCase < 0 ? ' jams' : ''}`} x={LEFT - 8} y={y(0) + 4} textAnchor="end">0</text>
            {gap - worstCase < 0 ? <text className="axis-note jams" x={LEFT - 8} y={y(0) + 17} textAnchor="end">jams below</text> : null}
            <text className="axis-note" x={8} y={14}>the gap's band, part by part · each part's share of the variance under it</text>
          </>
        )}
      </g>
    </Frame>
  );
}

export function ChainContributionsFigure({ result, compact = false }: Props): ReactElement {
  const { length } = useLengths(result);
  const summary = chainSummary(result.links);
  const ROW = 22;
  const LABEL = 170;
  const BAR_LEFT = LABEL + 10;
  const BAR_RIGHT = WIDTH - 130;
  const TOP = compact ? 6 : 24;
  const sorted = [...summary.links].sort((a, b) => b.share - a.share);
  const largest = Math.max(...sorted.map((entry) => entry.share), 1e-12);
  const bandsTop = TOP + sorted.length * ROW + 18;
  const height = bandsTop + (compact ? 60 : 80);
  return (
    <Frame height={height} compact={compact} label="Each part's share of the gap's variance, largest first, over the gap's worst-case and RSS ranges">
      <g className="contributions">
        {compact ? null : <text className="axis-note" x={8} y={14}>share of the gap's variance · ± half tolerance</text>}
        {sorted.map((entry, i) => {
          const y = TOP + i * ROW;
          return (
            <g key={i} className={`contribution${i === 0 ? ' largest' : ''}`}>
              {compact ? null : (
                <text className="row-label" x={LABEL} y={y + 14} textAnchor="end">
                  <title>{entry.link.label}</title>
                  {shortLabel(entry.link.label, 26)}
                </text>
              )}
              <rect className="share-bar" x={BAR_LEFT} y={y + 4} height={ROW - 8} width={Math.max(1, (entry.share / largest) * (BAR_RIGHT - BAR_LEFT))} />
              {compact ? null : (
                <text className="value" x={BAR_RIGHT + 10} y={y + 14}>
                  {Math.round(entry.share * 100)} % · ±{length(entry.half)}
                </text>
              )}
            </g>
          );
        })}
        <GapBands summary={summary} top={bandsTop} left={compact ? 16 : BAR_LEFT} right={compact ? WIDTH - 16 : BAR_RIGHT} compact={compact} length={length} />
      </g>
    </Frame>
  );
}

export function ChainLoopFigure({ result, compact = false }: Props): ReactElement {
  const { length, signed } = useLengths(result);
  const summary = chainSummary(result.links);
  const ROW = compact ? 14 : 30;
  const LEFT = 24;
  const RIGHT = 24;
  const TOP = compact ? 8 : 26;
  // Walk the loop from the first face: each part moves along by its mean, right as it adds, left as it subtracts.
  let at = 0;
  const arrows = summary.links.map((entry) => {
    const from = at;
    at += entry.sign * entry.mean;
    return { entry, from, to: at };
  });
  const ends = [0, ...arrows.flatMap(({ from, to }) => [from, to])];
  const lo = Math.min(...ends);
  const hi = Math.max(...ends);
  const x = (value: number): number => LEFT + ((value - lo) / (hi - lo || 1)) * (WIDTH - LEFT - RIGHT);
  const rowsBottom = TOP + arrows.length * ROW;
  const insetTop = rowsBottom + (compact ? 14 : 40);
  const height = insetTop + (compact ? 60 : 80);
  return (
    <Frame height={height} compact={compact} label="The chain as a loop of arrows to scale, with the gap magnified underneath">
      <g className="loop">
        {compact ? null : <text className="axis-note" x={8} y={14}>the chain to scale, from the first face</text>}
        <line className="face" x1={x(0)} x2={x(0)} y1={TOP - 6} y2={rowsBottom + 6} />
        {arrows.map(({ entry, from, to }, i) => {
          const y = TOP + i * ROW + ROW / 2;
          const next = arrows[i + 1];
                    return (
            <g key={i} className={`link ${entry.link.direction}`}>
              <line className="arrow" x1={x(from)} x2={x(to)} y1={y} y2={y} markerEnd="url(#chain-arrow)" />
              {next === undefined ? null : <line className="junction" x1={x(to)} x2={x(to)} y1={y} y2={y + ROW} />}
              {compact ? null : (() => {
                // Over the middle of the arrow, unless that would run off either edge.
                const text = `${shortLabel(entry.link.label, 28)} · ${drawn(entry.link, length, signed)}`;
                const half = text.length * 2.9;
                const middle = (x(from) + x(to)) / 2;
                const [at, anchor] =
                  middle - half < 4 ? [4, 'start'] : middle + half > WIDTH - 4 ? [WIDTH - 4, 'end'] : [middle, 'middle'];
                return (
                  <text className="link-label" x={at} y={y - 6} textAnchor={anchor as 'start' | 'middle' | 'end'}>
                    {text}
                  </text>
                );
              })()}
            </g>
          );
        })}
        {arrows.length === 0 ? null : (
          <g className="gap-mark">
            <line className="gap-pointer" x1={x(at)} x2={x(at)} y1={rowsBottom - ROW / 2} y2={insetTop - 6} />
            {compact ? null : (
              <text className="axis-note mean-note" x={x(at) + 6} y={rowsBottom + 14}>
                the gap, {length(summary.gap)}: magnified below
              </text>
            )}
          </g>
        )}
        <GapBands summary={summary} top={insetTop} left={compact ? 16 : 110} right={WIDTH - (compact ? 16 : 90)} compact={compact} length={length} />
      </g>
    </Frame>
  );
}
