import { nostrActions } from '@/services/nostr-bridge';
import type { FormSpec } from '@/types/common/form';
import { filled } from '@/schemas/common/form';

export type CreateChannelValues = { name: string; kind: 'text' | 'voice' | 'voice-sfu' | 'forum' };

/**
 * The new-channel form (the desktop sidebar's dialog and the phone's
 * sheet). The relay decides who may publish kind 9007, so the
 * form is not gated by role and a refused publish shows as the form's error.
 * Publishes a public, open channel under the trimmed name, clears the field,
 * then hands the new id to `onCreated`.
 */
export function createChannelForm(onCreated: (groupId: string, kind: CreateChannelValues['kind']) => void): FormSpec<CreateChannelValues, string> {
  return {
    initial: { name: '', kind: 'text' },
    ready: (values) => filled(values.name),
    submit: ({ name, kind }) => nostrActions.createGroup({ name: name.trim(), isPublic: true, isOpen: true, ...(kind === 'text' ? {} : { kind }) }),
    failure: 'shell.channel.createFailed',
    resetOnSuccess: true,
    onSuccess: (groupId, values) => onCreated(groupId, values.kind),
  };
}
