/**
 * The text of each live preview card, in the URL's language: the
 * relay-content viewers (a note, a profile, a hashtag) from the relays, cut
 * to fit, and a relay share link from its code. When the relays do not
 * answer, the card still renders with what the URL says, so a preview never
 * breaks, and says so (`found: false`), so it is not cached for long. The site pages' cards are drawn ahead of time from their `seo`
 * copy (`pageCardProps`, `npm run snap-og`).
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getTranslations } from 'next-intl/server';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n';
import { parseIdentifier } from '@/services/social/identifier';
import { renderModeFor } from '@/services/social/kinds';
import { displayNameFor, fetchAuthorForViewer, fetchEventForViewer, type ViewerProfile } from '@/services/server/viewer/nostr-fetch';
import { buildNotePreview, notePreviewLabels } from '@/services/server/viewer/note-preview';
import { resolveProfileAddress } from '@/services/server/viewer/profile-address';
import { NIP05_RE } from '@/constants/identity/user-search';
import { cardFooter, type LiveCard, type OgCardProps, type ProfileCardProps } from '@/utils/seo/cards';
import { shortNpubLabel } from '@/utils/identity/short-npub';
import { cardPicture } from './card-picture';
import { BRANDED_RELAYS } from '@/constants/seo/relay';
import { decodeRelayShareCode } from '@/utils/relay-url/relay-share-link';
import { excerpt } from '@/utils/seo/og';
import { hashtagFromSegment } from '@/utils/social/hashtag-segment';

/** The relays returned a profile with something in it (an empty one is what a miss parses to). */
function known(profile: ViewerProfile | null): boolean {
  return Boolean(profile && (profile.name || profile.displayName || profile.about || profile.picture));
}

async function setup(raw: string) {
  const locale: Locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  return { locale, t: await getTranslations({ locale }) };
}

export async function noteCard(raw: string, id: string): Promise<LiveCard<OgCardProps>> {
  const { locale, t } = await setup(raw);
  const target = parseIdentifier(id);
  const note = target ? await fetchEventForViewer(target).catch(() => null) : null;
  const footer = cardFooter(locale, '/notes');
  if (!note) return {
    props: { icon: 'note', label: t('seo.card.label.note'), title: t('seo.notes.notFound'), subtitle: '', detail: '', footer },
    found: false,
  };

  // The post supplies the headline. Author lookup and the single bounded
  // image download can run together even on a cold preview request.
  const fallback = shortNpubLabel(note.pubkey);
  const preview = buildNotePreview(note, fallback, notePreviewLabels(t));
  const [author, picture] = await Promise.all([
    fetchAuthorForViewer(note.pubkey).catch(() => null),
    preview.image ? cardPicture(preview.image) : null,
  ]);
  const byline = author?.displayName?.trim() || author?.name?.trim() || fallback;
  const mode = renderModeFor(note.kind);
  const label = mode === 'video' || mode === 'picture' ? mode : preview.isArticle ? 'article' : 'note';
  const title = preview.isArticle ? preview.title : preview.description;
  const summary = preview.isArticle && !preview.description.startsWith(title.replace(/…$/, '')) ? preview.description : '';
  const props: OgCardProps = {
    icon: 'note', picture, footer, detail: excerpt(byline, 32),
    label: t(`seo.card.label.${label}`),
    title: excerpt(title, 160), subtitle: excerpt(summary, 98),
  };
  return { props, found: known(author) && (!preview.image || !!picture) };
}

export async function profileCard(raw: string, id: string): Promise<LiveCard<ProfileCardProps>> {
  const { locale, t } = await setup(raw);
  const target = parseIdentifier(id);
  const profile = target?.kind === 'profile' ? await fetchAuthorForViewer(target.pubkey).catch(() => null) : null;
  const source = profile?.picture?.trim();
  // The author can put any address in kind 0. Check its domain against
  // the key in the card URL while the portrait is downloading.
  const claim = profile?.nip05?.trim();
  const address = claim && !claim.includes('@') ? `_@${claim}` : claim;
  const [picture, binding] = await Promise.all([
    source ? cardPicture(source) : null,
    address && NIP05_RE.test(address) ? resolveProfileAddress(address, 3000) : null,
  ]);
  const pubkey = target?.kind === 'profile' ? target.pubkey : null;
  const verified = pubkey && binding?.pubkey === pubkey ? binding.address?.replace(/^_@/, '') : null;
  const name = profile?.displayName?.trim() || profile?.name?.trim() || verified?.split('@')[0]
    || (profile ? displayNameFor(profile) : t('seo.profile.notFound'));
  const title = excerpt(name, 48);
  const props: ProfileCardProps = {
    label: t('seo.card.label.profile'),
    title, picture,
    titleSize: title.length <= 12 ? 90 : title.length <= 26 ? 72 : 56,
    initial: Array.from(title)[0]?.toLocaleUpperCase(locale) || '?',
    identity: verified || (pubkey ? shortNpubLabel(pubkey) : ''),
    subtitle: excerpt(profile?.about?.trim() || '', 80),
    footer: cardFooter(locale, '/'),
  };
  return { props, found: (known(profile) || !!verified) && (!source || !!picture) && (!address || !!binding?.pubkey) };
}

/** A hashtag's card needs no relay: it is always complete. */
export async function tagCard(raw: string, segment: string): Promise<LiveCard<OgCardProps>> {
  const { locale, t } = await setup(raw);
  const tag = hashtagFromSegment(segment);
  const props: OgCardProps = {
    label: t('seo.card.label.tag'),
    title: tag ? `#${tag}` : t('seo.tag.notFound'),
    subtitle: tag ? t('seo.tag.subtitle') : '',
    detail: t('marketing.hero.eyebrow'),
    footer: cardFooter(locale, tag && tag.length <= 12 ? `/t/${tag}` : '/'),
    icon: 'tag',
  };
  return { props, found: true };
}

/** A relay share link's card: a branded relay's name, line and logo, else the generic relay card. */
export async function relayCard(raw: string, code: string): Promise<LiveCard<OgCardProps>> {
  const { locale, t } = await setup(raw);
  const relayUrl = decodeRelayShareCode(code);
  const brand = relayUrl ? BRANDED_RELAYS[relayUrl] : undefined;
  const logo = brand ? await logoDataUri(brand.logoFile) : null;
  const props: OgCardProps = {
    icon: 'relay', picture: logo, label: t('seo.card.label.relay'),
    title: brand?.name ?? t('seo.relay.fallbackTitle'),
    subtitle: t('seo.relay.ogTagline'),
    detail: brand ? t(`seo.relay.${brand.key}.ogSubtitle`) : t('seo.relay.fallbackSubtitle'),
    footer: cardFooter(locale, '/'),
  };
  // A branded relay whose logo could not be read is not the finished card.
  return { props, found: !brand || logo !== null };
}

/** A logo under `public/` as a data URI the image renderer can draw; none when it cannot be read. */
async function logoDataUri(file: string): Promise<string | null> {
  try {
    const buf = await readFile(path.join(process.cwd(), 'public', file));
    return `data:image/png;base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}
