import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerBridge, unregisterBridge } from '@/services/nostr-bridge/facade/bridge-slot';
import { fakeBridge } from '@tests/support/fake-bridge';

const mocks = vi.hoisted(() => ({
  uploadToBlossom: vi.fn(),
  saveMediaPack: vi.fn(),
}));

vi.mock('@/services/media/blossom', () => ({ uploadToBlossom: mocks.uploadToBlossom }));

import { usePackEditor } from '@/hooks/media/library/usePackEditor';
import { LocaleProvider } from '@tests/support/intl';
import type { EditablePack } from '@/types/media/library';

const PACK: EditablePack = { identifier: 'p1', title: ' Cats ', description: '', image: '', items: [] };

function fileList(files: File[]): FileList {
  return files as unknown as FileList;
}

beforeEach(() => {
  mocks.uploadToBlossom.mockReset();
  mocks.saveMediaPack.mockReset().mockResolvedValue(undefined);
  registerBridge(fakeBridge({}, { saveMediaPack: mocks.saveMediaPack }));
});
afterEach(() => unregisterBridge());

describe('usePackEditor', () => {
  it('cannot upload a file for a pack owned by a different account', async () => {
    const pack = { ...PACK, owner: 'b'.repeat(64) };
    registerBridge(fakeBridge({ myPubkey: 'a'.repeat(64) }));
    const { result } = renderHook(() => usePackEditor(pack, 'sticker', vi.fn()), { wrapper: LocaleProvider });
    await act(() => result.current.addFiles([new File(['x'], 'cat.png', { type: 'image/png' })]));
    expect(mocks.uploadToBlossom).not.toHaveBeenCalled();
    expect(result.current.draft.items).toEqual([]);
    expect(result.current.busy).toBe(false);
  });

  it('leaves the remaining files for explicit retry after a signer refusal', async () => {
    mocks.uploadToBlossom.mockRejectedValueOnce(new Error('Declined'));
    const files = ['a', 'b'].map(name => new File([name], `${name}.png`, { type: 'image/png' }));
    const { result } = renderHook(() => usePackEditor(PACK, 'gif', vi.fn()), { wrapper: LocaleProvider });
    await act(() => result.current.addFiles(files));
    expect(mocks.uploadToBlossom).toHaveBeenCalledOnce();
    expect(result.current.failedFiles).toEqual(files);
    expect(result.current.busy).toBe(false);
  });

  it('does not attach the old URL or start another file after same-key session replacement', async () => {
    mocks.uploadToBlossom.mockImplementationOnce(async () => {
      registerBridge(fakeBridge());
      return 'https://cdn/old.png';
    });
    const { result } = renderHook(() => usePackEditor(PACK, 'gif', vi.fn()), { wrapper: LocaleProvider });
    await act(() => result.current.addFiles(['a', 'b'].map(name => new File([name], `${name}.png`, { type: 'image/png' }))));
    expect(mocks.uploadToBlossom).toHaveBeenCalledOnce();
    expect(result.current.draft.items).toEqual([]);
    expect(result.current.failedFiles).toEqual([]);
    expect(result.current.busy).toBe(false);
  });

  it('uploads images only, with unique shortcodes in the chosen kind', async () => {
    mocks.uploadToBlossom.mockResolvedValueOnce('https://cdn/a.png').mockResolvedValueOnce('https://cdn/b.png');
    const { result } = renderHook(() => usePackEditor(PACK, 'gif', vi.fn()), { wrapper: LocaleProvider });
    await act(() => result.current.addFiles(fileList([
      new File(['a'], 'cat.png', { type: 'image/png' }),
      new File(['b'], 'cat.png', { type: 'image/png' }),
      new File(['c'], 'notes.txt', { type: 'text/plain' }),
    ])));
    const items = result.current.draft.items;
    expect(items).toHaveLength(2);
    expect(items[0].name).not.toBe(items[1].name);
    expect(items.every((item) => item.kind === 'gif')).toBe(true);
  });

  it('reports a failed upload', async () => {
    mocks.uploadToBlossom.mockRejectedValueOnce(new Error('blossom down'));
    const { result } = renderHook(() => usePackEditor(PACK, 'gif', vi.fn()), { wrapper: LocaleProvider });
    await act(() => result.current.addFiles(fileList([new File(['a'], 'a.png', { type: 'image/png' })])));
    expect(result.current.error).toBe('Upload failed.');
    expect(result.current.busy).toBe(false);
  });

  it('refuses a pack with no name', async () => {
    const { result } = renderHook(() => usePackEditor({ ...PACK, title: '   ' }, 'gif', vi.fn()), { wrapper: LocaleProvider });
    await act(() => result.current.save());
    expect(result.current.error).toBe('Pack name is required.');
    expect(mocks.saveMediaPack).not.toHaveBeenCalled();
  });

  it('refuses a non-HTTP URL and a duplicate shortcode', async () => {
    const { result } = renderHook(() => usePackEditor({
      ...PACK,
      items: [{ name: 'cat', url: 'javascript:alert(1)', kind: 'sticker' }],
    }, 'gif', vi.fn()), { wrapper: LocaleProvider });
    await act(() => result.current.save());
    expect(result.current.error).toMatch(/HTTP\(S\)/);

    const dup = renderHook(() => usePackEditor({
      ...PACK,
      items: [
        { name: 'cat', url: 'https://x/a.png', kind: 'sticker' },
        { name: 'cat', url: 'https://x/b.png', kind: 'sticker' },
      ],
    }, 'gif', vi.fn()), { wrapper: LocaleProvider });
    await act(() => dup.result.current.save());
    expect(dup.result.current.error).toBe('Shortcodes must be unique. Rename the conflicting items.');
    expect(mocks.saveMediaPack).not.toHaveBeenCalled();
  });

  it('saves a trimmed title and hands the saved pack back', async () => {
    const onSaved = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => usePackEditor({
      ...PACK,
      items: [{ name: 'cat', url: 'https://x/a.png', kind: 'sticker' }],
    }, 'gif', onSaved), { wrapper: LocaleProvider });
    await act(() => result.current.save());
    expect(mocks.saveMediaPack).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cats' }));
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cats' }));
  });

  it('edits, adds and removes rows', () => {
    const { result } = renderHook(() => usePackEditor(PACK, 'emoji', vi.fn()), { wrapper: LocaleProvider });
    act(() => result.current.addUrlItem());
    expect(result.current.draft.items).toEqual([{ name: '', url: '', kind: 'emoji' }]);
    act(() => result.current.updateItem(0, { name: 'wave' }));
    expect(result.current.draft.items[0].name).toBe('wave');
    act(() => result.current.removeItem(0));
    expect(result.current.draft.items).toEqual([]);
  });

  it('a picked file list is added, then the input is cleared to allow the same pick again', async () => {
    mocks.uploadToBlossom.mockResolvedValueOnce('https://cdn/a.png');
    const { result } = renderHook(() => usePackEditor(PACK, 'gif', vi.fn()), { wrapper: LocaleProvider });
    const input = document.createElement('input');
    input.type = 'file';
    Object.defineProperty(input, 'files', { configurable: true, value: fileList([new File(['a'], 'a.png', { type: 'image/png' })]) });
    const cleared = vi.spyOn(input, 'value', 'set');
    await act(async () => { result.current.filesPicked(input); });
    expect(cleared).toHaveBeenCalledWith('');
    expect(result.current.draft.items.map((item) => item.url)).toEqual(['https://cdn/a.png']);
  });
  it('retains completed uploads and retries only failures', async () => {
    mocks.uploadToBlossom.mockResolvedValueOnce('https://cdn/a.png').mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => usePackEditor(PACK, 'sticker', vi.fn()), { wrapper: LocaleProvider });
    const files = [new File(['a'], 'a.png', { type: 'image/png' }), new File(['b'], 'b.png', { type: 'image/png' })];
    await act(() => result.current.addFiles(files));
    expect(result.current.draft.items).toHaveLength(1);
    expect(result.current.failedFiles).toEqual([files[1]]);
    mocks.uploadToBlossom.mockResolvedValueOnce('https://cdn/b.png');
    await act(async () => { result.current.retryFiles(); });
    expect(result.current.draft.items).toHaveLength(2);
    expect(mocks.uploadToBlossom).toHaveBeenCalledTimes(3);
    expect(result.current.failedFiles).toEqual([]);
  });

  it('keeps the draft after a failed publish and blocks duplicate submissions', async () => {
    let reject!: (error: Error) => void;
    mocks.saveMediaPack.mockReturnValue(new Promise((_, fail) => { reject = fail; }));
    const { result } = renderHook(() => usePackEditor(PACK, 'sticker', vi.fn()), { wrapper: LocaleProvider });
    let first!: Promise<void>;
    act(() => { first = result.current.save(); void result.current.save(); });
    await vi.waitFor(() => expect(mocks.saveMediaPack).toHaveBeenCalledOnce());
    await act(async () => { reject(new Error('offline')); await first; });
    expect(result.current.draft.title).toBe(PACK.title);
    expect(result.current.error).toBe("Couldn't save the pack.");
  });

});
