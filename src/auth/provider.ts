import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { DB } from '../db/core';
import type { UsernameCheck } from '../lib/username';

/**
 * The seam between Crossleaf and whatever proves who somebody is.
 *
 * A provider answers two questions: 'which user is this?' and 'are they at the keyboard now?'. Cookies, session
 * rotation, CSRF checks and the merging of anonymous reading history belong to Crossleaf and stay the same
 * whichever provider is in use. To adopt another sign-in, implement this and return it from ./index.ts.
 */
export interface AuthProvider {
  readonly id: string;
  checkUsername(ctx: AuthContext, username: string): Promise<UsernameCheck>;

  register: Ceremony<{ username: string }, RegistrationResponseJSON, SignedUp>;
  signIn: Ceremony<void, AuthenticationResponseJSON, SignedIn>;
  /** Replaces every passkey and the recovery key, and ends every session. */
  recover: Ceremony<{ username: string; recoveryKey: string }, RegistrationResponseJSON, SignedUp>;

  /** A fresh check before something that matters. The grant it returns works once, for one kind of action. */
  confirm: {
    start(ctx: AuthContext, userId: string): Promise<Challenge>;
    finish(ctx: AuthContext, userId: string, scope: Scope, answer: Answer<AuthenticationResponseJSON>): Promise<{ reauthToken: string }>;
    spend(ctx: AuthContext, userId: string, scope: Scope, reauthToken: string): Promise<void>;
  };
  changeUsername(ctx: AuthContext, userId: string, username: string, reauthToken: string): Promise<void>;

  passkeys: {
    list(ctx: AuthContext, userId: string): Promise<Passkey[]>;
    startAdd(ctx: AuthContext, userId: string, reauthToken: string): Promise<Challenge>;
    finishAdd(ctx: AuthContext, userId: string, answer: Answer<RegistrationResponseJSON>): Promise<void>;
    remove(ctx: AuthContext, userId: string, passkeyId: string, reauthToken: string): Promise<void>;
  };
  recoveryKey: {
    status(ctx: AuthContext, userId: string): Promise<{ issuedAt: number; confirmed: boolean } | null>;
    confirmSaved(ctx: AuthContext, userId: string): Promise<void>;
    regenerate(ctx: AuthContext, userId: string, reauthToken: string): Promise<string>;
  };
}

/** Two steps: the server sets a challenge, then checks what the browser's passkey made of it. */
interface Ceremony<Input, Response, Result> {
  start(ctx: AuthContext, input: Input): Promise<Challenge>;
  /** `session` is written in the same transaction as everything else, so neither can exist without the other. */
  finish(ctx: AuthContext, answer: Answer<Response>, session: (userId: string) => D1PreparedStatement): Promise<Result>;
}
export interface Challenge {
  challengeId: string;
  expiresAt: number;
  options: object;
}
export interface Answer<Response> {
  challengeId: string;
  response: Response;
}
export interface SignedIn {
  userId: string;
}
export interface SignedUp extends SignedIn {
  /** Shown once. Only a verifier is kept. */
  recoveryKey: string;
}

export const SCOPES = ['change_username', 'add_passkey', 'remove_passkey', 'regenerate_recovery_key', 'delete_account'] as const;
export type Scope = (typeof SCOPES)[number];

export interface Passkey {
  id: string;
  label: string;
  synced: boolean;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface AuthContext {
  db: DB;
  env: Env;
  /** The site's name, and the address passkeys are tied to. */
  site: { name: string; origin: string };
  /** Such as 'Firefox on Windows'. Used to label a new passkey. */
  device: string;
}

/** A refusal that is safe to show to the person. */
export class AuthError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 429,
    message: string,
    /** Seconds to wait before trying again, for a 429. */
    readonly retryAfter = 60,
  ) {
    super(message);
  }
}
