import type { NextConfig } from 'next';

function backendOrigin(): string {
  const configured = process.env.BACKEND_URL?.trim() ?? '';
  if (configured === '') {
    throw new Error(
      'BACKEND_URL is required to rewrite the public /api routes.',
    );
  }
  return configured.replace(/\/$/, '');
}

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  async rewrites() {
    const backend = backendOrigin();
    const routes = [
      '/api/origins',
      '/api/destinations',
      '/api/trips',
      '/api/trips/:tripId',
      '/api/web/purchases',
      '/api/purchases/:folio',
    ];
    return routes.map((source) => ({
      source,
      destination: `${backend}${source}`,
    }));
  },
};

export default nextConfig;
