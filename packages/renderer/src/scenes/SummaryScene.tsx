import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BG, PALETTES, PAD, SERIF, SANS, type Palette } from '../theme';
import { fadeUp } from '../anim';

export const SummaryScene: React.FC<{
  heading: string;
  bullets: string[];
  palette: Palette;
  frame: number;
}> = ({ heading, bullets, palette, frame }) => (
  <AbsoluteFill style={{ background: BG, padding: PAD, justifyContent: 'center' }}>
    <div style={{ ...fadeUp(frame, 4), fontFamily: SERIF, fontSize: 52, color: palette.ink, marginBottom: 36 }}>
      {heading}
    </div>
    {bullets.map((b, i) => (
      <div
        key={i}
        style={{
          ...fadeUp(frame, 20 + i * 16, 20),
          display: 'flex',
          gap: 24,
          alignItems: 'baseline',
          marginTop: 20,
          maxWidth: 1400,
        }}
      >
        <span style={{ fontFamily: SERIF, fontSize: 44, color: palette.accent, minWidth: 56 }}>{i + 1}.</span>
        <span style={{ fontFamily: SANS, fontSize: 34, lineHeight: 1.4, color: palette.ink }}>{b}</span>
      </div>
    ))}
  </AbsoluteFill>
);
