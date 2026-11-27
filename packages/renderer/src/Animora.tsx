import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import type { RenderProps } from './types';
import { BG, PALETTES, SANS } from './theme';
import { SceneSwitch, LowerThird, paletteFor } from './scenes/SceneSwitch';
import { Subtitles } from './scenes/Subtitles';

/**
 * The whole video: scenes in sequence, each scene's narration laid down at its
 * start frame, captions positioned from absolute millisecond offsets.
 */
export const Animora: React.FC<RenderProps> = ({ spec, timeline }) => {
  const palette = paletteFor(spec);

  return (
    <AbsoluteFill style={{ background: BG, fontFamily: SANS, color: PALETTES[spec.palette].ink }}>
      {timeline.scenes.map((s, i) => (
        <Sequence key={`s${i}`} from={s.startFrame} durationInFrames={s.durationFrames} layout="none">
          <SceneSwitch scene={s.scene} spec={spec} palette={palette} durationFrames={s.durationFrames} />
          <LowerThird n={i + 1} total={timeline.scenes.length} palette={palette} />
        </Sequence>
      ))}

      {timeline.scenes.map((s, i) =>
        s.audioSrc ? (
          <Sequence key={`a${i}`} from={s.startFrame} durationInFrames={s.durationFrames} layout="none">
            <Audio src={staticFile(s.audioSrc)} />
          </Sequence>
        ) : null,
      )}

      <Subtitles captions={timeline.subtitles} />
    </AbsoluteFill>
  );
};
