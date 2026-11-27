import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BG, PALETTES, PAD, SERIF, SANS, type Palette } from '../theme';
import { fadeUp, growX } from '../anim';

export const TitleScene: React.FC<{ heading: string; sub?: string; palette: Palette; frame: number }> = ({
  heading,
  sub,
  palette,
  frame,
}) => (
  <AbsoluteFill style={{ background: BG, padding: PAD, justifyContent: 'center' }}>
    <div style={{ ...fadeUp(frame, 6), fontFamily: SERIF, fontSize: 78, lineHeight: 1.15, color: palette.ink }}>
      {heading}
    </div>
    <div
      style={{
        marginTop: 34,
        height: 4,
        width: 220,
        background: palette.accent,
        transformOrigin: 'left',
        transform: growX(frame, 42, 40),
      }}
    />
    {sub ? (
      <div
        style={{
          ...fadeUp(frame, 74, 26),
          marginTop: 30,
          fontFamily: SANS,
          fontSize: 34,
          lineHeight: 1.4,
          maxWidth: 1200,
          color: palette.muted,
        }}
      >
        {sub}
      </div>
    ) : null}
  </AbsoluteFill>
);
