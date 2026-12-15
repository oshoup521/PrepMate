import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

interface PoolEntry {
  label: string;
  client: OpenAI;
  model: string;
}

/**
 * What a call is for. Each purpose has its own short, ordered model list:
 * - grader: scores answers and writes the session summary. Needs a strong,
 *   consistent model, so the same answer gets the same grade.
 * - interviewer: writes the next question. A cheaper, fast model is enough.
 */
export type AIPurpose = 'grader' | 'interviewer';

// Defaults: one primary model plus one fallback of similar strength.
// Small models (3B/8B) are deliberately left out: they grade inconsistently.
// Override with AI_GRADER_MODELS / AI_INTERVIEWER_MODELS (comma-separated
// "provider/model" entries, e.g. "openrouter/google/gemini-3-flash-preview").
const DEFAULT_MODELS: Record<AIPurpose, string[]> = {
  grader: [
    'openrouter/google/gemini-3-flash-preview',
    'groq/llama-3.3-70b-versatile',
  ],
  interviewer: [
    'openrouter/google/gemini-2.5-flash-lite',
    'groq/llama-3.3-70b-versatile',
  ],
};

const ENV_KEYS: Record<AIPurpose, string> = {
  grader: 'AI_GRADER_MODELS',
  interviewer: 'AI_INTERVIEWER_MODELS',
};

// Low temperature for grading keeps scores steady; a little more for questions.
const TEMPERATURE: Record<AIPurpose, number> = {
  grader: 0.2,
  interviewer: 0.7,
};

@Injectable()
export class AIProviderService {
  private readonly logger = new Logger(AIProviderService.name);
  private readonly pools: Record<AIPurpose, PoolEntry[]>;

  constructor(private configService: ConfigService) {
    const clients = this.buildClients();
    this.pools = {
      grader: this.buildPool('grader', clients),
      interviewer: this.buildPool('interviewer', clients),
    };

    if (this.pools.grader.length === 0 && this.pools.interviewer.length === 0) {
      throw new Error(
        'No usable AI models. Set OPENROUTER_API_KEY and/or GROQ_API_KEY (or CEREBRAS_API_KEY / GEMINI_API_KEY with AI_GRADER_MODELS and AI_INTERVIEWER_MODELS pointing at those providers).',
      );
    }

    for (const purpose of Object.keys(this.pools) as AIPurpose[]) {
      const pool = this.pools[purpose];
      if (pool.length === 0) {
        this.logger.warn(`No ${purpose} models have an API key; ${purpose} calls will use the other pool.`);
      } else {
        this.logger.log(`AI ${purpose} pool (${pool.length}): ${pool.map(e => e.label).join(' → ')}`);
      }
    }
  }

  private buildClients(): Record<string, OpenAI | null> {
    const get = (key: string) => this.configService.get<string>(key) ?? '';

    return {
      groq: get('GROQ_API_KEY')
        ? new OpenAI({ baseURL: 'https://api.groq.com/openai/v1', apiKey: get('GROQ_API_KEY'), timeout: 15000 })
        : null,
      openrouter: get('OPENROUTER_API_KEY')
        ? new OpenAI({
            baseURL: 'https://openrouter.ai/api/v1',
            apiKey: get('OPENROUTER_API_KEY'),
            timeout: 20000,
            defaultHeaders: { 'HTTP-Referer': 'https://prepmate.app', 'X-Title': 'PrepMate' },
          })
        : null,
      cerebras: get('CEREBRAS_API_KEY')
        ? new OpenAI({ baseURL: 'https://api.cerebras.ai/v1', apiKey: get('CEREBRAS_API_KEY'), timeout: 15000 })
        : null,
      gemini: get('GEMINI_API_KEY')
        ? new OpenAI({
            baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
            apiKey: get('GEMINI_API_KEY'),
            timeout: 20000,
          })
        : null,
    };
  }

  private buildPool(purpose: AIPurpose, clients: Record<string, OpenAI | null>): PoolEntry[] {
    const fromEnv = (this.configService.get<string>(ENV_KEYS[purpose]) ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const ids = fromEnv.length > 0 ? fromEnv : DEFAULT_MODELS[purpose];
    return ids
      .map(id => this.resolveEntry(id, clients))
      .filter((e): e is PoolEntry => e !== null);
  }

  private resolveEntry(poolId: string, clients: Record<string, OpenAI | null>): PoolEntry | null {
    const slash = poolId.indexOf('/');
    if (slash <= 0) {
      this.logger.warn(`Ignoring malformed model entry "${poolId}" (expected provider/model)`);
      return null;
    }
    const provider = poolId.slice(0, slash);
    const model = poolId.slice(slash + 1);
    const client = clients[provider];
    if (!client) return null;
    return { label: poolId, client, model };
  }

  private poolFor(purpose: AIPurpose): PoolEntry[] {
    const pool = this.pools[purpose];
    if (pool.length > 0) return pool;
    return purpose === 'grader' ? this.pools.interviewer : this.pools.grader;
  }

  async complete(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    options: { timeoutMs?: number; json?: boolean; purpose?: AIPurpose } = {},
  ): Promise<string> {
    const purpose = options.purpose ?? 'grader';
    const errors: string[] = [];

    for (const entry of this.poolFor(purpose)) {
      try {
        this.logger.debug(`[${purpose}] trying: ${entry.label}`);
        const response = await entry.client.chat.completions.create(
          {
            model: entry.model,
            messages,
            temperature: TEMPERATURE[purpose],
            ...(options.json ? { response_format: { type: 'json_object' } } : {}),
          },
          options.timeoutMs ? { timeout: options.timeoutMs } : undefined,
        );
        const text = response.choices[0]?.message?.content ?? '';
        if (!text.trim()) {
          errors.push(`${entry.label}: empty response`);
          continue;
        }
        this.logger.debug(`[${purpose}] ${entry.label} succeeded`);
        return text;
      } catch (error) {
        const msg = (error as Error)?.message ?? String(error);
        this.logger.warn(`[${purpose}] ${entry.label} failed: ${msg}`);
        errors.push(`${entry.label}: ${msg}`);
      }
    }

    throw new Error(`All ${purpose} models failed — ${errors.join(' | ')}`);
  }

  async *stream(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    purpose: AIPurpose = 'interviewer',
  ): AsyncGenerator<string> {
    const errors: string[] = [];

    for (const entry of this.poolFor(purpose)) {
      let started = false;
      try {
        this.logger.debug(`[${purpose}] streaming from: ${entry.label}`);
        const aiStream = await entry.client.chat.completions.create({
          model: entry.model,
          messages,
          temperature: TEMPERATURE[purpose],
          stream: true,
        });

        for await (const chunk of aiStream) {
          const text = chunk.choices[0]?.delta?.content ?? '';
          if (text) {
            started = true;
            yield text;
          }
        }

        if (!started) {
          errors.push(`${entry.label}: empty stream`);
          continue;
        }
        return;
      } catch (error) {
        const msg = (error as Error)?.message ?? String(error);
        this.logger.warn(`[${purpose}] stream ${entry.label} failed: ${msg}`);
        errors.push(`${entry.label}: ${msg}`);
        // Tokens already reached the client: switching models now would splice
        // two different answers together, so stop and let the caller handle it.
        if (started) break;
      }
    }

    throw new Error(`All ${purpose} models failed for streaming — ${errors.join(' | ')}`);
  }
}
