import type { AiCapability } from '../ai/service';
import type { Card, JunctionRecord } from '../db/junctions';
import { type LogEntry, REPORT_REASONS, type Report, type Week } from '../db/moderation';
import type { PassageRecord, PassageSummary } from '../db/passages';
import type { User } from '../db/users';
import { formatDate, plural, stampText } from '../lib/text';
import { forkParts, isAutoTitle } from '../lib/naming';
import type { Issue } from '../lib/validator';
import { AiTool } from './ai';
import { Field, Panel, Prose, Select, Sources, StampMark } from './parts';
import { IssueList } from './studio';

export const DeskView = (p: { passages: PassageSummary[]; forks: Card[]; reports: Report[]; log: LogEntry[]; users: (User & { entries: number })[]; week: Week; q: string }) => (
  <div class="column page">
    <div class="page-head"><div><h1>Moderation</h1>
    <p class="hint">
      In the last seven days {plural(p.week.readers, 'reader')} started {plural(p.week.started, 'story', 'stories')} and finished {p.week.finished}. {plural(p.week.joined, 'person', 'people')} joined.
    </p></div></div>
    <section>
      <h2>Reports <span class="n">{p.reports.length}</span></h2>
      {p.reports.length ? (
        <ul class="lines">
          {p.reports.map((r) => (
            <li>
              <a href={`/moderation/${r.type}/${r.targetId}`}>{r.title ?? 'A deleted story'}</a>
              <span class="meta">{REPORT_REASONS[r.reason]}, {formatDate(r.createdAt)}</span>
              {r.detail && <p>{r.detail}</p>}
              <form method="post" action={`/moderation/report/${r.id}`} class="row">
                <button class="btn" name="status" value="upheld">Accept report</button>
                <button class="quiet" name="status" value="dismissed">Dismiss</button>
              </form>
            </li>
          ))}
        </ul>
      ) : <p>No open reports.</p>}
    </section>
    <section>
      <h2>Waiting for review <span class="n">{p.forks.length + p.passages.length}</span></h2>
      {p.forks.length + p.passages.length ? (
        <ul class="lines">
          {p.passages.map((x) => <li><a href={`/moderation/passage/${x.id}`}>{x.title}</a><span class="meta">Passage, {stampText({ ...x, isSeed: false })}, @{x.author.handle}</span></li>)}
          {p.forks.map((x) => <li><a href={`/moderation/junction/${x.id}`}>{x.title}</a><span class="meta">Fork, {stampText({ ...x, isSeed: false })}, @{x.author.handle}</span></li>)}
        </ul>
      ) : <p>The queue is empty.</p>}
    </section>
    <div class="panels">
    <Panel title="People" note={p.users.length} open={!!p.q}>
      <form method="get" action="/moderation" class="search-line"><input name="q" value={p.q} maxlength={24} aria-label="Find a username" placeholder="Find a username" /><button class="btn">Find</button></form>
      <ul class="lines">
        {p.users.map((u) => (
          <li>
            <a href={`/u/${u.handle}`}>@{u.handle}</a>
            <span class="meta">{u.role === 'admin' ? 'Administrator' : u.standing}, {plural(u.entries, 'entry', 'entries')}, joined {formatDate(u.createdAt)}</span>
            {u.role !== 'admin' && (
              <form method="post" action={`/moderation/user/${u.id}`} class="row">
                {(['new', 'trusted', 'suspended'] as const).filter((s) => s !== u.standing).map((s) => (
                  <button class="quiet" name="standing" value={s}>{{ new: 'Return to new', trusted: 'Mark as trusted', suspended: 'Suspend' }[s]}</button>
                ))}
              </form>
            )}
          </li>
        ))}
      </ul>
      <p class="hint">Trusted writers can send more each week. We still read their work first. If you suspend someone, we sign them out and they cannot sign in again.</p>
    </Panel>
    <Panel title="Recent decisions" note={p.log.length}>
      {p.log.length ? (
        <ul class="lines">{p.log.map((l) => <li>{l.action} {l.type === 'user' ? 'an account' : <a href={`/moderation/${l.type}/${l.targetId}`}>{l.type}</a>}<span class="meta">@{l.admin ?? 'former administrator'}, {formatDate(l.createdAt)}{l.note && `. ${l.note}`}</span></li>)}</ul>
      ) : <p>Nothing yet.</p>}
    </Panel>
    </div>
  </div>
);

export const ReviewView = (p: {
  type: 'passage' | 'junction';
  id: string;
  title: string;
  status: string;
  author: { handle: string; name: string };
  passage: PassageRecord | null;
  junction: JunctionRecord | null;
  issues: Issue[];
  reports: Report[];
  ai: AiCapability;
}) => {
  const doc = p.passage?.doc;
  const fork = p.junction?.fork;
  const stamp = doc?.stamp ?? p.junction!.card.stamp;
  return (
    <div class="column">
      <article class="read">
        <p><a class="quiet" href="/moderation">Back to moderation</a></p>
        <h1>{p.title}</h1>
        <p class="meta"><StampMark stamp={stamp} /> by <a href={`/u/${p.author.handle}`}>{p.author.name}</a>, {doc?.aiDisclosure ?? p.junction!.card.aiDisclosure}. Status: {p.status}.</p>
        {p.reports.map((r) => <p class="notice"><strong>{REPORT_REASONS[r.reason]}.</strong> {r.detail}</p>)}
        <div class="panels">
          <Panel title="Automatic checks" note={p.issues.length || 'Clear'}>{p.issues.length ? <IssueList issues={p.issues} /> : <p>Nothing is missing. Every path has an ending.</p>}</Panel>
          <AiTool ai={p.ai} feature="triage" fields={p.type === 'passage' ? { passage: p.id } : { fork: p.id }} signedIn />
        </div>
        {doc && (
          <>
            <p class="standfirst">{doc.standfirst}</p>
            {doc.junctions.map((j, i) => (
              <section>
                <h2>{`Step ${i + 1}`}{!isAutoTitle(j.title, j.body) && `. ${j.title}`}</h2>
                <Prose md={j.body} citations={doc.citations.length} />
                {!j.choices.length && <p class="hint">The story ends here.</p>}
                <ol>{j.choices.map((x) => <li><p><strong>{x.label}</strong></p><Prose md={x.outcome} citations={doc.citations.length} /></li>)}</ol>
              </section>
            ))}
            <div class="panels"><Sources citations={doc.citations} open /></div>
          </>
        )}
        {p.junction && fork && (
          <>
            {fork.parent && <p>Joined to <a href={`/j/${fork.parent.id}`}>{fork.parent.title}</a></p>}
            <Prose md={p.junction.card.body} citations={fork.citations.length} />
            {forkParts({ body: '', ...fork }).map((x) => <><h2>{x.heading}</h2><Prose md={x.text} citations={fork.citations.length} /></>)}
            {p.junction.choices.map((x) => <><p><strong>{x.label}</strong></p><Prose md={x.outcome} /></>)}
            <div class="panels"><Sources citations={fork.citations} open /></div>
          </>
        )}
      </article>
      <section class="verdict">
        <h2>Your decision</h2>
        <form method="post" action={`/moderation/${p.type}/${p.id}`}>
          <Field label="Note to the author" name="note" rows={4} maxlength={600} hint="You must write a note if you return or hide a story. Be clear and kind." />
          <div class="row">
            {p.status !== 'published' && <button class="btn primary" name="decision" value="publish">Publish</button>}
            {p.status === 'pending' && <button class="btn" name="decision" value="return">Return to author</button>}
            {p.status !== 'hidden' && <button class="quiet danger" name="decision" value="hide">Hide</button>}
          </div>
        </form>
      </section>
    </div>
  );
};

export const ReportView = (p: { type: string; id: string; title: string; error?: string }) => (
  <div class="column task"><div class="task-card">
    <h1>Report a story</h1>
    <p>You are reporting ‘{p.title}’. A person will read your report. You do not need an account, and we do not tell the writer who you are.</p>
    {p.error && <div class="problems" role="alert"><p>{p.error}</p></div>}
    <form method="post" action="/report">
      <input type="hidden" name="type" value={p.type} />
      <input type="hidden" name="id" value={p.id} />
      <Select label="What is wrong?" name="reason" options={Object.entries(REPORT_REASONS)} />
      <Field label="What should we know?" name="detail" rows={4} maxlength={1000} hint="If you can, copy the words that are a problem. Do not include your own personal details." />
      <button class="btn primary">Send report</button>
    </form>
  </div></div>
);
