import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from './paths';

export type CmdResult = { stdout: string; stderr: string };

/**
 * Which Python to drive. Prefers $PY, then the project venv, then PATH — so a
 * fresh checkout works without anyone editing configuration.
 */
export function pythonCmd(): string {
  if (process.env.PY) return process.env.PY;
  const local = path.resolve(repoRoot(), '.venv/Scripts/python.exe');
  try {
    if (existsSync(local)) return local;
  } catch {
    /* ignore */
  }
  return 'python';
}

/** Promisified execFile with a large buffer, shared by every external tool call. */
export function runCmd(
  cmd: string,
  args: string[],
  opts: { maxBuffer?: number; cwd?: string } = {},
): Promise<CmdResult> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { maxBuffer: opts.maxBuffer ?? 1 << 26, cwd: opts.cwd },
      (err, stdout, stderr) => {
        if (!err) return resolve({ stdout: String(stdout), stderr: String(stderr) });
        // execFile's default message omits the tool's own output; without this a
        // failed render reports only the command line.
        const detail = [String(stderr ?? '').trim(), String(stdout ?? '').trim()]
          .filter(Boolean)
          .join('\n')
          .slice(-1200);
        const e = new Error(`Command failed: ${cmd} ${args.join(' ')}${detail ? `\n${detail}` : ''}`);
        (e as Error & { stderr?: string }).stderr = String(stderr ?? '');
        reject(e);
      },
    );
  });
}
