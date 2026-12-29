import { act, renderHook } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const uploadToBlossom = vi.fn<(f: File) => Promise<string>>();
vi.mock('@/services/media/blossom', () => ({ uploadToBlossom: (f: File) => uploadToBlossom(f) }));

import { useComposerUploads } from '@/hooks/chat/composer/useComposerUploads';

function setup(initial = '', isCurrent = () => true, bridge = fakeBridge()) {
  const wrapper = bridgeWrapper(bridge);
  let draft = initial;
  const targets = {
    isCurrent,
    setDraft: vi.fn((v: string | ((d: string) => string)) => { draft = typeof v === 'function' ? v(draft) : v; }),
    setDraftSticker: vi.fn(),
    setDraftVoiceNote: vi.fn(),
    setSendError: vi.fn(),
  };
  const hook = renderHook(() => useComposerUploads(targets), { wrapper });
  return { hook, targets, draft: () => draft };
}

describe('useComposerUploads', () => {
  // Block body: a function returned from beforeEach runs as its teardown.
  beforeEach(() => { uploadToBlossom.mockReset(); });

  it('reports a missing session without signing or clearing the draft', async () => {
    const { hook, targets, draft } = setup('keep', undefined, fakeBridge({ isLoggedIn: false, myPubkey: null, myLoginMethod: null }));
    await act(() => hook.result.current.onPickFiles([new File(['x'], 'a.png', { type: 'image/png' })]));
    expect(uploadToBlossom).not.toHaveBeenCalled();
    expect(targets.setSendError).toHaveBeenLastCalledWith('You are not logged in. Log in and try again.');
    expect(hook.result.current.uploading).toBe(false);
    expect(draft()).toBe('keep');
  });

  it('keeps the new selection busy when the previous selection finishes late', async () => {
    let done!: (url: string) => void;
    uploadToBlossom.mockReturnValueOnce(new Promise(resolve => { done = resolve; }));
    const { hook, draft } = setup('keep');
    const pick = hook.result.current.onPickFiles;
    let current!: Promise<void>;
    await act(async () => {
      const first = pick([new File(['1'], 'old.png', { type: 'image/png' })]);
      current = pick([new File(['2'], 'new.png', { type: 'image/png' })]);
      await first;
    });
    await vi.waitFor(() => expect(uploadToBlossom).toHaveBeenCalledOnce());
    expect(uploadToBlossom.mock.calls[0][0].name).toBe('new.png');
    expect(hook.result.current.uploading).toBe(true);
    await act(async () => { done('https://b/new.png'); await current; });
    expect(hook.result.current.uploading).toBe(false);
    expect(draft()).toBe('keep\nhttps://b/new.png');
  });

  it('queues no other file with the external signer after a refusal', async () => {
    uploadToBlossom.mockRejectedValueOnce(new Error('Declined'));
    const { hook, draft } = setup('keep', undefined, fakeBridge({ myLoginMethod: 'nip07' }));
    await act(() => hook.result.current.onPickFiles(['a', 'b', 'c'].map(name => new File(['x'], name, { type: 'image/png' }))));
    expect(uploadToBlossom).toHaveBeenCalledOnce();
    expect(draft()).toBe('keep');
  });

  it('uploads at most four files and appends their URLs to the draft', async () => {
    uploadToBlossom.mockImplementation(async (f) => `https://b/${f.name}`);
    const { hook, draft, targets } = setup('look');
    const files = ['1', '2', '3', '4', '5'].map((n) => new File(['x'], n, { type: 'image/png' }));
    await act(async () => { await hook.result.current.onPickFiles(files); });
    expect(uploadToBlossom).toHaveBeenCalledTimes(4);
    expect(draft()).toBe('look\nhttps://b/1\nhttps://b/2\nhttps://b/3\nhttps://b/4');
    expect(targets.setDraftSticker).toHaveBeenCalledWith(null);
    expect(hook.result.current.uploading).toBe(false);
  });

  it('a failed upload lands in sendError', async () => {
    uploadToBlossom.mockRejectedValue(new Error('blossom down'));
    const { hook, targets } = setup();
    await act(async () => { await hook.result.current.onPickFiles([new File(['x'], 'a')]); });
    expect(targets.setSendError).toHaveBeenLastCalledWith('Upload failed');
    expect(targets.setDraftVoiceNote).not.toHaveBeenCalled();
    expect(targets.setDraftSticker).not.toHaveBeenCalled();
  });

  it('stops before signing if the draft switches while loading the uploader', async () => {
    let current = true;
    const { hook, draft, targets } = setup('keep', () => current);
    await act(async () => {
      const pending = hook.result.current.onPickFiles([new File(['x'], 'a.png', { type: 'image/png' })]);
      current = false;
      await pending;
    });
    expect(uploadToBlossom).not.toHaveBeenCalled();
    expect(draft()).toBe('keep');
    expect(targets.setSendError).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('a voice note becomes the whole draft and is remembered with its duration', async () => {
    uploadToBlossom.mockResolvedValue('https://b/v.webm');
    const { hook, draft, targets } = setup('old');
    await act(async () => { await hook.result.current.onVoiceRecorded(new File(['x'], 'v.webm'), 4); });
    expect(draft()).toBe('https://b/v.webm');
    expect(targets.setDraftVoiceNote).toHaveBeenCalledWith({ url: 'https://b/v.webm', durationSeconds: 4 });
  });

  it('an empty pick does nothing', async () => {
    const { hook } = setup();
    await act(async () => { await hook.result.current.onPickFiles([]); });
    expect(uploadToBlossom).not.toHaveBeenCalled();
  });
});
