// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
/**
 * The one place for brand and policy values. The name and base URL can also be overridden
 * at runtime through APP_NAME and APP_BASE_URL, so a rebrand needs no code change.
 */
export const DEFAULT_APP_NAME = 'Crossleaf';
export const TAGLINE = 'Real decisions, one step at a time.';
export const REPOSITORY = 'https://github.com/EvrenPhoenix/crossleaf';

export const LIMITS = {
  /**
   * Lengths in words. Outside the first pair the author is given a hint, and outside the second they are stopped.
   * A step counts its situation and the wording of its choices. An ending may be a single line.
   */
  junctionWords: { min: 40, max: 250, hardMin: 15, hardMax: 320 },
  endingWords: 5,
  forkWords: { min: 60, max: 220, hardMin: 25, hardMax: 280 },
  junctions: { min: 3, max: 12 },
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
  create: { limit: 20, window: DAY },
  /** AI requests by one account, and by one address whoever is signed in, on top of each tool's daily allowance. */
  aiPerAccount: { limit: 30, window: HOUR },
  aiPerAddress: { limit: 60, window: HOUR },
  /** Web searches by the whole site, so that one busy day cannot use up a month's quota. Past it, answers come without the web. */
  webSearch: { limit: 90, window: DAY },
} as const;

const MINUTE = 60_000;
/** Sign-in timings and limits. */
export const AUTH = {
  challengeTtl: 5 * MINUTE,
  grantTtl: 5 * MINUTE,
  recoveryAttempts: 5,
  recoveryLock: 15 * MINUTE,
  passkeys: 10,
  /** A session token is replaced when it is this old. */
  rotateAfter: 15 * MINUTE,
  /** A session ends after this long unused, and after this long however much it is used. */
  sessionIdle: 30 * DAY,
  sessionLife: 90 * DAY,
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
