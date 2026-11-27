import { readFileSync } from 'node:fs';
import type { RenderProps } from '../packages/renderer/src/types.js';

const [propsPath] = process.argv.slice(2);
if (!propsPath) throw new Error('usage: inspect-props.ts <props.json>');
const props = JSON.parse(readFileSync(propsPath, 'utf8')) as RenderProps;
props.timeline.scenes.forEach((s, i) => {
  const label = s.scene.heading ?? s.scene.caption ?? '';
  console.log(
    `${String(i).padStart(2)} ${s.scene.kind.padEnd(9)} start=${String(s.startFrame).padStart(5)} dur=${String(s.durationFrames).padStart(4)} ${label.slice(0, 50)}`,
  );
});
console.log('total frames', props.timeline.durationFrames);
