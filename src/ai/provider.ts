import { log } from '../lib/log';
import { material } from './material';
import type { WebResult, WebSearch } from './search';

/**
 * Provider adapters. Each turns one neutral request into one neutral reply, using fetch alone so that no vendor
 * SDK is bundled. Nothing outside this file knows which vendor is in use.
 */
export interface AiRequest {
  system: string;
  prompt: string;
  /** JSON Schema for the reply. */
  schema: Record<string, unknown>;
  name: string;
  maxTokens: number;
  effort: 'low' | 'medium';
  /** Offered to the model as a tool, where the provider supports that. The model decides whether to use it. */
  search?: WebSearch;
}
export interface AiReply {
  text: string;
  inputTokens: number;
  outputTokens: number;
  /** What the model was shown from the web, numbered from 1 as it was told to cite them. */
  sources: WebResult[];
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
    /** Seconds the provider asked us to wait. */
    readonly retryAfter?: number,
  ) {
    super(detail);
    this.name = 'AiError';
  }
}

export type ProviderId = 'nvidia' | 'anthropic' | 'openai' | 'workers-ai' | 'openai-compatible';
export interface AiConfig {
  provider: ProviderId;
  key: string;
  baseUrl: string;
  model: string;
  /** Tried once when the first model is rate limited, failing or too slow. */
  fallbackModel?: string;
}

const DEFAULTS: Record<ProviderId, { baseUrl: string; model: string }> = {
  nvidia: { baseUrl: 'https://integrate.api.nvidia.com/v1', model: 'nvidia/nemotron-3-ultra-550b-a55b' },
  anthropic: { baseUrl: 'https://api.anthropic.com/v1', model: 'claude-opus-5-6' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-6.2-sol' },
  // Workers AI is reached through its OpenAI-compatible REST endpoint, so no binding is needed.
  'workers-ai': { baseUrl: '', model: '' },
  'openai-compatible': { baseUrl: '', model: '' },
};

const NVIDIA_FALLBACK = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

type AiEnv = Partial<Pick<Env, 'NVIDIA_API_KEY' | 'AI_API_KEY' | 'AI_PROVIDER' | 'AI_BASE_URL' | 'AI_MODEL'>>;

/**
 * Reads the runtime configuration. Returns null, meaning dormant, when there is no key. NVIDIA_API_KEY comes first
 * and is only ever sent to NVIDIA. Otherwise AI_API_KEY on its own is enough for Anthropic or OpenAI: the vendor is
 * recognised from its prefix.
 */
export function readAiConfig(env: AiEnv): AiConfig | null {
  const nvidia = env.NVIDIA_API_KEY?.trim();
  if (nvidia) {
    const model = env.AI_MODEL?.trim() || DEFAULTS.nvidia.model;
    return { provider: 'nvidia', key: nvidia, baseUrl: DEFAULTS.nvidia.baseUrl, model, ...(model !== NVIDIA_FALLBACK && { fallbackModel: NVIDIA_FALLBACK }) };
  }
  const key = env.AI_API_KEY?.trim();
  if (!key) return null;
  const named = env.AI_PROVIDER?.trim().toLowerCase();
  const base = env.AI_BASE_URL?.trim().replace(/\/+$/, '');
  const provider: ProviderId =
    named && named !== 'nvidia' && Object.hasOwn(DEFAULTS, named)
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

/** One call may take this long, and a whole request, searches and second attempt included, this long. */
const CALL_TIMEOUT = 50_000;
const TOTAL_TIMEOUT = 95_000;

export function createProvider(config: AiConfig, fetcher: typeof fetch = fetch): AiProvider {
  const make = config.provider === 'anthropic' ? anthropic : openAi;
  const first = make(config, fetcher);
  if (!config.fallbackModel) return { ...first, complete: (r) => first.complete(r, AbortSignal.timeout(TOTAL_TIMEOUT)) };
  const second = make({ ...config, model: config.fallbackModel }, fetcher);
  return {
    ...first,
    async complete(r) {
      const deadline = AbortSignal.timeout(TOTAL_TIMEOUT);
      try {
        return await first.complete(r, deadline);
      } catch (e) {
        // A refusal or a bad key would only be repeated, so those are final.
        if (deadline.aborted || !(e instanceof AiError) || (e.kind !== 'busy' && e.kind !== 'unavailable')) throw e;
        log('warn', 'ai_fallback', { feature: r.name, kind: e.kind, detail: e.message });
        return second.complete(r, deadline);
      }
    },
  };
}

interface Adapter {
  id: string;
  model: string;
  complete(request: AiRequest, deadline: AbortSignal): Promise<AiReply>;
}

async function post(fetcher: typeof fetch, url: string, headers: Record<string, string>, body: unknown, deadline: AbortSignal): Promise<Response> {
  try {
    return await fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.any([AbortSignal.timeout(CALL_TIMEOUT), deadline]),
    });
  } catch (e) {
    throw new AiError('unavailable', e instanceof Error ? e.name : 'network error');
  }
}

/** Reads a reply, which can also time out or arrive broken. */
async function json<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch (e) {
    throw new AiError('unavailable', e instanceof Error ? e.name : 'unreadable reply');
  }
}

/** Maps an HTTP failure to an error. Upstream bodies and headers are not passed on: they can echo parts of a request. */
function failure(res: Response): AiError {
  void res.body?.cancel();
  const wait = Number(res.headers.get('retry-after'));
  if (res.status === 429 || res.status === 529) return new AiError('busy', `HTTP ${res.status}`, wait > 0 && wait <= 3600 ? Math.ceil(wait) : undefined);
  if ([400, 401, 402, 403, 404, 422].includes(res.status)) return new AiError('config', `HTTP ${res.status}`);
  return new AiError('unavailable', `HTTP ${res.status}`);
}

function anthropic(config: AiConfig, fetcher: typeof fetch): Adapter {
  const { model, baseUrl, key } = config;
  // Effort is supported from Opus 4.6 and Sonnet 4.6 onwards, but not by Haiku 4.5.
  const hasEffort = /^claude-(?:(?:opus|sonnet|haiku|fable)-5|opus-4-[678]|sonnet-4-6)/.test(model);
  // Lets the API retry a mistaken safety refusal on a sibling model. First-party endpoint only.
  const fallback = baseUrl === DEFAULTS.anthropic.baseUrl && /^claude-(?:opus-5(?:-[56])?|sonnet-5-[56])$/.test(model);
  return {
    id: 'anthropic',
    model,
    async complete(r, deadline) {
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
        deadline,
      );
      if (!res.ok) throw failure(res);
      const body = await json<{
        content?: { type: string; text?: string }[];
        stop_reason?: string;
        usage?: { input_tokens?: number; output_tokens?: number };
      }>(res);
      if (body.stop_reason === 'refusal') throw new AiError('declined', 'refusal');
      if (body.stop_reason === 'max_tokens' || body.stop_reason === 'schema_enforcement_failed') {
        throw new AiError('invalid', body.stop_reason);
      }
      return {
        text: (body.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''),
        inputTokens: body.usage?.input_tokens ?? 0,
        outputTokens: body.usage?.output_tokens ?? 0,
        sources: [],
      };
    },
  };
}

/** At most this many searches for one answer. */
const MAX_SEARCHES = 3;
const SEARCH_TOOL = {
  type: 'function',
  function: {
    name: 'web_search',
    description: 'Searches the live web. Use it for facts that may have changed, or that the material leaves unsupported. Never put a private person’s name or details in a query.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'A few plain words, as typed into a search engine' } }, required: ['query'] },
  },
};

interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
interface ChatReply {
  choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null; tool_calls?: ToolCall[] | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

function openAi(config: AiConfig, fetcher: typeof fetch): Adapter {
  const { model, baseUrl, key, provider } = config;
  const native = provider === 'openai';
  const call = (body: object, maxTokens: number, deadline: AbortSignal) =>
    post(
      fetcher,
      `${baseUrl}/chat/completions`,
      { authorization: `Bearer ${key}` },
      {
        model,
        [native ? 'max_completion_tokens' : 'max_tokens']: maxTokens,
        // Nemotron otherwise thinks at length before answering, and a long draft then runs past the time limit.
        ...(model.startsWith('nvidia/nemotron') && { chat_template_kwargs: { enable_thinking: false } }),
        ...body,
      },
      deadline,
    );

  return {
    id: provider,
    model,
    async complete(r, deadline) {
      const usage = { inputTokens: 0, outputTokens: 0 };
      const count = (b: ChatReply) => {
        usage.inputTokens += b.usage?.prompt_tokens ?? 0;
        usage.outputTokens += b.usage?.completion_tokens ?? 0;
      };
      const system = { role: 'system', content: r.system };
      const user = { role: 'user', content: r.prompt };
      const found: WebResult[] = [];
      const exchange: object[] = [];

      if (r.search) {
        const res = await call({ messages: [system, user], tools: [SEARCH_TOOL], tool_choice: 'auto' }, 1200, deadline);
        if (!res.ok) throw failure(res);
        const body = await json<ChatReply>(res);
        count(body);
        const asked = (body.choices?.[0]?.message?.tool_calls ?? []).filter((t) => t.function?.name === 'web_search').slice(0, MAX_SEARCHES);
        const results = await Promise.all(asked.map((t) => r.search!(queryOf(t))));
        if (asked.length) {
          exchange.push({ role: 'assistant', content: '', tool_calls: asked });
          asked.forEach((t, i) => {
            const numbered = results[i]!.map((x) => ({ number: found.push(x), title: x.title, site: x.site, text: x.text }));
            exchange.push({ role: 'tool', tool_call_id: t.id, content: numbered.length ? material('web results', numbered) : 'The search found nothing.' });
          });
        }
        exchange.push({ role: 'user', content: 'Now give your answer. Cite web results by their number, and only where one bears on the point.' });
      }

      const answer = (structured: boolean) =>
        call(
          {
            messages: [
              structured ? system : { ...system, content: `${r.system}\n\nReply with JSON only, matching this JSON Schema:\n${JSON.stringify(r.schema)}` },
              user,
              ...exchange,
            ],
            ...(structured && { response_format: { type: 'json_schema', json_schema: { name: r.name, strict: true, schema: r.schema } } }),
          },
          r.maxTokens,
          deadline,
        );
      let res = await answer(true);
      // Some compatible servers do not know json_schema. Ask again in words before giving up.
      if (res.status === 400 && !native) res = await answer(false);
      if (!res.ok) throw failure(res);
      const body = await json<ChatReply>(res);
      count(body);
      const choice = body.choices?.[0];
      if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') throw new AiError('declined', 'refusal');
      if (choice?.finish_reason === 'length') throw new AiError('invalid', 'max_tokens');
      return { text: choice?.message?.content ?? '', ...usage, sources: found };
    },
  };
}

function queryOf(call: ToolCall): string {
  try {
    const { query } = JSON.parse(call.function.arguments) as { query?: unknown };
    return typeof query === 'string' ? query : '';
  } catch {
    return '';
  }
}
