/** The recovery key's format, shared by the server and the browser: 32 characters without O, 0, I or 1. */
export const KEY_LENGTH = 32;
export const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const normaliseKey = (raw: string) => raw.toUpperCase().replace(/[\s-]+/g, '');
export const isKey = (key: string) => /^[A-HJ-NP-Z2-9]{32}$/.test(key);
/** Eight groups of four. */
export const formatKey = (key: string) => normaliseKey(key).match(/.{1,4}/g)?.join('-') ?? '';

/** Finds a key in pasted text or a saved file. */
export function extractKey(text: string): string | null {
  for (const line of text.split('\n')) {
    const found = /(?:^|[^A-Za-z0-9])((?:[A-HJ-NP-Za-hj-np-z2-9]{4}[ \t-]*){8})(?![A-Za-z0-9])/.exec(line)?.[1];
    if (found && isKey(normaliseKey(found))) return formatKey(found);
  }
  return null;
}
