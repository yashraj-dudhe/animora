/** Shared palette + motion helpers. One place to change the house style. */

export const PALETTES = {
  blue: { accent: '#5aa9ff', soft: 'rgba(90,169,255,0.16)', ink: '#f4f6f9', muted: '#98a2b3' },
  green: { accent: '#4ade80', soft: 'rgba(74,222,128,0.16)', ink: '#f4f6f9', muted: '#98a2b3' },
  amber: { accent: '#fbbf24', soft: 'rgba(251,191,36,0.16)', ink: '#f4f6f9', muted: '#98a2b3' },
  mono: { accent: '#e5e7eb', soft: 'rgba(229,231,235,0.14)', ink: '#f4f6f9', muted: '#9aa4b2' },
} as const;

export const BG = '#0b0e13';
export const SERIF = 'Georgia, "Times New Roman", serif';
export const SANS = '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", sans-serif';
export const PAD = 120;

export type Palette = (typeof PALETTES)[keyof typeof PALETTES];
