import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanCaption, parseFigureEnvironments, resolveGraphic, saveFigures } from './figures';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'animora-figures-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('parseFigureEnvironments', () => {
  const tex = `
\\begin{figure}[t]
  \\centering
  \\includegraphics[width=\\linewidth]{model.pdf}
  \\caption{The encoder maps a sequence of tokens to a sequence of continous vectors.\\label{fig:encoder}}
  \\label{fig:enc}
\\end{figure}
\\begin{figure*}
  \\includegraphics{figs/attn.png}
  \\caption{Attention scores between every pair of positions.}
\\end{figure*}
\\begin{figure}
  \\centering
  \\includegraphics{unreferenced.eps}
\\end{figure}
`;

  it('finds every figure environment and its graphic, caption and label', () => {
    const figs = parseFigureEnvironments(tex);
    expect(figs).toHaveLength(3);
    expect(figs[0]!.include).toBe('model.pdf');
    expect(figs[0]!.label).toBe('fig:enc');
    expect(figs[0]!.caption).toContain('encoder maps a sequence of tokens');
    expect(figs[0]!.caption).not.toContain('label');
    expect(figs[1]!.include).toBe('figs/attn.png');
    expect(figs[1]!.caption).toBe('Attention scores between every pair of positions.');
    expect(figs[2]!.caption).toBe('');
  });

  it('handles captions containing nested braces', () => {
    const tricky = '\\begin{figure}\\includegraphics{x.png}\\caption{A set $\\{a,b\\}$ of values.}\\end{figure}';
    expect(parseFigureEnvironments(tricky)[0]!.caption).toBe('A set \\{a,b\\} of values.');
  });

  it('reads captions that precede the graphic', () => {
    const tex2 = '\\begin{figure}\n\\caption{Caption first.}\n\\includegraphics{x.png}\n\\end{figure}';
    expect(parseFigureEnvironments(tex2)[0]!.caption).toBe('Caption first.');
  });
});

describe('cleanCaption', () => {
  it('strips formatting commands but keeps the words', () => {
    expect(cleanCaption('\\textbf{Parallel} encoders with \\emph{attention}'))
      .toBe('Parallel encoders with attention');
  });

  it('removes paper-specific macros instead of showing them verbatim', () => {
    expect(cleanCaption('\\panela at 1.7B, \\selectedmark marks the favored recipe'))
      .toBe('at 1.7B, marks the favored recipe');
    expect(cleanCaption('\\boldcolortextPaperOrange700orange is a visual prior'))
      .toBe('is a visual prior');
  });

  it('keeps inline maths readable by translating common symbols', () => {
    expect(cleanCaption('budget $1.04 \\times 10^{22}$ FLOPs'))
      .toBe('budget 1.04 × 10^{22} FLOPs');
    expect(cleanCaption('score $\\leq 15\\%$ stays')).toBe('score ≤ 15% stays');
  });
});

describe('resolveGraphic', () => {
  beforeEach(() => {
    mkdirSync(path.join(dir, 'figs'), { recursive: true });
    writeFileSync(path.join(dir, 'model.pdf'), 'not really a pdf');
    writeFileSync(path.join(dir, 'figs', 'attn.png'), 'png');
  });

  it('resolves bare names and relative paths across common figure dirs', () => {
    expect(resolveGraphic(dir, 'model')).toBe(path.resolve(dir, 'model.pdf'));
    expect(resolveGraphic(dir, 'attn')).toBe(path.resolve(dir, 'figs', 'attn.png'));
    expect(resolveGraphic(dir, 'figs/attn.png')).toBe(path.resolve(dir, 'figs', 'attn.png'));
    expect(resolveGraphic(dir, 'missing')).toBeNull();
  });
});

describe('saveFigures', () => {
  beforeEach(() => {
    process.env.STORAGE_DIR = dir;
  });

  afterEach(() => {
    delete process.env.STORAGE_DIR;
  });

  it('copies bitmaps into the video asset dir with ids and dimensions', async () => {
    const src = path.join(dir, 'src.png');
    execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
      '-i', 'color=c=navy:s=64x32:d=1', '-frames:v', '1', src]);

    const assets = await saveFigures(
      [
        { file: src, caption: 'A small diagram' },
        { file: path.join(dir, 'does-not-exist.png'), caption: 'skipped' },
      ],
      'vid-test',
    );
    expect(assets).toHaveLength(1);
    expect(assets[0]).toMatchObject({ id: 'fig-1', width: 64, height: 32, caption: 'A small diagram', page: 0 });
    expect(existsSync(assets[0]!.path)).toBe(true);
    expect(readFileSync(assets[0]!.path).equals(readFileSync(src))).toBe(true);
  });
});
