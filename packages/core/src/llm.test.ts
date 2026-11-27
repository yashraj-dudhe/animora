import { describe, expect, it, vi } from 'vitest';
import { llmAvailable } from './llm.js';

describe('llmAvailable', () => {
  it('is false when no key is configured', () => {
    const prev = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;
    expect(llmAvailable()).toBe(false);
    if (prev !== undefined) process.env.LLM_API_KEY = prev;
  });

  it('is true when a key is configured', () => {
    const prev = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = 'sk-test';
    expect(llmAvailable()).toBe(true);
    if (prev === undefined) delete process.env.LLM_API_KEY;
    else process.env.LLM_API_KEY = prev;
  });
});
