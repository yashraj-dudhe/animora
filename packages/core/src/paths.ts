import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * The worker runs from the workspace root, but `pnpm --filter <pkg> test` and
 * `tsx packages/core/src/...` run with the package directory as cwd. Resolve
 * repo-relative files (scripts/, storage/, .venv/) from here instead.
 */
export function repoRoot(): string {
  const fromEnv = process.env.ANIMORA_ROOT;
  if (fromEnv && existsSync(path.join(fromEnv, 'pnpm-workspace.yaml'))) return fromEnv;
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), '..'),
    path.resolve(process.cwd(), '..', '..'),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml')) && existsSync(path.join(dir, 'package.json'))) {
      return dir;
    }
  }
  return process.cwd();
}

/** Absolute path for a repo-relative file such as `scripts/speak.ps1`. */
export function repoFile(rel: string): string {
  return path.join(repoRoot(), rel);
}
