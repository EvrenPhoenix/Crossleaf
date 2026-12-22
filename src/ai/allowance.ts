import { RATES } from '../config';
import type { Ctx } from '../context';
import { allow } from '../db/limits';
import { addressKey, untilNext } from '../guards';

/** Two hourly limits on asking for anything at all, by account and by address, counted before a tool is chosen. */
export async function aiAllowance(c: Ctx): Promise<{ ok: true } | { ok: false; message: string; retryAfter: number }> {
  const checks = [
    [`ai:${c.get('user')!.id}`, RATES.aiPerAccount],
    [`ai-ip:${await addressKey(c)}`, RATES.aiPerAddress],
  ] as const;
  for (const [key, { limit, window }] of checks) {
    if (!(await allow(c.env.DB, key, limit, window))) return { ok: false, message: 'That is a lot of questions in one hour. Please come back a little later.', retryAfter: untilNext(window) };
  }
  return { ok: true };
}
