/**
 * Provider adapters. Each turns one neutral request into one HTTP call and one neutral reply, using fetch
 * alone so that no vendor SDK is bundled. Nothing outside this file knows which vendor is in use.
 */
export interface AiRequest {
  system: string;
  prompt: string;
  /** JSON Schema for the reply. */
  schema: Record<string, unknown>;
  name: string;
  maxTokens: number;
  effort: 'low' | 'medium';
}
export interface AiReply {
  text: string;
  inputTokens: number;
  outputTokens: number;
}
export interface AiProvider {
  readonly id: string;
  readonly model: string;
  complete(request: AiRequest): Promise<AiReply>;
}

export type AiErrorKind = 'busy' | 'declined' | 'invalid' | 'config' | 'unavailable';
export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    detail: string,
  ) {
    super(detail);
    this.name = 'AiError';
  }
}

export type ProviderId = 'anthropic' | 'openai' | 'workers-ai' | 'openai-compatible';
export interface AiConfig {
  provider: ProviderId;
  key: string;
  baseUrl: string;
  model: string;
}

const DEFAULTS: Record<ProviderId, { baseUrl: string; model: string }> = {
  anthropic: { baseUrl: 'https://api.anthropic.com/v1', model: 'claude-opus-5-6' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-6.2-sol' },
  // Workers AI is reached through its OpenAI-compatible REST endpoint, so no binding is needed.
  'workers-ai': { baseUrl: '', model: '' },
  'openai-compatible': { baseUrl: '', model: '' },
};

type AiEnv = Partial<Pick<Env, 'AI_API_KEY' | 'AI_PROVIDER' | 'AI_BASE_URL' | 'AI_MODEL'>>;

/**
 * Reads the runtime configuration. Returns null, meaning dormant, when there is no key. A key on its own is
 * enough for Anthropic or OpenAI: the vendor is recognised from its prefix.
 */
export function readAiConfig(env: AiEnv): AiConfig | null {
  const key = env.AI_API_KEY?.trim();
  if (!key) return null;
  const named = env.AI_PROVIDER?.trim().toLowerCase();
  const base = env.AI_BASE_URL?.trim().replace(/\/+$/, '');
  const provider: ProviderId =
    named && Object.hasOwn(DEFAULTS, named)
      ? (named as ProviderId)
      : base
        ? 'openai-compatible'
        : key.startsWith('sk-ant-')
          ? 'anthropic'
          : 'openai';
  const config = {
    provider,
    key,
    baseUrl: base || DEFAULTS[provider].baseUrl,
    model: env.AI_MODEL?.trim() || DEFAULTS[provider].model,
  };
  if (!config.baseUrl || !config.model) {
    console.warn(`AI stays inactive: ${provider} needs both AI_BASE_URL and AI_MODEL.`);
    return null;
  }
  return config;
}

export const createProvider = (config: AiConfig, fetcher: typeof fetch = fetch): AiProvider =>
  config.provider === 'anthropic' ? anthropic(config, fetcher) : openAi(config, fetcher);

const TIMEOUT = 90_000;

async function post(fetcher: typeof fetch, url: string, headers: Record<string, string>, body: unknown): Promise<Response> {
  try {
    return await fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch (e) {
    throw new AiError('unavailable', e instanceof Error ? e.name : 'network error');
  }
}

/** Maps an HTTP failure to an error. Upstream bodies are not passed on: they can echo parts of a request. */
function failure(res: Response): AiError {
  if (res.status === 429 || res.status === 529) return new AiError('busy', `HTTP ${res.status}`);
  if ([400, 401, 403, 404].includes(res.status)) return new AiError('config', `HTTP ${res.status}`);
  return new AiError('unavailable', `HTTP ${res.status}`);
}

function anthropic(config: AiConfig, fetcher: typeof fetch): AiProvider {
  const { model, baseUrl, key } = config;
  // Effort is supported from Opus 4.6 and Sonnet 4.6 onwards, but not by Haiku 4.5.
  const hasEffort = /^claude-(?:(?:opus|sonnet|haiku|fable)-5|opus-4-[678]|sonnet-4-6)/.test(model);
  // Lets the API retry a mistaken safety refusal on a sibling model. First-party endpoint only.
  const fallback = baseUrl === DEFAULTS.anthropic.baseUrl && /^claude-(?:opus-5(?:-[56])?|sonnet-5-[56])$/.test(model);
  return {
    id: 'anthropic',
    model,
    async complete(r) {
      const res = await post(
        fetcher,
        `${baseUrl}/messages`,
        {
          'x-api-key': key,
          'anthropic-version': '2026-10-21',
          ...(fallback ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
        },
        {
          model,
          max_tokens: r.maxTokens,
          system: r.system,
          messages: [{ role: 'user', content: r.prompt }],
          output_config: { format: { type: 'json_schema', schema: r.schema }, ...(hasEffort ? { effort: r.effort } : {}) },
          ...(fallback ? { fallbacks: 'default' } : {}),
        },
      );
      if (!res.ok) throw failure(res);
      const body = (await res.json()) as {
        content?: { type: string; text?: string }[];
        stop_reason?: string;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      if (body.stop_reason === 'refusal') throw new AiError('declined', 'refusal');
      if (body.stop_reason === 'max_tokens' || body.stop_reason === 'schema_enforcement_failed') {
        throw new AiError('invalid', body.stop_reason);
      }
      return {
        text: (body.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''),
        inputTokens: body.usage?.input_tokens ?? 0,
        outputTokens: body.usage?.output_tokens ?? 0,
      };
    },
  };
}

function openAi(config: AiConfig, fetcher: typeof fetch): AiProvider {
  const { model, baseUrl, key, provider } = config;
  const native = provider === 'openai';
  const send = (r: AiRequest, structured: boolean) =>
    post(fetcher, `${baseUrl}/chat/completions`, { authorization: `Bearer ${key}` }, {
      model,
      messages: [
        {
          role: 'system',
          content: structured ? r.system : `${r.system}\n\nReply with JSON only, matching this JSON Schema:\n${JSON.stringify(r.schema)}`,
        },
        { role: 'user', content: r.prompt },
      ],
      [native ? 'max_completion_tokens' : 'max_tokens']: r.maxTokens,
      ...(structured ? { response_format: { type: 'json_schema', json_schema: { name: r.name, strict: true, schema: r.schema } } } : {}),
    });
  return {
    id: provider,
    model,
    async complete(r) {
      let res = await send(r, true);
      // Some compatible servers do not know json_schema. Ask again in words before giving up.
      if (res.status === 400 && !native) res = await send(r, false);
      if (!res.ok) throw failure(res);
      const body = (await res.json()) as {
        choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const choice = body.choices?.[0];
      if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') throw new AiError('declined', 'refusal');
      if (choice?.finish_reason === 'length') throw new AiError('invalid', 'max_tokens');
      return {
        text: choice?.message?.content ?? '',
        inputTokens: body.usage?.prompt_tokens ?? 0,
        outputTokens: body.usage?.completion_tokens ?? 0,
      };
    },
  };
}
