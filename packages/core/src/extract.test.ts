import { describe, expect, it, vi } from 'vitest';

vi.mock('./proc.js', () => ({ runCmd: vi.fn(), pythonCmd: () => 'python' }));
vi.mock('node:fs/promises', () => ({ readFile: vi.fn() }));

import { readFile } from 'node:fs/promises';
import { runCmd } from './proc.js';
import { extractPdf } from './extract.js';

const mockedRun = vi.mocked(runCmd);
const mockedRead = vi.mocked(readFile);

describe('extractPdf', () => {
  it('invokes the python extractor with the pdf and output dir', async () => {
    mockedRun.mockResolvedValue({
      stdout:
        '{"markdown":"C:/tmp/paper.md","assets":[{"id":"fig-01","path":"a.png","page":1,"width":800,"height":600}],"pages":9,"title":""}',
      stderr: '',
    });
    mockedRead.mockResolvedValue('# Paper\n');

    const out = await extractPdf('C:/in.pdf', 'C:/tmp');

    const [cmd, args] = mockedRun.mock.calls[0]!;
    expect(cmd).toBe('python');
    expect(args).toEqual([expect.stringContaining('extract_pdf.py'), 'C:/in.pdf', 'C:/tmp']);
    expect(out.markdown).toBe('# Paper\n');
    expect(out.pages).toBe(9);
    expect(out.assets[0]?.id).toBe('fig-01');
  });

  it('throws a clear error when the extractor prints no manifest', async () => {
    mockedRun.mockResolvedValue({ stdout: 'Traceback: boom', stderr: '' });
    await expect(extractPdf('C:/bad.pdf', 'C:/tmp')).rejects.toThrow(/no manifest/);
  });
});
