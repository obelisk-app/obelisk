import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '@tests/support/intl';

vi.mock('@/services/nostr-bridge', async () => (await import('@tests/support/composer-mount')).composerBridgeMock());
vi.mock('@/hooks/relay/operator/useBotCommands', () => ({ useBotCommands: () => [] }));

import { ChannelComposer } from '@/app/[locale]/app/mobile/screens/channel/ChannelComposer';
import { GROUP } from '@tests/support/composer-mount';

function mount() {
  render(
    <LocaleProvider initialLocale="en">
      <ChannelComposer groupId="g" group={GROUP} messages={[]} replyingTo={null} setReplyingTo={() => {}} onOpenNewGame={() => {}} />
    </LocaleProvider>,
  );
}

describe('ChannelComposer (mobile)', () => {
  it('shares the mobile action styling hooks and replaces only the mic while typing', () => {
    mount();
    const row = screen.getByTestId('composer-picker-button').closest('.composer-inner')!;
    expect([...row.querySelectorAll('button')].map(button => button.className)).toEqual([
      expect.stringContaining('composer-attach'), expect.stringContaining('composer-emoji'), expect.stringContaining('composer-mic'),
    ]);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'hi' } });
    expect(row.querySelector('.composer-mic')).toBeNull();
    expect(row.querySelector('.composer-send')).toBeInTheDocument();
  });
  it('renders the stylesheet-classed input and shows Send once there is a draft', () => {
    mount();
    const input = screen.getByPlaceholderText('Message #general');
    expect(input).toHaveClass('composer-input');
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    fireEvent.change(input, { target: { value: 'hi' } });
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
  });

  it('has an accessible name for screen readers', () => {
    mount();
    expect(screen.getByRole('textbox', { name: 'Message #general' })).toBeInTheDocument();
  });

  it('names the picker button', () => {
    mount();
    const button = screen.getByTestId('composer-picker-button');
    expect(button).toHaveAccessibleName('Emoji, GIFs and stickers');
    expect(button).toHaveAttribute('title', 'Emoji, GIFs and stickers');
  });
});
