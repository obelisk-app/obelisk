'use client';

import Button from '@/components/ui/buttons/Button';
import UserAvatar from '@/components/ui/media/UserAvatar';
import { shortHost } from '@/utils/relay-url/url-host';
import { useCurrentRelayUrl, type JsGroup } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';
import { useSearchScreen } from '@/hooks/shell/mobile/screens/search/useSearchScreen';
import { useTranslations } from 'next-intl';
import Input from '@/components/ui/forms/Input';
import BackButton from '@/components/ui/buttons/BackButton';
import { SearchResultRow } from '../../../search/SearchResultRow';
import { UsersSection } from '../../../search/UsersSection';
import { CloseIcon, GlobeIcon, HashIcon, ImageIcon, SearchIcon, ServerIcon, UserIcon } from '@/assets/icons';

/**
 * Phone skin of relay search. The search itself (grammar, debounce, race
 * guard, NIP-11 probe) is `useRelaySearch`, shared with the desktop
 * `SearchBar`; this file owns the mobile chrome.
 *
 * Previously this screen searched joined channel names only while its
 * placeholder and aria-label promised messages and people, and its filter
 * chips were decorative: they set local state no query ever read. They
 * insert real grammar into the input now.
 */
export function SearchScreen({
  back,
  selectGroup,
  openProfile,
}: {
  back: () => void;
  selectGroup: (groupId: string, kind: JsGroup['kind']) => void;
  openProfile: (pubkey: string) => void;
}) {
  const t = useTranslations();
  const relay = useCurrentRelayUrl();
  const myPubkey = useMyPubkey();
  const { search, inputRef, empty, showChannels, nothingAtAll, addToken, openHit, onKeyDown, suggestions, pickPerson, picking,
    findingPeople, findPeople, showAll, text, setText } = useSearchScreen({ back, selectGroup });

  return (
    <div className="screen search-screen active" data-screen="search">
      <div className="search-header">
        <BackButton onClick={back} />
        <div className="search-input-wrap">
          <SearchIcon size={null} />
          <Input
            variant="bare"
            ref={inputRef}
            type="search"
            name="obelisk-mobile-search"
            aria-label={t(findingPeople ? 'mobile.search.publicPeople' : 'mobile.search.aria')}
            inputMode="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t(findingPeople ? 'dm.compose.placeholder' : 'mobile.search.placeholder')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            autoFocus
          />
          {text && <Button variant="bare" className="search-clear" aria-label={t('common.clear')} onClick={() => setText('')}><CloseIcon /></Button>}
        </div>
      </div>
      <div className="search-context-pill">
        {findingPeople ? <GlobeIcon /> : <ServerIcon />}
        <span className="truncate">{findingPeople ? t('mobile.search.publicPeople') : shortHost(relay)}</span>
      </div>
      <div className="search-filter-chips" data-no-swipe role="group" aria-label={t('shell.search.filters.title')}>
        <Button variant="bare" className="search-chip" aria-pressed={!findingPeople && !search.raw} onClick={showAll} data-testid="mobile-search-chip-all">{t('mobile.search.all')}</Button>
        <Button variant="bare" className="search-chip" aria-pressed={findingPeople} onClick={findPeople} data-testid="mobile-search-chip-people"><GlobeIcon />{t('social.searchPeople')}</Button>
        <Button variant="bare" className="search-chip" onClick={() => addToken('from:')} data-testid="mobile-search-chip-from"><UserIcon />{t('mobile.search.author')}</Button>
        <Button variant="bare" className="search-chip" onClick={() => addToken('in:')} data-testid="mobile-search-chip-in"><HashIcon />{t('shell.search.channels')}</Button>
        {myPubkey && (
          <Button variant="bare" className="search-chip" onClick={() => addToken(`mentions:${myPubkey}`)} data-testid="mobile-search-chip-mentions">{t('mobile.search.mentionsMe')}</Button>
        )}
        <Button variant="bare" className="search-chip" onClick={() => addToken('has:image')} data-testid="mobile-search-chip-has"><ImageIcon />{t('mobile.search.images')}</Button>
      </div>

      {findingPeople ? <div className="search-body">
        {text.trim().length >= 2
          ? <UsersSection query={text} t={t} onPreviewUser={openProfile} />
          : <div className="search-empty">{t('mobile.search.peopleHelp')}</div>}
      </div> : <div className="search-body">
        {picking && <div className="search-section-label">{t('shell.search.users')}</div>}
        {suggestions.map(person => (
          <Button key={person.pubkey} variant="bare" className="ch-row" data-testid="mobile-search-person" onClick={() => pickPerson(person.pubkey)}>
            <UserAvatar pubkey={person.pubkey} name={person.displayName} size={9} picture={person.picture} />
            <span className="flex min-w-0 flex-col text-left">
              <span className="truncate">{person.displayName}</span>
              {person.label !== person.displayName && <span className="truncate text-xs text-lc-muted">{person.label}</span>}
            </span>
          </Button>
        ))}
        {picking && !suggestions.length && !search.parsed.unresolved.length && <div className="search-empty">{t('shell.search.noMatches')}</div>}
        {!suggestions.length && search.parsed.unresolved.length > 0 && (
          <div className="search-empty" data-testid="mobile-search-unresolved">
            {search.parsed.unresolved.map((u) => (
              <div key={`${u.key}:${u.value}`}>
                {t('shell.search.unresolved', { token: `${u.key}:${u.value}` })}
              </div>
            ))}
          </div>
        )}
        {!search.relaySearchable && !empty && (
          <div className="search-empty" data-testid="mobile-search-no-nip50">{t('shell.search.noNip50')}</div>
        )}

        {showChannels && <div className="search-section-label">{t('shell.search.channels')}</div>}
        {showChannels && search.channelMatches.map((g) => (
          <Button variant="bare" key={g.id} className="ch-row" onClick={() => selectGroup(g.id, g.kind)}>
            <span className="ch-icon"><HashIcon /></span>
            <span className="ch-name">{g.name ?? g.id.slice(0, 8)}</span>
          </Button>
        ))}

        {!empty && (
          <>
            <div className="search-section-label">
              {search.busy
                ? t('shell.search.messagesSearching')
                : t('shell.search.messagesHeader', { count: String(search.results.length) })}
            </div>
            {search.error && <div className="search-empty" data-testid="mobile-search-error">{search.error}</div>}
            {search.results.map((h) => (
              <SearchResultRow key={h.id} msg={h} terms={search.parsed.terms} t={t}
                groupName={h.groupId ? search.groupById.get(h.groupId)?.name ?? null : null} onJump={() => openHit(h)} />
            ))}
            {!search.busy && !search.error && search.results.length === 0 && (
              <div className="search-empty" data-testid="mobile-search-no-matches">
                {t('shell.search.noMatches')}
              </div>
            )}
            {search.results.length > 0 && search.partial && search.loadMore && (
              <Button
                variant="bare"
                type="button"
                className="ch-row"
                onClick={search.loadMore}
                disabled={search.loadingMore}
                data-testid="mobile-search-load-more"
              >
                <span className="ch-name">{search.loadingMore ? t('shell.search.searching') : t('shell.search.loadMore')}</span>
              </Button>
            )}
          </>
        )}

        {empty && nothingAtAll && (
          <div className="search-empty">
            <div className="search-empty-mark">
              <SearchIcon size={null} strokeWidth={1.5} />
            </div>
            {t('mobile.search.channelsHelp')}<br />{t('mobile.search.serverSideHelp')}
          </div>
        )}
      </div>}
    </div>
  );
}
