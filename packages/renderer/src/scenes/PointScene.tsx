import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BG, PALETTES, PAD, SERIF, SANS, type Palette } from '../theme';
import { fadeUp } from '../anim';

export const PointScene: React.FC<{
  heading: string;
  bullets: string[];
  palette: Palette;
  frame: number;
}> = ({ heading, bullets, palette, frame }) => (
  <AbsoluteFill style={{ background: BG, padding: PAD, justifyContent: 'center' }}>
    <div style={{ ...fadeUp(frame, 4), fontFamily: SERIF, fontSize: 52, color: palette.ink, marginBottom: 40 }}>
      {heading}
    </div>
    {bullets.map((b, i) => (
      <div
        key={i}
        style={{
          ...fadeUp(frame, 22 + i * 14, 18),
          display: 'flex',
          alignItems: 'baseline',
          gap: 20,
          fontFamily: SANS,
          fontSize: 36,
          lineHeight: 1.35,
          color: palette.ink,
          marginTop: 14,
          maxWidth: 1400,
        }}
      >
        <span style={{ color: palette.accent, fontSize: 30 }}>■</span>
        <span>{b}</span>
      </div>
    ))}
  </AbsoluteFill>
);
