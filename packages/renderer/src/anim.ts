import { interpolate } from 'remotion';

export type Motion = { opacity: number; transform: string };

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** Fade + rise, starting `delay` frames in and lasting `dur` frames. */
export function fadeUp(frame: number, delay = 0, dur = 22): Motion {
  return {
    opacity: interpolate(frame, [delay, delay + dur], [0, 1], clamp),
    transform: `translateY(${interpolate(frame, [delay, delay + dur], [18, 0], clamp)}px)`,
  };
}

export function fade(frame: number, delay = 0, dur = 16): number {
  return interpolate(frame, [delay, delay + dur], [0, 1], clamp);
}

/** Left-to-right reveal, used for rules and underlines. */
export function growX(frame: number, delay = 0, dur = 34): string {
  const scale = interpolate(frame, [delay, delay + dur], [0, 1], clamp);
  return `scaleX(${scale})`;
}
