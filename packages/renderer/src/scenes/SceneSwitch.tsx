import React from 'react';
import { staticFile, useCurrentFrame } from 'remotion';
import type { Scene, VideoSpec } from '@animora/core/schema/video';
import { PALETTES, SANS, type Palette } from '../theme';
import { TitleScene } from './TitleScene';
import { PointScene } from './PointScene';
import { EquationScene } from './EquationScene';
import { FigureScene } from './FigureScene';
import { ChartScene } from './ChartScene';
import { SummaryScene } from './SummaryScene';

export const SceneSwitch: React.FC<{
  scene: Scene;
  spec: VideoSpec;
  palette: Palette;
  durationFrames: number;
}> = ({ scene, spec, palette, durationFrames }) => {
  const frame = useCurrentFrame();

  switch (scene.kind) {
    case 'title':
      return <TitleScene heading={scene.heading} sub={scene.sub} palette={palette} frame={frame} />;
    case 'point':
      return <PointScene heading={scene.heading} bullets={scene.bullets} palette={palette} frame={frame} />;
    case 'equation':
      return (
        <EquationScene steps={scene.steps} heading={scene.heading} palette={palette} frame={frame} durationFrames={durationFrames} />
      );
    case 'figure': {
      const src = spec.sources.find((s) => s.assetId === scene.assetId)?.path;
      if (!src) return null;
      return (
        <FigureScene
          src={staticFile(src)}
          caption={scene.caption}
          zoomFrom={scene.zoomFrom}
          palette={palette}
          frame={frame}
          durationFrames={durationFrames}
        />
      );
    }
    case 'chart':
      return <ChartScene chart={scene.chart} caption={scene.caption} palette={palette} frame={frame} durationFrames={durationFrames} />;
    case 'summary':
      return <SummaryScene heading={scene.heading} bullets={scene.bullets} palette={palette} frame={frame} />;
    default:
      return null;
  }
};

export const paletteFor = (spec: VideoSpec): Palette => PALETTES[spec.palette] ?? PALETTES.blue;

export const LowerThird: React.FC<{ n: number; total: number; palette: Palette }> = ({ n, total, palette }) => (
  <div
    style={{
      position: 'absolute',
      right: 56,
      bottom: 44,
      fontFamily: SANS,
      fontSize: 24,
      color: palette.muted,
      letterSpacing: 1.5,
    }}
  >
    {n} / {total}
  </div>
);
