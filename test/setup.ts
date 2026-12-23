import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach } from 'vitest';
import { seed } from './helpers';

/** Every test starts from the migrated and seeded database that a new deployment would have. */
beforeEach(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await seed();
  // Storage is shared within a file, so whatever the last test wrote is cleared.
  await env.DB.batch(
    [
      'DELETE FROM users WHERE is_seed = 0', 'DELETE FROM first_picks', 'DELETE FROM runs', 'DELETE FROM finishes', 'DELETE FROM follows', 'DELETE FROM editions', 'DELETE FROM visitors', 'DELETE FROM rate_limits',
      'DELETE FROM reports', 'DELETE FROM moderation_log', 'DELETE FROM ai_cache', 'DELETE FROM ai_usage', 'DELETE FROM auth_challenges',
    ].map((q) => env.DB.prepare(q)),
  );
});
