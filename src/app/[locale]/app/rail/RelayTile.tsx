'use client';

import Text from '@/components/ui/layout/Text';
import Button from '@/components/ui/buttons/Button';
import HintDot from '@/components/hints/HintDot';
import { useTranslations } from 'next-intl';
import { useRelayTile } from '@/hooks/shell/rail/useRelayTile';
import type { useServerRail } from '@/hooks/shell/rail/useServerRail';
import { MenuDivider, MenuItem } from '@/components/ui/overlays/menu';
import PopoverPanel from '@/components/ui/overlays/PopoverPanel';
import { ArrowDownIcon, ArrowUpIcon, CheckCircleIcon, CheckIcon, LinkIcon, ServerIcon, TrashIcon } from '@/assets/icons';
import RemoteImage from '@/components/ui/media/RemoteImage';

/** One configured relay: its icon (or letter), unread markers and right-click menu. */
export function RelayTile({
  url,
  active,
  onClick,
  onRemove,
  order,
  hint,
}: {
  url: string;
  active: boolean;
  onClick: () => void;
  onRemove: () => void;
  order?: ReturnType<ReturnType<typeof useServerRail>['tileOrder']>;
  hint?: string;
}) {
  const t = useTranslations();
  const {
    anchor, panelRef, onKeyDown,
    menu, openMenu, closeMenu, switchTo, markRead, remove, move, copied, copyShareLink,
    showHighlight, backgroundUnread, icon, onIconError, initials, accent,
  } = useRelayTile(url, active, { onClick, onRemove });
  return (
    <div className="relative">
      {order?.marker && <span className={`pointer-events-none absolute -inset-x-1 h-0.5 rounded-full bg-lc-green ${order.marker === 'above' ? '-top-1' : '-bottom-1'}`} />}
      {hint && <HintDot hintId={hint} />}
      <span
        className={
          'absolute -left-3 top-1/2 h-8 w-1 -translate-y-1/2 rounded-r bg-lc-green transition-all ' +
          (active ? 'opacity-100' : 'opacity-0 group-hover/tile:opacity-50')
        }
      />
      <Button
        ref={anchor}
        {...order?.handlers}
        variant="bare"
        onClick={onClick}
        onContextMenu={openMenu}
        onKeyDown={onKeyDown}
        aria-haspopup="menu"
        aria-expanded={menu}
        title={url}
        aria-label={url}
        {...(hint ? { 'data-tour': hint } : {})}
        style={{
          background: active && !icon ? accent : undefined,
          color: active ? '#0a0a0a' : '#fff',
        }}
        className={
          'group/tile relative flex h-12 w-12 select-none items-center justify-center overflow-hidden rounded-2xl font-bold text-base ring-1 transition-all duration-150 hover:rounded-xl [&>*]:pointer-events-none ' +
          (active
            ? 'ring-lc-green'
            : 'bg-lc-card text-lc-white ring-lc-border hover:rounded-xl')
        }
      >
        {!active && !icon && (
          <span
            aria-hidden="true"
            style={{ background: accent }}
            className="pointer-events-none absolute inset-0 rounded-2xl opacity-30 transition-opacity duration-150 group-hover/tile:opacity-60 group-hover/tile:rounded-xl"
          />
        )}
        {icon ? (
          <RemoteImage
            src={icon}
            alt=""
            onError={onIconError}
            className="relative h-full w-full object-cover"
          />
        ) : (
          <span className="relative">{initials}</span>
        )}
      </Button>
      {backgroundUnread > 0 && (
        <span
          aria-label={t('shell.rail.backgroundUnread', { count: String(backgroundUnread) })}
          title={t('shell.rail.backgroundUnread', { count: String(backgroundUnread) })}
          data-testid="relay-background-unread"
          className="pointer-events-none absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-lc-green px-1 text-[9px] font-bold text-lc-black ring-2 ring-lc-black"
        >
          {backgroundUnread > 99 ? '99+' : backgroundUnread}
        </span>
      )}
      {showHighlight && (
        <span
          aria-label={t('shell.rail.unreadAria')}
          title={t('shell.rail.unreadTitle')}
          className="pointer-events-none absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-lc-green px-1 text-[9px] font-bold text-lc-black ring-2 ring-lc-black"
        >
          @
        </span>
      )}
      {menu && (
        <PopoverPanel anchorRef={anchor} panelRef={panelRef} onClose={closeMenu} surface="menu" align="start" width={304}
          className="max-h-[calc(100dvh-16px)] max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl p-2">
          <div role="menu" aria-label={url} className="[&_[role=menuitem]]:min-h-10 [&_.truncate]:whitespace-normal">
            <Text as="div" size="xs" tone="muted" className="break-all px-3 py-2 font-mono">{url}</Text>
            <MenuDivider />
            <MenuItem icon={<ServerIcon />} label={t('shell.rail.switchTo')} onClick={switchTo} />
            <MenuItem icon={<CheckCircleIcon />} label={t('shell.inbox.markAllRead')} onClick={markRead} />
            <MenuItem
              icon={copied ? <CheckIcon /> : <LinkIcon />}
              label={copied ? t('common.copied') : t('shell.rail.copyShareLink')}
              onClick={() => { void copyShareLink(); }}
            />
            {order?.up && <MenuItem icon={<ArrowUpIcon />} label={t('shell.desktop.layout.moveUp')} onClick={() => move(order.up)} />}
            {order?.down && <MenuItem icon={<ArrowDownIcon />} label={t('shell.desktop.layout.moveDown')} onClick={() => move(order.down)} />}
            <MenuDivider />
            <MenuItem icon={<TrashIcon />} label={t('shell.rail.remove')} danger onClick={remove} />
          </div>
        </PopoverPanel>
      )}
    </div>
  );
}
