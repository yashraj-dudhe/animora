import React from 'react';
import { AbsoluteFill, Img, interpolate } from 'remotion';
import { BG, PALETTES, PAD, SANS, type Palette } from '../theme';
import { fadeUp } from '../anim';

/** Slow Ken Burns over an extracted paper figure, with a caption scrim. */
export const FigureScene: React.FC<{
  src: string;
  caption: string;
  zoomFrom?: [number, number, number, number];
  palette: Palette;
  frame: number;
  durationFrames: number;
}> = ({ src, caption, zoomFrom, palette, frame, durationFrames }) => {
  const t = Math.min(1, Math.max(0, frame / Math.max(1, durationFrames)));
  const scale = interpolate(t, [0, 1], [1, zoomFrom ? 1.22 : 1.08]);
  const translate =
    zoomFrom && scale > 1.001
      ? `translate(${((zoomFrom[0] + zoomFrom[2] / 2 - 0.5) * (scale - 1) * -100).toFixed(2)}%, ${(
          (zoomFrom[1] + zoomFrom[3] / 2 - 0.5) *
          (scale - 1) *
          -100
        ).toFixed(2)}%)`
      : undefined;

  return (
    <AbsoluteFill style={{ background: BG, padding: PAD, justifyContent: 'center' }}>
      <div
        style={{
          height: '76%',
          borderRadius: 10,
          overflow: 'hidden',
          background: '#11151c',
          boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
        }}
      >
        <Img
          src={src}
          style={{ width: '100%', height: '100%', objectFit: 'contain', transform: `${translate ?? ''} scale(${scale})` }}
        />
      </div>
      <div
        style={{
          ...fadeUp(frame, Math.max(20, durationFrames - 40), 18),
          marginTop: 26,
          fontFamily: SANS,
          fontSize: 27,
          color: palette.muted,
          textAlign: 'center',
        }}
      >
        {caption}
      </div>
    </AbsoluteFill>
  );
};
