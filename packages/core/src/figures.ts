import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { runCmd, pythonCmd } from './proc';
import { repoFile } from './paths';
import type { Asset } from './schema/video';

export type ParsedFigure = { raw: string; caption: string; label: string; include: string };

/** Read a braced group starting at `start` (which must point at `{`). */
function readGroup(s: string, start: number): string {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === '{') depth += 1;
    else if (s[i] === '}') {
      depth -= 1;
      if (depth === 0) return s.slice(start + 1, i);
    }
  }
  return s.slice(start + 1);
}

/** Strip the LaTeX that survives into a caption so it reads cleanly on screen. */
export function cleanCaption(s: string): string {
  return s
    .replace(/\\(label|ref|eqref|cite)\{[^}]*\}/g, '')
    .replace(/\\(?:textbf|textit|emph|texttt)\{([^{}]*)\}/g, '$1')
    .replace(/\\([{}])/g, '$1')
    .replace(/~/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Find every `figure`/`figure*` environment and pull out its graphic, caption
 * and label. Captions matter: they are the only way to know what a diagram shows.
 */
export function parseFigureEnvironments(tex: string): ParsedFigure[] {
  const out: ParsedFigure[] = [];
  const env = /\\begin\{figure\*?\}[\s\S]*?\\end\{figure\*?\}/g;
  for (const m of tex.matchAll(env)) {
    const raw = m[0];
    const inc = /\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/.exec(raw);
    if (!inc) continue;
    const capMatch = /\\caption(?:\[[^\]]*\])?\{/.exec(raw);
    const labels = [...raw.matchAll(/\\label\{([^}]*)\}/g)].map((m) => m[1]!);
    out.push({
      raw,
      include: inc[1]!.trim().replace(/^["']|["']$/g, ''),
      caption: capMatch ? cleanCaption(readGroup(raw, capMatch.index + capMatch[0].length - 1)) : '',
      // the environment's own label comes after the caption, whose inner
      // \label belongs to the caption text
      label: labels.length ? labels[labels.length - 1]! : '',
    });
  }
  return out;
}

/** Resolve a `\includegraphics` name against the paper's source directory. */
export function resolveGraphic(dir: string, name: string): string | null {
  const bases = ['', 'figures', 'figs', 'figure', 'images'];
  const exts = ['', '.png', '.jpg', '.jpeg', '.pdf', '.eps'];
  for (const base of bases) {
    for (const ext of exts) {
      const candidate = path.resolve(dir, base, `${name}${ext}`);
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
  }
  return null;
}

const RASTERISE = `import sys, fitz
doc = fitz.open(sys.argv[1])
page = doc[0]
pix = page.get_pixmap(dpi=200)
pix.save(sys.argv[2])
print(pix.width, pix.height)`;

async function rasteriseToPng(src: string, out: string): Promise<{ width: number; height: number } | null> {
  try {
    const { stdout } = await runCmd(pythonCmd(), ['-c', RASTERISE, src, out]);
    const [w, h] = stdout.trim().split(/\s+/).map(Number);
    return w && h ? { width: w, height: h } : null;
  } catch {
    return null;
  }
}

async function probeImageSize(file: string): Promise<{ width: number; height: number } | null> {
  try {
    const { stdout } = await runCmd('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file,
    ]);
    const [w, h] = stdout.trim().split('x').map(Number);
    return w && h ? { width: w, height: h } : null;
  } catch {
    return null;
  }
}

/**
 * Copy (and where necessary rasterise) paper figures into a video's asset dir.
 * Returns the Asset rows the storyboard and validator work with.
 */
export async function saveFigures(
  figures: { file: string; caption: string }[],
  videoId: string,
): Promise<Asset[]> {
  const dir = path.join(process.env.STORAGE_DIR ?? repoFile('storage'), 'videos', videoId, 'assets');
  mkdirSync(dir, { recursive: true });
  const assets: Asset[] = [];

  for (let i = 0; i < figures.length; i++) {
    const fig = figures[i]!;
    if (!existsSync(fig.file)) continue;
    const ext = path.extname(fig.file).toLowerCase();
    const dest = path.join(dir, `fig-${String(i + 1)}${ext === '.jpg' || ext === '.jpeg' ? '.jpg' : '.png'}`);

    let finalPath = fig.file;
    if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
      copyFileSync(fig.file, dest);
    } else {
      const made = await rasteriseToPng(fig.file, dest);
      if (!made) continue; // unsupported vector format; skip rather than ship nothing
      finalPath = dest;
    }

    const size = await probeImageSize(finalPath);
    if (!size) continue;
    assets.push({ id: `fig-${String(i + 1)}`, path: finalPath, page: 0, ...size, caption: fig.caption });
  }
  return assets;
}

/** Files sitting next to the main .tex, used when no figure env references them. */
export function listSourceGraphics(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.(png|jpe?g|pdf)$/i.test(f))
    .map((f) => path.join(dir, f));
}
