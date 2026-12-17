import { ListIcon, MicIcon } from '@/assets/icons';
import type { JsGroup } from '@/services/nostr-bridge';

export function ChannelKindGlyph({ kind, size = 16 }: { kind?: JsGroup['kind']; size?: number }) {
  if (kind === 'voice' || kind === 'voice-sfu') return <MicIcon size={size} data-testid="voice-glyph" />;
  if (kind === 'forum') return <ListIcon size={size} strokeWidth={1.5} data-testid="publication-glyph" />;
  return <>#</>;
}
