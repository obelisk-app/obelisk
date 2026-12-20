'use client';

import Text from '@/components/ui/layout/Text';
import Skeleton from '@/components/ui/animations/Skeleton';
import { useTranslations } from 'next-intl';
import type { View } from '@/utils/shell/desktop/view';
import { CreateGroupSection } from './CreateGroupSection';
import { ChannelTree } from './ChannelTree';
import { RelayAdminModals } from './RelayAdminModals';
import { SidebarHeader } from './SidebarHeader';
import { useSidebar } from '@/hooks/shell/panes/sidebar/useSidebar';

/**
 * The desktop channel sidebar: the relay header, the new-channel form, the
 * channel tree and the operator's editors. State comes from `useSidebar`.
 */
export function Sidebar({
  relay,
  conn,
  view,
  setView,
}: {
  relay: string;
  conn: string;
  view: View;
  setView: (v: View) => void;
}) {
  const t = useTranslations();
  const vm = useSidebar(relay, setView);

  return (
    <>
      <SidebarHeader
        relay={relay}
        conn={conn}
        branding={vm.operator.branding}
        isRelayOperator={vm.operator.isRelayOperator || vm.operator.canManageLayout}
        onOpenSettings={vm.openSettings}
      />

      {vm.channelsVisible && (
        <CreateGroupSection
          count={vm.groups.length || (vm.groupMetadataEose ? 0 : null)}
          onCreated={vm.selectGroup}
        />
      )}

      <div
        // `FloatingUserPanel` floats over the foot of this list. It publishes
        // how much it covers (its height, a call bar included, plus its 12px
        // offset) as `--floating-user-panel-clearance`; the list pads by that
        // plus a gap, so its last channel scrolls fully clear of the panel.
        // 7rem is the fallback before the first measure.
        className="channels-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2 md:pb-[calc(var(--floating-user-panel-clearance,7rem)+0.5rem)]"
        data-testid="channels-scroll"
        data-tour="channels-list"
      >
        {/* Relay/AUTH state lives in the unified bottom-right activity stack. */}
        {vm.groups.length === 0 && vm.channelsVisible && !vm.groupMetadataEose && (
          <div role="status" className="px-1 pt-1" data-testid="channels-loading">
            <span className="sr-only">{t('shell.desktop.channels.loading')}</span>
            {['w-2/5', 'w-3/5', 'w-1/3', 'w-1/2'].map(width => (
              <div key={width} aria-hidden className="flex h-8 items-center gap-2.5 last:opacity-50">
                <Skeleton className="size-3.5 rounded motion-reduce:animate-none" />
                <Skeleton className={`h-2.5 rounded-full motion-reduce:animate-none ${width}`} />
              </div>
            ))}
          </div>
        )}
        {vm.groups.length === 0 && vm.channelsVisible && vm.groupMetadataEose && (
          <Text as="div" variant="caption"
            className="px-2 py-3"
            data-testid="channels-empty">
            {t('shell.desktop.channels.empty')}
          </Text>
        )}
        <ChannelTree
          laidOut={vm.laidOut}
          groupsById={vm.groupsById}
          childrenByParent={vm.childrenByParent}
          recentSubchannelIds={vm.recentSubchannelIds}
          view={view}
          onSelect={vm.selectGroup}
          distanceById={vm.groupDistanceById}
        />
      </div>
      <RelayAdminModals
        key={relay}
        canManageLayout={vm.operator.canManageLayout}
        relay={relay}
        isRelayOperator={vm.operator.isRelayOperator}
        settingsOpen={vm.settingsOpen}
        onCloseSettings={vm.closeSettings}
        layout={vm.operator.layout}
        channels={vm.roots}
        branding={vm.operator.branding}
        emojiSet={vm.operator.emojiSet}
        relayRoles={vm.operator.relayRoles}
      />
    </>
  );
}
