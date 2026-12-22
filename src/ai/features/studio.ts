import { z } from 'zod';
import { defineFeature, HOUSE, webRefs } from '../feature';

/** Tools that sit beside the author. They ask questions and point things out; none rewrites the text. */

const where = z.string().describe('The Junction title or field this concerns');

export const editor = defineFeature({
  id: 'editor',
  version: 1,
  name: 'Editor & Stress-Tester',
  blurb: 'Reads your draft as a sceptical editor would: lopsided choices, missing trade-offs, pacing and length. It asks questions and leaves your wording alone.',
  action: 'Stress-test this draft',
  audience: 'author',
  maxTokens: 6000,
  effort: 'medium',
  perDay: 12,
  cacheDays: 30,
  floor: 'human-edited with AI assistance',
  schema: z.object({
    summary: z.string().describe('Two sentences at most: what works, and the one thing to fix first'),
    notes: z.array(
      z.object({
        where,
        kind: z.enum(['clarity', 'obvious choice', 'missing trade-off', 'pacing', 'length', 'outcome']),
        concern: z.string(),
        question: z.string().describe('A question that helps the author fix it in their own words'),
      }),
    ),
    strongest: z.string().describe('The title of the Junction that works best, and why in a few words'),
  }),
  system: `${HOUSE}
Your task: stress-test a draft before publication. For each Junction ask whether a sensible person could defend every option before knowing the outcome.
Flag choices whose wording gives the answer away, costs that are never mentioned, outcomes that moralise, and passages that drag.
Give at most eight notes, most important first. Do not rewrite sentences.`,
});

export const consistency = defineFeature({
  id: 'consistency',
  version: 2,
  name: 'Logic & Consistency Reviewer',
  blurb: 'The validator already proves there are no dead ends. This reads for sense: constraints that contradict the prose, consequences that do not follow, people who know things too early.',
  action: 'Check the logic',
  audience: 'author',
  maxTokens: 6000,
  effort: 'medium',
  perDay: 12,
  cacheDays: 30,
  floor: 'human-edited with AI assistance',
  schema: z.object({
    timeline: z.array(z.string()).describe('Working, done first: for each Junction, one line on when it happens, who knows what, and any object or fact that has changed since the last'),
    summary: z.string(),
    findings: z.array(
      z.object({
        where,
        severity: z.enum(['breaks the story', 'worth fixing', 'minor']),
        problem: z.string(),
        reason: z.string().describe('The two details that do not fit together'),
      }),
    ),
  }),
  system: `${HOUSE}
Your task: follow every path through the draft and find places where the story contradicts itself.
Fill in the timeline first, then compare its lines with one another: a person cannot use what they have not yet learned, and a thing that has gone cannot still be in use.
Compare the numeric and named constraints, and how each choice changes them, with what the text says. Check order of events, who knows what, and whether each Junction still makes sense from every route that reaches it.
Structural dead ends and loops are checked elsewhere; leave them out.`,
});

export const privacy = defineFeature({
  id: 'privacy',
  version: 1,
  name: 'Privacy & Defamation Screener',
  blurb: 'Looks for private names, identifiable employers, contact details and risky medical, legal or financial claims before anyone else sees them.',
  action: 'Screen for risk',
  audience: 'author',
  maxTokens: 5000,
  effort: 'low',
  perDay: 20,
  cacheDays: 30,
  schema: z.object({
    risk: z.enum(['low', 'medium', 'high']),
    summary: z.string(),
    findings: z.array(
      z.object({
        where,
        excerpt: z.string().describe('The exact words, kept short'),
        kind: z.enum(['private name', 'identifiable person', 'identifiable employer', 'contact detail', 'defamation risk', 'medical claim', 'legal claim', 'financial claim']),
        advice: z.string(),
      }),
    ),
  }),
  system: `${HOUSE}
Your task: screen a draft for harm to real people. Consider jigsaw identification, where several harmless details together point to one person.
Public figures acting in public roles, with sources, are acceptable in DOCUMENTED work. Openly invented people in a SCENARIO are acceptable.
You are not giving legal advice. Suggest removing, generalising or sourcing.`,
});

export const citations = defineFeature({
  id: 'citations',
  version: 2,
  name: 'Citation & Epistemic Checker',
  blurb: 'Matches each factual claim to the sources you have listed, looks for the rest on the web and questions the stamp if the text does not earn it. A LIVED REPORT is never searched for.',
  action: 'Check the sources',
  audience: 'author',
  maxTokens: 7000,
  effort: 'medium',
  perDay: 12,
  cacheDays: 7,
  web: true,
  floor: 'human-edited with AI assistance',
  schema: z.object({
    stampVerdict: z.enum(['fits', 'doubtful', 'does not fit']),
    summary: z.string(),
    claims: z.array(
      z.object({
        where,
        claim: z.string(),
        status: z.enum(['cited', 'found on the web', 'contradicted', 'unclear', 'no source']),
        advice: z.string(),
        web: webRefs,
      }),
    ),
    sourceProblems: z.array(z.string()).describe('Missing dates, vague titles, or sources that are never cited'),
  }),
  system: `${HOUSE}
Your task: judge whether the draft earns its stamp. List only claims that a careful reader would want a source for: dates, numbers, named people, official acts.
You cannot open the sources the author lists. Say 'unclear' when a title alone does not show that it supports the claim.
If you can search the web, look up the two or three claims that matter most and have no source. Say 'found on the web' or 'contradicted' only when a numbered result plainly says so, and give its number. A result is a lead for the author to read, not proof.`,
});

const translatedChoice = z.object({ id: z.string(), label: z.string(), outcome: z.string() });
export const translate = defineFeature({
  id: 'translate',
  version: 1,
  name: 'Translation Drafting',
  blurb: 'Drafts a British English version of a Junction you wrote in another language, for you to correct. Applying it marks the entry ‘translated with AI’.',
  action: 'Draft a translation',
  audience: 'author',
  maxTokens: 6000,
  effort: 'low',
  perDay: 40,
  cacheDays: 30,
  schema: z.object({
    sourceLanguage: z.string().describe('The language detected, in English'),
    title: z.string(),
    body: z.string(),
    choices: z.array(translatedChoice).describe('The same choices, with the same ids in the same order'),
    notes: z.array(z.string()).describe('Terms or idioms the author should check'),
  }),
  system: `${HOUSE}
Your task: translate one Junction into British English. Keep the author's tone, sentence rhythm, Markdown and citation marks such as [^1] exactly. Do not add, soften or explain.
Put anything uncertain in the notes. If the text is already in English, return it unchanged and say so in the notes.`,
});

export const crosslinks = defineFeature({
  id: 'crosslinks',
  version: 1,
  name: 'Cross-Linker',
  blurb: 'Finds Junctions elsewhere in the atlas that this one echoes or argues with, often from an unrelated field, and says why.',
  action: 'Find connections',
  audience: 'reader',
  maxTokens: 4000,
  effort: 'low',
  perDay: 20,
  cacheDays: 7,
  schema: z.object({
    suggestions: z.array(
      z.object({
        id: z.string().describe('The id of a candidate, copied exactly'),
        type: z.enum(['REFERENCES', 'CONTRADICTS', 'FORKS_INTO']),
        reason: z.string().describe('One sentence on what the two decisions share'),
      }),
    ),
  }),
  system: `${HOUSE}
Your task: choose at most four candidates that share the same underlying dilemma as the subject. Prefer a surprising field with the same shape of decision over a shared topic.
Use CONTRADICTS where the candidate's outcome argues against the subject's. Use only ids from the candidate list. Suggest nothing if nothing truly fits.`,
});
