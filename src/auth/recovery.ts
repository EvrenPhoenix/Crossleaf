import { randomFrom, safeEqual } from '../lib/crypto';
import { KEY_ALPHABET, KEY_LENGTH, normaliseKey } from '../lib/recovery-key';

/**
 * Recovery key verifiers. Only this is stored:
 *   PBKDF2-HMAC-SHA-256(100,000 rounds, 16-byte salt, key)
 * With RECOVERY_PEPPER set, the key first goes through HMAC-SHA-256 with it. The scheme name records which was
 * used, so setting a pepper later does not break keys already issued. Changing or removing one does.
 */
const ROUNDS = 100_000; // The most Workers allows.
const PLAIN = 'rk_v2';
const PEPPERED = 'rk_v2p';
const encoder = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

type Secrets = { RECOVERY_PEPPER?: string };
const pepperOf = (env: Secrets) => {
  const pepper = env.RECOVERY_PEPPER?.trim() ?? '';
  return pepper.length >= 32 ? pepper : '';
};

/** 160 bits. */
export const newRecoveryKey = () => randomFrom(KEY_ALPHABET, KEY_LENGTH);

async function derive(pepper: string, key: string, salt: Uint8Array<ArrayBuffer>, rounds: number): Promise<string> {
  let input: BufferSource = encoder.encode(normaliseKey(key));
  if (pepper) {
    const mac = await crypto.subtle.importKey('raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    input = await crypto.subtle.sign('HMAC', mac, input);
  }
  const base = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveBits']);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, 256)));
}

export async function hashRecoveryKey(env: Secrets, key: string): Promise<string> {
  const pepper = pepperOf(env);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return [pepper ? PEPPERED : PLAIN, ROUNDS, b64(salt), await derive(pepper, key, salt, ROUNDS)].join('$');
}

// Checked when there is no such account, so that response time does not reveal which usernames exist.
const DECOY = `${PLAIN}$${ROUNDS}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;

export async function verifyRecoveryKey(env: Secrets, key: string, stored: string | null = null): Promise<boolean> {
  const [scheme, rounds, salt, expected] = (stored ?? DECOY).split('$');
  if ((scheme !== PLAIN && scheme !== PEPPERED) || !rounds || !salt || !expected) return false;
  const actual = await derive(scheme === PEPPERED ? pepperOf(env) : '', key, unb64(salt), Number(rounds));
  return (await safeEqual(actual, expected)) && stored !== null;
}
