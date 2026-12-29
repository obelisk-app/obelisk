'use client';

import Button from '@/components/ui/buttons/Button';
import BackButton from '@/components/ui/buttons/BackButton';
import { SearchIcon, CloseIcon } from '@/assets/icons';
import { useTranslations } from 'next-intl';
import { useComposeDmScreen } from '@/hooks/shell/mobile/screens/dm/useComposeDmScreen';
import Input from '@/components/ui/forms/Input';
import { ComposeUserRow } from './ComposeUserRow';
import { ComposeRecentRow } from './ComposeRecentRow';
import Heading from '@/components/ui/layout/Heading';

/** The phone new-message screen: a To: field, recent conversations, people search. */
export function ComposeDmScreen({ back, selectPeer }: { back: () => void; selectPeer: (peer: string) => void }) {
  const t = useTranslations();
  const { query, setQuery, recent, results, loading, searching, canNext, next, field, clear } = useComposeDmScreen(selectPeer);

  return (
    <div className="screen compose-dm-screen active" data-screen="compose-dm">
      <div className="compose-dm-header">
        <BackButton className="compose-dm-cancel" onClick={back} />
        <Heading as="h2">{t('dm.newMessage')}</Heading>
        {canNext && <Button
          variant="bare"
          className="compose-dm-next active"
          onClick={next}
        >
          {t('dm.compose.next')}
        </Button>}
      </div>
      <div className="compose-dm-to search-input-wrap">
        <SearchIcon size={null} />
        <Input
          variant="bare"
          autoFocus autoComplete="off" spellCheck={false} autoCorrect="off" autoCapitalize="none"
          ref={field} type="search" inputMode="search" aria-label={t('dm.compose.to')}
          className="compose-dm-to-input"
          placeholder={t('dm.compose.placeholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && <Button variant="bare" className="search-clear" aria-label={t('common.clear')} onClick={clear}><CloseIcon /></Button>}
      </div>
      <div className="compose-dm-body">
        {(searching || recent.length > 0) && <Heading as="h3" className="compose-dm-section">
          {searching ? t('mobile.search.publicPeople') : t('dm.compose.recent')}
        </Heading>}
        {searching && loading && results.length === 0 && <div className="empty-state-desc">{t('shell.search.searching')}</div>}
        {searching && !loading && results.length === 0 && (
          <div className="empty-state-desc">{t('shell.search.noMatches')}</div>
        )}
        {searching && results.map((hit) => (
          <ComposeUserRow key={hit.pubkey} hit={hit} onClick={() => selectPeer(hit.pubkey)} />
        ))}
        {!searching && recent.length === 0 && (
          <div className="empty-state">
            <div className="empty-state-title">{t('dm.compose.noRecent')}</div>
            <div className="empty-state-desc">{t('dm.compose.noRecentDescription')}</div>
          </div>
        )}
        {!searching && recent.map((p) => <ComposeRecentRow key={p} peer={p} onClick={() => selectPeer(p)} />)}
      </div>
    </div>
  );
}
