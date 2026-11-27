'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const MAX_MB = 60;

export default function NewVideo() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (f: File | null) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.pdf')) {
      setError('Only PDF files are supported.');
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`Files are limited to ${MAX_MB} MB.`);
      return;
    }
    setError(null);
    setFile(f);
  };

  const submit = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/v1/videos', {
        method: 'POST',
        headers: { 'x-auth-token': localStorage.getItem('animora_token') ?? '' },
        body: form,
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? `upload failed (${res.status})`);
      router.push(`/videos/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <h1 style={{ fontFamily: 'Georgia, serif' }}>New video</h1>
      <p className="muted">Upload a research paper as a PDF. Nothing leaves your machine.</p>

      <div
        className={`dropzone ${over ? 'over' : ''}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          pick(e.dataTransfer.files?.[0] ?? null);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf"
          style={{ display: 'none' }}
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
        />
        {file ? (
          <div>
            <div style={{ fontSize: 20, color: 'var(--ink)' }}>{file.name}</div>
            <div className="muted">{(file.size / 1024 / 1024).toFixed(2)} MB</div>
          </div>
        ) : (
          <div>
            <div style={{ fontSize: 20, color: 'var(--ink)' }}>Drop a PDF here</div>
            <div className="muted">or click to choose a file · up to {MAX_MB} MB</div>
          </div>
        )}
      </div>

      {error && <p className="error">{error}</p>}

      <div className="row" style={{ marginTop: 20 }}>
        <button onClick={submit} disabled={!file || busy}>
          {busy ? 'Uploading…' : 'Start'}
        </button>
        <span className="muted" style={{ fontSize: 13 }}>
          Extraction, scripting and narration happen locally; rendering is queued after you approve the script.
        </span>
      </div>

      <div className="card" style={{ marginTop: 28 }}>
        <h3 style={{ margin: '0 0 6px' }}>Better equations: give an arXiv reference</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>
          PDFs lose LaTeX structure. If the paper is on arXiv, paste its link or ID instead and Animora will fetch the
          LaTeX source, so formulas like fractions, sums and matrices render properly.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get('arxiv') as string;
            if (!value.trim() || busy) return;
            setBusy(true);
            setError(null);
            fetch('/api/v1/videos', {
              method: 'POST',
              headers: { 'x-auth-token': localStorage.getItem('animora_token') ?? '' },
              body: (() => {
                const f = new FormData();
                f.append('arxiv', value);
                return f;
              })(),
            })
              .then(async (res) => {
                const data = (await res.json()) as { id?: string; error?: string };
                if (!res.ok || !data.id) throw new Error(data.error ?? `failed (${res.status})`);
                router.push(`/videos/${data.id}`);
              })
              .catch((err) => {
                setError(err instanceof Error ? err.message : String(err));
                setBusy(false);
              });
          }}
        >
          <div className="row">
            <input type="text" name="arxiv" placeholder="arxiv.org/abs/1706.03762" />
            <button type="submit" disabled={busy}>
              Use arXiv source
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
