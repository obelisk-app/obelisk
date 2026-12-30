import { topHashtags } from '@nostr-wot/data';
/**
 * Public profile viewer - `/p/<name@domain|npub|nprofile|hex>`.
 *
 * The profile half of Obelisk's njump. Server-rendered for the same reason
 * as the note viewer: a shared npub should produce a preview card with the
 * person's name, picture and bio, not a blank shell.
 *
 * The body is the app's own profile component, not a second implementation.
 * This page used to be a static kind-0 card - no notes, no tabs, no
 * pagination - so the profile page was the one place you couldn't read
 * anything the person had written. Everything below the fold (who they
 * follow, what they tag, where they publish) is the same server-rendered
 * context the note viewer builds.
 */

import IntlScope from '@/i18n/IntlScope';
import BridgeRoute from '@/components/common/BridgeRoute';
import MessageZapModal from '@/components/chat/zaps/MessageZapModal';
import RuntimeTranslator from '@/components/i18n/RuntimeTranslator';
import ViewerLogin from '../../viewer/ViewerLogin';
import ViewerSidebar from '../../viewer/ViewerSidebar';
import Container from '@/components/ui/layout/Container';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { noindexMetadata, renderedTitle } from '@/utils/seo/page';
import { localizedPath } from '@/utils/seo/alternates';
import { ogImage } from '@/utils/seo/og';
import Link from '@/components/ui/navigation/Link';
import { serverLocale } from '@/services/server/i18n/locale';
import { resolveProfileAddress } from '@/services/server/viewer/profile-address';
import { Suspense } from 'react';
import Skeleton from '@/components/ui/animations/Skeleton';
import ShootingStars from '@/components/ui/animations/ShootingStars';
import Card from '@/components/ui/layout/Card';
import './profile.css';
import {
  displayNameFor,
  fetchAuthorForViewer,
  fetchAuthorNotes,
} from '@/services/server/viewer/nostr-fetch';
import ProfileSidebar from './ProfileSidebar';
import ProfileViewerClient from './ProfileViewerClient';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';

export const runtime = 'nodejs';

/** Request-specific CSP nonces require a fresh document. */
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/**
 * Someone's Nostr profile: out of search (`noindex, follow`) for the same
 * reason as a note; the card is what the page is for.
 */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const locale = await getLocale();
  const t = await getTranslations({ locale });
  const { id } = await params;
  const target = await resolveProfileAddress(id);
  if (!target) notFound();
  const path = `/p/${target.address ?? id}`;
  const profile = target.pubkey ? await fetchAuthorForViewer(target.pubkey) : null;
  if (!profile) {
    const title = t('seo.profile.notFound');
    return noindexMetadata({ locale, path, title, image: ogImage(t, locale, { page: 'landing' }, renderedTitle(title)) });
  }

  const name = displayNameFor(profile);
  return noindexMetadata({
    locale,
    path,
    // The root layout's template already appends "· Obelisk".
    title: name,
    description: profile.about?.trim().slice(0, 200) || t('seo.profile.onNostr', { name }),
    type: 'profile',
    image: ogImage(t, locale, { live: 'profile', id: target.card ?? id }, renderedTitle(name)),
  });
}

export default async function ProfileViewerPage({ params }: Params) {
  const { t, locale } = await serverLocale();
  const { id } = await params;
  const target = await resolveProfileAddress(id);
  if (!target) notFound();
  const pubkey = target.pubkey;
  const [profile, notes] = pubkey ? await Promise.all([
    fetchAuthorForViewer(pubkey), fetchAuthorNotes(pubkey, { limit: 12 }),
  ]) : [null, []];

  if (!profile || !pubkey) {
    return (
      <Container as="main" width="md" className="px-5 py-32 text-center">
        <Card padding="3xl" radius="2xl">
          <Heading as="h1" variant="article">{t('social.profileViewer.notFound')}</Heading>
          <Text as="p" variant="muted" className="mt-3">{t('social.profileViewer.notFoundHelp')}</Text>
          <Link native href={localizedPath(locale, `/p/${target.address ?? id}`)} variant="button" buttonVariant="pill" size="sm" className="mt-6">
            {t('social.viewer.retry')}
          </Link>
        </Card>
      </Container>
    );
  }

  return (
    <IntlScope scope="viewer">
      <BridgeRoute><ViewerLogin>
        <RuntimeTranslator />
        <MessageZapModal />
        <div aria-hidden="true" className="profile-sky pointer-events-none fixed inset-0">
          <ShootingStars contained />
        </div>
        <Container as="main" width="6xl" className="profile-page relative grid grid-cols-1 items-start gap-6 pb-14 pt-16 text-lc-white sm:px-6 sm:pt-24 max-lg:max-w-3xl lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card surface="black" radius="2xl" padding="none" className="public-profile min-w-0 max-sm:rounded-none max-sm:border-x-0" data-testid="profile-viewer">
            <ProfileViewerClient
              pubkey={pubkey}
              address={target.address}
              notes={structuredClone(notes)}
              initialMeta={profile}
            />
          </Card>
          <ViewerSidebar testId="profile-sidebar">
            <Suspense fallback={<Skeleton className="h-60 rounded-2xl" />}>
              <ProfileSidebar author={profile} hashtags={topHashtags(notes)} />
            </Suspense>
          </ViewerSidebar>
        </Container>
      </ViewerLogin></BridgeRoute>
    </IntlScope>
  );
}
