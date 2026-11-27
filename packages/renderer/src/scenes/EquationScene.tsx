import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { BG, PALETTES, PAD, SERIF, SANS, type Palette } from '../theme';
import { TeX } from '../TeX';
import { fade, fadeUp } from '../anim';
import type { EquationStep } from '@animora/core/schema/video';

/**
 * Progressive equation build: steps appear one at a time over the first 70% of
 * the scene, consecutive steps crossfade, highlights stay lit throughout.
 */
export const EquationScene: React.FC<{
  steps: EquationStep[];
  heading?: string;
  palette: Palette;
  frame: number;
  durationFrames: number;
}> = ({ steps, heading, palette, frame, durationFrames }) => {
  const n = Math.max(1, steps.length);
  const reveal = Math.max(1, Math.round(durationFrames * 0.7));
  const per = n > 1 ? reveal / (n - 1) : reveal;
  const idx = Math.min(n - 1, Math.floor(frame / per));
  const local = frame - idx * per;
  const opacity = idx === 0 && n === 1 ? fade(frame, 0, 18) : fade(local, 0, 12);
  const step = steps[idx]!;

  return (
    <AbsoluteFill style={{ background: BG, padding: PAD, justifyContent: 'center' }}>
      {heading ? (
        <div style={{ ...fadeUp(frame, 2), position: 'absolute', top: PAD, left: PAD, fontFamily: SERIF, fontSize: 44, color: palette.ink }}>
          {heading}
        </div>
      ) : null}

      <div
        style={{
          opacity,
          color: palette.ink,
          transform: `translateY(${interpolate(local, [0, 12], [12, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}px)`,
        }}
      >
        <TeX tex={step.tex} highlight={step.highlight} />
      </div>

      {step.note ? (
        <div style={{ ...fadeUp(frame, Math.round(per * 0.45), 14), marginTop: 34, fontFamily: SANS, fontSize: 28, color: palette.muted }}>
          {step.note}
        </div>
      ) : null}

      <div style={{ position: 'absolute', bottom: PAD, left: PAD, display: 'flex', gap: 10 }}>
        {steps.map((_, i) => (
          <div
            key={i}
            style={{
              width: 34,
              height: 5,
              borderRadius: 3,
              background: i <= idx ? palette.accent : 'rgba(152,162,179,0.3)',
            }}
          />
        ))}
      </div>
    </AbsoluteFill>
  );
};
