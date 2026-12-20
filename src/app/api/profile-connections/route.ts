import { profileConnections } from '@/services/server/viewer/profile-connections';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const pubkey = params.get('pubkey');
  const list = params.get('list');
  const raw = params.get('cursor') ?? '0';
  if (!pubkey || !/^[a-f0-9]{64}$/.test(pubkey) || !/^\d{1,10}$/.test(raw) ||
    (list !== 'followers' && list !== 'following')) return new Response(null, { status: 400 });
  const page = await profileConnections(pubkey, list, Number(raw));
  if (!page) return new Response(null, { status: 503 });
  return Response.json(page, { headers: {
    'Cache-Control': page.people.length ? 'public, max-age=60, s-maxage=120' : 'no-store',
  } });
}
