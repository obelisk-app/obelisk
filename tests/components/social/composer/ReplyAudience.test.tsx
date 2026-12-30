import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { finalizeEvent, getPublicKey, nip19, type Event as NostrEvent } from 'nostr-tools';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { userMetadataFixture } from '@tests/support/mocks/nostr-bridge';
import NoteComposer from '@/components/social/composer/NoteComposer';
import MobileComposer from '@/components/social/composer/MobileComposer';
import { getPreferences } from '@/services/preferences/preferences';
import { shortNpubLabel } from '@/utils/identity/short-npub';

vi.mock('@/components/chat/message/MessageContent', () => ({ default: ({ content }: { content: string }) => <div>{content}</div> }));
vi.mock('@/services/social/pool', () => ({ querySocial: vi.fn(async () => []) }));

const seed = (n: number) => new Uint8Array(32).fill(n);
const me = getPublicKey(seed(12)), author = getPublicKey(seed(13)), member = getPublicKey(seed(14));
const muted = getPublicKey(seed(15)), mentioned = getPublicKey(seed(16));
const parent = finalizeEvent({ kind: 1, created_at: 1, content: 'Hola', tags: [
  ['p', member, 'wss://hint.example', 'Alias'], ['p', member], ['p', muted], ['p', 'invalid'],
] }, seed(13));

describe('reply review on both Web composers', () => {
  it.each(['inline', 'phone'])('shows the public destinations and the same participants it submits on %s', async surface => {
    const publishEvent = vi.fn(async (template: Pick<NostrEvent, 'kind' | 'content' | 'tags'>) =>
      finalizeEvent({ ...template, created_at: 2 }, seed(12)));
    const ensureUserMetadata = vi.fn();
    const bridge = fakeBridge({ myPubkey: me, myMutes: [muted], userMetadata: {
      [author]: userMetadataFixture({ pubkey: author, name: 'Sol' }),
      [member]: userMetadataFixture({ pubkey: member, name: 'Milo' }),
    } }, { publishEvent, ensureUserMetadata });
    const mode = { kind: 'reply', parent } as const;
    const onPublished = vi.fn();
    renderWithBridge(surface === 'inline' ? <NoteComposer mode={mode} onPublished={onPublished} />
      : <MobileComposer mode={mode} onPublished={onPublished} onClose={vi.fn()} />, bridge, { locale: 'es' });
    expect(screen.queryByTestId('reply-audience')).toBeNull();
    const input = screen.getByTestId('composer-input');
    const value = `Gracias nostr:${nip19.npubEncode(mentioned)}`;
    fireEvent.change(input, { target: { value } });
    const review = screen.getByTestId('reply-audience');
    fireEvent.click(review.querySelector('summary')!);
    expect(review).toHaveTextContent('Respuesta pública · 3 cuentas etiquetadas');
    for (const label of ['Sol', 'Milo', shortNpubLabel(mentioned), ...getPreferences().socialRelays]) expect(review).toHaveTextContent(label);
    expect(review).not.toHaveTextContent(shortNpubLabel(muted));
    expect(review).not.toHaveTextContent('hint.example');
    expect(ensureUserMetadata).not.toHaveBeenCalled();
    expect(publishEvent).not.toHaveBeenCalled();
    act(() => bridge.stores.myMutes.set([member, muted]));
    expect(review).toHaveTextContent('2 cuentas etiquetadas');
    expect(review).not.toHaveTextContent('Milo');
    const submit = () => surface === 'inline' ? fireEvent.submit(screen.getByTestId('note-composer')) : fireEvent.click(screen.getByTestId('mobile-composer-post'));
    publishEvent.mockRejectedValueOnce(new Error('refused'));
    submit();
    await screen.findByRole('alert');
    expect(input).toHaveValue(value);
    expect(onPublished).not.toHaveBeenCalled();
    submit();
    await waitFor(() => expect(onPublished).toHaveBeenCalledOnce());
    expect(onPublished.mock.calls[0][0].tags.filter(([name]: string[]) => name === 'p')).toEqual([['p', author], ['p', mentioned]]);
    expect(input).toHaveValue('');
    expect(screen.queryByTestId('reply-audience')).toBeNull();
  });
});
