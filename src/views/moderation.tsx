import type { AiCapability } from '../ai/service';
import type { Card, JunctionRecord } from '../db/junctions';
import { type LogEntry, REPORT_REASONS, type Report, type Week } from '../db/moderation';
import type { PassageRecord, PassageSummary } from '../db/passages';
import type { User } from '../db/users';
import { formatDate, plural } from '../lib/text';
import type { Issue } from '../lib/validator';
import { AiTool } from './ai';
import { Field, Prose, Select, Sources, StampMark } from './parts';
import { IssueList } from './studio';

export const DeskView = (p: { passages: PassageSummary[]; forks: Card[]; reports: Report[]; log: LogEntry[]; users: (User & { entries: number })[]; week: Week; q: string }) => (
  <div class="column">
    <h1>Moderation desk</h1>
    <p class="meta">
      In the last seven days {plural(p.week.readers, 'reader')} began {plural(p.week.started, 'walk')} and finished {p.week.finished}. {plural(p.week.joined, 'person', 'people')} joined.
    </p>
    <section>
      <h2>Reports ({p.reports.length})</h2>
      {p.reports.length ? (
        <ul class="plain">
          {p.reports.map((r) => (
            <li>
              <a href={`/moderation/${r.type}/${r.targetId}`}>{r.title ?? 'A deleted entry'}</a>
              <span class="meta">{REPORT_REASONS[r.reason]}, {formatDate(r.createdAt)}</span>
              {r.detail && <p>{r.detail}</p>}
              <form method="post" action={`/moderation/report/${r.id}`} class="row">
                <button class="button" name="status" value="upheld">Upheld</button>
                <button class="button" name="status" value="dismissed">Dismiss</button>
              </form>
            </li>
          ))}
        </ul>
      ) : <p>No open reports.</p>}
    </section>
    <section>
      <h2>Waiting for review ({p.forks.length + p.passages.length})</h2>
      {p.forks.length + p.passages.length ? (
        <ul class="plain">
          {p.passages.map((x) => <li><a href={`/moderation/passage/${x.id}`}>{x.title}</a><span class="meta">Passage, {x.stamp}, @{x.author.handle}</span></li>)}
          {p.forks.map((x) => <li><a href={`/moderation/junction/${x.id}`}>{x.title}</a><span class="meta">Fork, {x.stamp}, @{x.author.handle}</span></li>)}
        </ul>
      ) : <p>The queue is empty.</p>}
    </section>
    <section>
      <h2>People</h2>
      <form method="get" action="/moderation" class="row"><label>Find a username <input name="q" value={p.q} maxlength={24} /></label><button class="button">Find</button></form>
      <ul class="plain">
        {p.users.map((u) => (
          <li>
            <a href={`/u/${u.handle}`}>@{u.handle}</a>
            <span class="meta">{u.role === 'admin' ? 'Administrator' : u.standing}, {plural(u.entries, 'entry', 'entries')}, joined {formatDate(u.createdAt)}</span>
            {u.role !== 'admin' && (
              <form method="post" action={`/moderation/user/${u.id}`} class="row">
                {(['new', 'trusted', 'suspended'] as const).filter((s) => s !== u.standing).map((s) => (
                  <button class="link" name="standing" value={s}>{{ new: 'Return to new', trusted: 'Mark as trusted', suspended: 'Suspend' }[s]}</button>
                ))}
              </form>
            )}
          </li>
        ))}
      </ul>
      <p class="hint">Trusted authors have a higher weekly allowance. Their work is still reviewed. Suspending someone signs them out and keeps them out.</p>
    </section>
    <section>
      <h2>Recent decisions</h2>
      {p.log.length ? (
        <ul class="plain">{p.log.map((l) => <li>{l.action} <a href={l.type === 'user' ? '#' : `/moderation/${l.type}/${l.targetId}`}>{l.type}</a><span class="meta">@{l.admin ?? 'former administrator'}, {formatDate(l.createdAt)}{l.note && `. ${l.note}`}</span></li>)}</ul>
      ) : <p>Nothing yet.</p>}
    </section>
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
    <div class="studio">
      <article>
        <p class="meta"><a href="/moderation">Moderation desk</a></p>
        <h1>{p.title}</h1>
        <p class="meta"><StampMark stamp={stamp} /> by <a href={`/u/${p.author.handle}`}>{p.author.name}</a>, {doc?.aiDisclosure ?? p.junction!.card.aiDisclosure}. Status: {p.status}.</p>
        {doc && (
          <>
            <p class="standfirst">{doc.standfirst}</p>
            {doc.junctions.map((j) => (
              <section>
                <h2>{j.title}</h2>
                <Prose md={j.body} citations={doc.citations.length} />
                <ol>{j.choices.map((x) => <li><p><strong>{x.label}</strong></p><Prose md={x.outcome} citations={doc.citations.length} /></li>)}</ol>
              </section>
            ))}
            <Sources citations={doc.citations} />
          </>
        )}
        {p.junction && fork && (
          <>
            {fork.parent && <p>{fork.parent.type} <a href={`/j/${fork.parent.id}`}>{fork.parent.title}</a></p>}
            <Prose md={p.junction.card.body} citations={fork.citations.length} />
            <h2>What was decided</h2>
            <Prose md={fork.decision} citations={fork.citations.length} />
            <h2>What happened</h2>
            <Prose md={fork.outcome} citations={fork.citations.length} />
            {p.junction.choices.map((x) => <><p><strong>{x.label}</strong></p><Prose md={x.outcome} /></>)}
            <Sources citations={fork.citations} />
          </>
        )}
      </article>
      <aside>
        {p.reports.map((r) => <p class="notice"><strong>{REPORT_REASONS[r.reason]}.</strong> {r.detail}</p>)}
        <h2>Decide</h2>
        <form method="post" action={`/moderation/${p.type}/${p.id}`}>
          <Field label="Note to the author" name="note" rows={4} maxlength={600} hint="Needed when returning or hiding. Be specific and kind." />
          <div class="row">
            {p.status !== 'published' && <button class="button primary" name="decision" value="publish">Publish</button>}
            {p.status === 'pending' && <button class="button" name="decision" value="return">Return to author</button>}
            {p.status !== 'hidden' && <button class="button danger" name="decision" value="hide">Hide</button>}
          </div>
        </form>
        <h2>Checks</h2>
        {p.issues.length ? <IssueList issues={p.issues} /> : <p>The validator found nothing.</p>}
        <AiTool ai={p.ai} feature="triage" fields={p.type === 'passage' ? { passage: p.id } : { fork: p.id }} signedIn />
      </aside>
    </div>
  );
};

export const ReportView = (p: { type: string; id: string; title: string; error?: string }) => (
  <div class="column narrow">
    <h1>Report an entry</h1>
    <p>About ‘{p.title}’. A person will read this. You do not need an account, and the author is not told who reported it.</p>
    {p.error && <div class="problems" role="alert"><p>{p.error}</p></div>}
    <form method="post" action="/report">
      <input type="hidden" name="type" value={p.type} />
      <input type="hidden" name="id" value={p.id} />
      <Select label="What is wrong?" name="reason" options={Object.entries(REPORT_REASONS)} />
      <Field label="Anything that would help us" name="detail" rows={4} maxlength={1000} hint="Quote the words concerned if you can. Please leave out your own personal details." />
      <button class="button primary">Send report</button>
    </form>
  </div>
);
