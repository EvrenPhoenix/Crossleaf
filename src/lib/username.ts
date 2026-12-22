/**
 * Username rules, shared by the server and the sign-up page. They match Rank Zero's: 3 to 20 English letters
 * and digits, capitals kept as typed, unique whatever the case. Seeded authors have hyphens in their names,
 * so nobody can register one.
 */
export const USERNAME = { min: 3, max: 20 } as const;

const RESERVED = new Set([
  'admin', 'administrator', 'system', 'crossleaf', 'support', 'help', 'helpdesk', 'mod', 'moderator', 'official', 'staff',
  'security', 'owner', 'founder', 'developer', 'devteam', 'root', 'superuser', 'noreply', 'api', 'auth', 'billing', 'privacy',
  'terms', 'legal', 'status', 'health', 'null', 'undefined', 'none', 'anonymous', 'deleted', 'bot', 'service', 'charter',
  'departed', 'departedauthor', 'editor', 'me', 'you',
]);
const RESERVED_PREFIXES = ['admin', 'official', 'crossleaf', 'support', 'moderator', 'system'];

export type UsernameCode = 'ok' | 'taken' | 'too_short' | 'too_long' | 'invalid_chars' | 'reserved';
export interface UsernameCheck {
  code: UsernameCode;
  message: string;
}

/** `brand` is the site's name, which nobody may take either if the site has been renamed. */
export function checkUsername(name: string, brand = ''): UsernameCheck {
  if (name.length < USERNAME.min) return { code: 'too_short', message: 'Username too short' };
  if (name.length > USERNAME.max) return { code: 'too_long', message: 'Username too long' };
  if (!/^[A-Za-z0-9]+$/.test(name)) return { code: 'invalid_chars', message: 'Letters and numbers only' };
  const lower = name.toLowerCase();
  const house = brand.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (RESERVED.has(lower) || RESERVED_PREFIXES.some((p) => lower.startsWith(p)) || (house.length > 2 && lower.startsWith(house))) {
    return { code: 'reserved', message: 'Username unavailable' };
  }
  return { code: 'ok', message: 'Username available' };
}
