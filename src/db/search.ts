import type { Pillar } from '../config';
import { toFtsQuery } from '../lib/search';
import type { Stamp } from '../lib/schema';
import { all, type DB } from './core';

export interface Hit {
  kind: 'passage' | 'junction' | 'fork';
  id: string;
  href: string;
  title: string;
  context: string;
  stamp: Stamp;
  isSeed: boolean;
  /** Plain text with matches wrapped in \u0001 and \u0002. */
  snippet: string;
}
interface Filter {
  stamp?: Stamp;
  pillar?: Pillar;
  limit?: number;
  /** Further phrases from the optional AI search aid. */
  extra?: string[];
}

export async function search(db: DB, input: string, f: Filter = {}): Promise<Hit[]> {
  const match = toFtsQuery(input, f.extra);
  if (!match) return [];
  const args = [match, f.stamp ?? null, f.pillar ?? null, f.limit ?? 20] as const;
  // rank is negative and smaller is better, hence ascending order.
  const [passages, junctions] = await Promise.all([
    all<{ id: string; slug: string; title: string; domain: string; stamp: Stamp; is_seed: number; snippet: string }>(
      db
        .prepare(
          `SELECT p.id, p.slug, p.title, p.domain, p.stamp, p.is_seed, snippet(passage_fts, 1, char(1), char(2), '…', 24) AS snippet
           FROM passage_fts JOIN passages p ON p.seq = passage_fts.rowid
           WHERE passage_fts MATCH ?1 AND p.status = 'published' AND (?2 IS NULL OR p.stamp = ?2) AND (?3 IS NULL OR p.pillar = ?3)
           ORDER BY rank LIMIT ?4`,
        )
        .bind(...args),
    ),
    all<{ id: string; kind: 'passage' | 'fork'; title: string; context: string; stamp: Stamp; is_seed: number; snippet: string }>(
      db
        .prepare(
          `SELECT k.id, k.kind, k.title, COALESCE(k.passage_title, k.domain) AS context, k.stamp, k.is_seed,
                  snippet(junction_fts, 1, char(1), char(2), '…', 24) AS snippet
           FROM junction_fts JOIN junction_cards k ON k.seq = junction_fts.rowid
           WHERE junction_fts MATCH ?1 AND k.status = 'published' AND (?2 IS NULL OR k.stamp = ?2) AND (?3 IS NULL OR k.pillar = ?3)
           ORDER BY rank LIMIT ?4`,
        )
        .bind(...args),
    ),
  ]);
  return [
    ...passages.map((p) => ({ kind: 'passage' as const, id: p.id, href: `/p/${p.slug}`, title: p.title, context: p.domain, stamp: p.stamp, isSeed: !!p.is_seed, snippet: p.snippet })),
    ...junctions.map((j) => ({
      kind: j.kind === 'fork' ? ('fork' as const) : ('junction' as const),
      id: j.id,
      href: `/j/${j.id}`,
      title: j.title,
      context: j.context,
      stamp: j.stamp,
      isSeed: !!j.is_seed,
      snippet: j.snippet,
    })),
  ];
}
