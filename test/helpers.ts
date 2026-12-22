import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import app from '../src/index';
import type { PassageDoc } from '../src/lib/schema';

export const ORIGIN = 'https://atlas.test';
export const PASSWORD = 'harbour lantern biscuit';

export async function seed() {
  await env.DB.batch(env.TEST_SEED.map((q) => env.DB.prepare(q)));
}
export const count = async (sql: string, ...args: unknown[]) =>
  Number(await env.DB.prepare(sql).bind(...args).first<number>('n'));

/** A browser in miniature: keeps cookies, sends Origin and does not follow redirects. */
export class Browser {
  jar = new Map<string, string>();
  setCookies: string[] = [];
  constructor(
    private overrides: Partial<Env> = {},
    private origin = ORIGIN,
  ) {}

  async send(path: string, init: RequestInit & { origin?: string | null } = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.jar.size) headers.set('cookie', [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '));
    const origin = init.origin === undefined ? this.origin : init.origin;
    if (init.method && init.method !== 'GET' && origin) headers.set('origin', origin);
    const ctx = createExecutionContext();
    const res = await app.fetch(new Request(this.origin + path, { ...init, headers, redirect: 'manual' }), { ...env, ...this.overrides } as Env, ctx);
    await waitOnExecutionContext(ctx);
    this.setCookies = res.headers.getSetCookie();
    for (const c of this.setCookies) {
      const [pair] = c.split(';');
      const at = pair!.indexOf('=');
      const [name, value] = [pair!.slice(0, at), pair!.slice(at + 1)];
      if (!value || /max-age=0/i.test(c)) this.jar.delete(name);
      else this.jar.set(name, value);
    }
    return res;
  }
  get = (path: string) => this.send(path);
  text = async (path: string) => (await this.send(path)).text();
  post = (path: string, fields: Record<string, string> = {}, init: RequestInit & { origin?: string | null } = {}) =>
    this.send(path, { method: 'POST', body: new URLSearchParams(fields), ...init });
  put = (path: string, body: unknown) =>
    this.send(path, { method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

  async register(handle: string): Promise<string> {
    const res = await this.post('/register', { handle, name: handle, password: PASSWORD });
    const html = await res.text();
    if (res.status !== 200) throw new Error(`register failed: ${res.status}`);
    const code = /[A-Za-z0-9]{5}(?:-[A-Za-z0-9]{5}){3}/.exec(html)?.[0];
    if (!code) throw new Error('no recovery code shown');
    return code;
  }
  choose = (slug: string, step: number, choice: string) => this.post(`/p/${slug}/choose`, { step: String(step), choice });
}

export async function makeAdmin(handle: string) {
  await env.DB.prepare(`UPDATE users SET role = 'admin' WHERE handle = ?`).bind(handle).run();
}

const words = (n: number) => Array.from({ length: n }, (_, i) => ['the', 'kettle', 'waits', 'by', 'a', 'window'][i % 6]).join(' ');
/** The smallest Passage the validator accepts without complaint: four Junctions in a line, two choices each. */
export function samplePassage(prefix: string): PassageDoc {
  const ids = [1, 2, 3, 4].map((n) => `jn_${prefix}_${n}`);
  return {
    title: 'The Kettle by the Window',
    standfirst: 'A small decision about a kettle, made four times over in one afternoon.',
    pillar: 'trades', domain: 'Tea rooms', setting: '', stamp: 'SCENARIO', aiDisclosure: 'human-written',
    state: [{ key: 'tea', label: 'Cups left', kind: 'number', initial: 4 }],
    start: ids[0]!, citations: [],
    junctions: ids.map((id, i) => ({
      id, title: `Moment ${i + 1}`, body: words(125), links: [],
      choices: ['a', 'b'].map((x) => ({
        id: `ch_${prefix}_${i + 1}${x}`, label: `Pour the ${x} cup`, outcome: 'The cup is poured and somebody drinks it slowly.',
        next: ids[i + 1] ?? null, ending: i === 3, onRecord: false, effects: [{ key: 'tea', op: 'add' as const, value: -1 }], requires: [],
      })),
    })),
  };
}
