import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Asset } from './schema/video';
import { runCmd, pythonCmd } from './proc';
import { repoFile } from './paths';

export type ExtractResult = { markdown: string; assets: Asset[]; pages: number; title: string };

/** Run scripts/extract_pdf.py and parse the manifest it prints on stdout. */
export async function extractPdf(pdfPath: string, outDir: string): Promise<ExtractResult> {
  const py = pythonCmd();
  const script = repoFile('scripts/extract_pdf.py');
  const { stdout } = await runCmd(py, [script, pdfPath, outDir]);
  const start = stdout.indexOf('{');
  if (start === -1) throw new Error(`extractor produced no manifest: ${stdout.slice(0, 200)}`);
  const manifest = JSON.parse(stdout.slice(start)) as {
    markdown: string;
    assets: Asset[];
    pages: number;
    title: string;
  };
  const markdown = await readFile(path.resolve(manifest.markdown), 'utf8');
  return { markdown, assets: manifest.assets, pages: manifest.pages, title: manifest.title };
}

/** Absolute path helpers so callers never hand relative paths to Remotion. */
export function storagePath(...parts: string[]): string {
  return path.resolve(process.env.STORAGE_DIR ?? './storage', ...parts);
}
