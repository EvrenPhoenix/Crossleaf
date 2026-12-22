import {
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  type VerifiedRegistrationResponse,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { AUTH } from '../config';
import { all, type DB, first } from '../db/core';
import { newUserRows, renameUser, userByHandle } from '../db/users';
import { randomId, randomToken, sha256 } from '../lib/crypto';
import { formatKey, isKey, normaliseKey } from '../lib/recovery-key';
import { checkUsername } from '../lib/username';
import { type AuthContext, AuthError, type AuthProvider, type Challenge, type Scope } from './provider';
import { hashRecoveryKey, newRecoveryKey, verifyRecoveryKey } from './recovery';

/**
 * Rank Zero's sign-in, for browsers: one username, passkeys and a single-use recovery key. No password, email
 * address or third party. See 'Sign-in' in README.md for what is the same and what differs.
 */
const TAKEN = 'Username already taken';
const SUSPENDED = 'This account has been suspended. Write to the address in the Charter if you think that is a mistake.';
const EXPIRED = 'This request has expired. Please try again.';
const NOT_VERIFIED = 'That passkey could not be verified. Please try again.';
const WRONG_RECOVERY = 'We could not verify those details. Please check your username and recovery key.';

const relyingParty = (ctx: AuthContext) => ({ rpID: new URL(ctx.site.origin).hostname, rpName: ctx.site.name });
const isUnique = (e: unknown, column: string) => String(e).includes('UNIQUE constraint failed') && String(e).includes(column);

/* --- Challenges --------------------------------------------------------- */

type Purpose = 'register' | 'login' | 'reauth' | 'add_passkey' | 'recovery';
interface ChallengeRow {
  challenge: string;
  user_id: string | null;
  pending_username: string | null;
  recovery_key_id: string | null;
}

async function setChallenge(
  db: DB,
  options: { challenge: string },
  purpose: Purpose,
  about: { userId?: string; username?: string; recoveryKeyId?: string } = {},
): Promise<Challenge> {
  const challengeId = randomId(24);
  const expiresAt = Date.now() + AUTH.challengeTtl;
  await db
    .prepare(`INSERT INTO auth_challenges (id, challenge, purpose, user_id, pending_username, recovery_key_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(challengeId, options.challenge, purpose, about.userId ?? null, about.username ?? null, about.recoveryKeyId ?? null, expiresAt)
    .run();
  return { challengeId, expiresAt, options };
}

/** Marks the challenge as used in the same statement that reads it, so that it can never be answered twice. */
async function useChallenge(db: DB, id: string, purpose: Purpose, userId: string | null = null): Promise<ChallengeRow> {
  const now = Date.now();
  const row = await first<ChallengeRow>(
    db
      .prepare(
        `UPDATE auth_challenges SET used_at = ?1 WHERE id = ?2 AND purpose = ?3 AND used_at IS NULL AND expires_at > ?1 AND (?4 IS NULL OR user_id = ?4)
         RETURNING challenge, user_id, pending_username, recovery_key_id`,
      )
      .bind(now, id, purpose, userId),
  );
  if (!row) throw new AuthError(401, EXPIRED);
  return row;
}

/* --- Making and checking passkeys ---------------------------------------- */

const credentialsOf = async (db: DB, userId: string) =>
  (await all<{ credential_id: string; transports: string }>(db.prepare(`SELECT credential_id, transports FROM passkeys WHERE user_id = ?`).bind(userId))).map((r) => ({
    id: r.credential_id,
    transports: JSON.parse(r.transports) as AuthenticatorTransport[],
  }));

const creation = (ctx: AuthContext, username: string, userHandle: Uint8Array<ArrayBuffer>, exclude: Awaited<ReturnType<typeof credentialsOf>> = []) =>
  generateRegistrationOptions({
    ...relyingParty(ctx),
    userName: username,
    userDisplayName: username,
    userID: userHandle,
    attestationType: 'none',
    excludeCredentials: exclude,
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
    timeout: AUTH.challengeTtl,
  });
const handleFor = (userId: string) => new TextEncoder().encode(userId);

type NewCredential = NonNullable<VerifiedRegistrationResponse['registrationInfo']>;
async function verifyNew(ctx: AuthContext, challenge: string, response: RegistrationResponseJSON, refusal = NOT_VERIFIED): Promise<NewCredential> {
  const result = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: ctx.site.origin,
    expectedRPID: relyingParty(ctx).rpID,
    requireUserVerification: true,
  }).catch(() => null);
  if (!result?.verified || !result.registrationInfo) throw new AuthError(401, refusal);
  return result.registrationInfo;
}

function insertPasskey(ctx: AuthContext, userId: string, info: NewCredential): D1PreparedStatement {
  const now = Date.now();
  const { credential } = info;
  return ctx.db
    .prepare(
      `INSERT INTO passkeys (id, user_id, credential_id, public_key, counter, aaguid, transports, device_type, backed_up, label, created_at, last_used_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      `pk_${randomId()}`, userId, credential.id, credential.publicKey, credential.counter, info.aaguid || null, JSON.stringify(credential.transports ?? []),
      info.credentialDeviceType, info.credentialBackedUp ? 1 : 0, ctx.device, now, now,
    );
}

const insertRecoveryKey = (db: DB, userId: string, hash: string) =>
  db.prepare(`INSERT INTO recovery_keys (id, user_id, key_hash, issued_at) VALUES (?, ?, ?, ?)`).bind(`rk_${randomId()}`, userId, hash, Date.now());

/** Returns whose passkey answered, along with the write that records its use. */
async function verifyExisting(ctx: AuthContext, challenge: string, response: AuthenticationResponseJSON, userId?: string) {
  const row = await first<{ id: string; user_id: string; public_key: ArrayBuffer | number[]; counter: number; standing: string }>(
    ctx.db
      .prepare(`SELECT p.id, p.user_id, p.public_key, p.counter, u.standing FROM passkeys p JOIN users u ON u.id = p.user_id WHERE p.credential_id = ?`)
      .bind(response.id),
  );
  if (!row) throw new AuthError(401, 'We could not find an account for that passkey.');
  if (userId && row.user_id !== userId) throw new AuthError(403, 'That passkey belongs to a different account.');
  // Also refuses a signature counter that has gone backwards, which is the mark of a copied passkey.
  const result = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: ctx.site.origin,
    expectedRPID: relyingParty(ctx).rpID,
    requireUserVerification: true,
    credential: { id: response.id, publicKey: new Uint8Array(row.public_key), counter: row.counter },
  }).catch(() => null);
  if (!result?.verified) throw new AuthError(401, NOT_VERIFIED);
  const { newCounter, credentialBackedUp } = result.authenticationInfo;
  const used = ctx.db
    .prepare(`UPDATE passkeys SET counter = ?, backed_up = ?, last_used_at = ? WHERE id = ?`)
    .bind(newCounter, credentialBackedUp ? 1 : 0, Date.now(), row.id);
  return { userId: row.user_id, standing: row.standing, used };
}

/* --- Recovery ------------------------------------------------------------ */

const lockedMessage = (until: number) => {
  const minutes = Math.max(1, Math.ceil((until - Date.now()) / 60_000));
  return `Too many failed attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
};

/** Counts a wrong key, starting again once an earlier lock has run out. Returns the end of the lock, if there is one. */
async function countFailure(db: DB, userId: string): Promise<number | null> {
  const now = Date.now();
  const row = await first<{ until: number | null }>(
    db
      .prepare(
        `UPDATE users SET
           recovery_failures = IIF(recovery_locked_until <= ?2, 1, recovery_failures + 1),
           recovery_locked_until = IIF(IIF(recovery_locked_until <= ?2, 1, recovery_failures + 1) >= ?3, ?4, NULL)
         WHERE id = ?1 RETURNING recovery_locked_until AS until`,
      )
      .bind(userId, now, AUTH.recoveryAttempts, now + AUTH.recoveryLock),
  );
  return row?.until ?? null;
}

/* --- The provider --------------------------------------------------------- */

async function assertUsername(ctx: AuthContext, username: string, except?: string) {
  const { code, message } = checkUsername(username, ctx.site.name);
  if (code !== 'ok') throw new AuthError(400, message);
  const holder = await userByHandle(ctx.db, username);
  if (holder && holder.id !== except) throw new AuthError(409, TAKEN);
}

async function spend(ctx: AuthContext, userId: string, scope: Scope, reauthToken: string) {
  const now = Date.now();
  const { meta } = await ctx.db
    .prepare(`UPDATE reauth_grants SET used_at = ?1 WHERE token_hash = ?2 AND user_id = ?3 AND scope = ?4 AND used_at IS NULL AND expires_at > ?1`)
    .bind(now, await sha256(reauthToken), userId, scope)
    .run();
  if (meta.changes !== 1) throw new AuthError(401, 'Please confirm with your passkey again.');
}

export const passkeyProvider: AuthProvider = {
  id: 'passkey',

  async checkUsername(ctx, username) {
    const rule = checkUsername(username, ctx.site.name);
    return rule.code === 'ok' && (await userByHandle(ctx.db, username)) ? { code: 'taken', message: TAKEN } : rule;
  },

  register: {
    /** Holds nothing back: the username stays free until the passkey exists. */
    async start(ctx, { username }) {
      await assertUsername(ctx, username);
      const options = await creation(ctx, username, crypto.getRandomValues(new Uint8Array(32)));
      return setChallenge(ctx.db, options, 'register', { username });
    },
    async finish(ctx, { challengeId, response }, session) {
      const asked = await useChallenge(ctx.db, challengeId, 'register');
      const username = asked.pending_username ?? '';
      const info = await verifyNew(ctx, asked.challenge, response);
      await assertUsername(ctx, username);
      const userId = `us_${randomId()}`;
      const key = newRecoveryKey();
      try {
        await ctx.db.batch([
          newUserRows(ctx.db, userId, username),
          insertPasskey(ctx, userId, info),
          insertRecoveryKey(ctx.db, userId, await hashRecoveryKey(ctx.env, key)),
          session(userId),
        ]);
      } catch (e) {
        if (isUnique(e, 'users.handle')) throw new AuthError(409, TAKEN);
        if (isUnique(e, 'passkeys.credential_id')) throw new AuthError(409, 'That passkey is already registered.');
        throw e;
      }
      return { userId, recoveryKey: formatKey(key) };
    },
  },

  signIn: {
    /** No username is asked for: the browser offers whichever passkeys it holds for this site. */
    async start(ctx) {
      const options = await generateAuthenticationOptions({ rpID: relyingParty(ctx).rpID, userVerification: 'required', timeout: AUTH.challengeTtl });
      return setChallenge(ctx.db, options, 'login');
    },
    async finish(ctx, { challengeId, response }, session) {
      const { challenge } = await useChallenge(ctx.db, challengeId, 'login');
      const { userId, standing, used } = await verifyExisting(ctx, challenge, response);
      if (standing === 'suspended') throw new AuthError(403, SUSPENDED);
      await ctx.db.batch([used, session(userId)]);
      return { userId };
    },
  },

  recover: {
    /** Changes nothing beyond the count of failures: the old key and passkeys work until `finish` succeeds. */
    async start(ctx, { username, recoveryKey }) {
      const key = normaliseKey(recoveryKey);
      const row = await first<{ id: string; handle: string; standing: string; recovery_failures: number; recovery_locked_until: number | null; key_id: string; key_hash: string }>(
        ctx.db
          .prepare(
            `SELECT u.id, u.handle, u.standing, u.recovery_failures, u.recovery_locked_until, k.id AS key_id, k.key_hash
             FROM users u JOIN recovery_keys k ON k.user_id = u.id AND k.status = 'active' WHERE u.handle = ?`,
          )
          .bind(username.trim()),
      );
      if (!row || !isKey(key)) {
        await verifyRecoveryKey(ctx.env, key);
        throw new AuthError(401, WRONG_RECOVERY);
      }
      if (row.recovery_locked_until && row.recovery_locked_until > Date.now()) throw new AuthError(429, lockedMessage(row.recovery_locked_until));
      if (!(await verifyRecoveryKey(ctx.env, key, row.key_hash))) {
        const until = await countFailure(ctx.db, row.id);
        throw until ? new AuthError(429, lockedMessage(until)) : new AuthError(401, WRONG_RECOVERY);
      }
      if (row.standing === 'suspended') throw new AuthError(403, SUSPENDED);
      const options = await creation(ctx, row.handle, handleFor(row.id));
      return setChallenge(ctx.db, options, 'recovery', { userId: row.id, recoveryKeyId: row.key_id });
    },
    async finish(ctx, { challengeId, response }, session) {
      const asked = await useChallenge(ctx.db, challengeId, 'recovery');
      const userId = asked.user_id!;
      const info = await verifyNew(ctx, asked.challenge, response, 'That passkey could not be verified, so your account has not been changed.');
      const key = newRecoveryKey();
      try {
        // One transaction. If the old key has been used or replaced in the meantime, another is already active,
        // so the new one breaks the unique index and all of this is undone.
        await ctx.db.batch([
          ctx.db.prepare(`UPDATE recovery_keys SET status = 'used', ended_at = ? WHERE id = ? AND status = 'active'`).bind(Date.now(), asked.recovery_key_id),
          insertRecoveryKey(ctx.db, userId, await hashRecoveryKey(ctx.env, key)),
          ctx.db.prepare(`DELETE FROM passkeys WHERE user_id = ?`).bind(userId),
          insertPasskey(ctx, userId, info),
          ctx.db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(userId),
          ctx.db.prepare(`DELETE FROM reauth_grants WHERE user_id = ?`).bind(userId),
          ctx.db.prepare(`UPDATE users SET recovery_failures = 0, recovery_locked_until = NULL WHERE id = ?`).bind(userId),
          session(userId),
        ]);
      } catch (e) {
        if (isUnique(e, 'recovery_keys')) throw new AuthError(401, WRONG_RECOVERY);
        if (isUnique(e, 'passkeys.credential_id')) throw new AuthError(409, 'That passkey is already registered. Please create a new one.');
        throw e;
      }
      return { userId, recoveryKey: formatKey(key) };
    },
  },

  confirm: {
    async start(ctx, userId) {
      const options = await generateAuthenticationOptions({
        rpID: relyingParty(ctx).rpID,
        userVerification: 'required',
        allowCredentials: await credentialsOf(ctx.db, userId),
        timeout: AUTH.challengeTtl,
      });
      return setChallenge(ctx.db, options, 'reauth', { userId });
    },
    async finish(ctx, userId, scope, { challengeId, response }) {
      const { challenge } = await useChallenge(ctx.db, challengeId, 'reauth', userId);
      const { used } = await verifyExisting(ctx, challenge, response, userId);
      const reauthToken = randomToken();
      await ctx.db.batch([
        used,
        ctx.db
          .prepare(`INSERT INTO reauth_grants (token_hash, user_id, scope, expires_at) VALUES (?, ?, ?, ?)`)
          .bind(await sha256(reauthToken), userId, scope, Date.now() + AUTH.grantTtl),
      ]);
      return { reauthToken };
    },
    spend,
  },

  async changeUsername(ctx, userId, username, reauthToken) {
    await spend(ctx, userId, 'change_username', reauthToken);
    await assertUsername(ctx, username, userId);
    if (!(await renameUser(ctx.db, userId, username))) throw new AuthError(409, TAKEN);
  },

  passkeys: {
    async list(ctx, userId) {
      const rows = await all<{ id: string; label: string; device_type: string; created_at: number; last_used_at: number | null }>(
        ctx.db.prepare(`SELECT id, label, device_type, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at`).bind(userId),
      );
      return rows.map((r) => ({ id: r.id, label: r.label, synced: r.device_type === 'multiDevice', createdAt: r.created_at, lastUsedAt: r.last_used_at }));
    },
    async startAdd(ctx, userId, reauthToken) {
      await spend(ctx, userId, 'add_passkey', reauthToken);
      const existing = await credentialsOf(ctx.db, userId);
      if (existing.length >= AUTH.passkeys) throw new AuthError(409, `You can keep up to ${AUTH.passkeys} passkeys on one account.`);
      const username = (await first<{ handle: string }>(ctx.db.prepare(`SELECT handle FROM users WHERE id = ?`).bind(userId)))!.handle;
      return setChallenge(ctx.db, await creation(ctx, username, handleFor(userId), existing), 'add_passkey', { userId });
    },
    async finishAdd(ctx, userId, { challengeId, response }) {
      const { challenge } = await useChallenge(ctx.db, challengeId, 'add_passkey', userId);
      const info = await verifyNew(ctx, challenge, response);
      try {
        await insertPasskey(ctx, userId, info).run();
      } catch (e) {
        if (isUnique(e, 'passkeys.credential_id')) throw new AuthError(409, 'That passkey is already registered.');
        throw e;
      }
    },
    async remove(ctx, userId, passkeyId, reauthToken) {
      await spend(ctx, userId, 'remove_passkey', reauthToken);
      const { meta } = await ctx.db
        .prepare(`DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2 AND (SELECT COUNT(*) FROM passkeys WHERE user_id = ?2) > 1`)
        .bind(passkeyId, userId)
        .run();
      if (meta.changes) return;
      const only = (await credentialsOf(ctx.db, userId)).length < 2;
      throw only ? new AuthError(409, 'You cannot remove your only passkey. Add another first.') : new AuthError(404, 'That passkey was not found.');
    },
  },

  recoveryKey: {
    async status(ctx, userId) {
      const row = await first<{ issued_at: number; confirmed_at: number | null }>(
        ctx.db.prepare(`SELECT issued_at, confirmed_at FROM recovery_keys WHERE user_id = ? AND status = 'active'`).bind(userId),
      );
      return row && { issuedAt: row.issued_at, confirmed: row.confirmed_at !== null };
    },
    async confirmSaved(ctx, userId) {
      await ctx.db.prepare(`UPDATE recovery_keys SET confirmed_at = COALESCE(confirmed_at, ?) WHERE user_id = ? AND status = 'active'`).bind(Date.now(), userId).run();
    },
    async regenerate(ctx, userId, reauthToken) {
      await spend(ctx, userId, 'regenerate_recovery_key', reauthToken);
      const key = newRecoveryKey();
      await ctx.db.batch([
        ctx.db.prepare(`UPDATE recovery_keys SET status = 'revoked', ended_at = ? WHERE user_id = ? AND status = 'active'`).bind(Date.now(), userId),
        insertRecoveryKey(ctx.db, userId, await hashRecoveryKey(ctx.env, key)),
      ]);
      return formatKey(key);
    },
  },
};
