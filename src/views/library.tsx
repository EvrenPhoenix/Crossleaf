import type { Card } from '../db/junctions';
import type { PassageSummary } from '../db/passages';
import type { HistoryEntry, PastPick } from '../db/runs';
import type { Notice as NoticeRow } from '../db/social';
import type { User } from '../db/users';
import { formatDate, plural, stampText } from '../lib/text';
import { PassageRow, placeOf } from './parts';

export const LibraryView = (p: {
  user: User | null;
  history: HistoryEntry[];
  picks: PastPick[];
  saved: { passages: PassageSummary[]; cards: Card[] };
  drafts: { href: string; title: string; status: string; updatedAt: number }[];
  notices: NoticeRow[];
}) => {
  const unread = p.notices.filter((n) => !n.readAt).length;
  return (
    <div class="column">
      <h1>Your Library</h1>
      {!p.user && (
        <p class="standfirst">
          {p.history.length ? 'This browser remembers where you have been. ' : 'Your path will appear here once you have made a choice. '}
          <a href="/register">Create an account</a> to keep it, save entries and write Forks.
        </p>
      )}

      {p.notices.length > 0 && (
        <section>
          <h2>Notices</h2>
          <ul class="plain">
            {p.notices.map((n) => <li class={n.readAt ? undefined : 'unread'}><a href={n.href}>{n.message}</a><span class="meta">{formatDate(n.createdAt)}</span></li>)}
          </ul>
          {unread > 0 && <form method="post" action="/library/notices/read"><button class="link">Mark {plural(unread, 'notice')} as read</button></form>}
        </section>
      )}

      <section>
        <h2>Passages you have walked</h2>
        {p.history.length ? (
          <ul class="plain">
            {p.history.map((h) => (
              <li>
                <a href={`/p/${h.slug}${h.completedAt ? '/end' : ''}`}>{h.title}</a>
                <span class="meta">{h.completedAt ? `Finished ${formatDate(h.completedAt)}` : `${plural(h.steps, 'choice')} in, last read ${formatDate(h.updatedAt)}`}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>None yet. <a href="/">Today’s Passage</a> is a good place to begin.</p>
        )}
      </section>

      {p.picks.length > 0 && (
        <section>
          <h2>Choices worth another look</h2>
          <p class="hint">Your first choices that the fewest other readers shared.</p>
          <ul class="plain">
            {p.picks.map((x) => (
              <li>
                <a href={`/j/${x.junctionId}/o/${x.position}`}>{x.title}</a>
                <span class="meta">‘{x.label}’, with {Math.round((x.same / Math.max(1, x.total)) * 100)}% of {x.total.toLocaleString('en-GB')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.user && (
        <>
          <section>
            <h2>Saved</h2>
            {p.saved.passages.length + p.saved.cards.length ? (
              <>
                <ul class="entries">{p.saved.passages.map((s) => <PassageRow p={s} />)}</ul>
                <ul class="plain">{p.saved.cards.map((s) => <li><a href={`/j/${s.id}`}>{s.title}</a><span class="meta">{stampText(s)}, {placeOf(s)}</span></li>)}</ul>
              </>
            ) : (
              <p>Nothing saved. Look for ‘Save to your Library’ on any entry.</p>
            )}
          </section>
          <section>
            <h2>Your writing</h2>
            {p.drafts.length ? (
              <ul class="plain">{p.drafts.map((d) => <li><a href={d.href}>{d.title || 'Untitled'}</a><span class="meta">{d.status}, {formatDate(d.updatedAt)}</span></li>)}</ul>
            ) : (
              <p>No drafts. The <a href="/studio">Studio</a> is where they begin.</p>
            )}
          </section>
          <section id="digest">
            <h2>Weekly digest</h2>
            <p>One plain-text email a week: new Passages, new Forks and anything you left unfinished. Off unless you ask for it. {!p.user.email && 'You will need to add an email address to your account.'}</p>
            <form method="post" action="/library/digest">
              <label class="check"><input type="checkbox" name="digest" value="1" checked={p.user.digest} /> Send me the weekly digest</label>
              <p class="row"><button class="button">Save preference</button> <a href="/library/digest.txt">Preview this week’s</a></p>
            </form>
            <p class="hint">Email delivery is not connected on this site until its owner adds a provider. Your preference is kept for then.</p>
          </section>
        </>
      )}

      {p.history.length > 0 && (
        <section>
          <details>
            <summary>Clear reading history</summary>
            <p>This removes your paths and takes your choices out of the totals. It cannot be undone.</p>
            <form method="post" action="/library/clear"><button class="button danger">Clear my history</button></form>
          </details>
        </section>
      )}
    </div>
  );
};

