import type { z } from 'zod';
import type { DB } from '../db/core';
import { first } from '../db/core';
import { sha256 } from '../lib/crypto';
import { type Feature, toStrictSchema } from './feature';
import * as desk from './features/desk';
import * as studio from './features/studio';
import { AiError, type AiErrorKind, createProvider, readAiConfig } from './provider';

export const FEATURES = [
  studio.editor, studio.consistency, studio.privacy, studio.citations, studio.translate, studio.crosslinks,
  desk.debrief, desk.glossary, desk.meaning, desk.triage,
] as const satisfies readonly Feature[];
export type FeatureId = (typeof FEATURES)[number]['id'];
export const featureById = (id: string): Feature | undefined => FEATURES.find((f) => f.id === id);

export const DORMANT_NOTE = 'AI tools inactive — add AI_API_KEY to activate';

/** The public capability flag. Says whether tools are on and what they are, and nothing about how. */
export interface AiCapability {
  enabled: boolean;
  features: { id: string; name: string }[];
}
export const aiCapability = (env: Env): AiCapability => ({
  enabled: readAiConfig(env) !== null,
  features: FEATURES.map(({ id, name }) => ({ id, name })),
});
export const aiEnabled = (env: Env) => readAiConfig(env) !== null;

const FRIENDLY: Record<AiErrorKind | 'dormant' | 'limit' | 'site-limit', string> = {
  dormant: DORMANT_NOTE,
  limit: 'You have used this tool as often as it allows today. It resets at midnight UTC.',
  'site-limit': 'The AI desk has reached its limit for today. Everything else works as usual.',
  busy: 'The AI service is busy. Please try again in a minute.',
  declined: 'The AI service declined to read this text. Nothing has been changed.',
  invalid: 'The reply was incomplete, so it has been thrown away. Trying again often works.',
  config: 'The AI service refused the request. An administrator should check its key and model.',
  unavailable: 'The AI service could not be reached. Please try again shortly.',
};

export type AiOutcome<T> =
  | { ok: true; result: T; cached: boolean }
  | { ok: false; reason: keyof typeof FRIENDLY; message: string };
const fail = (reason: keyof typeof FRIENDLY) => ({ ok: false as const, reason, message: FRIENDLY[reason] });

const DEFAULT_DAILY_TOKENS = 500_000;
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Runs one feature: dormant check, cache, limits, provider call, validation, accounting, cache write.
 * With no key this returns before touching the network or the database.
 */
export async function runFeature<S extends z.ZodType>(
  env: Env,
  userId: string,
  feature: Feature<S>,
  prompt: string,
  fetcher?: typeof fetch,
): Promise<AiOutcome<z.output<S>>> {
  const config = readAiConfig(env);
  if (!config) return fail('dormant');
  const db = env.DB;
  const key = await cacheKey(feature, config.model, prompt);

  const cached = await readCache(db, feature, key);
  if (cached) return { ok: true, result: cached, cached: true };

  const cap = Number(env.AI_DAILY_TOKEN_CAP) || DEFAULT_DAILY_TOKENS;
  const used = await first<{ n: number | null }>(
    db.prepare(`SELECT SUM(input_tokens + output_tokens) AS n FROM ai_usage WHERE day = ?`).bind(today()),
  );
  if ((used?.n ?? 0) >= cap) return fail('site-limit');
  if (!(await reserve(db, userId, feature))) return fail('limit');

  try {
    const reply = await createProvider(config, fetcher).complete({
      system: feature.system,
      prompt,
      schema: toStrictSchema(feature.schema),
      name: feature.id,
      maxTokens: feature.maxTokens,
      effort: feature.effort,
    });
    await db
      .prepare(`UPDATE ai_usage SET input_tokens = input_tokens + ?, output_tokens = output_tokens + ? WHERE day = ? AND user_id = ? AND feature = ?`)
      .bind(reply.inputTokens, reply.outputTokens, today(), userId, feature.id)
      .run();
    const parsed = feature.schema.safeParse(parseJson(reply.text));
    if (!parsed.success) throw new AiError('invalid', 'schema mismatch');
    const now = Date.now();
    await db
      .prepare(
        `INSERT INTO ai_cache (key, feature, model, response, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET response = excluded.response, created_at = excluded.created_at, expires_at = excluded.expires_at`,
      )
      .bind(key, feature.id, config.model, JSON.stringify(parsed.data), now, now + feature.cacheDays * 86_400_000)
      .run();
    return { ok: true, result: parsed.data, cached: false };
  } catch (e) {
    const kind = e instanceof AiError ? e.kind : 'unavailable';
    // The reason is logged; prompts, replies and keys never are.
    console.warn(JSON.stringify({ event: 'ai_failure', feature: feature.id, kind, detail: e instanceof AiError ? e.message : 'unexpected' }));
    // Only a completed call uses up an allowance.
    if (kind !== 'invalid') await release(db, userId, feature);
    return fail(kind);
  }
}

/** Looks for a stored answer without spending anything, so that shared notes can be shown to everyone. */
export async function peekFeature<S extends z.ZodType>(env: Env, feature: Feature<S>, prompt: string): Promise<z.output<S> | null> {
  const config = readAiConfig(env);
  return config && readCache(env.DB, feature, await cacheKey(feature, config.model, prompt));
}

const cacheKey = (f: Feature, model: string, prompt: string) => sha256([f.id, f.version, model, prompt].join('\u0000'));

async function readCache<S extends z.ZodType>(db: DB, feature: Feature<S>, key: string): Promise<z.output<S> | null> {
  const hit = await first<{ response: string }>(db.prepare(`SELECT response FROM ai_cache WHERE key = ? AND expires_at > ?`).bind(key, Date.now()));
  if (!hit) return null;
  const parsed = feature.schema.safeParse(parseJson(hit.response));
  return parsed.success ? parsed.data : null;
}

async function reserve(db: DB, userId: string, f: Feature): Promise<boolean> {
  const row = await first<{ calls: number }>(
    db
      .prepare(
        `INSERT INTO ai_usage (day, user_id, feature, calls) VALUES (?1, ?2, ?3, 1)
         ON CONFLICT (day, user_id, feature) DO UPDATE SET calls = calls + 1 WHERE calls < ?4 RETURNING calls`,
      )
      .bind(today(), userId, f.id, f.perDay),
  );
  return row !== null;
}
const release = (db: DB, userId: string, f: Feature) =>
  db.prepare(`UPDATE ai_usage SET calls = MAX(0, calls - 1) WHERE day = ? AND user_id = ? AND feature = ?`).bind(today(), userId, f.id).run();

/** Accepts bare JSON or JSON inside a Markdown fence, which some compatible models insist on. */
export function parseJson(text: string): unknown {
  const body = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1] ?? text;
  try {
    return JSON.parse(body.trim());
  } catch {
    return undefined;
  }
}
