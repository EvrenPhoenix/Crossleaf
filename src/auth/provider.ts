import type { DB } from '../db/core';

/**
 * The seam between Crossleaf and whatever proves who somebody is.
 *
 * A provider only ever answers 'which user is this?'. Sessions, cookies, CSRF checks and the merging of
 * anonymous reading history belong to Crossleaf and stay the same whichever provider is in use. To adopt
 * another project's sign-in, implement this interface and return it from `getAuthProvider` in ./index.ts.
 */
export interface AuthProvider {
  readonly id: string;
  /** What the sign-in pages should offer. */
  readonly features: {
    password: boolean;
    register: boolean;
    recovery: boolean;
    /** Set for redirect-based providers: the label of the button that leads to `begin`. */
    external?: { label: string };
  };

  register?(ctx: AuthContext, input: { handle: string; name: string; password: string }): Promise<AuthResult & { recoveryCode?: string }>;
  signIn?(ctx: AuthContext, input: { handle: string; password: string }): Promise<AuthResult>;
  /** Sets a new password using a recovery code, and issues a replacement code. */
  recover?(ctx: AuthContext, input: { handle: string; code: string; password: string }): Promise<AuthResult & { recoveryCode?: string }>;
  changePassword?(ctx: AuthContext, userId: string, current: string, next: string): Promise<AuthResult>;
  /** Confirms the person at the keyboard before something irreversible. */
  confirm?(ctx: AuthContext, userId: string, password: string): Promise<boolean>;

  /** Redirect-based providers: where to send the browser, and how to handle its return. */
  begin?(ctx: AuthContext, callbackUrl: string): Promise<Response>;
  complete?(ctx: AuthContext, request: Request): Promise<AuthResult>;
}

export interface AuthContext {
  db: DB;
  env: Env;
}
export type AuthResult = { ok: true; userId: string } | { ok: false; error: string };
