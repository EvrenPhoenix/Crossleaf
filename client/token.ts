// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
/** The CSRF token for requests made by script. Forms carry their own in a hidden field. */
const tag = () => document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]');
export const tokenHeader = (): Record<string, string> => ({ 'x-csrf-token': tag()?.content ?? '' });
/** Signing in changes the token without a new page. */
export const replaceToken = (token: string) => void (tag()!.content = token);
