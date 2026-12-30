/** This endpoint is outside locale routing. Only the distribution signer can be approved. */
export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const host = request.headers.get('host')?.toLowerCase();
  const production = host === 'obelisk.ar' && process.env.NEXT_PUBLIC_OBELISK_STAGING !== '1';
  const fingerprint = process.env.OBELISK_COMMUNITIES_RELEASE_SHA256?.trim().toUpperCase();
  const enabled = production && fingerprint && /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fingerprint);
  return Response.json(enabled ? [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app', package_name: 'ar.obelisk.communities',
      sha256_cert_fingerprints: [fingerprint],
    },
  }] : [], { headers: { 'Cache-Control': 'no-store' } });
}
