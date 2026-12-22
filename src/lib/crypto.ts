/** Web Crypto helpers. Every token and ID comes from crypto.getRandomValues. */
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'; // Crockford base 32: no i, l, o or u.
const encoder = new TextEncoder();

/** 32 divides 256 exactly, so taking the low five bits introduces no bias. */
export function randomFrom(alphabet: string, length: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => alphabet[b & 31]).join('');
}
export const randomId = (length = 14) => randomFrom(ALPHABET, length);

/** 160 bits, for sessions, visitors and re-authentication grants. */
export const randomToken = () => randomId(32);

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)));

/** Constant-time comparison of two strings, by way of their digests so that length is not revealed. */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
