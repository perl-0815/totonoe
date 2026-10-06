import type { ProviderStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  // BYOK is selected per request. No server key or key-derived state is ever returned.
  const status: ProviderStatus = { configured: false, provider: 'byok', model: '' };
  return Response.json(status, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
