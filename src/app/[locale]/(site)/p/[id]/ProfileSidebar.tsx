import AuthorDetails from '@/components/social/viewer/AuthorDetails';
import { fetchAuthorFollows, fetchAuthorRelays, fetchProfilesForViewer, type ViewerProfile } from '@/services/server/viewer/nostr-fetch';

/** Stream the slower follow-list lookup separately from the profile and posts. */
export default async function ProfileSidebar({ author, hashtags }: { author: ViewerProfile; hashtags: string[] }) {
  const [follows, relays] = await Promise.all([
    fetchAuthorFollows(author.pubkey, 6).then(fetchProfilesForViewer),
    fetchAuthorRelays(author.pubkey),
  ]);
  return <AuthorDetails author={author} notes={[]} hashtags={hashtags} follows={follows} relays={relays} />;
}
