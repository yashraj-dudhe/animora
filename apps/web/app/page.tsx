import Link from 'next/link';

export default function Home() {
  return (
    <div className="hero">
      <h1>Research papers, explained like a great lecture.</h1>
      <p>
        Upload a PDF. Animora extracts its text, equations and figures, writes a narration script,
        checks every formula against the paper, then renders an animated explainer video with
        progressive equation builds and a voiceover.
      </p>
      <div className="row" style={{ marginTop: 28 }}>
        <Link href="/new" className="btn">Turn a paper into a video</Link>
        <Link href="/videos" className="btn secondary">Browse the library</Link>
      </div>

      <div className="grid2" style={{ marginTop: 48 }}>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Grounded by construction</h3>
          <p className="muted">
            Every on-screen formula must appear verbatim in the extracted paper text, and every figure
            must come from the PDF itself. Anything ungrounded is dropped before you ever see it.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>You stay in control</h3>
          <p className="muted">
            Before anything renders, you read and edit the storyboard: rewrite narration, reorder or
            delete scenes. Rendering a minute of 1080p video is slow — editing is instant.
          </p>
        </div>
      </div>
    </div>
  );
}
