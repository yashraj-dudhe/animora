import type { Timeline, AudioClip } from '@animora/core/timeline';
import type { VideoSpec } from '@animora/core/schema/video';

/** What the renderer actually consumes. Paths are relative to Remotion's public dir. */
export type RenderProps = {
  spec: VideoSpec;
  timeline: Timeline;
  audio: Record<string, AudioClip>;
};
