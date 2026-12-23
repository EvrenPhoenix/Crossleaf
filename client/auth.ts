// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
/** Passkeys in the browser: registering, signing in, recovering an account and managing it. */
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { extractKey, isKey, normaliseKey } from '../src/lib/recovery-key';
import { checkUsername } from '../src/lib/username';
import { replaceToken, tokenHeader } from './token';

const $ = <T extends Element>(s: string, root: ParentNode = document) => root.querySelector<T>(s);

/** Something to tell the person, in our own words. */
class Told extends Error {}
const OFFLINE = 'That did not work. Please check your connection and try again.';

async function post<T = unknown>(path: string, body: object = {}): Promise<T> {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', ...tokenHeader() }, body: JSON.stringify(body) }).catch(() => null);
  const reply = (await res?.json().catch(() => null)) as (T & { message?: string; csrf?: string }) | null;
  if (!res?.ok || !reply) throw new Told(reply?.message ?? OFFLINE);
  if (reply.csrf) replaceToken(reply.csrf);
  return reply;
}

/* --- The two passkey steps ------------------------------------------------ */

interface Challenge<T> {
  challengeId: string;
  options: T;
}
type Creating = Parameters<typeof startRegistration>[0]['optionsJSON'];
type Asking = Parameters<typeof startAuthentication>[0]['optionsJSON'];

/** Cancelling and timing out look the same to a page, by design. */
const explain = (cancelled: string, failed: string) => (e: unknown): never => {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') throw new Told(cancelled);
  if (name === 'InvalidStateError') throw new Told('This device already has a passkey for your account.');
  throw new Told(failed);
};
async function create({ challengeId, options }: Challenge<Creating>, cancelled: string) {
  const response = await startRegistration({ optionsJSON: options }).catch(
    explain(cancelled, 'We could not create a passkey on this device. Check that a screen lock or password manager is set up, then try again.'),
  );
  return { challengeId, response };
}
async function ask({ challengeId, options }: Challenge<Asking>, cancelled: string) {
  const response = await startAuthentication({ optionsJSON: options }).catch(explain(cancelled, 'We could not check that passkey. Please try again.'));
  return { challengeId, response };
}
/** A fresh check, exchanged for a token that is good for one action. */
async function confirm(scope: string): Promise<string> {
  const answer = await ask(await post('/api/me/reauth/start'), 'You did not confirm, so we have not changed anything.');
  return (await post<{ reauthToken: string }>('/api/me/reauth/finish', { ...answer, scope })).reauthToken;
}

/* --- Showing a new recovery key --------------------------------------------- */

const guard = (e: BeforeUnloadEvent) => e.preventDefault();

function showKey(key: string, username: string) {
  const panel = $<HTMLElement>('[data-key-panel]')!;
  const form = $<HTMLFormElement>('[data-key-check]', panel)!;
  const shown = $<HTMLElement>('[data-key]', panel)!;
  const hide = $<HTMLButtonElement>('[data-key-hide]', panel)!;
  const go = $<HTMLButtonElement>('button', form)!;
  const groups = key.split('-');
  const picks = [...crypto.getRandomValues(new Uint32Array(8))].map((n, i) => [n, i] as const).toSorted((a, b) => a[0] - b[0]).slice(0, 2).map((x) => x[1]).toSorted((a, b) => a - b);
  const boxes = [form.elements.namedItem('first'), form.elements.namedItem('second')] as HTMLInputElement[];
  const saved = form.elements.namedItem('saved') as HTMLInputElement;

  shown.textContent = key;
  boxes.forEach((box, i) => (box.labels![0]!.textContent = `Group ${picks[i]! + 1}`));
  hide.addEventListener('click', () => {
    const hidden = hide.getAttribute('aria-pressed') !== 'true';
    hide.setAttribute('aria-pressed', String(hidden));
    shown.textContent = hidden ? groups.map(() => '••••').join('-') : key;
  });
  const flash = (button: HTMLButtonElement, text: string) => {
    const label = button.textContent;
    button.textContent = text;
    setTimeout(() => (button.textContent = label), 2400);
  };
  const copy = $<HTMLButtonElement>('[data-key-copy]', panel)!;
  copy.addEventListener('click', () => navigator.clipboard.writeText(key).then(() => flash(copy, 'Copied'), () => flash(copy, 'Could not copy')));
  $('[data-key-save]', panel)!.addEventListener('click', () => {
    const site = $<HTMLElement>('[data-site]')!.textContent!;
    const text = `${site} recovery key\nUsername: ${username}\nAddress: ${location.origin}\n\n${key}\n\nKeep this file private. Anyone with this key can recover your account.\nIt works once. You will be given a new key after using it.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    Object.assign(document.createElement('a'), { href: url, download: `${site.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-recovery-${username.toLowerCase()}.txt` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });

  const right = (i: number) => normaliseKey(boxes[i]!.value) === groups[picks[i]!];
  form.addEventListener('input', () => {
    boxes.forEach((box, i) => {
      const wrong = box.value.length === 4 && !right(i);
      box.setAttribute('aria-invalid', String(wrong));
    });
    const wrong = boxes.some((box) => box.getAttribute('aria-invalid') === 'true');
    say(form, wrong ? 'That does not match your key. Please check it again.' : '');
    go.disabled = !(right(0) && right(1) && saved.checked);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void run(form, 'One moment…', async () => {
      await post('/api/me/recovery-key/confirm');
      removeEventListener('beforeunload', guard);
      location.assign(panel.dataset.next!);
    });
  });

  // The key cannot be shown twice, so leaving by accident is worth a warning.
  addEventListener('beforeunload', guard);
  $('[data-before-key]')!.setAttribute('hidden', '');
  panel.hidden = false;
  scrollTo({ top: 0 });
  $<HTMLElement>('h1', panel)!.focus();
}

/* --- Forms ------------------------------------------------------------------ */

function say(form: HTMLFormElement, text: string) {
  const status = $<HTMLElement>('[data-status]', form)!;
  status.textContent = text;
  status.hidden = !text;
}

let busy = false;
async function run(form: HTMLFormElement, doing: string, work: () => Promise<void>) {
  if (busy) return;
  busy = true;
  const button = $<HTMLButtonElement>('button', form)!;
  const label = button.textContent;
  say(form, '');
  button.disabled = true;
  button.textContent = doing;
  try {
    await work();
  } catch (e) {
    say(form, e instanceof Told ? e.message : OFFLINE);
  } finally {
    busy = false;
    button.disabled = false;
    button.textContent = label;
  }
}
const field = (form: HTMLFormElement, name: string) => form.elements.namedItem(name) as HTMLInputElement;
const done = (what: string) => location.assign(`/account?done=${what}`);

type Handler = [doing: string, work: (form: HTMLFormElement) => Promise<void>];
const handlers: Record<string, Handler> = {
  'sign-in': ['Waiting for your passkey…', async (form) => {
    const answer = await ask(await post('/api/auth/login/start'), 'You cancelled the sign-in.');
    const { next } = await post<{ next: string }>('/api/auth/login/finish', { ...answer, next: form.dataset.next });
    location.assign(next);
  }],
  register: ['Creating your passkey…', async (form) => {
    const username = field(form, 'username').value;
    const rule = checkUsername(username);
    if (rule.code !== 'ok') throw new Told(`${rule.message}.`);
    const answer = await create(await post('/api/auth/register/start', { username }), 'We did not make a passkey, and your username is still free. Try again when you are ready.');
    showKey((await post<{ recoveryKey: string }>('/api/auth/register/finish', answer)).recoveryKey, username);
  }],
  recover: ['Checking…', async (form) => {
    const username = field(form, 'username').value.trim();
    const recoveryKey = normaliseKey(extractKey(field(form, 'recoveryKey').value) ?? field(form, 'recoveryKey').value);
    if (!isKey(recoveryKey)) throw new Told('Type all 32 characters of your recovery key. It never uses the letters O or I, or the numbers 0 or 1.');
    const answer = await create(await post('/api/auth/recover/start', { username, recoveryKey }), 'We did not make a new passkey. Your account and recovery key are the same as before.');
    showKey((await post<{ recoveryKey: string }>('/api/auth/recover/finish', answer)).recoveryKey, username);
  }],
  rename: ['Waiting for your passkey…', async (form) => {
    const username = field(form, 'username').value;
    if (username === form.dataset.current) throw new Told('That is already your username.');
    await post('/api/me/username', { username, reauthToken: await confirm('change_username') });
    done('renamed');
  }],
  'add-passkey': ['Waiting for your passkey…', async () => {
    const start = await post<Challenge<Creating>>('/api/me/passkeys/start', { reauthToken: await confirm('add_passkey') });
    await post('/api/me/passkeys/finish', await create(start, 'We did not add a passkey.'));
    done('added');
  }],
  'remove-passkey': ['Waiting…', async (form) => {
    await post('/api/me/passkeys/remove', { id: form.dataset.id, reauthToken: await confirm('remove_passkey') });
    done('removed');
  }],
  regenerate: ['Waiting for your passkey…', async () => {
    const { recoveryKey } = await post<{ recoveryKey: string }>('/api/me/recovery-key/regenerate', { reauthToken: await confirm('regenerate_recovery_key') });
    showKey(recoveryKey, $<HTMLElement>('[data-current]')!.dataset.current!);
  }],
  delete: ['Waiting for your passkey…', async (form) => {
    const keepWriting = new FormData(form).get('writing') === 'keep';
    await post('/api/me/delete', { keepWriting, reauthToken: await confirm('delete_account') });
    location.assign('/');
  }],
};

const supported = browserSupportsWebAuthn();
for (const form of document.querySelectorAll<HTMLFormElement>('form[data-auth]')) {
  const [doing, work] = handlers[form.dataset.auth!]!;
  if (supported) $<HTMLButtonElement>('button', form)!.disabled = false;
  else say(form, 'This browser does not support passkeys. Please use a current version of Chrome, Edge, Firefox or Safari.');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (supported) void run(form, doing, () => work(form));
  });
}

/* --- Live checks as people type ----------------------------------------------- */

const note = (el: HTMLElement, text: string, tone?: 'good' | 'bad') => {
  el.textContent = text;
  el.toggleAttribute('data-good', tone === 'good');
  el.toggleAttribute('data-bad', tone === 'bad');
};

for (const el of document.querySelectorAll<HTMLElement>('[data-availability]')) {
  const form = el.closest('form')!;
  const input = field(form, 'username');
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | undefined;
  const check = () => {
    clearTimeout(waiting);
    request?.abort();
    const username = input.value;
    if (!username || username.toLowerCase() === form.dataset.current?.toLowerCase()) return note(el, '');
    const rule = checkUsername(username);
    if (rule.code !== 'ok') return note(el, rule.message, 'bad');
    note(el, 'Checking this name…');
    waiting = setTimeout(async () => {
      const { signal } = (request = new AbortController());
      try {
        const res = await fetch(`/api/auth/username-available?username=${encodeURIComponent(username)}`, { signal });
        const reply = (await res.json()) as { available?: boolean; message: string };
        if (!signal.aborted) note(el, reply.message, res.ok ? (reply.available ? 'good' : 'bad') : undefined);
      } catch {
        if (!signal.aborted) note(el, 'We could not check this name');
      }
    }, 350);
  };
  input.addEventListener('input', check);
  if (input.value) check();
}

for (const el of document.querySelectorAll<HTMLElement>('[data-key-count]')) {
  const input = field(el.closest('form')!, 'recoveryKey');
  const count = () => {
    const found = normaliseKey(extractKey(input.value) ?? input.value);
    if (!found) note(el, '');
    else if (isKey(found)) note(el, 'That looks like a complete key.', 'good');
    else note(el, `${found.length} of 32 characters`);
  };
  input.addEventListener('input', count);
}
