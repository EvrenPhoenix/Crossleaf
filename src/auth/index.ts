import { passkeyProvider } from './passkeys';
import type { AuthProvider } from './provider';

/** The single place that decides which provider is live. */
export function getAuthProvider(_env: Env): AuthProvider {
  return passkeyProvider;
}
export { AuthError, type AuthContext, type AuthProvider } from './provider';
