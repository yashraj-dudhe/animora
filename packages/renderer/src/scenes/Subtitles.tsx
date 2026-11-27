import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import type { Caption } from '@animora/core/captions';
import { SANS } from '../theme';

/**
 * Captions are positioned from absolute millisecond offsets computed by the
 * timeline builder, so subtitle timing can never drift from the narration.
 */
export const Subtitles: React.FC<{ captions: Caption[] }> = ({ captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!captions.length) return null;

  const t = (frame / fps) * 1000;
  const active = captions.find((c) => c.startMs <= t && t < c.endMs);
  if (!active) return null;

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 56,
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          background: 'rgba(0,0,0,0.72)',
          color: '#f8fafc',
          fontFamily: SANS,
          fontSize: 38,
          lineHeight: 1.3,
          padding: '12px 26px',
          borderRadius: 10,
          maxWidth: '72%',
          textAlign: 'center',
        }}
      >
        {active.text}
      </div>
    </div>
  );
};
