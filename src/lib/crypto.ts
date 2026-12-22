/** Web Crypto helpers. Every token and ID comes from crypto.getRandomValues. */
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'; // Crockford base 32: no i, l, o or u.
const encoder = new TextEncoder();

/** 32 divides 256 exactly, so taking the low five bits introduces no bias. */
export function randomId(length = 14): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join('');
}

/** 160 bits, for sessions and visitor tokens. */
export const randomToken = () => randomId(32);

/** 100 bits in readable groups: xxxxx-xxxxx-xxxxx-xxxxx. */
export const recoveryCode = () => randomId(20).match(/.{5}/g)!.join('-');
export const normaliseRecovery = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/[il]/g, '1').replace(/o/g, '0');

const hex = (buf: ArrayBuffer | Uint8Array) =>
  Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)));

/** Constant-time comparison of two strings, by way of their digests so that length is not revealed. */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/** Workers caps PBKDF2 at 100,000 iterations. The count is stored so it can be raised later. */
const ITERATIONS = 100_000;
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iterations, salt, expected] = stored.split('$');
  if (scheme !== 'pbkdf2-sha256' || !iterations || !salt || !expected) return false;
  return safeEqual(b64(await derive(password, unb64(salt), Number(iterations))), expected);
}
