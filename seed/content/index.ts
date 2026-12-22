import { broadStreet } from './broad-street.ts';
import { forks } from './forks.ts';
import type { SeedAuthor, SeedPassage } from './kit.ts';
import { lastSailing } from './last-sailing.ts';
import { listeningStick } from './listening-stick.ts';
import { sixtyDayClock } from './sixty-day-clock.ts';
import { wordsInTheRoom } from './words-in-the-room.ts';

export type { SeedAuthor, SeedFork, SeedPassage } from './kit.ts';
export { forks };
export const passages: SeedPassage[] = [listeningStick, wordsInTheRoom, lastSailing, broadStreet, sixtyDayClock];

const note = 'An illustrative author, invented for the launch seed.';
export const authors: SeedAuthor[] = [
  { id: 'us_seed_night', handle: 'night-notes', name: 'Night Notes', bio: `${note} Writes about work that happens while others sleep.` },
  { id: 'us_seed_words', handle: 'interpreters-table', name: 'The Interpreters’ Table', bio: `${note} Writes about language at work.` },
  { id: 'us_seed_island', handle: 'island-minutes', name: 'Island Minutes', bio: `${note} Writes about small places and public money.` },
  { id: 'us_seed_record', handle: 'record-office', name: 'Record Office', bio: `${note} Works from published sources, and lists them.` },
  { id: 'us_seed_second', handle: 'second-opinion', name: 'Second Opinion', bio: `${note} Disagrees, with reasons.` },
  { id: 'us_seed_shift', handle: 'spare-shift', name: 'Spare Shift', bio: `${note} Has done several jobs and remembers all of them.` },
];
