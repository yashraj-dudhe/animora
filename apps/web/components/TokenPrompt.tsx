'use client';

import { useEffect, useState } from 'react';
import { getToken, setToken } from '@/lib/clientAuth';

const overlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(6,8,14,0.82)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 50,
};

const card: React.CSSProperties = {
  width: 420,
  maxWidth: '90vw',
  background: '#0d1117',
  border: '1px solid #1f2937',
  borderRadius: 12,
  padding: 28,
  color: '#e6edf3',
};

const input: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  border: '1px solid #30363d',
  background: '#010409',
  color: '#e6edf3',
  fontSize: 15,
  marginBottom: 12,
};

const button: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  border: 'none',
  background: '#5aa9ff',
  color: '#06101f',
  fontWeight: 600,
  fontSize: 15,
  cursor: 'pointer',
};

/**
 * Shown whenever no token is stored or the server answers 401. Without this the
 * UI silently sent empty tokens and every request failed as "unauthorized".
 */
export function TokenPrompt() {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');

  useEffect(() => {
    if (!getToken()) setOpen(true);
    const onUnauthorized = () => setOpen(true);
    window.addEventListener('animora:unauthorized', onUnauthorized);
    return () => window.removeEventListener('animora:unauthorized', onUnauthorized);
  }, []);

  if (!open) return null;

  return (
    <div style={overlay}>
      <div style={card}>
        <h2 style={{ margin: '0 0 8px', fontFamily: 'Georgia, serif' }}>Access token required</h2>
        <p style={{ margin: '0 0 6px', lineHeight: 1.5 }}>
          This local app is guarded by one shared token. Enter it once — it is stored in this browser
          only and sent with every request.
        </p>
        <p style={{ margin: '0 0 16px', color: '#8b949e', fontSize: 13 }}>
          Default if unchanged: <code>change-me</code>. Set by AUTH_TOKEN in <code>.env.local</code>.
        </p>
        <input
          style={input}
          value={value}
          placeholder="change-me"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && value.trim()) {
              setToken(value.trim());
              window.location.reload();
            }
          }}
        />
        <button
          style={button}
          onClick={() => {
            setToken(value.trim());
            window.location.reload();
          }}
        >
          Save and continue
        </button>
      </div>
    </div>
  );
}
