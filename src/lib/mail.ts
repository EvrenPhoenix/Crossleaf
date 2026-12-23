import type { HistoryEntry } from '../db/runs';
import type { PassageSummary } from '../db/passages';
import type { Card } from '../db/junctions';
import { formatDate, stampText } from './text';

/** The weekly email as plain text. No mail provider is connected yet, so for now readers see it as a preview (see README.md). */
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
