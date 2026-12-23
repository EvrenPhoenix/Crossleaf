import { z } from 'zod';
import { defineFeature, HOUSE, webRefs } from '../feature';

/** Tools for readers, and for the people who look after the site. */

export const debrief = defineFeature({
  id: 'debrief',
  version: 2,
  name: 'Path Debrief',
  blurb: 'See what your choices have in common: what you tried to protect, what you gave up and where you differed from most readers. Only you can see it.',
  action: 'Describe my path',
  audience: 'reader',
  maxTokens: 4000,
  effort: 'medium',
  perDay: 10,
  cacheDays: 90,
  schema: z.object({
    pattern: z.string().describe('What this path tended to protect, in two or three sentences'),
    tradeOffs: z.array(z.object({ gained: z.string(), gaveUp: z.string() })),
    divergence: z.string().describe('The most surprising point against other readers, or an empty string'),
    question: z.string().describe('One open question to carry away'),
  }),
  system: `${HOUSE}
Your task: reflect one reader's path through a Passage back to them. Speak to them as 'you'.
Describe choices, not character: no diagnosis, no praise, no score, no advice about their life. Five choices in a story say little about a person, so keep claims modest.
Use only the figures supplied for how others chose. Give two or three trade-offs.`,
});

export const glossary = defineFeature({
  id: 'glossary',
  version: 3,
  name: 'Reading Notes',
  blurb: 'Short, simple explanations of the difficult words in this step.',
  action: 'Explain the difficult words',
  audience: 'reader',
  maxTokens: 3000,
  effort: 'low',
  perDay: 20,
  cacheDays: 60,
  web: true,
  schema: z.object({
    terms: z.array(z.object({ term: z.string(), meaning: z.string(), web: webRefs })),
    context: z.string().describe('One or two sentences of background, or an empty string'),
  }),
  system: `${HOUSE}
Your task: explain up to six terms in this step that a general reader may not know. One plain sentence each.
If a term is a rule, body or practice that may have changed, or one you are not sure of, search the web once or twice first. Common words need no search.
Explain the words, not the story: say nothing about what is really going on here, which choice is better or what happens next. Leave out anything you are not sure of.`,
});

export const meaning = defineFeature({
  id: 'search',
  version: 2,
  name: 'Search by Meaning',
  blurb: 'Finds stories about the same idea, even if they use different words. Normal search works without it.',
  action: 'Search by meaning',
  audience: 'reader',
  maxTokens: 1500,
  effort: 'low',
  perDay: 40,
  cacheDays: 30,
  schema: z.object({ phrases: z.array(z.string()).describe('Up to eight words or two-word phrases likely to appear in relevant entries') }),
  system: `${HOUSE}
Your task: help a full-text search find entries that match the idea behind a query. Offer concrete words an author would really use: synonyms, trades, objects and situations. No explanations.`,
});

export const triage = defineFeature({
  id: 'triage',
  version: 2,
  name: 'Moderation Triage',
  blurb: 'Gives the reviewer a short summary and points out possible problems, such as spam, abuse or the wrong type of story. It never decides.',
  action: 'Summarise for review',
  audience: 'admin',
  maxTokens: 4000,
  effort: 'low',
  perDay: 200,
  cacheDays: 30,
  schema: z.object({
    summary: z.string(),
    priority: z.enum(['routine', 'look closely', 'urgent']),
    signals: z.array(
      z.object({
        kind: z.enum(['likely unedited AI text', 'abuse', 'privacy', 'defamation', 'wrong type of story', 'spam', 'illegal content']),
        evidence: z.string().describe('The words that prompted this'),
        confidence: z.enum(['low', 'medium', 'high']),
      }),
    ),
    questions: z.array(z.string()).describe('What the reviewer should settle before deciding'),
  }),
  system: `${HOUSE}
Your task: brief a human moderator, who alone decides. Report signals with evidence and honest confidence.
Fluent prose is not evidence of machine writing, and neither is English as a second language. Look for generic detail, claims of experience with no specifics, and text that could be about anything.
Use 'urgent' only for illegal content, threats or a private person at risk.`,
});
