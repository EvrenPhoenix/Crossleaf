import type { AuthProvider } from '../auth';
import type { User } from '../db/users';
import { formatDate } from '../lib/text';
import { Field, Notice, Problems } from './parts';

const HANDLE = '[a-z0-9]([a-z0-9]|-(?=[a-z0-9])){2,23}';

export const SignInView = (p: { provider: AuthProvider; next: string; error?: string; handle?: string }) => (
  <div class="column narrow">
    <h1>Sign in</h1>
    <Problems errors={p.error ? [p.error] : []} />
    {p.provider.features.external && (
      <form method="post" action="/auth/begin">
        <input type="hidden" name="next" value={p.next} />
        <button class="button primary">{p.provider.features.external.label}</button>
      </form>
    )}
    {p.provider.features.password && (
      <form method="post" action="/sign-in">
        <input type="hidden" name="next" value={p.next} />
        <Field label="Handle" name="handle" value={p.handle} autocomplete="username" required maxlength={24} />
        <Field label="Password" name="password" type="password" autocomplete="current-password" required maxlength={200} />
        <button class="button primary">Sign in</button>
      </form>
    )}
    {p.provider.features.register && <p>New here? <a href={`/register?next=${encodeURIComponent(p.next)}`}>Create an account</a>. You only need one to save or write.</p>}
    {p.provider.features.recovery && <p><a href="/recover">Use a recovery code</a> if you have forgotten your password.</p>}
  </div>
);

export const RegisterView = (p: { next: string; error?: string; handle?: string; name?: string }) => (
  <div class="column narrow">
    <h1>Create an account</h1>
    <p>For saving entries and writing your own. No email address is needed. Anything you have read in this browser comes with you.</p>
    <Problems errors={p.error ? [p.error] : []} />
    <form method="post" action="/register">
      <input type="hidden" name="next" value={p.next} />
      <Field label="Handle" name="handle" value={p.handle} autocomplete="username" required maxlength={24} pattern={HANDLE} hint="Public. 3 to 24 lower-case letters, numbers or hyphens." />
      <Field label="Name to show" name="name" value={p.name} autocomplete="nickname" maxlength={60} hint="Optional. A pen name is fine." />
      <Field label="Password" name="password" type="password" autocomplete="new-password" required minlength={10} maxlength={200} hint="At least 10 characters. A few unrelated words work well." />
      <div class="hp" aria-hidden="true"><label for="f-website">Leave this empty</label><input id="f-website" name="website" tabindex={-1} autocomplete="off" /></div>
      <button class="button primary">Create account</button>
      <p class="hint">By joining you agree to the <a href="/charter">Charter</a> and <a href="/terms">Terms</a>.</p>
    </form>
  </div>
);

export const RecoveryCodeView = (p: { code: string; next: string; fresh: boolean }) => (
  <div class="column narrow">
    <h1>{p.fresh ? 'Keep this code somewhere safe' : 'Password changed. Here is your new code'}</h1>
    <p>It is the only way back into your account if you forget your password. We store only a scrambled copy, so it will not be shown again.</p>
    <p class="code" id="recovery-code">{p.code}</p>
    <p><button type="button" class="button" data-copy-from="recovery-code" data-js>Copy the code</button></p>
    <p><a class="button primary" href={p.next}>I have saved it</a></p>
  </div>
);

export const RecoverView = (p: { error?: string; handle?: string }) => (
  <div class="column narrow">
    <h1>Use a recovery code</h1>
    <p>Enter the code you were given when you joined. You will be signed out everywhere else and given a new one.</p>
    <Problems errors={p.error ? [p.error] : []} />
    <form method="post" action="/recover">
      <Field label="Handle" name="handle" value={p.handle} autocomplete="username" required maxlength={24} />
      <Field label="Recovery code" name="code" autocomplete="off" required maxlength={40} />
      <Field label="New password" name="password" type="password" autocomplete="new-password" required minlength={10} maxlength={200} />
      <button class="button primary">Set new password</button>
    </form>
  </div>
);

export const AccountView = (p: { user: User; provider: AuthProvider; error?: string; notice?: string; canClaim: boolean }) => {
  const { user, provider } = p;
  return (
    <div class="column">
      <h1>Your account</h1>
      <p class="meta">Joined {formatDate(user.createdAt)}{user.role === 'admin' && <> · <a href="/moderation">Moderation desk</a></>}</p>
      {p.notice && <Notice>{p.notice}</Notice>}
      <Problems errors={p.error ? [p.error] : []} />
      <section>
        <h2>Profile</h2>
        <form method="post" action="/account/profile">
          <Field label="Handle" name="handle" value={user.handle} required maxlength={24} pattern={HANDLE} />
          <Field label="Name to show" name="name" value={user.name} maxlength={60} />
          <Field label="About you" name="bio" value={user.bio} rows={3} maxlength={300} hint="Optional. Shown beside your entries." />
          <Field label="Email address" name="email" type="email" value={user.email ?? ''} maxlength={200} autocomplete="email" hint={<>Optional and never shown. Used only for the <a href="/library#digest">weekly digest</a>.</>} />
          <button class="button primary">Save profile</button>
        </form>
      </section>
      {provider.changePassword && (
        <section>
          <h2>Password</h2>
          <form method="post" action="/account/password">
            <Field label="Current password" name="current" type="password" autocomplete="current-password" required maxlength={200} />
            <Field label="New password" name="next" type="password" autocomplete="new-password" required minlength={10} maxlength={200} />
            <button class="button">Change password</button>
          </form>
        </section>
      )}
      <section>
        <h2>Your data</h2>
        <p>Everything you have written and everything we hold about you, in formats other software can read.</p>
        <p class="row"><a class="button" href="/account/export.json" download>Export as JSON</a> <a class="button" href="/account/export.md" download>Export writing as Markdown</a></p>
      </section>
      <section>
        <h2>Sessions</h2>
        <div class="row">
          <form method="post" action="/sign-out"><button class="button">Sign out</button></form>
          <form method="post" action="/sign-out"><input type="hidden" name="everywhere" value="1" /><button class="link">Sign out everywhere</button></form>
        </div>
      </section>
      {p.canClaim && (
        <section>
          <h2>First administrator</h2>
          <p>This site has no administrator yet. <a href="/account/admin">Enter the bootstrap token</a> to take the role.</p>
        </section>
      )}
      <section class="manage">
        <details>
          <summary>Delete this account</summary>
          <p>Your profile, reading history and choices go at once and cannot be brought back. Export first if you want a copy.</p>
          <form method="post" action="/account/delete">
            <fieldset class="field">
              <legend>What should happen to your published writing?</legend>
              <label class="check"><input type="radio" name="writing" value="delete" checked /> Delete it as well</label>
              <label class="check"><input type="radio" name="writing" value="keep" /> Leave it up, credited to ‘A departed author’</label>
            </fieldset>
            {provider.confirm && <Field label="Your password, to confirm" name="password" type="password" autocomplete="current-password" required maxlength={200} />}
            <button class="button danger">Delete my account</button>
          </form>
        </details>
      </section>
    </div>
  );
};

export const ClaimAdminView = (p: { error?: string }) => (
  <div class="column narrow">
    <h1>First administrator</h1>
    <p>Enter the value of the ADMIN_BOOTSTRAP_TOKEN secret. This works once, while the site has no administrator. Remove the secret afterwards.</p>
    <Problems errors={p.error ? [p.error] : []} />
    <form method="post" action="/account/admin">
      <Field label="Bootstrap token" name="token" type="password" autocomplete="off" required maxlength={200} />
      <button class="button primary">Take the role</button>
    </form>
  </div>
);
