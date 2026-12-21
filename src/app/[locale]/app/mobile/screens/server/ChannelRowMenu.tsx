'use client';

import type { JsGroup } from '@/services/nostr-bridge';
import type { ChannelMenuTarget } from '@/utils/chat/channel/channel-menu-options';
import { useChannelRowMenu } from '@/hooks/shell/mobile/screens/server/useChannelRow';
import { ChannelActionSheet } from '@/components/chat/channel/ChannelActionSheet';
import { ChannelSettingsSheet } from '../../sheets/channel/ChannelSettingsSheet';

export function ChannelRowMenu({ group, target, close }: {
  group: JsGroup;
  target: ChannelMenuTarget;
  close: () => void;
}) {
  const vm = useChannelRowMenu(group);
  return vm.editing
    ? <ChannelSettingsSheet group={group} close={close} rights={vm.rights} limited={!vm.admin} />
    : <ChannelActionSheet target={target} onClose={close} onSettings={vm.edit} />;
}
