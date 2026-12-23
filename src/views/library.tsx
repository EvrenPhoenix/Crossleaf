import type { Card } from '../db/junctions';
import type { PassageSummary } from '../db/passages';
import type { HistoryEntry, PastPick } from '../db/runs';
import type { Notice as NoticeRow } from '../db/social';
import type { User } from '../db/users';
import { formatDate, plural, stampText } from '../lib/text';
import { Panel, placeOf } from './parts';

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
      <div class="page-head"><h1>Your Library</h1></div>
      {!p.user && (
        <p class="standfirst intro">
          {p.history.length ? 'This browser remembers what you have read. ' : 'Your stories will appear here after you make your first choice. '}
          <a href="/register">Create an account</a> to keep your place, save stories and write your own.
        </p>
      )}

      {p.history.length > 0 && <p class="intro"><a href="/ledger" data-drawer>See your Instinct Profile</a></p>}

      <section>
        <h2>Stories you have read</h2>
        {p.history.length ? (
          <ul class="lines">
            {p.history.map((h) => (
              <li>
                <a href={`/p/${h.slug}${h.completedAt ? '/end' : ''}`}>{h.title}</a>
                <span class="meta">{h.completedAt ? `Finished ${formatDate(h.completedAt)}` : `${plural(h.steps, 'choice')} made, last read ${formatDate(h.updatedAt)}`}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>You have not read any yet. <a href="/today">Start with today’s story</a>.</p>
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
                <p>You have not saved anything. Press ‘Save to Library’ on any story to keep it here.</p>
              )}
            </Panel>
            <Panel title="Your writing" note={p.drafts.length || 'Nothing yet'}>
              {p.drafts.length ? (
                <ul class="lines">{p.drafts.map((d) => <li><a href={d.href}>{d.title || 'Untitled'}</a><span class="meta">{d.status}, {formatDate(d.updatedAt)}</span></li>)}</ul>
              ) : (
                <p>You have no drafts. <a href="/create">Start one</a>.</p>
              )}
            </Panel>
          </>
        )}
        {p.picks.length > 0 && (
          <Panel title="Your most unusual choices" note={p.picks.length}>
            <p class="hint">Few other readers made these choices.</p>
            <ul class="lines">
              {p.picks.map((x) => (
                <li>
                  <a href={`/j/${x.junctionId}/o/${x.position}`}>{x.title}</a>
                  <span class="meta">‘{x.label}’, with {Math.round((x.same / x.total) * 100)}% of {x.total.toLocaleString('en-GB')} readers</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {p.user && (
          <Panel id="digest" title="Weekly digest" note={p.user.digest ? 'On' : 'Off'}>
            <p>One short email a week, with new stories and any you have not finished. {!p.user.email && 'You will need to add an email address to your account.'}</p>
            <form method="post" action="/library/digest">
              <label class="check"><input type="checkbox" name="digest" value="1" checked={p.user.digest} /> <span>Send me the weekly digest</span></label>
              <p class="row"><button class="btn">Save preference</button> <a class="quiet" href="/library/digest.txt">Preview this week’s</a></p>
            </form>
            <p class="hint">This site cannot send email yet. We will keep your choice for when it can.</p>
          </Panel>
        )}
        {p.history.length > 0 && (
          <Panel title="Clear reading history">
            <p>This deletes your reading history and removes your choices from the totals. You cannot undo it.</p>
            <form method="post" action="/library/clear"><button class="btn danger">Clear my history</button></form>
          </Panel>
        )}
      </div>
    </div>
  );
};

