import React from 'react';
import { Composition } from 'remotion';
import { Animora } from './Animora';
import type { RenderProps } from './types';

const FPS = Number(process.env.RENDER_FPS ?? 30);
const WIDTH = Number(process.env.RENDER_WIDTH ?? 1920);
const HEIGHT = Number(process.env.RENDER_HEIGHT ?? 1080);

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Animora"
    component={Animora}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    durationInFrames={FPS}
    defaultProps={{
      spec: {
        title: 'Preview',
        paperTitle: 'Preview',
        field: 'other',
        palette: 'blue',
        scenes: [],
        sources: [],
        glossary: [],
      },
      timeline: { scenes: [], durationFrames: FPS, subtitles: [] },
      audio: {},
    }}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.max(FPS, Math.round((props as RenderProps).timeline.durationFrames)),
      props,
    })}
  />
);
