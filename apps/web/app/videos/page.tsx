import Link from 'next/link';
import { api, type VideoRow } from '@/lib/api';

export const dynamic = 'force-dynamic';

const LABEL: Record<string, string> = {
  queued: 'Queued',
  extracting: 'Extracting text and figures',
  outlining: 'Outlining the paper',
  storyboarding: 'Storyboarding',
  validating: 'Checking every formula against the paper',
  voicing: 'Recording narration',
  ready: 'Ready to render',
  rendering: 'Rendering video',
  done: 'Done',
  failed: 'Failed',
};

export default async function Library() {
  let rows: VideoRow[] = [];
  let error: string | null = null;
  try {
    rows = await api.list();
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1 style={{ fontFamily: 'Georgia, serif' }}>Library</h1>
        <Link href="/new" className="btn">
          New video
        </Link>
      </div>

      {error && (
        <p className="error">
          The worker is not reachable ({error}). Start it with <span className="mono">pnpm worker</span>.
        </p>
      )}

      {!error && rows.length === 0 ? (
        <p className="muted">Nothing here yet. Upload a paper to make your first video.</p>
      ) : (
        <table className="list">
          <thead>
            <tr>
              <th>Paper</th>
              <th>Status</th>
              <th>Progress</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/videos/${r.id}`}>{r.name ?? r.id}</Link>
                </td>
                <td>{LABEL[r.status] ?? r.status}</td>
                <td className="mono">{r.pct}%</td>
                <td className="muted">{new Date(r.updatedAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
