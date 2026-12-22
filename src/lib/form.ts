import { z } from 'zod';
import type { Ctx } from '../context';

/** Something in a request that our own pages would never have sent. */
export class BadRequest extends Error {}

/** The name every form uses for its CSRF token. ./csrf.ts checks it before any route sees the form. */
export const TOKEN_FIELD = 'csrf';

/** A short line of text. Leaving it out is the same as leaving it blank. */
export const line = (max: number) => z.string().max(max).default('');

/**
 * Reads a posted form against an exact shape. A field we did not ask for, a repeated one, a file or anything too
 * long is refused outright. Browsers count a line break as one character but send two, so both sides use one.
 */
export async function readForm<T extends z.ZodRawShape>(c: Ctx, shape: T): Promise<z.output<z.ZodObject<T>>> {
  const raw = await c.req.parseBody({ all: true });
  const fields: Record<string, unknown> = Object.create(null);
  for (const [name, value] of Object.entries(raw)) {
    if (name !== TOKEN_FIELD) fields[name] = typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : value;
  }
  const parsed = z.strictObject(shape).safeParse({ ...fields });
  if (!parsed.success) throw new BadRequest('That form did not arrive as expected, so nothing was changed.');
  return parsed.data as z.output<z.ZodObject<T>>;
}
