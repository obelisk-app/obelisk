import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { noindexMetadata, renderedTitle } from '@/utils/seo/page';
import { ogImage } from '@/utils/seo/og';
import { encodeRelayShareCode } from '@/utils/relay-url/relay-share-link';
import { parseInviteQuery } from '@/schemas/relay/community-link';
import { DEFAULT_RELAY } from '@/constants/nostr-bridge/relay';
import RelayInviteLanding from './RelayInviteLanding';

/** Request-specific CSP nonces require a fresh document. */
export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ relay?: string | string[] }>;
};

/**
 * A relay invitation link (`docs/features/relay-invites.md`): offers Android
 * or forwards to the Web app on the issuing relay. A doorway, so
 * `noindex`; its card is the relay's live card, which is what a chat preview
 * of the link should show.
 */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const locale = await getLocale();
  const t = await getTranslations({ locale });
  const alias = encodeRelayShareCode(parseInviteQuery(await searchParams) ?? DEFAULT_RELAY);
  const title = t('seo.relayInvite.title');
  const metadata = noindexMetadata({
    locale,
    // Previews may identify the issuer. The credential stays out of og:url.
    path: `/r/${alias}`,
    title,
    description: t('seo.relayInvite.description'),
    image: ogImage(t, locale, { live: 'relay', id: alias }, renderedTitle(title)),
  });
  // The layout's referrer meta tag would override the response header for same-origin requests.
  return { ...metadata, referrer: 'no-referrer' };
}

export default async function Page({ params, searchParams }: Props) {
  const { code } = await params;
  const relay = parseInviteQuery(await searchParams);
  // The root layout already delivers `common`, the only module this page reads.
  return <RelayInviteLanding code={relay ? code : ''} relay={relay ?? DEFAULT_RELAY} />;
}
