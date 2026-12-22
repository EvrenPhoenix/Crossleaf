import type { Child } from 'hono/jsx';
import type { Passkey } from '../auth/provider';
import type { ActiveSession } from '../auth/sessions';
import type { User } from '../db/users';
import { formatDate, plural } from '../lib/text';
import { USERNAME } from '../lib/username';
import { Art, Field, Notice, Panel, Problems } from './parts';

/** Buttons stay disabled until client/auth.ts is running, since a passkey cannot be used without it. */
const Status = () => <p class="problems" data-status role="alert" hidden></p>;
const NeedsScript = ({ children }: { children: Child }) => <noscript><p class="notice">{children}</p></noscript>;
const UsernameField = (p: { label: string; value?: string; hint?: Child }) => (
  <Field label={p.label} name="username" value={p.value} autocomplete="username" required maxlength={USERNAME.max} verbatim hint={p.hint} />
);

export const SignInView = (p: { next: string }) => (
  <div class="column task"><div class="task-card">
    <Art scene="door" />
    <h1>Sign in</h1>
    <p>Sign in with your saved passkey. You do not need your username.</p>
    <NeedsScript>Signing in uses a passkey, which needs JavaScript. Reading and choosing work without it.</NeedsScript>
    <form data-auth="sign-in" data-next={p.next}>
      <Status />
      <button class="btn primary" disabled>Sign in with passkey</button>
    </form>
    <p class="hint">Passkey on another device? Your browser can use one from a phone or tablet nearby.</p>
    <ul class="ways">
      <li>New here? <a href={`/register?next=${encodeURIComponent(p.next)}`}>Create an account</a></li>
      <li>Lost your passkeys? <a href="/recover">Recover your account</a></li>
    </ul>
  </div></div>
);

export const RegisterView = (p: { next: string }) => (
  <div class="column task"><div class="task-card">
    <div data-before-key>
      <h1>Create your account</h1>
      <p>One username and one passkey. No password, email address or phone number.</p>
      <NeedsScript>Creating an account uses a passkey, which needs JavaScript. Reading and choosing work without it.</NeedsScript>
      <form data-auth="register">
        <UsernameField label="Username" hint={`Public. ${USERNAME.min} to ${USERNAME.max} English letters and numbers. Your capitals are kept.`} />
        <p class="availability" data-availability role="status"></p>
        <Status />
        <button class="btn primary" disabled>Create account</button>
        <p class="hint">Your device will ask to save a passkey with your fingerprint, face or screen lock. We never see those. By joining you agree to the <a href="/charter">Charter</a> and <a href="/terms">Terms</a>.</p>
      </form>
      <p>Already have an account? <a href={`/sign-in?next=${encodeURIComponent(p.next)}`}>Sign in</a>.</p>
    </div>
    <RecoveryKeyPanel next={p.next} />
  </div></div>
);

export const RecoverView = () => (
  <div class="column task"><div class="task-card">
    <div data-before-key>
      <h1>Recover your account</h1>
      <p>Lost all your passkeys? Enter your username and recovery key to set up a new one.</p>
      <NeedsScript>Recovering an account creates a passkey, which needs JavaScript.</NeedsScript>
      <form data-auth="recover">
        <UsernameField label="Username" />
        <Field label="Recovery key" name="recoveryKey" autocomplete="off" required maxlength={600} rows={2} verbatim hint="32 characters. Capitals, spaces and hyphens do not matter." />
        <p class="availability" data-key-count role="status"></p>
        <Status />
        <button class="btn primary" disabled>Check and create new passkey</button>
      </form>
      <p class="hint">This removes your old passkeys, signs you out everywhere else and gives you a new recovery key. Without a passkey or a recovery key, an account cannot be recovered.</p>
      <p><a href="/sign-in">Back to sign in</a></p>
    </div>
    <RecoveryKeyPanel next="/library" />
  </div></div>
);

/** Filled in by the script when a key has just been made. The key itself is never part of a page. */
const RecoveryKeyPanel = (p: { next: string }) => (
  <section data-key-panel data-next={p.next} hidden>
    <h1 tabindex={-1}>Protect your account</h1>
    <p>This is your recovery key. You will need it if you lose all your passkeys. Keep it somewhere safe and never share it. We cannot look it up for you.</p>
    <p class="recovery-key" data-key></p>
    <p class="row">
      <button type="button" class="btn" data-key-save>Save as a file</button>
      <button type="button" class="quiet" data-key-copy>Copy</button>
      <button type="button" class="quiet" data-key-hide aria-pressed="false">Hide</button>
    </p>
    <p class="notice">Anyone with this key could take over your account. It works once, and will not be shown again after you continue.</p>
    <form data-key-check autocomplete="off">
      <h2>Quick check</h2>
      <p>To confirm that you have saved it, type these two groups from your key.</p>
      <div class="pair">
        <Field label="Group" name="first" maxlength={4} autocomplete="off" required verbatim />
        <Field label="Group" name="second" maxlength={4} autocomplete="off" required verbatim />
      </div>
      <label class="check"><input type="checkbox" name="saved" required /> <span>I have saved my recovery key, and I understand that it cannot be recovered for me.</span></label>
      <Status />
      <p><button class="btn primary" disabled>Continue</button></p>
    </form>
  </section>
);

const when = (at: number | null) => (at ? formatDate(at) : 'never');
const country = (code: string) => new Intl.DisplayNames('en-GB', { type: 'region' }).of(code) ?? code;

export const AccountView = (p: {
  user: User;
  passkeys: Passkey[];
  recoveryKey: { issuedAt: number; confirmed: boolean } | null;
  sessions: ActiveSession[];
  sessionId: string;
  error?: string;
  notice?: string;
  canClaim: boolean;
}) => {
  const { user } = p;
  return (
    <div class="column page">
      <div data-before-key>
        <div class="page-head">
          <div>
            <h1>Your account</h1>
            <p class="meta">@{user.handle}, joined {formatDate(user.createdAt)}</p>
          </div>
          <form method="post" action="/sign-out"><button class="btn">Sign out</button></form>
        </div>
        {p.notice && <Notice>{p.notice}</Notice>}
        <Problems errors={p.error ? [p.error] : []} />
        {!p.recoveryKey?.confirmed && (
          <p class="notice">You have not confirmed that your recovery key is saved. If you do not have it, <a href="#recovery-key">create a new one</a> below.</p>
        )}
        <div class="panels">
        <Panel title="Profile" note={user.name}>
          <form method="post" action="/account/profile">
            <Field label="Name to show" name="name" value={user.name} maxlength={60} hint="A pen name is fine." />
            <Field label="About you" name="bio" value={user.bio} rows={3} maxlength={300} hint="Optional. Shown beside your entries." />
            <Field label="Email address" name="email" type="email" value={user.email ?? ''} maxlength={200} autocomplete="email" hint={<>Optional and never shown. Used only for the <a href="/library#digest">weekly digest</a>.</>} />
            <button class="btn">Save profile</button>
          </form>
        </Panel>
        <Panel title="Username" note={`@${user.handle}`}>
          <NeedsScript>Changes to your username, passkeys and recovery key need JavaScript.</NeedsScript>
          <form data-auth="rename" data-current={user.handle}>
            <UsernameField label="Username" value={user.handle} hint="Links to your old profile address will stop working." />
            <p class="availability" data-availability role="status"></p>
            <Status />
            <button class="btn" disabled>Change username</button>
          </form>
        </Panel>
        <Panel title="Passkeys" note={p.passkeys.length}>
          <ul class="items">
            {p.passkeys.map((k) => (
              <li>
                <div>
                  <strong>{k.label}</strong>
                  <p class="meta"><span>{k.synced ? 'Synced passkey' : 'Kept on one device'}</span><span>Added {when(k.createdAt)}</span><span>Last used {when(k.lastUsedAt)}</span></p>
                </div>
                {p.passkeys.length > 1 && (
                  <form data-auth="remove-passkey" data-id={k.id}>
                    <button class="quiet" disabled aria-label={`Remove the passkey ${k.label}, added ${when(k.createdAt)}`}>Remove</button>
                    <Status />
                  </form>
                )}
              </li>
            ))}
          </ul>
          <form data-auth="add-passkey">
            <Status />
            <button class="btn" disabled>Add a passkey</button>
          </form>
          {p.passkeys.length === 1 && <p class="hint">A second passkey on another device means losing one is no trouble.</p>}
        </Panel>
        <Panel id="recovery-key" title="Recovery key" note={p.recoveryKey?.confirmed ? 'Saved' : 'Not confirmed'} open={!p.recoveryKey?.confirmed}>
          <p>
            {p.recoveryKey ? `Your current key was made on ${formatDate(p.recoveryKey.issuedAt)}${p.recoveryKey.confirmed ? ' and you have confirmed that it is saved' : ''}. ` : 'You have no recovery key. '}
            Making a new one stops the old one working.
          </p>
          <form data-auth="regenerate">
            <Status />
            <button class="btn" disabled>Create a new recovery key</button>
          </form>
        </Panel>
        <Panel title="Signed in on" note={plural(p.sessions.length, 'browser')}>
          <ul class="items">
            {p.sessions.map((s) => (
              <li>
                <div>
                  <strong>{s.device}</strong>
                  <p class="meta">
                    <span>{s.id === p.sessionId ? 'This browser' : `Last used ${when(s.lastUsedAt)}`}</span>{s.country && <span>{country(s.country)}</span>}<span>Since {when(s.createdAt)}</span>
                  </p>
                </div>
                {s.id === p.sessionId ? (
                  <form method="post" action="/sign-out"><button class="quiet">Sign out</button></form>
                ) : (
                  <form method="post" action="/account/sessions/end">
                    <input type="hidden" name="id" value={s.id} />
                    <button class="quiet" aria-label={`Sign out ${s.device}, last used ${when(s.lastUsedAt)}`}>Sign out</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          {p.sessions.length > 1 && <form method="post" action="/account/sessions/end"><button class="btn">Sign out everywhere else</button></form>}
          <p class="hint">You are signed out after 30 days away, and asked to sign in again every 90 days whatever happens.</p>
        </Panel>
        <Panel title="Your data">
          <p>Everything you have written and everything we hold about you, in formats other software can read.</p>
          <p class="row"><a class="btn" href="/account/export.json" download>Export archive</a> <a class="quiet" href="/account/export.md" download>Export writing as Markdown</a></p>
        </Panel>
        {p.canClaim && (
          <Panel title="First administrator" open>
            <p>This site has no administrator yet. <a href="/account/admin">Enter the bootstrap token</a> to take the role.</p>
          </Panel>
        )}
          <Panel title="Delete this account">
            <p>Your profile, reading history and choices go at once and cannot be brought back. Export first if you want a copy.</p>
            <form data-auth="delete">
              <fieldset class="field">
                <legend>What should happen to your published writing?</legend>
                <label class="check"><input type="radio" name="writing" value="delete" checked /> <span>Delete it as well</span></label>
                <label class="check"><input type="radio" name="writing" value="keep" /> <span>Leave it up, credited to ‘A departed author’</span></label>
              </fieldset>
              <Status />
              <button class="btn danger" disabled>Confirm with passkey and delete</button>
            </form>
          </Panel>
        </div>
      </div>
      <RecoveryKeyPanel next="/account" />
    </div>
  );
};

export const ClaimAdminView = (p: { error?: string }) => (
  <div class="column task"><div class="task-card">
    <h1>First administrator</h1>
    <p>Enter the value of the ADMIN_BOOTSTRAP_TOKEN secret. This works once, while the site has no administrator. Remove the secret afterwards.</p>
    <Problems errors={p.error ? [p.error] : []} />
    <form method="post" action="/account/admin">
      <Field label="Bootstrap token" name="token" type="password" autocomplete="off" required maxlength={200} />
      <button class="btn primary">Take the role</button>
    </form>
  </div></div>
);
