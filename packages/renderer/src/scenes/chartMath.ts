/** Chart geometry, kept pure so it is unit-testable without a browser. */

export const scaleLinear = (d0: number, d1: number, r0: number, r1: number) => (v: number): number => {
  if (d1 === d0) return (r0 + r1) / 2;
  return r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
};

export const linePath = (points: [number, number][], x: (v: number) => number, y: (v: number) => number): string =>
  points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p[0]).toFixed(2)},${y(p[1]).toFixed(2)}`)
    .join(' ');

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];
  const span = max - min;
  const step = span / count;
  return Array.from({ length: count + 1 }, (_, i) => min + step * i);
}
