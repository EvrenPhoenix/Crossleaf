import type { HistoryEntry } from '../db/runs';
import type { PassageSummary } from '../db/passages';
import type { Card } from '../db/junctions';
import { formatDate, stampText } from './text';

/**
 * Email is optional and not wired to a provider yet. `renderDigest` produces the finished plain-text message;
 * sending it needs only an implementation of `Mailer` and a Cron Trigger (see README.md).
 */
export interface Mailer {
  send(message: { to: string; subject: string; text: string }): Promise<void>;
}

export function renderDigest(d: { site: { name: string; origin: string }; name: string; since: number; passages: PassageSummary[]; forks: Card[]; unfinished: HistoryEntry[] }) {
  const { origin, name } = d.site;
  const section = (title: string, lines: string[]) => (lines.length ? [title, '', ...lines, ''] : []);
  const text = [
    `Hello ${d.name},`,
    '',
    `Here is what is new on ${name} since ${formatDate(d.since)}.`,
    '',
    ...section('NEW STORIES', d.passages.flatMap((p) => [`${p.title} (${stampText(p)})`, p.standfirst, `${origin}/p/${p.slug}`, ''])),
    ...section('NEW FORKS', d.forks.flatMap((f) => [`${f.title} (${stampText(f)})`, `${origin}/j/${f.id}`, ''])),
    ...section('STORIES YOU HAVE NOT FINISHED', d.unfinished.map((u) => `${u.title}: ${origin}/p/${u.slug}`)),
    ...(d.passages.length || d.forks.length ? [] : ['There are no new stories this week.', '']),
    `You asked us for this email. To stop it, go to ${origin}/library#digest.`,
  ].join('\n');
  return { subject: `${name}: the week in decisions`, text };
}
