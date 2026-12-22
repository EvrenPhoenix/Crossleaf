/** Structured logs. Everything passes through `redact`, so a key or token caught up in an error is never written. */
const SECRETS: [RegExp, string][] = [
  [/\b(?:nvapi|tvly|sk|pk|ghp|github_pat|cfut|cfat)[-_][\w-]{8,}/gi, '[key]'],
  [/\bBearer\s+\S+/gi, 'Bearer [key]'],
  [/[^\s@"']+@[^\s@"']+\.[^\s@"']+/g, '[email]'],
  [/\b[A-Za-z0-9_-]{32,}\b/g, '[token]'],
];
export const redact = (text: string) => SECRETS.reduce((s, [find, put]) => s.replace(find, put), text).slice(0, 300);

export function log(level: 'warn' | 'error', event: string, fields: Record<string, string | number | undefined> = {}): void {
  const safe = Object.entries(fields).map(([k, v]) => [k, typeof v === 'string' ? redact(v) : v]);
  console[level](JSON.stringify({ event, ...Object.fromEntries(safe) }));
}
