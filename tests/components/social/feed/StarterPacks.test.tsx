import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { verifyEvent } from 'nostr-tools';
import laCrypta from '@/constants/social/la-crypta.json';
import { featuredStarterPack } from '@/services/social/starter-packs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

const mocks = vi.hoisted(() => ({
  fetchStarterPacks: vi.fn(),
  publishEvent: vi.fn(),
  follows: [] as string[],
  contactEvent: null as NostrEvent | null,
}));

vi.mock('@/services/social/starter-packs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/social/starter-packs')>();
  return { ...actual, fetchStarterPacks: mocks.fetchStarterPacks };
});

vi.mock('@/services/social/profiles', () => ({
  ensureSocialProfiles: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/hooks/social/profile/useSocialProfile', () => ({
  useSocialProfile: () => null,
}));

import StarterPacks from '@/components/social/feed/StarterPacks';
import { useToastStore } from '@/store/feedback/toast';

const pk = (n: number) => String(n).repeat(64).slice(0, 64);

const pack = (over: Record<string, unknown> = {}) => ({
  id: '39089:curator:devs',
  title: 'Nostr devs',
  description: 'People who build the thing',
  image: null,
  curator: pk(9),
  members: [pk(1), pk(2), pk(3)],
  createdAt: 1,
  ...over,
});

/**
 * The real hooks over a fake bridge: `useMyFollows` reads the `p` tags of
 * the seeded contact list, and Follow publishes through the provider's bridge.
 */
const renderPacks = (props: Record<string, unknown> = {}) => {
  const contacts = mocks.contactEvent ?? (mocks.follows.length
    ? { id: 'c', pubkey: pk(5), kind: 3, created_at: 1, sig: '', content: '', tags: mocks.follows.map((f) => ['p', f]) }
    : null);
  const bridge = fakeBridge(
    { myContactList: contacts },
    { publishEvent: mocks.publishEvent, ensureUserMetadata: vi.fn().mockResolvedValue(undefined) },
  );
  return renderWithBridge(<StarterPacks {...props} />, bridge);
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.follows = [];
  mocks.contactEvent = null;
  mocks.fetchStarterPacks.mockResolvedValue([pack()]);
  mocks.publishEvent.mockResolvedValue(undefined);
});

const discovered = async () => within((await screen.findByText('Nostr devs')).closest('section')!);

describe('StarterPacks', () => {
  it('offers a verified pack immediately, without silently following or changing the signed list', async () => {
    expect(verifyEvent(laCrypta)).toBe(true);
    mocks.fetchStarterPacks.mockRejectedValue(new Error('offline'));
    renderPacks();
    expect(screen.getByTestId('starter-pack')).toHaveTextContent('fabri@obelisk.ar');
    expect(mocks.publishEvent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Follow 74' }));
    await waitFor(() => expect(mocks.publishEvent).toHaveBeenCalledTimes(1));
    const members = mocks.publishEvent.mock.calls[0][0].tags.map((tag: string[]) => tag[1]);
    expect(members).toHaveLength(74);
    expect(new Set(members).size).toBe(74);
    expect(members).toContain('d9590d95a7811e1cb312be66edd664d7e3e6ed57822ad9f213ed620fc6748be8');
    expect(members).toContain('419b7df0b0701bc75c7a105722549dd16220c41f51e79d92b7697d6e7124181a');
    expect(laCrypta.tags.filter(tag => tag[0] === 'p')).toHaveLength(73);
  });

  it('lists packs with their size and a few faces', async () => {
    renderPacks();
    const card = (await screen.findByText('Nostr devs')).closest('section')!;
    expect(card).toHaveTextContent('Nostr devs');
    expect(card).toHaveTextContent('3 people');
    expect(within(card).getAllByTestId('starter-pack-face')).toHaveLength(3);
  });

  it('follows the whole pack in ONE contact-list write', async () => {
    // Follows are a single replaceable event: a per-person loop races
    // itself and ends with whichever write landed last, i.e. one follow.
    renderPacks();
    fireEvent.click((await discovered()).getByTestId('starter-pack-follow'));

    await waitFor(() => expect(mocks.publishEvent).toHaveBeenCalledTimes(1));
    const [event] = mocks.publishEvent.mock.calls[0];
    expect(event.kind).toBe(3);
    expect(event.tags.filter((tag: string[]) => tag[0] === 'p')).toHaveLength(3);
  });

  it('merges into the existing list rather than replacing it', async () => {
    // Relay hints and petnames written by other clients live in these tags.
    mocks.contactEvent = {
      id: 'c', pubkey: pk(5), kind: 3, created_at: 10, sig: '', content: '{"relays":{}}',
      tags: [['p', pk(7), 'wss://hint.example', 'zoe']],
    };
    renderPacks();
    fireEvent.click((await discovered()).getByTestId('starter-pack-follow'));

    await waitFor(() => expect(mocks.publishEvent).toHaveBeenCalled());
    const [event] = mocks.publishEvent.mock.calls[0];
    expect(event.tags).toContainEqual(['p', pk(7), 'wss://hint.example', 'zoe']);
    expect(event.content).toBe('{"relays":{}}');
  });

  it('counts down how many are actually new', async () => {
    mocks.follows = [pk(1)];
    renderPacks();
    expect((await discovered()).getByTestId('starter-pack-follow')).toHaveTextContent('2');
    expect((await discovered()).getByText(/1 already followed/)).toBeInTheDocument();
  });

  it('disables the button once you follow everyone in it', async () => {
    mocks.follows = [pk(1), pk(2), pk(3)];
    renderPacks();
    const button = (await discovered()).getByTestId('starter-pack-follow');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Following all');
  });

  it('keeps the reviewed snapshot first even if discovery returns a newer edit', async () => {
    mocks.fetchStarterPacks.mockResolvedValue([pack(), pack({ id: featuredStarterPack().id, title: 'Edited', createdAt: 2000000000 })]);
    renderPacks();
    await discovered();
    expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual(['La Crypta', 'Nostr devs']);
  });

  it('opens a member profile from a face', async () => {
    const onOpenProfile = vi.fn();
    renderPacks({ onOpenProfile });
    fireEvent.click((await discovered()).getAllByTestId('starter-pack-face')[0]);
    expect(onOpenProfile).toHaveBeenCalledWith(pk(1));
  });
});

describe('who is in a pack', () => {
  it('names members instead of printing a hex prefix', async () => {
    // Every chip read as an 8-char pubkey prefix with a letter avatar, so a
    // newcomer could not tell who they were about to follow.
    mocks.fetchStarterPacks.mockResolvedValue([pack()]);
    renderPacks();
    const faces = await screen.findAllByTestId('starter-pack-face');
    for (const face of faces) {
      expect(face.textContent).not.toMatch(/^[0-9a-f]{8}$/);
      expect(face.textContent?.trim()).toBeTruthy();
    }
  });
});

describe('following a pack', () => {
  it('says so in a toast and shows the busy label while the write runs', async () => {
    let finish: () => void = () => {};
    mocks.publishEvent.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    renderPacks();
    const button = (await discovered()).getByTestId('starter-pack-follow');
    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveTextContent('Saving'));
    expect(button).toBeDisabled();
    finish();
    await waitFor(() => expect(button).toHaveTextContent('Follow 3'));
    expect(useToastStore.getState().toasts.at(-1)).toMatchObject({ title: 'Followed the pack', body: 'Nostr devs' });
  });

  it('reports a failed write and frees the button', async () => {
    mocks.publishEvent.mockRejectedValue(new Error('relay said no'));
    renderPacks();
    const button = (await discovered()).getByTestId('starter-pack-follow');
    fireEvent.click(button);
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(useToastStore.getState().toasts.at(-1)).toMatchObject({ title: 'Could not publish to the feed relays.', body: 'Nostr devs' });
  });

  it('publishes a contact list newer than the one it replaces', async () => {
    mocks.contactEvent = {
      id: 'c', pubkey: pk(5), kind: 3, created_at: 4_000_000_000, sig: '', content: '', tags: [],
    };
    renderPacks();
    fireEvent.click((await discovered()).getByTestId('starter-pack-follow'));
    await waitFor(() => expect(mocks.publishEvent).toHaveBeenCalled());
    const [event, opts] = mocks.publishEvent.mock.calls[0];
    expect(event.created_at).toBe(4_000_000_001);
    expect(opts).toMatchObject({ mode: 'replace' });
  });

  it('shows twelve faces and counts the rest', async () => {
    mocks.fetchStarterPacks.mockResolvedValue([pack({ members: Array.from({ length: 15 }, (_, i) => pk(i + 10)) })]);
    renderPacks();
    expect((await discovered()).getAllByTestId('starter-pack-face')).toHaveLength(12);
    expect((await discovered()).getByText('+3')).toBeInTheDocument();
  });
});
