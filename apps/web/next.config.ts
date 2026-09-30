import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  experimental: {
    externalDir: true,
  },
  webpack(config) {
    // The Vite source uses NodeNext-style `.js` specifiers for TypeScript
    // modules. Preserve those imports while the files are moved to App Router.
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js'],
    };
    return config;
  },
};

export default nextConfig;
