import { z } from 'zod';
import { LEANS } from './labels';

/** Shapes shared by the database layer, the composer in the browser, the seed script and exports. All refuse unknown fields. */

export const STAMPS = ['DOCUMENTED', 'LIVED REPORT', 'SCENARIO'] as const;
export type Stamp = (typeof STAMPS)[number];

export const DISCLOSURES = [
  'human-written',
  'human-edited with AI assistance',
  'translated with AI',
] as const;
export type Disclosure = (typeof DISCLOSURES)[number];

export const EDGE_TYPES = ['LEADS_TO', 'FORKS_INTO', 'CONTRADICTS', 'REFERENCES'] as const;
export type EdgeType = (typeof EDGE_TYPES)[number];
export const FORK_TYPES = ['FORKS_INTO', 'CONTRADICTS', 'REFERENCES'] as const;
export type ForkType = (typeof FORK_TYPES)[number];

const id = z.string().regex(/^[a-z0-9_-]{1,64}$/i);
const text = (max: number) =>
  z
    .string()
    .max(max)
    .transform((s) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''));

const value = z.union([z.number().finite(), z.string().max(40), z.boolean()]);

export const stateVarSchema = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,23}$/),
  label: text(28),
  kind: z.enum(['number', 'text', 'flag']),
  initial: value,
  prefix: text(4).optional(),
  suffix: text(12).optional(),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
});
export type StateVar = z.infer<typeof stateVarSchema>;

export const effectSchema = z.strictObject({ key: z.string().max(24), op: z.enum(['set', 'add']), value });
export type Effect = z.infer<typeof effectSchema>;

export const conditionSchema = z.strictObject({
  key: z.string().max(24),
  op: z.enum(['eq', 'ne', 'gte', 'lte']),
  value,
});
export type Condition = z.infer<typeof conditionSchema>;

export const citationSchema = z.strictObject({
  title: text(240),
  publisher: text(120).default(''),
  url: z
    .string()
    .max(500)
    .refine((u) => u === '' || /^https:\/\/[^\s"<>]+$/i.test(u), 'Must be a web address starting https://')
    .default(''),
  date: text(40).default(''),
});
export type Citation = z.infer<typeof citationSchema>;

export const choiceSchema = z.strictObject({
  id,
  label: text(220),
  outcome: text(1600).default(''),
  next: id.nullable().default(null),
  ending: z.boolean().default(false),
  onRecord: z.boolean().default(false),
  effects: z.array(effectSchema).max(5).default([]),
  requires: z.array(conditionSchema).max(3).default([]),
  leans: z
    .array(z.enum(LEANS.flat()))
    .max(2)
    .refine((x) => LEANS.every((pair) => x.filter((l) => (pair as readonly string[]).includes(l)).length < 2), 'Choose one side of each pair')
    .default([]),
});
export type Choice = z.infer<typeof choiceSchema>;

/** A directional reference to a Junction elsewhere in the atlas. `title` is filled in by the server. */
export const linkSchema = z.strictObject({
  to: id,
  type: z.enum(['REFERENCES', 'CONTRADICTS']),
  title: text(200).default(''),
});
export type Link = z.infer<typeof linkSchema>;

/** One step. A step without choices is an ending. */
export const junctionSchema = z.strictObject({
  id,
  title: text(120),
  body: text(4000),
  choices: z.array(choiceSchema).max(4),
  links: z.array(linkSchema).max(3).default([]),
});
export type JunctionDoc = z.infer<typeof junctionSchema>;

/** Drafts may be incomplete, so this checks shape and size; the validator judges readiness. */
export const passageDocSchema = z.strictObject({
  title: text(120),
  standfirst: text(400).default(''),
  pillar: z.enum(['trades', 'turning-points']),
  domain: text(60).default(''),
  setting: text(80).default(''),
  stamp: z.enum(STAMPS),
  aiDisclosure: z.enum(DISCLOSURES),
  state: z.array(stateVarSchema).max(5).default([]),
  start: id.nullable().default(null),
  citations: z.array(citationSchema).max(30).default([]),
  junctions: z.array(junctionSchema).max(12).default([]),
});
export type PassageDoc = z.infer<typeof passageDocSchema>;

export const forkDocSchema = z.strictObject({
  title: text(120),
  body: text(4000),
  decision: text(1200),
  outcome: text(1600),
  domain: text(60).default(''),
  type: z.enum(FORK_TYPES),
  stamp: z.enum(STAMPS),
  aiDisclosure: z.enum(DISCLOSURES),
  citations: z.array(citationSchema).max(8).default([]),
  choices: z.array(choiceSchema.pick({ id: true, label: true, outcome: true })).max(2).default([]),
  links: z.array(linkSchema).max(2).default([]),
});
export type ForkDoc = z.infer<typeof forkDocSchema>;
