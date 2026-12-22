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
  adminClaim: { limit: 5, window: HOUR },
  report: { limit: 10, window: DAY },
  choose: { limit: 240, window: HOUR },
  save: { limit: 600, window: HOUR },
} as const;

const MINUTE = 60_000;
/** Sign-in timings and limits, the same as Rank Zero's. */
export const AUTH = {
  challengeTtl: 5 * MINUTE,
  grantTtl: 5 * MINUTE,
  recoveryAttempts: 5,
  recoveryLock: 15 * MINUTE,
  passkeys: 10,
  /** A session token is replaced when it is this old, and the session lasts this long after the last time. */
  rotateAfter: 15 * MINUTE,
  sessionTtl: 60 * DAY,
  /** Requests already on their way with the old token are let through for this long. */
  overlap: MINUTE,
  /** If the reply carrying a new token never arrived, the old one can fetch another for this long. */
  lostReply: DAY,
} as const;
export const VISITOR_TTL = 180 * DAY;

export const PILLARS = {
  trades: 'Unseen Jobs & Trades',
  'turning-points': 'Historical & Civic Turning Points',
} as const;
export type Pillar = keyof typeof PILLARS;
