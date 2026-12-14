import type { FormSpec } from '@/types/common/form';
import { parseCommunityLink } from '@/schemas/relay/community-link';
import { relayInviteLink } from '@/utils/relay/relay-invite';
import { addRelayForm } from './add-relay-form';

export function joinCommunityForm(onClose: () => void): FormSpec<{ link: string }> {
  return {
    initial: { link: '' },
    ready: ({ link }) => !!link.trim(),
    validate: ({ link }) => parseCommunityLink(link) ? null : 'shell.rail.addModal.invalidLink',
    submit: async ({ link }) => {
      const target = parseCommunityLink(link);
      if (!target) return;
      if (target.kind === 'relay-invite') {
        // Keep the established invitation landing and its relay confirmation.
        const url = relayInviteLink(window.location.origin, target.code, target.relay);
        window.location.assign(url);
      } else {
        await addRelayForm(onClose).submit({ url: target.url });
        onClose();
      }
    },
    failure: 'shell.rail.addModal.joinFailed',
  };
}
