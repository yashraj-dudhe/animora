import { execFile } from 'node:child_process';

export type CmdResult = { stdout: string; stderr: string };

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
        if (err) reject(err);
        else resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}
