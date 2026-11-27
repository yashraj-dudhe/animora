import { describe, expect, it } from 'vitest';
import { linePath, niceTicks, scaleLinear } from './scenes/chartMath';

describe('scaleLinear', () => {
  const f = scaleLinear(0, 10, 100, 200);
  it('maps the domain onto the range', () => {
    expect(f(0)).toBe(100);
    expect(f(10)).toBe(200);
    expect(f(5)).toBe(150);
  });

  it('degenerates to the midpoint for a zero-width domain', () => {
    expect(scaleLinear(7, 7, 0, 10)(7)).toBe(5);
  });
});

describe('linePath', () => {
  it('starts with M and continues with L', () => {
    const d = linePath([[0, 1], [2, 3]], (v) => v * 10, (v) => v * 100);
    expect(d).toBe('M0.00,100.00 L20.00,300.00');
  });
});

describe('niceTicks', () => {
  it('returns count+1 ticks across the span', () => {
    expect(niceTicks(0, 10, 4)).toEqual([0, 2.5, 5, 7.5, 10]);
  });

  it('handles degenerate spans', () => {
    expect(niceTicks(5, 5, 4)).toEqual([5]);
  });
});
