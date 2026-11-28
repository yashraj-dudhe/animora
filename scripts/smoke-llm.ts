import { downloadArxivSource } from '../packages/core/src/arxiv';
import { normalizePaper } from '../packages/core/src/normalize';
import { chunkMarkdown, regroupChunks } from '../packages/core/src/chunk';
import { outlinePaper } from '../packages/core/src/prompts/outline';

async function main() {
  const t0 = Date.now();
  const { markdown } = await downloadArxivSource('1706.03762v7');
  const text = normalizePaper(markdown);
  const chunks = regroupChunks(chunkMarkdown(text, 10000), 10);
  console.log(`extracted ${text.length} chars -> ${chunks.length} groups (${((Date.now()-t0)/1000).toFixed(1)}s)`);
  const outline = await outlinePaper({
    paperTitle: 'Attention Is All You Need',
    abstract: chunks[0]?.text.slice(0, 2000) ?? '',
    headings: chunks.map((c) => c.heading),
    sample: text.slice(0, 4000),
  });
  console.log(`outline done in ${((Date.now()-t0)/1000).toFixed(1)}s`);
  console.log('title:', outline.title);
  console.log('field:', outline.field);
  console.log('tldr:', outline.tldr);
  console.log('sections:', outline.sections.length);
  outline.sections.forEach((s, i) => console.log(` ${i+1}. ${s.heading} - ${s.claim.slice(0,70)}`));
}
main().catch((e) => { console.error(e); process.exit(1); });
