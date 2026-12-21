'use client';

import { ChannelRowMenu } from './ChannelRowMenu';
import { useChannelRow } from '@/hooks/shell/mobile/screens/server/useChannelRow';
import { ChannelRowBody, type ChannelRowProps } from './ChannelRowBody';

/**
 * A channel in the phone list, with the channel menu on a long press or a
 * right-click (`useChannelRow`). Keep sheets outside the touch handlers so
 * the first tap in a sheet always reaches its action.
 */
export function ChannelRow(props: ChannelRowProps) {
  const row = useChannelRow(props.group, props.indent);
  if (!row.hasMenu) return <ChannelRowBody {...props} />;
  return (
    <>
      <div
        style={{ display: 'contents' }}
        data-testid={`channel-row-menu-${props.group.id}`}
        onContextMenu={row.onContextMenu}
        onTouchStart={row.onTouchStart}
        onTouchEnd={row.cancelPress}
        onTouchMove={row.cancelPress}
        onTouchCancel={row.cancelPress}
        onClickCapture={row.onClickCapture}
      >
        <ChannelRowBody {...props} />
      </div>
      {row.menuOpen && <ChannelRowMenu group={props.group} target={row.target} close={row.closeMenu} />}
    </>
  );
}
