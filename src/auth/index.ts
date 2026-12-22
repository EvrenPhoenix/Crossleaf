import { localProvider } from './local';
import type { AuthProvider } from './provider';

/**
 * The single place that decides which provider is live. See 'Swapping the sign-in' in README.md for how a
 * Rank Zero adapter would slot in here.
 */
export function getAuthProvider(_env: Env): AuthProvider {
  return localProvider;
}
export type { AuthProvider } from './provider';
