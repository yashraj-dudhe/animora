import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { BG, PALETTES, PAD, SANS, SERIF, type Palette } from '../theme';
import { fadeUp } from '../anim';
import { linePath, niceTicks, scaleLinear } from './chartMath';
import type { ChartSpec } from '@animora/core/schema/video';

const W = 1400;
const H = 720;
const M = { top: 60, right: 50, bottom: 90, left: 110 };

/** Hand-rolled SVG chart: no chart library, so nothing fights the house style. */
export const ChartScene: React.FC<{
  chart: ChartSpec;
  caption: string;
  palette: Palette;
  frame: number;
  durationFrames: number;
}> = ({ chart, caption, palette, frame, durationFrames }) => {
  const all = chart.series.flatMap((s) => s.points);
  const xs = all.map((p) => p[0]!);
  const ys = all.map((p) => p[1]!);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = chart.yMin ?? Math.min(...ys);
  const yMax = chart.yMax ?? Math.max(...ys);

  const x = scaleLinear(xMin, xMax, M.left, W - M.right);
  const y = scaleLinear(yMin, yMax, H - M.bottom, M.top);
  const draw = interpolate(frame, [20, durationFrames * 0.6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{ background: BG, padding: PAD, justifyContent: 'center' }}>
      <div style={{ ...fadeUp(frame, 2), fontFamily: SERIF, fontSize: 42, color: palette.ink, marginBottom: 22 }}>
        {chart.yLabel} against {chart.xLabel}
      </div>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {niceTicks(yMin, yMax, 4).map((t) => (
          <g key={`y${t}`}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="rgba(152,162,179,0.22)" strokeWidth={1} />
            <text x={M.left - 16} y={y(t) + 8} fill={palette.muted} fontSize={24} textAnchor="end">
              {Number.isInteger(t) ? t : t.toFixed(2)}
            </text>
          </g>
        ))}
        {niceTicks(xMin, xMax, 4).map((t) => (
          <text key={`x${t}`} x={x(t)} y={H - M.bottom + 38} fill={palette.muted} fontSize={24} textAnchor="middle">
            {Number.isInteger(t) ? t : t.toFixed(2)}
          </text>
        ))}

        {chart.series.map((s, si) => {
          const color = si === 0 ? palette.accent : si === 1 ? '#f472b6' : si === 2 ? '#a78bfa' : '#34d399';
          if (chart.kind === 'line') {
            const d = linePath(s.points, x, y);
            return (
              <g key={s.label}>
                <path d={d} fill="none" stroke={color} strokeWidth={5} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - draw} />
                {s.points.map((p, i) => (
                  <circle key={i} cx={x(p[0])} cy={y(p[1])} r={7} fill={color} opacity={draw > i / s.points.length ? 1 : 0.25} />
                ))}
              </g>
            );
          }
          const band = (W - M.left - M.right) / all.length;
          return (
            <g key={s.label}>
              {s.points.map((p, i) => {
                const h = (H - M.bottom - y(p[1])) * draw;
                return (
                  <rect
                    key={i}
                    x={x(p[0]) - band / 3}
                    y={H - M.bottom - h}
                    width={band / 3}
                    height={h}
                    fill={color}
                    rx={4}
                  />
                );
              })}
            </g>
          );
        })}

        {chart.series.map((s, si) => {
          const color = si === 0 ? palette.accent : si === 1 ? '#f472b6' : si === 2 ? '#a78bfa' : '#34d399';
          return (
            <g key={s.label} transform={`translate(${M.left + si * 220}, 24)`}>
              <rect width={22} height={22} fill={color} rx={4} />
              <text x={32} y={19} fill={palette.ink} fontSize={24}>
                {s.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div style={{ ...fadeUp(frame, Math.max(20, durationFrames - 40), 16), marginTop: 22, fontFamily: SANS, fontSize: 27, color: palette.muted, textAlign: 'center' }}>
        {caption}
      </div>
    </AbsoluteFill>
  );
};
