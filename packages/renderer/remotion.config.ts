import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setConcurrency(Number(process.env.RENDER_CONCURRENCY ?? 2));
Config.setChromiumOpenGlRenderer('angle');
