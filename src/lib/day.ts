import { DAY } from '../config';

/** The calendar behind the daily edition. Everyone gets a new story at the same moment: midnight in London. */
const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
const hour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: 'numeric', hourCycle: 'h23' });

/** Days since 1 January 1970, by the date in London. */
export const londonDay = (ms: number) => Date.parse(parts.format(ms)) / DAY;

/** The moment the next London day begins. In summer that is 23:00 the evening before by UTC. */
export function nextMidnight(ms: number): number {
  const utc = (londonDay(ms) + 1) * DAY;
  return utc - Number(hour.format(utc)) * (DAY / 24);
}

/** The site opened on 22 December 2026, which makes that day's story edition 1. */
const FIRST_DAY = Date.parse('2026-12-22') / DAY;
/** An edition as it is printed: #014. */
export const editionNumber = (day: number) => `#${String(day - FIRST_DAY + 1).padStart(3, '0')}`;

/**
 * Days read in a row, ending today or yesterday. One missed day in any seven is a rest and breaks nothing, and today
 * is never held against anyone before it is over.
 */
export function rhythm(days: ReadonlySet<number>, today: number): number {
  let count = 0;
  let rested: number | null = null;
  for (let day = days.has(today) ? today : today - 1; ; day--) {
    if (days.has(day)) count++;
    else if (rested === null || rested - day >= 7) rested = day;
    else return count;
  }
}
