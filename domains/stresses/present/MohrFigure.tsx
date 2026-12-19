/**
 * Mohr's circle (`MohrCircleResult`), with the stress element it comes from
 * and the principal element beside it.
 *
 * The circle is drawn with σ along the horizontal axis, tension to the
 * right, and τ positive *downwards*. Point X is the x face's (σx, τxy) and Y
 * the y face's (σy, −τxy); with τ down, turning from X to σ₁ on the circle
 * goes the same way as turning the element from x to the principal
 * direction, through twice the angle — 2θp on the circle, θp on the element.
 * Both axes share one scale, so the circle is round, and the σ axis always
 * reaches zero, so where the state sits relative to no stress is visible.
 *
 * The elements: the x–y element with σx, σy and τxy as wired (a normal
 * stress pulls out of its face in tension and pushes in compression; τxy
 * acts along +y on the +x face), and the same point turned through θp,
 * counter-clockwise when positive, with σ₁ along x′ and σ₂ along y′.
 */

import type { ReactElement } from 'react';

import { display, useDisplay } from '@joveworks/editor/present';

import { SIGMA_Y_PORT, TAU_XY_PORT, type MohrCircleResult } from '../kernel';

const PLOT_WIDTH = 400;
const ELEMENT_WIDTH = 220;
const PLOT_HEIGHT = 250;
const LEGEND = 44;
const MARGIN = 28;
/** Half an element's side, and how long a stress arrow is, in px. */
const HALF = 24;
const ARROW = 22;

interface Props {
  readonly result: MohrCircleResult;
  /** The circle alone, without labels or elements, for the canvas node. */
  readonly compact?: boolean;
}

type Point = readonly [number, number];

export function MohrFigure({ result, compact = false }: Props): ReactElement {
  const { format } = useDisplay();
  const stress = (value: number): string => display(value, result.unit, 3, format);
  const degrees = (radians: number): string => `${((radians * 180) / Math.PI).toFixed(1)}°`;
  const { centre, radius, sigma1, sigma2, sigmaX, sigmaY, tauXY, theta } = result;

  // One scale for both axes, fitted to the circle and to σ = 0.
  const lo = Math.min(0, sigma2);
  const hi = Math.max(0, sigma1);
  const span = hi - lo;
  const pad = span === 0 ? 1 : span * 0.12;
  const k = Math.min(
    (PLOT_WIDTH - 2 * MARGIN) / (span + 2 * pad),
    radius === 0 ? Infinity : (PLOT_HEIGHT - 2 * MARGIN) / (2 * radius * 1.1),
  );
  const sx = (sigma: number): number => MARGIN + (sigma - (lo - pad)) * k;
  const cy = PLOT_HEIGHT / 2;
  /** τ positive down: screen y grows with τ. */
  const ty = (tau: number): number => cy + tau * k;
  const r = radius * k;

  const X: Point = [sx(sigmaX), ty(tauXY)];
  const Y: Point = [sx(sigmaY), ty(-tauXY)];
  const C: Point = [sx(centre), cy];
  const S1: Point = [sx(sigma1), cy];
  const S2: Point = [sx(sigma2), cy];

  // The 2θp arc, from CX round to Cσ₁. CX sits at screen angle 2θp (τ down
  // makes screen and circle angles agree), σ₁ at 0.
  const arcR = Math.max(12, r * 0.32);
  const arcFrom: Point = [C[0] + arcR * Math.cos(2 * theta), C[1] + arcR * Math.sin(2 * theta)];
  const arcTo: Point = [C[0] + arcR, C[1]];
  const showArc = radius > 0 && Math.abs(theta) > 1e-9;
  const arcMid = theta;
  const arcLabel: Point = [C[0] + (arcR + 14) * Math.cos(arcMid), C[1] + (arcR + 14) * Math.sin(arcMid)];

  const unwired = (port: string): string => (result.unwired.includes(port) ? ' (not wired)' : '');
  const width = compact ? PLOT_WIDTH : PLOT_WIDTH + ELEMENT_WIDTH;
  const height = compact ? PLOT_HEIGHT : PLOT_HEIGHT + LEGEND;

  const dot = ([x, y]: Point, className: string): ReactElement => <circle className={className} cx={x} cy={y} r={3} />;

  return (
    <svg
      className={`mohr-figure${compact ? ' compact' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Mohr's circle: σ₁ ${stress(sigma1)}, σ₂ ${stress(sigma2)}, largest in-plane shear ${stress(radius)}, principal angle ${degrees(theta)}`}
    >
      <defs>
        <marker id="mohr-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 8 4 L 0 8 z" className="arrowhead" />
        </marker>
        <marker id="mohr-axis-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 8 4 L 0 8 z" className="axis-arrowhead" />
        </marker>
      </defs>

      <g className="axes">
        <line x1={MARGIN / 2} x2={PLOT_WIDTH - MARGIN / 2} y1={cy} y2={cy} markerEnd="url(#mohr-axis-arrow)" />
        <line x1={sx(0)} x2={sx(0)} y1={MARGIN / 2} y2={PLOT_HEIGHT - MARGIN / 2} markerEnd="url(#mohr-axis-arrow)" />
        {compact ? null : (
          <>
            <text x={PLOT_WIDTH - MARGIN / 2} y={cy - 6} textAnchor="end">σ</text>
            <text x={sx(0) - 6} y={PLOT_HEIGHT - MARGIN / 2} textAnchor="end">τ</text>
          </>
        )}
      </g>

      <g className="circle">
        <circle cx={C[0]} cy={C[1]} r={Math.max(r, 0.5)} />
        <line className="diameter" x1={X[0]} y1={X[1]} x2={Y[0]} y2={Y[1]} />
        {showArc ? (
          <path
            className="angle"
            d={`M ${arcFrom[0]} ${arcFrom[1]} A ${arcR} ${arcR} 0 0 ${theta > 0 ? 0 : 1} ${arcTo[0]} ${arcTo[1]}`}
            markerEnd="url(#mohr-arrow)"
          />
        ) : null}
        {dot(C, 'centre')}
        {dot(X, 'state')}
        {dot(Y, 'state')}
        {dot(S1, 'principal')}
        {dot(S2, 'principal')}
        {dot([C[0], cy - r], 'principal')}
      </g>

      {compact ? null : (
        <g className="labels">
          <text className="state" x={X[0] + 6} y={X[1] + (tauXY >= 0 ? 14 : -6)}>X</text>
          <text className="state" x={Y[0] + 6} y={Y[1] + (tauXY >= 0 ? -6 : 14)}>Y</text>
          <text className="principal" x={S1[0] + 4} y={cy + 14}>σ₁</text>
          <text className="principal" x={S2[0] - 4} y={cy + 14} textAnchor="end">σ₂</text>
          {/* Left of the top point: X or Y may sit on it, labelled to the right. */}
          <text className="principal" x={C[0] - 6} y={cy - r - 6} textAnchor="end">τmax</text>
          {showArc ? <text className="angle" x={arcLabel[0]} y={arcLabel[1] + 4} textAnchor="middle">2θp</text> : null}
          <text x={MARGIN / 2} y={PLOT_HEIGHT + 16}>
            σx {stress(sigmaX)} · σy {stress(sigmaY)}{unwired(SIGMA_Y_PORT)} · τxy {stress(tauXY)}{unwired(TAU_XY_PORT)}
          </text>
          <text className="principal" x={MARGIN / 2} y={PLOT_HEIGHT + 34}>
            σ₁ {stress(sigma1)} · σ₂ {stress(sigma2)} · τmax {stress(radius)} · θp {degrees(theta)}
          </text>
        </g>
      )}

      {compact ? null : (
        <g transform={`translate(${PLOT_WIDTH}, 0)`}>
          <Element
            centre={[ELEMENT_WIDTH / 2, 84]}
            angle={0}
            normal={[sigmaX, sigmaY]}
            shear={tauXY}
            names={['σx', 'σy', 'τxy']}
            title="stress element"
          />
          <Element
            centre={[ELEMENT_WIDTH / 2, 84 + 146]}
            angle={theta}
            normal={[sigma1, sigma2]}
            shear={0}
            names={['σ₁', 'σ₂', '']}
            title={`principal, θp ${degrees(theta)}`}
          />
        </g>
      )}
    </svg>
  );
}

interface ElementProps {
  readonly centre: Point;
  /** Counter-clockwise from x, in radians. */
  readonly angle: number;
  /** The normal stresses along the element's own x and y. */
  readonly normal: readonly [number, number];
  readonly shear: number;
  readonly names: readonly [string, string, string];
  readonly title: string;
}

/** A square element turned through `angle`, with arrows for the stresses on its faces. */
function Element({ centre, angle, normal, shear, names, title }: ElementProps): ReactElement {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  /** The element's own (a, b), y up, to the screen, y down. */
  const at = (a: number, b: number): Point => [centre[0] + a * cos - b * sin, centre[1] - (a * sin + b * cos)];
  const corners = [at(-HALF, -HALF), at(HALF, -HALF), at(HALF, HALF), at(-HALF, HALF)];
  const faces = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
  const arrows: ReactElement[] = [];
  const labels: ReactElement[] = [];

  faces.forEach(([nx, ny], i) => {
    const sigma = nx !== 0 ? normal[0] : normal[1];
    const name = nx !== 0 ? names[0] : names[1];
    if (sigma !== 0) {
      // Out of the face in tension, into it in compression.
      const near = HALF + 3;
      const far = HALF + 3 + ARROW;
      const [from, to] = sigma > 0 ? [near, far] : [far, near];
      const a = at(nx * from, ny * from);
      const b = at(nx * to, ny * to);
      arrows.push(<line key={`n${i}`} className="normal" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} markerEnd="url(#mohr-arrow)" />);
      if (nx + ny > 0) {
        const t = at(nx * (far + 11), ny * (far + 11));
        labels.push(<text key={`nl${i}`} x={t[0]} y={t[1] + 4} textAnchor="middle">{name}</text>);
      }
    }
    if (shear !== 0) {
      // Along +y on the +x face, +x on the +y face, and opposite on the others.
      const [tx, ty] = [ny * Math.sign(shear), nx * Math.sign(shear)];
      const off = HALF + 5;
      const a = at(nx * off - (tx * ARROW) / 2, ny * off - (ty * ARROW) / 2);
      const b = at(nx * off + (tx * ARROW) / 2, ny * off + (ty * ARROW) / 2);
      arrows.push(<line key={`s${i}`} className="shear" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} markerEnd="url(#mohr-arrow)" />);
      // Named once, past the head or tail of the arrow above the +y face, clear of σx and σy.
      if (ny === 1) {
        const t = at(ARROW / 2 + 12, off);
        labels.push(<text key={`sl${i}`} className="shear" x={t[0]} y={t[1] + 4}>{names[2]}</text>);
      }
    }
  });

  const x0 = at(-HALF - 14, 0);
  const x1 = at(HALF + 14, 0);
  return (
    <g className="element">
      <text className="element-title" x={centre[0]} y={centre[1] - HALF - ARROW - 30} textAnchor="middle">{title}</text>
      {angle === 0 ? null : (
        <>
          <line className="reference" x1={centre[0] - HALF - 14} x2={centre[0] + HALF + 14} y1={centre[1]} y2={centre[1]} />
          <line className="reference" x1={x0[0]} y1={x0[1]} x2={x1[0]} y2={x1[1]} />
        </>
      )}
      <polygon className="body" points={corners.map(([x, y]) => `${x},${y}`).join(' ')} />
      {arrows}
      {labels}
    </g>
  );
}
