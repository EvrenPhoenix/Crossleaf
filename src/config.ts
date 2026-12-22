/**
 * The one place for brand and policy values. The name and base URL can also be overridden
 * at runtime through APP_NAME and APP_BASE_URL, so a rebrand needs no code change.
 */
export const DEFAULT_APP_NAME = 'Crossleaf';
export const TAGLINE = 'Real decisions, walked one Junction at a time.';
export const REPOSITORY = 'https://github.com/EvrenPhoenix/crossleaf';

export const LIMITS = {
  /** Junction length: situation plus choice labels, in words. */
  junctionWords: { min: 120, max: 250, hardMin: 80, hardMax: 320 },
  forkWords: { min: 120, max: 220, hardMin: 60, hardMax: 280 },
  junctions: { min: 4, max: 12 },
  choices: { min: 2, max: 4 },
  forkChoices: { min: 0, max: 2 },
  stateVars: 5,
  pathSteps: 60,
} as const;

const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** Fixed-window limits. Weekly caps are deliberately low while an account is new. */
export const RATES = {
  forksPerWeek: { new: 3, trusted: 12 },
  passagesPerWeek: { new: 1, trusted: 4 },
  register: { limit: 10, window: DAY },
  signInByIp: { limit: 30, window: HOUR / 4 },
  signInByHandle: { limit: 8, window: HOUR / 4 },
  recover: { limit: 5, window: HOUR },
  adminClaim: { limit: 5, window: HOUR },
  report: { limit: 10, window: DAY },
  choose: { limit: 240, window: HOUR },
  save: { limit: 600, window: HOUR },
} as const;

export const SESSION_TTL = 30 * DAY;
export const VISITOR_TTL = 180 * DAY;

export const PILLARS = {
  trades: 'Unseen Jobs & Trades',
  'turning-points': 'Historical & Civic Turning Points',
} as const;
export type Pillar = keyof typeof PILLARS;
