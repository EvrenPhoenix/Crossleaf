/**
 * Deterministic checks for details that identify real people. These run for everyone, with or without
 * the AI screener, and only ever warn: an author may have good reason to include a public number.
 */
export interface PrivacyHit {
  kind: string;
  sample: string;
}
const PATTERNS: [string, RegExp][] = [
  ['an email address', /[\w.+-]+@[\w-]+\.[\w.-]{2,}/g],
  ['a UK phone number', /(?:\+44\s?\(?0?\)?|\b0)(?:\d[\s-]?){9,10}\b/g],
  ['a full postcode', /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[ABD-HJLNP-UW-Z]{2}\b/g],
  ['a National Insurance number', /\b[A-CEGHJ-PR-TW-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/g],
  ['a vehicle registration', /\b[A-Z]{2}\d{2}\s?[A-Z]{3}\b/g],
];
export function scanPrivacy(text: string): PrivacyHit[] {
  return PATTERNS.flatMap(([kind, re]) => [...text.matchAll(re)].slice(0, 3).map((m) => ({ kind, sample: m[0].trim() })));
}
