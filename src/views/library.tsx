import type { Card } from '../db/junctions';
import type { PassageSummary } from '../db/passages';
import type { HistoryEntry, PastPick } from '../db/runs';
import type { Notice as NoticeRow } from '../db/social';
import type { User } from '../db/users';
import { formatDate, plural, stampText } from '../lib/text';
import { Art, Panel, placeOf } from './parts';

export const LibraryView = (p: {
  user: User | null;
  history: HistoryEntry[];
  picks: PastPick[];
  saved: { passages: PassageSummary[]; cards: Card[] };
  drafts: { href: string; title: string; status: string; updatedAt: number }[];
  notices: NoticeRow[];
}) => {
  const unread = p.notices.filter((n) => !n.readAt).length;
  const saved = p.saved.passages.length + p.saved.cards.length;
  return (
    <div class="column page">
      <div class="page-head"><h1>Your Library</h1><Art scene="library" /></div>
      {!p.user && (
        <p class="standfirst intro">
          {p.history.length ? 'This browser remembers where you have been. ' : 'Your path will appear here once you have made a choice. '}
          <a href="/register">Create an account</a> to keep it, save entries and write Forks.
        </p>
      )}

      <section>
        <h2>Passages you have read</h2>
        {p.history.length ? (
          <ul class="lines">
            {p.history.map((h) => (
              <li>
                <a href={`/p/${h.slug}${h.completedAt ? '/end' : ''}`}>{h.title}</a>
                <span class="meta">{h.completedAt ? `Finished ${formatDate(h.completedAt)}` : `${plural(h.steps, 'choice')} in, last read ${formatDate(h.updatedAt)}`}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>None yet. <a href="/#today">Today’s Crossroads</a> is a good place to begin.</p>
        )}
      </section>

      <div class="panels">
        {p.notices.length > 0 && (
          <Panel title="Notices" note={unread ? `${unread} unread` : p.notices.length} open={unread > 0}>
            <ul class="lines">
              {p.notices.map((n) => <li class={n.readAt ? undefined : 'unread'}><a href={n.href}>{n.message}</a><span class="meta">{formatDate(n.createdAt)}</span></li>)}
            </ul>
            {unread > 0 && <form method="post" action="/library/notices/read"><button class="quiet">Mark {unread === 1 ? 'it' : 'all'} as read</button></form>}
          </Panel>
        )}
        {p.user && (
          <>
            <Panel title="Saved" note={saved || 'Nothing yet'} open={saved > 0}>
              {saved ? (
                <ul class="lines">
                  {p.saved.passages.map((s) => <li><a href={`/p/${s.slug}`}>{s.title}</a><span class="meta">{stampText(s)}, Passage</span></li>)}
                  {p.saved.cards.map((s) => <li><a href={`/j/${s.id}`}>{s.title}</a><span class="meta">{stampText(s)}, {placeOf(s)}</span></li>)}
                </ul>
              ) : (
                <p>Nothing saved. Look for ‘Save to Library’ on any entry.</p>
              )}
            </Panel>
            <Panel title="Your writing" note={p.drafts.length || 'Nothing yet'}>
              {p.drafts.length ? (
                <ul class="lines">{p.drafts.map((d) => <li><a href={d.href}>{d.title || 'Untitled'}</a><span class="meta">{d.status}, {formatDate(d.updatedAt)}</span></li>)}</ul>
              ) : (
                <p>No drafts. The <a href="/studio">Studio</a> is where they begin.</p>
              )}
            </Panel>
          </>
        )}
        {p.picks.length > 0 && (
          <Panel title="Choices worth another look" note={p.picks.length}>
            <p class="hint">Your first choices that the fewest other readers shared.</p>
            <ul class="lines">
              {p.picks.map((x) => (
                <li>
                  <a href={`/j/${x.junctionId}/o/${x.position}`}>{x.title}</a>
                  <span class="meta">‘{x.label}’, with {Math.round((x.same / Math.max(1, x.total)) * 100)}% of {x.total.toLocaleString('en-GB')}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {p.user && (
          <Panel id="digest" title="Weekly digest" note={p.user.digest ? 'On' : 'Off'}>
            <p>One plain-text email a week: new Passages, new Forks and anything you left unfinished. {!p.user.email && 'You will need to add an email address to your account.'}</p>
            <form method="post" action="/library/digest">
              <label class="check"><input type="checkbox" name="digest" value="1" checked={p.user.digest} /> <span>Send me the weekly digest</span></label>
              <p class="row"><button class="btn">Save preference</button> <a class="quiet" href="/library/digest.txt">Preview this week’s</a></p>
            </form>
            <p class="hint">Email delivery is not connected on this site until its owner adds a provider. Your preference is kept for then.</p>
          </Panel>
        )}
        {p.history.length > 0 && (
          <Panel title="Clear reading history">
            <p>This removes your paths and takes your choices out of the totals. It cannot be undone.</p>
            <form method="post" action="/library/clear"><button class="btn danger">Clear my history</button></form>
          </Panel>
        )}
      </div>
    </div>
  );
};

