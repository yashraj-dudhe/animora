import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseFigureEnvironments, resolveGraphic } from './figures';
import { runCmd, pythonCmd } from './proc';

/** Accepts "1706.03762", "arxiv:1706.03762", arxiv.org and alphaxiv.org links. */
export function parseArxivId(input: string): string | null {
  const s = input.trim();
  const m =
    /^(\d{4}\.\d{4,5})(v\d+)?$/.exec(s) ??
    /^arxiv:(\d{4}\.\d{4,5})(v\d+)?$/i.exec(s) ??
    /arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})(v\d+)?/i.exec(s) ??
    /alphaxiv\.org\/(?:abs|pdf|overview)\/(\d{4}\.\d{4,5})(v\d+)?/i.exec(s);
  return m ? `${m[1]}${m[2] ?? ''}` : null;
}

const SECTION_LEVEL: Record<string, number> = { section: 1, subsection: 2, subsubsection: 3 };

/**
 * Minimal LaTeX -> markdown conversion. Crucially, display and inline equations
 * are lifted out BEFORE any command stripping so `\frac{a}{b}` survives intact.
 */
export function latexToMarkdown(tex: string): string {
  const equations: string[] = [];
  const stash = (body: string) => {
    equations.push(body.replace(/\s+/g, ' ').trim());
    return `@@EQ${equations.length - 1}@@`;
  };

  // Numbered and unnumbered math environments behave like \[ ... \].
  const MATH_ENV = /\\(begin|end)\{(equation|align|gather|multline|displaymath|eqnarray|math)\*?\}/g;

  let s = tex
    // Everything before \begin{document} is preamble (package options, macro
    // definitions); keeping it leaks junk like "natbib % allow utf-8 input".
    .replace(/^[\s\S]*?\\begin\{document\}/, '')
    // A % starts a comment anywhere on a line unless escaped as \%.
    .replace(/(^|[^\\])%.*$/gm, '$1')
    .replace(/^\s*%.*$/gm, '')
    .replace(/\\end\{document\}[\s\S]*$/, '')
    .replace(MATH_ENV, (_m, kind: string) => (kind === 'begin' ? '\\[' : '\\]'))
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, body: string) => `\n\n${stash(body)}\n\n`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, body: string) => stash(body));

  s = s
    .replace(/\\(section|subsection|subsubsection)\*?\{([^}]*)\}/g, (_m, lvl: string, text: string) => {
      const hashes = '#'.repeat(SECTION_LEVEL[lvl] ?? 1);
      return `\n\n${hashes} ${text.trim()}\n\n`;
    })
    .replace(/\\begin\{itemize\}/g, '\n')
    .replace(/\\end\{itemize\}/g, '\n')
    .replace(/\\begin\{enumerate\}/g, '\n')
    .replace(/\\end\{enumerate\}/g, '\n')
    .replace(/\\item\b/g, '-')
    .replace(/\\(textbf|emph|textit)\{([^}]*)\}/g, '**$2**')
    .replace(/\\(?:label|cite|citep|citet|ref|eqref|autoref)\{[^}]*\}/g, '')
    .replace(/\\\\/g, '\n')
    .replace(/\\(?:newline|clearpage|newpage)\b/g, '\n')
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?(?:\{[^{}]*\})?/g, '')
    .replace(/[{}]/g, '');

  s = s.replace(/@@EQ(\d+)@@/g, (_m, i: string) => `$$${equations[Number(i)]}$$`);
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Inline \input{...}/\include{...} so multi-file papers convert whole. */
function resolveInputs(tex: string, dir: string, seen: Set<string>): string {
  return tex.replace(/\\(?:input|include)\{([^}]+)\}/g, (_m, name: string) => {
    const candidate = name.endsWith('.tex') ? name : `${name}.tex`;
    const file = path.resolve(dir, candidate);
    if (!existsSync(file) || seen.has(file)) return '';
    seen.add(file);
    return resolveInputs(readFileSync(file, 'utf8'), dir, seen);
  });
}

/** Download an arXiv e-print, convert its LaTeX to markdown, and locate figures. */
export async function downloadArxivSource(input: string): Promise<{
  markdown: string;
  id: string;
  figures: { file: string; caption: string }[];
}> {
  const id = parseArxivId(input);
  if (!id) throw new Error(`not a recognised arXiv reference: ${input}`);

  const dir = path.join(tmpdir(), `animora-arxiv-${id}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const archive = path.join(dir, 'source.tar.gz');
  const url = `https://arxiv.org/e-print/${id}`;

  const res = await fetch(url, { headers: { 'user-agent': 'animora/0.1' } });
  if (!res.ok) throw new Error(`arXiv returned ${res.status} for ${id}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(archive, buf);

  await runCmd(pythonCmd(), [
    '-c',
    'import sys, tarfile; tarfile.open(sys.argv[1]).extractall(sys.argv[2])',
    archive,
    dir,
  ]);
  const texFiles = readdirSync(dir)
    .filter((f) => f.endsWith('.tex'))
    .map((f) => path.join(dir, f));
  if (!texFiles.length) throw new Error(`no .tex sources found in the arXiv e-print for ${id}`);

  const main =
    texFiles.find((f) => readFileSync(f, 'utf8').includes('\\begin{document}')) ?? texFiles[0]!;
  const seen = new Set([main]);
  const resolvedTex = resolveInputs(readFileSync(main, 'utf8'), path.dirname(main), seen);
  const markdown = latexToMarkdown(resolvedTex);
  const srcDir = path.dirname(main);
  const figures = parseFigureEnvironments(resolvedTex)
    .map((f) => ({ file: resolveGraphic(srcDir, f.include), caption: f.caption }))
    .filter((f): f is { file: string; caption: string } => f.file !== null)
    .map((f) => ({ file: f.file, caption: f.caption }));
  return { markdown, id, figures };
}
