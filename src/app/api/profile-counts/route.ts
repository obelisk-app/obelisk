import { profileCounts } from '@/services/server/viewer/profile-reads';

export async function GET(request: Request) {
  const pubkey = new URL(request.url).searchParams.get('pubkey');
  if (!pubkey || !/^[a-f0-9]{64}$/.test(pubkey)) return new Response(null, { status: 400 });
  const counts = await profileCounts(pubkey);
  return Response.json(counts, { headers: {
    'Cache-Control': counts.followers === null || counts.following === null
      ? 'no-store' : 'public, max-age=60, s-maxage=120, stale-while-revalidate=300',
  } });
}
