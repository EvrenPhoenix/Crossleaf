/**
 * Everything under src/db is the repository layer: SQL lives here and nowhere else, and callers
 * receive plain domain objects. Moving to Postgres would mean rewriting this folder only.
 * D1 rejects explicit transactions, so atomic writes go through db.batch().
 */
export type DB = D1Database;
export type Statement = D1PreparedStatement;

export const all = async <T>(q: Statement) => (await q.all<T>()).results;
export const first = <T>(q: Statement) => q.first<T>();

/** Parses JSON that the application itself stored, falling back rather than failing a page. */
export function json<T>(text: string | null | undefined, fallback: T): T {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
}

export interface Author {
  id: string;
  handle: string;
  name: string;
}
export type Status = 'draft' | 'pending' | 'published' | 'returned' | 'hidden';
