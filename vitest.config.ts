import { readFileSync } from 'node:fs';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import { compile } from './scripts/seed.ts';
import * as content from './seed/content/index.ts';

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations('migrations'),
          TEST_SEED: compile(content),
          TEST_TOKENS: readFileSync('client/styles/tokens.css', 'utf8'),
          TEST_CSS: ['base', 'parts', 'screens', 'motion'].map((name) => readFileSync(`client/styles/${name}.css`, 'utf8')).join('\n'),
          // Tests describe their own environment, whatever a local .dev.vars may contain.
          NVIDIA_API_KEY: '', TAVILY_API_KEY: '', AI_API_KEY: '', AI_PROVIDER: '', AI_BASE_URL: '', AI_MODEL: '', AI_DAILY_TOKEN_CAP: '', ADMIN_BOOTSTRAP_TOKEN: '', RECOVERY_PEPPER: '', APP_BASE_URL: '',
        },
      },
    })),
  ],
  test: { setupFiles: ['./test/setup.ts'] },
});
