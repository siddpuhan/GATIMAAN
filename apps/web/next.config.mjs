import process from 'node:process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
/** @type {import('next').NextConfig} */
const config = {
  transpilePackages: ['@gatimaan/shared'],
  typescript: { tsconfigPath: 'tsconfig.next.json' },
  env: {
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL || process.env.VITE_API_BASE_URL || 'http://localhost:8000',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY || '',
  },
  webpack(config) {
    config.resolve.alias['@gatimaan/shared'] = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../packages/shared/src/index.ts');
    config.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'], '.mjs': ['.mts', '.mjs'] };
    return config;
  },
};
export default config;

