/**
 * Turns free text into a safe FTS5 expression. Every term is double-quoted, which strips FTS5 of its
 * operators (AND, NEAR, column filters, ^ and -), and the final term becomes a prefix match so that
 * results feel right while typing. The result is still always bound as a parameter.
 */
export function toFtsQuery(input: string, extra: readonly string[] = []): string | null {
  const terms = tokens(input).slice(0, 8);
  if (!terms.length) return null;
  const quoted = terms.map((t, i) => (i === terms.length - 1 && t.length > 1 ? `"${t}"*` : `"${t}"`));
  const base = quoted.join(' ');
  const more = [...new Set(extra.flatMap((e) => tokens(e).slice(0, 3).join(' ')))]
    .filter(Boolean)
    .slice(0, 8)
    .map((t) => `"${t}"`);
  return more.length ? `(${base}) OR ${more.join(' OR ')}` : base;
}

const tokens = (s: string) => s.normalize('NFKC').slice(0, 200).match(/[\p{L}\p{N}]+/gu) ?? [];
