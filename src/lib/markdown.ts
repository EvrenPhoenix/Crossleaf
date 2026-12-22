/**
 * A deliberately small Markdown subset: paragraphs, emphasis, strong, block quotes, lists, web links
 * and numbered citation marks. Input is escaped before any markup is added, so author text can never
 * introduce HTML. There is no support for images, headings or raw HTML by design.
 */
export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function inline(raw: string, citations: number, prefix: string): string {
  let s = escapeHtml(raw);
  // Links are lifted out first so that emphasis marks inside a URL are left alone.
  const held: string[] = [];
  const hold = (html: string) => `\u0001${held.push(html) - 1}\u0002`;
  s = s.replace(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,500})\)/g, (_, label: string, url: string) =>
    hold(`<a href="${url}" rel="noopener nofollow ugc">${label}</a>`),
  );
  s = s.replace(/\[\^(\d{1,2})\]/g, (_, n: string) =>
    Number(n) >= 1 && Number(n) <= citations
      ? hold(`<a class="cite" href="#${prefix}cite-${n}" aria-label="Source ${n}">${n}</a>`)
      : '',
  );
  s = s
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,;:!?])/g, '$1<em>$2</em>');
  return s.replace(/\u0001(\d+)\u0002/g, (_, i: string) => held[Number(i)] ?? '');
}

export function renderMarkdown(md: string, citations = 0, prefix = ''): string {
  // Private markers are removed from the input so that it cannot refer to a held link.
  const clean = md.replace(/[\u0001\u0002]/g, '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return '';
  const run = (s: string) => inline(s, citations, prefix);
  return clean
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n');
      if (lines.every((l) => /^>\s?/.test(l))) {
        return `<blockquote><p>${lines.map((l) => run(l.replace(/^>\s?/, ''))).join('<br>')}</p></blockquote>`;
      }
      if (lines.every((l) => /^[-*]\s+/.test(l))) {
        return `<ul>${lines.map((l) => `<li>${run(l.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
      }
      if (lines.every((l) => /^\d{1,2}\.\s+/.test(l))) {
        return `<ol>${lines.map((l) => `<li>${run(l.replace(/^\d{1,2}\.\s+/, ''))}</li>`).join('')}</ol>`;
      }
      return `<p>${lines.map(run).join('<br>')}</p>`;
    })
    .join('');
}

/** Citation numbers used in a text, for checking against the source list. */
export const citationMarks = (md: string) => [...md.matchAll(/\[\^(\d{1,3})\]/g)].map((m) => Number(m[1]));
