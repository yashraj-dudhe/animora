import type { Metadata } from 'next';
import Link from 'next/link';
import { TokenPrompt } from '@/components/TokenPrompt';
import './globals.css';

export const metadata: Metadata = { title: 'Animora', description: 'Research papers, explained as short animated videos.' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav className="nav">
          <Link href="/" className="brand">Animora</Link>
          <Link href="/new">New video</Link>
          <Link href="/videos">Library</Link>
          <span className="spacer" />
          <span className="muted" style={{ fontSize: 13 }}>paper → explainer video</span>
        </nav>
        <main>{children}</main>
        <TokenPrompt />
      </body>
    </html>
  );
}
