import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { Authenticator, type Tamper } from '../scripts/authenticator';
import type { Ctx } from '../src/context';
import { csrfToken } from '../src/csrf';
import app from '../src/index';
import { sha256 } from '../src/lib/crypto';
import type { Scope } from '../src/auth/provider';
import type { PassageDoc } from '../src/lib/schema';

const ORIGIN = 'https://atlas.test';

export async function seed() {
  await env.DB.batch(env.TEST_SEED.map((q) => env.DB.prepare(q)));
}
export const count = async (sql: string, ...args: unknown[]) =>
  Number(await env.DB.prepare(sql).bind(...args).first<number>('n'));

/** `origin` and `token` stand in for what a browser would send; null leaves them out. */
type Init = RequestInit & { origin?: string | null; token?: string | null };

let visitors = 0;
/** A browser in miniature: keeps cookies and passkeys, sends Origin and does not follow redirects. Each has its own address. */
export class Browser {
  jar = new Map<string, string>();
  setCookies: string[] = [];
  device: Authenticator;
  ip = `192.0.2.${++visitors}`;
  constructor(
    private overrides: Partial<Env> = {},
    private origin = ORIGIN,
  ) {
    this.device = new Authenticator(origin);
  }

  async send(path: string, init: Init = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('cf-connecting-ip', this.ip);
    if (this.jar.size) headers.set('cookie', [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '));
    const origin = init.origin === undefined ? this.origin : init.origin;
    if (init.method && init.method !== 'GET') {
      if (origin) headers.set('origin', origin);
      if (init.token !== null) headers.set('x-csrf-token', init.token ?? (await this.token()));
    }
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
  /** The CSRF token this browser's pages carry, worked out here so that asking for it does not use the session. */
  async token(): Promise<string> {
    const cookie = [...this.jar].find(([name]) => name.endsWith('cl_session'))?.[1];
    const hash = cookie ? await sha256(cookie) : '';
    const row = await env.DB.prepare(`SELECT id FROM sessions WHERE token_hash = ?1 UNION SELECT session_id FROM retired_tokens WHERE token_hash = ?1`).bind(hash).first<{ id: string }>();
    return csrfToken({ env, get: () => null } as unknown as Ctx, row?.id ?? null);
  }
  get = (path: string) => this.send(path);
  text = async (path: string) => (await this.send(path)).text();
  post = (path: string, fields: Record<string, string> = {}, init: Init = {}) =>
    this.send(path, { method: 'POST', body: new URLSearchParams(fields), ...init });
  put = (path: string, body: unknown) =>
    this.send(path, { method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

  async json<T = Record<string, never>>(path: string, body: unknown = {}, init: Init = {}) {
    const res = await this.send(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' }, ...init });
    return { status: res.status, body: (await res.json()) as T & { ok?: boolean; message?: string } };
  }
  /** Runs both halves of a ceremony. */
  async ceremony<T = Record<string, never>>(kind: 'create' | 'get', path: string, input: object = {}, extra: object = {}, tamper: Tamper = {}) {
    const start = await this.json<{ challengeId: string; options: never }>(`${path}/start`, input);
    if (start.status !== 200) return start as unknown as Awaited<ReturnType<typeof this.json<T>>>;
    const { challengeId, options } = start.body;
    return this.json<T>(`${path}/finish`, { challengeId, response: await this.device[kind](options, tamper), ...extra });
  }

  /** Returns the recovery key. */
  async register(username: string): Promise<string> {
    const { status, body } = await this.ceremony<{ recoveryKey: string }>('create', '/api/auth/register', { username });
    if (status !== 201) throw new Error(`register failed: ${status} ${body.message}`);
    return body.recoveryKey;
  }
  signIn = (extra: object = {}, tamper: Tamper = {}) => this.ceremony<{ next: string }>('get', '/api/auth/login', {}, extra, tamper);
  recover = (username: string, recoveryKey: string) => this.ceremony<{ recoveryKey: string }>('create', '/api/auth/recover', { username, recoveryKey });
  async confirm(scope: Scope): Promise<string> {
    const { status, body } = await this.ceremony<{ reauthToken: string }>('get', '/api/me/reauth', {}, { scope });
    if (status !== 200) throw new Error(`confirm failed: ${status} ${body.message}`);
    return body.reauthToken;
  }
  /** Another browser holding the same synced passkeys. */
  sibling(): Browser {
    const other = new Browser(this.overrides, this.origin);
    other.device = this.device;
    return other;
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
        next: ids[i + 1] ?? null, ending: i === 3, onRecord: false, effects: [{ key: 'tea', op: 'add' as const, value: -1 }], requires: [], leans: [],
      })),
    })),
  };
}
