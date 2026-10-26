import type { NextConfig } from 'next';
const config: NextConfig = {
  // Keep validation builds separate from a running local demo.
  distDir: process.env.FACTORYOS_VALIDATION_BUILD === '1' ? '.next-validation' : '.next',
  async rewrites() {
    return [{ source: '/api/:path*', destination: 'http://127.0.0.1:3001/:path*' }];
  },
};
export default config;
