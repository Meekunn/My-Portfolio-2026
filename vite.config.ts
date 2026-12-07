import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { journalBuild } from './scripts/journal-build'

export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const url = env.SITE_URL ? new URL(env.SITE_URL) : undefined;
  if (url && (url.protocol !== 'https:' || url.href !== url.origin + '/')) {
    throw new Error('SITE_URL must be an HTTPS origin without a path.');
  }
  return {
    plugins: [react(), tailwindcss(), journalBuild(
      url?.origin ?? '',
      command === 'serve' && mode === 'development' && env.JOURNAL_INCLUDE_SAMPLES === 'true',
    )],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
  };
})
