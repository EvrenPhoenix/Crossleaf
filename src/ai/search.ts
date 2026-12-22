import { log } from '../lib/log';

/**
 * Live web search through Tavily, for the tools that need facts newer or firmer than a model's memory. NVIDIA's
 * endpoint runs no searches of its own: it accepts only `function` tools, so the Worker does the looking up.
 */
export interface WebResult {
  title: string;
  url: string;
  site: string;
  /** The passage that matched. Shown to the model, never to readers. */
  text: string;
}
/** Never throws: an answer without web results is better than no answer. */
export type WebSearch = (query: string) => Promise<WebResult[]>;

const ENDPOINT = 'https://api.tavily.com/search';
const TIMEOUT = 10_000;
const RESULTS = 4;

/** Null without a key. `spend` is asked before each search, and can refuse it once the day's allowance has gone. */
export function createSearch(env: { TAVILY_API_KEY?: string }, spend: () => Promise<boolean>, fetcher: typeof fetch = fetch): WebSearch | null {
  const key = env.TAVILY_API_KEY?.trim();
  if (!key) return null;
  return async (raw) => {
    const query = tidyQuery(raw);
    if (!query || !(await spend())) return [];
    try {
      const res = await fetcher(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({ query, search_depth: 'basic', max_results: RESULTS, include_answer: false, include_images: false }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (!res.ok) {
        void res.body?.cancel();
        log('warn', 'search_failure', { detail: `HTTP ${res.status}` });
        return [];
      }
      const body = (await res.json()) as { results?: { title?: unknown; url?: unknown; content?: unknown }[] };
      return (body.results ?? []).flatMap((r) => toResult(r) ?? []).slice(0, RESULTS);
    } catch (e) {
      log('warn', 'search_failure', { detail: e instanceof Error ? e.name : 'network error' });
      return [];
    }
  };
}

/** One short line, with anything that looks like an email address or telephone number removed. */
export const tidyQuery = (q: string): string =>
  q
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\S+@\S+\.\S+/g, ' ')
    .replace(/\+?\d[\d\s()-]{8,}\d/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);

function toResult(r: { title?: unknown; url?: unknown; content?: unknown }): WebResult | null {
  if (typeof r.url !== 'string' || r.url.length > 800) return null;
  let url: URL;
  try {
    url = new URL(r.url);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const site = url.hostname.replace(/^www\./, '');
  return { title: line(r.title, 160) || site, url: url.href, site, text: line(r.content, 700) };
}
