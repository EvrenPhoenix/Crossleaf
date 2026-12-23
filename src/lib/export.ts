import type { PassageRecord } from '../db/passages';
import { formatValue, initialState } from './engine';
import { forkParts } from './naming';
import { STAMP_LABEL } from './labels';
import type { ForkDoc, PassageDoc } from './schema';
import { formatDate } from './text';

/** Portable copies of an author's work. The JSON form can be read back by `passageDocSchema` or `forkDocSchema`. */
export const EXPORT_FORMAT = 'crossleaf-export';
export const EXPORT_VERSION = 1;

export const envelope = <T>(kind: 'passage' | 'fork' | 'account', source: string, content: T) => ({
  format: EXPORT_FORMAT,
  version: EXPORT_VERSION,
  kind,
  exportedAt: new Date().toISOString(),
  source,
  licence: 'Copyright remains with the author.',
  content,
});

export interface Meta {
  author: string;
  status: string;
  publishedAt: number | null;
  url: string;
}

const sources = (doc: Pick<PassageDoc, 'citations'>) =>
  doc.citations.length
    ? `\n## Sources\n\n${doc.citations
        .map((c, i) => `[^${i + 1}]: ${[c.title, c.publisher, c.date].filter(Boolean).join(', ')}${c.url ? ` <${c.url}>` : ''}`)
        .join('\n')}\n`
    : '';

const header = (title: string, m: Meta, extra: [string, string][]) =>
  [
    `# ${title}`,
    '',
    ...([
      ['Author', m.author],
      ...extra,
      ['Status', m.status + (m.publishedAt ? `, ${formatDate(m.publishedAt)}` : '')],
      ['Link', m.url],
    ] as [string, string][])
      .filter(([, v]) => v)
      .map(([k, v]) => `- ${k}: ${v}`),
    '',
  ].join('\n');

export function passageToMarkdown(doc: PassageDoc, meta: Meta): string {
  const name = (id: string | null) => doc.junctions.find((j) => j.id === id)?.title || 'nowhere yet';
  const start = initialState(doc.state);
  const parts = [
    header(doc.title, meta, [['Type of story', STAMP_LABEL[doc.stamp]], ['How it was written', doc.aiDisclosure], ['Topic', doc.domain], ['Setting', doc.setting]]),
    `*${doc.standfirst}*\n`,
  ];
  if (doc.state.length) {
    parts.push(`## Constraints\n\n${doc.state.map((v) => `- ${v.label}: ${formatValue(v, start[v.key])}`).join('\n')}\n`);
  }
  doc.junctions.forEach((j, i) => {
    parts.push(`## ${i + 1}. ${j.title}${j.id === doc.start ? ' (opening)' : ''}\n\n${j.body}\n${j.choices.length ? '' : '\n(Ending)\n'}`);
    j.choices.forEach((c, n) => {
      const effects = c.effects
        .map((e) => {
          const v = doc.state.find((x) => x.key === e.key);
          if (!v) return '';
          return e.op === 'add' ? `${v.label} ${Number(e.value) < 0 ? '−' : '+'}${Math.abs(Number(e.value))}` : `${v.label} becomes ${formatValue(v, e.value)}`;
        })
        .filter(Boolean);
      const notes = [c.ending ? 'Ending' : `Leads to ‘${name(c.next)}’`, ...effects, c.onRecord ? 'What really happened' : ''].filter(Boolean);
      parts.push(`### Choice ${n + 1}: ${c.label}\n\n${c.outcome}\n\n(${notes.join('; ')})\n`);
    });
  });
  return `${parts.join('\n')}${sources(doc)}`;
}

export function forkToMarkdown(doc: ForkDoc, meta: Meta, parentTitle?: string): string {
  const relation = { FORKS_INTO: 'Branches off', CONTRADICTS: 'Disagrees with', REFERENCES: 'Mentions' }[doc.type];
  return [
    header(doc.title, meta, [['Type of story', STAMP_LABEL[doc.stamp]], ['How it was written', doc.aiDisclosure], ['Topic', doc.domain], [relation, parentTitle ?? '']]),
    ...forkParts(doc).map((p) => `${p.heading ? `## ${p.heading}\n\n` : ''}${p.text}\n`),
    ...doc.choices.map((c, i) => `### Next choice ${i + 1}: ${c.label}\n\n${c.outcome}\n`),
    sources(doc),
  ].join('\n');
}

export const passageMeta = (p: PassageRecord, origin: string): Meta => ({
  author: `${p.author.name} (@${p.author.handle})`,
  status: p.status,
  publishedAt: p.publishedAt,
  url: `${origin}/p/${p.slug}`,
});
