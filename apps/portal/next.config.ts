import type { NextConfig } from 'next';
import path from 'node:path';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  // The browser only ever talks to this app; /api is proxied to the NestJS API so
  // the session cookie stays first-party and no CORS is needed.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${process.env.API_INTERNAL_URL ?? 'http://localhost:4100'}/api/:path*` }];
  },
  poweredByHeader: false,
  // Production image ships only the traced files (see apps/portal/Dockerfile.prod).
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '../..'),
  devIndicators: false,
};

export default withNextIntl(nextConfig);
