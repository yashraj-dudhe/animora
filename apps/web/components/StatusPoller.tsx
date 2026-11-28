'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authFetch } from '@/lib/clientAuth';

type Video = {
  id: string;
  name: string | null;
  status: string;
  stage: string;
  pct: number;
  error: string | null;
  spec: unknown;
};

const STEPS = ['queued', 'extracting', 'outlining', 'storyboarding', 'validating', 'voicing', 'ready', 'rendering', 'done'];
const LABEL: Record<string, string> = {
  queued: 'Queued',
  extracting: 'Extracting',
  outlining: 'Outlining',
  storyboarding: 'Storyboarding',
  validating: 'Validating',
  voicing: 'Narration',
  ready: 'Ready',
  rendering: 'Rendering',
  done: 'Done',
  failed: 'Failed',
};

export function StatusPoller({ id }: { id: string }) {
  const router = useRouter();
  const [v, setV] = useState<Video | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const res = await authFetch(`/api/v1/videos/${id}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as Video;
      if (!stop) setV(data);
      if (!stop && !['done', 'failed', 'ready'].includes(data.status)) {
        setTimeout(tick, 2000);
      } else if (!stop && data.status === 'ready') {
        setTimeout(tick, 6000);
      }
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [id]);

  const render = async () => {
    setBusy(true);
    const res = await authFetch(`/api/v1/videos/${id}/render`, {
      method: 'POST',
      headers: { 'x-auth-token': localStorage.getItem('animora_token') ?? '' },
    });
    if (res.ok) {
      setTimeout(() => router.refresh(), 500);
      setTimeout(tickOnce, 1500);
    } else {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      alert(d.error ?? 'could not start render');
      setBusy(false);
    }
  };

  const tickOnce = async () => {
    const res = await authFetch(`/api/v1/videos/${id}`, { cache: 'no-store' });
    if (res.ok) setV((await res.json()) as Video);
    setBusy(false);
  };

  if (!v) return <p className="muted">Loading…</p>;

  const idx = v.status === 'failed' ? -1 : STEPS.indexOf(v.status);

  return (
    <div>
      <div className="stepper">
        {STEPS.map((s, i) => (
          <span key={s} className={`step ${i === idx ? 'active' : i < idx ? 'done' : ''}`}>
            {LABEL[s]}
          </span>
        ))}
      </div>
      <div className="bar">
        <div style={{ width: `${v.pct}%` }} />
      </div>
      <p className="muted">
        {LABEL[v.status] ?? v.status}
        {v.stage && v.stage !== v.status ? ` · ${LABEL[v.stage] ?? v.stage}` : ''}
      </p>

      {v.error && <p className="error">{v.error}</p>}

      {v.status === 'done' && (
        <div style={{ marginTop: 20 }}>
          <video controls src={`/api/v1/videos/${v.id}/file`} />
          <p style={{ marginTop: 14 }}>
            <a className="btn secondary" href={`/api/v1/videos/${v.id}/file`} download>
              Download mp4
            </a>{' '}
            <Link className="btn secondary" href={`/videos/${v.id}/edit`}>
              Edit the script and re-render
            </Link>
          </p>
        </div>
      )}

      {v.status === 'ready' && (
        <div className="row" style={{ marginTop: 20 }}>
          <button onClick={render} disabled={busy}>
            {busy ? 'Queueing…' : 'Render video'}
          </button>
          <Link className="btn secondary" href={`/videos/${v.id}/edit`}>
            Review / edit the script first
          </Link>
        </div>
      )}

      {v.status === 'failed' && (
        <div className="row" style={{ marginTop: 20 }}>
          <Link className="btn secondary" href={`/videos/${v.id}/edit`}>
            Open the editor
          </Link>
          <button onClick={() => window.location.reload()}>Retry</button>
        </div>
      )}

      {v.spec ? (
        <details style={{ marginTop: 28 }}>
          <summary className="muted">Show generated storyboard JSON</summary>
          <pre className="mono source">{JSON.stringify(v.spec, null, 2)}</pre>
        </details>
      ) : null}
    </div>
  );
}
