import { createUser } from '../db/users';
import { first } from '../db/core';
import { hashPassword, normaliseRecovery, recoveryCode, safeEqual, sha256, verifyPassword } from '../lib/crypto';
import type { AuthContext, AuthProvider } from './provider';

/**
 * The built-in provider: a handle, a password and a one-time recovery code. It needs no third party and no
 * secret, so a fresh deployment can accept accounts straight away.
 */
const RESERVED = new Set([
  'admin', 'administrator', 'moderator', 'crossleaf', 'support', 'help', 'root', 'system', 'staff', 'official',
  'departed', 'departed-author', 'anonymous', 'me', 'you', 'null', 'undefined',
]);
const COMMON = /^(password|passw0rd|qwerty|letmein|welcome|iloveyou|crossleaf|1234567890|0123456789|abcdefghij)/i;

export function checkHandle(handle: string): string | null {
  if (!/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){2,23}$/.test(handle)) {
    return 'Use 3 to 24 lower-case letters, numbers or single hyphens for your handle.';
  }
  return RESERVED.has(handle) ? 'That handle is reserved. Please choose another.' : null;
}
export function checkPassword(password: string, handle: string): string | null {
  if (password.length < 10) return 'Use at least 10 characters for your password. A short phrase works well.';
  if (password.length > 200) return 'That password is too long. 200 characters is the limit.';
  if (COMMON.test(password) || password.toLowerCase().includes(handle.toLowerCase()) || /^(.)\1+$/.test(password)) {
    return 'That password is too easy to guess. Try three or four unrelated words.';
  }
  return null;
}

interface Row {
  user_id: string;
  password_hash: string;
  recovery_hash: string;
  standing: string;
}
const byHandle = (ctx: AuthContext, handle: string) =>
  first<Row>(ctx.db.prepare(`SELECT c.*, u.standing FROM credentials c JOIN users u ON u.id = c.user_id WHERE u.handle = ?`).bind(handle));
const byId = (ctx: AuthContext, id: string) =>
  first<Row>(ctx.db.prepare(`SELECT c.*, u.standing FROM credentials c JOIN users u ON u.id = c.user_id WHERE u.id = ?`).bind(id));

// Checked when a handle is unknown, so that response time does not reveal which handles exist.
const DECOY = 'pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
const WRONG = 'That handle and password do not match.';
const SUSPENDED = 'This account has been suspended. Write to the address in the Charter if you think that is a mistake.';

export const localProvider: AuthProvider = {
  id: 'local',
  features: { password: true, register: true, recovery: true },

  async register(ctx, { handle, name, password }) {
    const error = checkHandle(handle) ?? checkPassword(password, handle);
    if (error) return { ok: false, error };
    const code = recoveryCode();
    const [passwordHash, recoveryHash] = await Promise.all([hashPassword(password), sha256(normaliseRecovery(code))]);
    const userId = await createUser(ctx.db, { handle, name: name || handle }, (id) => [
      ctx.db
        .prepare(`INSERT INTO credentials (user_id, password_hash, recovery_hash, updated_at) VALUES (?, ?, ?, ?)`)
        .bind(id, passwordHash, recoveryHash, Date.now()),
    ]);
    if (!userId) return { ok: false, error: 'That handle is already taken.' };
    return { ok: true, userId, recoveryCode: code };
  },

  async signIn(ctx, { handle, password }) {
    const row = await byHandle(ctx, handle);
    const matches = await verifyPassword(password, row?.password_hash ?? DECOY);
    if (!row || !matches) return { ok: false, error: WRONG };
    if (row.standing === 'suspended') return { ok: false, error: SUSPENDED };
    return { ok: true, userId: row.user_id };
  },

  async recover(ctx, { handle, code, password }) {
    const error = checkPassword(password, handle);
    if (error) return { ok: false, error };
    const row = await byHandle(ctx, handle);
    const matches = await safeEqual(await sha256(normaliseRecovery(code)), row?.recovery_hash ?? '');
    if (!row || !matches) return { ok: false, error: 'That handle and recovery code do not match.' };
    if (row.standing === 'suspended') return { ok: false, error: SUSPENDED };
    const next = recoveryCode();
    await ctx.db.batch([
      ctx.db
        .prepare(`UPDATE credentials SET password_hash = ?, recovery_hash = ?, updated_at = ? WHERE user_id = ?`)
        .bind(await hashPassword(password), await sha256(normaliseRecovery(next)), Date.now(), row.user_id),
      ctx.db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(row.user_id),
    ]);
    return { ok: true, userId: row.user_id, recoveryCode: next };
  },

  async changePassword(ctx, userId, current, next) {
    const row = await byId(ctx, userId);
    if (!row || !(await verifyPassword(current, row.password_hash))) return { ok: false, error: 'Your current password was not right.' };
    const error = checkPassword(next, '\u0000');
    if (error) return { ok: false, error };
    await ctx.db.batch([
      ctx.db.prepare(`UPDATE credentials SET password_hash = ?, updated_at = ? WHERE user_id = ?`).bind(await hashPassword(next), Date.now(), userId),
      ctx.db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(userId),
    ]);
    return { ok: true, userId };
  },

  async confirm(ctx, userId, password) {
    const row = await byId(ctx, userId);
    return !!row && verifyPassword(password, row.password_hash);
  },
};
