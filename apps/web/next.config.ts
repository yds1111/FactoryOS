import type { NextConfig } from 'next';
const apiOrigin = process.env.FACTORYOS_API_INTERNAL_ORIGIN ?? 'http://127.0.0.1:3001';
if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(apiOrigin)) throw new Error('Local API proxy must use an explicit loopback HTTP port');
const validationSlot = process.env.FACTORYOS_VALIDATION_SLOT;
if (validationSlot && !/^[a-z0-9-]{1,30}$/.test(validationSlot)) throw new Error('Invalid local validation build name');
const config: NextConfig = {
  // Keep validation builds separate from a running local demo.
  distDir: process.env.FACTORYOS_VALIDATION_BUILD === '1'
    ? (validationSlot ? '.next-validation/' + validationSlot : '.next-validation')
    : '.next',
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiOrigin}/:path*` }];
  },
};
export default config;
