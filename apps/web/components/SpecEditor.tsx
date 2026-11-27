'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { VideoSpec } from '@animora/core/schema/video';

type Video = {
  id: string;
  name: string | null;
  status: string;
  sourceText: string | null;
  assets: { id: string; path: string; page: number }[];
  spec: VideoSpec | null;
};

export function SpecEditor({ id }: { id: string }) {
  const router = useRouter();
  const [video, setVideo] = useState<Video | null>(null);
  const [spec, setSpec] = useState<VideoSpec | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/v1/videos/${id}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((v: Video) => {
        setVideo(v);
        setSpec(v.spec);
      });
  }, [id]);

  if (!video || !spec) return <p className="muted">Loading…</p>;

  const setVoiceover = (i: number, text: string) =>
    setSpec({ ...spec, scenes: spec.scenes.map((s, j) => (j === i ? { ...s, voiceover: text } : s)) });

  const move = (i: number, dir: -1 | 1) => {
    const next = [...spec.scenes];
    const [item] = next.splice(i, 1);
    next.splice(i + dir, 0, item!);
    setSpec({ ...spec, scenes: next });
  };

  const remove = (i: number) => setSpec({ ...spec, scenes: spec.scenes.filter((_, j) => j !== i) });

  const save = async () => {
    setSaving(true);
    setIssues([]);
    const res = await fetch(`/api/v1/videos/${id}/spec`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        'x-auth-token': localStorage.getItem('animora_token') ?? '',
      },
      body: JSON.stringify({ spec }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string; issues?: string[] };
    setSaving(false);
    if (res.ok && data.ok) {
      router.push(`/videos/${id}`);
    } else {
      setIssues(data.issues ?? [data.error ?? `save failed (${res.status})`]);
    }
  };

  const assetFor = (assetId: string) => video.assets.find((a) => a.id === assetId);

  return (
    <div>
      <h1 style={{ fontFamily: 'Georgia, serif' }}>Edit the storyboard</h1>
      <p className="muted">
        Change any narration, reorder or delete scenes. Formulas and figures are locked to the paper — if one is
        wrong, delete that scene. Saving re-records the narration.
      </p>

      <div className="grid2" style={{ marginTop: 24 }}>
        <div>
          {spec.scenes.map((scene, i) => (
            <div className="scene" key={i}>
              <div className="scene-head">
                <span className="badge">{scene.kind}</span>
                <strong>
                  {scene.kind === 'figure'
                    ? scene.caption
                    : scene.kind === 'chart'
                      ? scene.caption
                      : (scene.heading ?? '')}
                </strong>
                <span style={{ flex: 1 }} />
                <button className="secondary" onClick={() => move(i, -1)} disabled={i === 0}>
                  ↑
                </button>
                <button className="secondary" onClick={() => move(i, 1)} disabled={i === spec.scenes.length - 1}>
                  ↓
                </button>
                <button className="secondary" onClick={() => remove(i)}>
                  Delete
                </button>
              </div>

              {scene.kind === 'equation' && (
                <div className="mono" style={{ marginBottom: 10 }}>
                  {scene.steps.map((s, j) => (
                    <div key={j} style={{ marginBottom: 4 }}>
                      {s.tex}
                    </div>
                  ))}
                </div>
              )}

              {scene.kind === 'point' || scene.kind === 'summary' ? (
                <ul className="muted" style={{ margin: '0 0 10px' }}>
                  {scene.bullets.map((b, j) => (
                    <li key={j}>{b}</li>
                  ))}
                </ul>
              ) : null}

              {scene.kind === 'figure' ? (
                <div style={{ marginBottom: 10 }}>
                  {assetFor(scene.assetId) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/v1/media?path=${encodeURIComponent(assetFor(scene.assetId)!.path)}`}
                      alt={scene.caption}
                      style={{ maxHeight: 220, borderRadius: 8 }}
                    />
                  ) : null}
                  <div className="muted" style={{ fontSize: 13 }}>
                    {scene.caption} · {scene.assetId}
                  </div>
                </div>
              ) : null}

              <textarea value={scene.voiceover} onChange={(e) => setVoiceover(i, e.target.value)} />
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                {scene.voiceover.length}/260 characters · spoken narration
              </div>
            </div>
          ))}
        </div>

        <div>
          <div className="card" style={{ position: 'sticky', top: 20 }}>
            <h3 style={{ marginTop: 0 }}>Paper text</h3>
            <div className="source">{video.sourceText ?? '(not extracted)'}</div>
          </div>
        </div>
      </div>

      {issues.length > 0 && (
        <div className="card" style={{ marginTop: 20, borderColor: 'var(--danger)' }}>
          <strong className="error">Could not save</strong>
          <ul>
            {issues.map((i) => (
              <li key={i} className="error mono">
                {i}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="row" style={{ marginTop: 20 }}>
        <button onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save and re-record narration'}
        </button>
        <Link className="btn secondary" href={`/videos/${id}`}>
          Cancel
        </Link>
      </div>
    </div>
  );
}
