import { vendureDashboardPlugin } from '@vendure/dashboard/vite';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defineConfig } from 'vite';

const directory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: '/dashboard',
  server: { host: '127.0.0.1', port: 3002, strictPort: true },
  preview: { host: '127.0.0.1', port: 3002, strictPort: true },
  build: { outDir: path.join(directory, 'build/dashboard'), emptyOutDir: true },
  plugins: [vendureDashboardPlugin({
    vendureConfigPath: pathToFileURL(path.join(directory, 'src/vendure-config.ts')),
    api: { host: 'http://127.0.0.1', port: 3001 },
    gqlOutputPath: path.join(directory, 'src/gql'),
  })],
  resolve: { alias: { '@/gql': path.join(directory, 'src/gql/graphql.ts') } },
});
