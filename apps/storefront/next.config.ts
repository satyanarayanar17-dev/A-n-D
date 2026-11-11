import type { NextConfig } from 'next';

const config: NextConfig = {
  // A separate build directory lets a second dev server or build run beside the main one.
  distDir: process.env.AD_NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  transpilePackages: ['@angels-demons/catalog'],
  async headers() {
    return [{ source: '/(.*)', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ] }];
  },
};
export default config;
