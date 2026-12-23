// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
/**
 * A passkey device in software, for the tests and the smoke test. It makes real P-256 keys and real WebAuthn
 * signatures with Web Crypto, so the server's checks run in full. Adapted from Rank Zero's test helpers.
 */
type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string): Bytes => new TextEncoder().encode(s);
const join = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sha256 = async (b: Bytes): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
const uint = (n: number, size: 2 | 4): Bytes => Uint8Array.from({ length: size }, (_, i) => (n >>> (8 * (size - 1 - i))) & 255);

// Just enough CBOR for a key and an attestation.
const head = (major: number, n: number): Bytes => Uint8Array.from(n < 24 ? [(major << 5) | n] : n < 256 ? [(major << 5) | 24, n] : [(major << 5) | 25, n >> 8, n & 255]);
const int = (n: number) => (n >= 0 ? head(0, n) : head(1, -1 - n));
const bytes = (b: Uint8Array) => join(head(2, b.length), b);
const text = (s: string) => join(head(3, utf8(s).length), utf8(s));
const map = (...pairs: [Uint8Array, Uint8Array][]) => join(head(5, pairs.length), ...pairs.flat());

/** Web Crypto signs as r || s; WebAuthn sends ASN.1 DER. */
function der(sig: Bytes): Bytes {
  const part = (p: Uint8Array) => {
    let i = 0;
    while (i < p.length - 1 && p[i] === 0) i++;
    const body = p[i]! & 0x80 ? join(Uint8Array.of(0), p.slice(i)) : p.slice(i);
    return join(Uint8Array.of(2, body.length), body);
  };
  const [r, s] = [part(sig.slice(0, 32)), part(sig.slice(32))];
  return join(Uint8Array.of(0x30, r.length + s.length), r, s);
}

const [PRESENT, VERIFIED, SYNCED, HAS_KEY] = [0x01, 0x04, 0x18, 0x40];
interface Held {
  id: string;
  rpId: string;
  key: CryptoKey;
  counter: number;
  userHandle: string;
}
interface CreateOptions {
  challenge: string;
  rp: { id?: string };
  user: { id: string };
}
interface GetOptions {
  challenge: string;
  rpId?: string;
  allowCredentials?: { id: string }[];
}
/** What a hostile or broken device might do instead. */
export interface Tamper {
  origin?: string;
  rpId?: string;
  verified?: boolean;
  counter?: number;
}

export class Authenticator {
  held: Held[] = [];
  origin: string;
  constructor(origin: string) {
    this.origin = origin;
  }

  private clientData(type: string, challenge: string, t: Tamper) {
    return utf8(JSON.stringify({ type, challenge, origin: t.origin ?? this.origin, crossOrigin: false }));
  }

  async create(options: CreateOptions, t: Tamper = {}) {
    const rpId = t.rpId ?? options.rp.id!;
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
    const cose = map([int(1), int(2)], [int(3), int(-7)], [int(-1), int(1)], [int(-2), bytes(unb64url(jwk.x!))], [int(-3), bytes(unb64url(jwk.y!))]);
    const rawId = crypto.getRandomValues(new Uint8Array(32));
    const id = b64url(rawId);
    const flags = PRESENT! | SYNCED! | HAS_KEY! | (t.verified === false ? 0 : VERIFIED!);
    const authData = join(await sha256(utf8(rpId)), Uint8Array.of(flags), uint(0, 4), new Uint8Array(16), uint(rawId.length, 2), rawId, cose);
    this.held.push({ id, rpId, key: pair.privateKey, counter: 0, userHandle: options.user.id });
    return {
      id, rawId: id, type: 'public-key', clientExtensionResults: {},
      response: {
        clientDataJSON: b64url(this.clientData('webauthn.create', options.challenge, t)),
        attestationObject: b64url(map([text('fmt'), text('none')], [text('attStmt'), map()], [text('authData'), bytes(authData)])),
        transports: ['internal', 'hybrid'],
      },
    };
  }

  /** Answers with the newest passkey it may use. */
  async get(options: GetOptions, t: Tamper = {}) {
    const allowed = options.allowCredentials?.map((c) => c.id);
    const passkey = this.held.findLast((k) => k.rpId === options.rpId && (!allowed?.length || allowed.includes(k.id)));
    if (!passkey) throw new Error('no passkey for this site');
    passkey.counter = t.counter ?? passkey.counter + 1;
    const clientData = this.clientData('webauthn.get', options.challenge, t);
    const flags = PRESENT! | SYNCED! | (t.verified === false ? 0 : VERIFIED!);
    const authData = join(await sha256(utf8(t.rpId ?? passkey.rpId)), Uint8Array.of(flags), uint(passkey.counter, 4));
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, passkey.key, join(authData, await sha256(clientData)));
    return {
      id: passkey.id, rawId: passkey.id, type: 'public-key', clientExtensionResults: {},
      response: { authenticatorData: b64url(authData), clientDataJSON: b64url(clientData), signature: b64url(der(new Uint8Array(signature))), userHandle: passkey.userHandle },
    };
  }
}
