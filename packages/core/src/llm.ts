import './env';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import OpenAI from 'openai';
import type { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

export function llmConfig() {
  return {
    baseUrl: process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1',
    apiKey: process.env.LLM_API_KEY ?? '',
    model: process.env.LLM_MODEL ?? 'gpt-4o',
    mini: process.env.LLM_MINI_MODEL ?? 'gpt-4o-mini',
    cacheDir: process.env.ANIMORA_LLM_CACHE_DIR ?? path.resolve(process.cwd(), 'fixtures/llm'),
    cacheMode: (process.env.ANIMORA_LLM_CACHE ?? 'off') as 'record' | 'replay' | 'off',
    // Reasoning models spend tokens on hidden thinking before the answer, so the
    // output budget has to be generous or the JSON is truncated mid-object.
    maxTokens: Number(process.env.LLM_MAX_TOKENS ?? 8192),
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS ?? 600_000),
  };
}

/** True when an API key is configured; the pipeline then uses the LLM path. */
export function llmAvailable(): boolean {
  return Boolean(llmConfig().apiKey);
}

function client(): OpenAI {
  const c = llmConfig();
  if (!c.apiKey) throw new Error('LLM_API_KEY is not set — the offline script writer will be used');
  return new OpenAI({ apiKey: c.apiKey, baseURL: c.baseUrl, timeout: c.timeoutMs, maxRetries: 0 });
}

async function cacheGet(key: string): Promise<string | null> {
  const c = llmConfig();
  try {
    return await readFile(path.join(c.cacheDir, `${key}.json`), 'utf8');
  } catch {
    return null;
  }
}

async function cachePut(key: string, value: string): Promise<void> {
  const c = llmConfig();
  await mkdir(c.cacheDir, { recursive: true });
  await writeFile(path.join(c.cacheDir, `${key}.json`), value, 'utf8');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One structured completion, validated against `schema`, with a record/replay cache.
 * `replay` mode never touches the network and throws if the fixture is missing,
 * which keeps CI deterministic and free.
 */
export async function generateJson<S extends z.ZodTypeAny>(
  prompt: string,
  schema: S,
  model?: string,
): Promise<z.infer<S>> {
  const c = llmConfig();
  const key = createHash('sha256').update(`${model ?? c.model}\n${prompt}`).digest('hex').slice(0, 24);

  if (c.cacheMode !== 'off') {
    const hit = await cacheGet(key);
    if (hit) return schema.parse(JSON.parse(hit));
    if (c.cacheMode === 'replay') {
      throw new Error(`LLM cache miss in replay mode: ${key}. Run with ANIMORA_LLM_CACHE=record first.`);
    }
  }

  const jsonSchema = zodToJsonSchema(schema) as Record<string, unknown>;
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await client().chat.completions.create({
        model: model ?? c.model,
        messages: [{ role: 'user', content: prompt }],
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'result', strict: true, schema: jsonSchema },
        },
        temperature: 0.2,
        max_tokens: c.maxTokens,
      });
      const text = res.choices[0]?.message?.content;
      if (!text) throw new Error('empty completion');
      const parsed = JSON.parse(text) as unknown;
      if (c.cacheMode === 'record') await cachePut(key, JSON.stringify(parsed));
      return schema.parse(parsed);
    } catch (err) {
      lastError = err;
      if (attempt < 3) {
        // Honour Retry-After on 429s; exponential backoff otherwise.
        const status = (err as { status?: number }).status;
        const retryAfter = Number((err as { headers?: Record<string, string> }).headers?.['retry-after'] ?? 0);
        const wait = status === 429 ? Math.max(retryAfter * 1000, 5000) : 800 * 2 ** attempt;
        await sleep(wait);
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
