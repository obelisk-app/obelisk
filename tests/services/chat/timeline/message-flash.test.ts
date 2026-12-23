import { afterEach, describe, expect, it, vi } from 'vitest';
import { flashMessage, isTypingTarget, landOnMessage, scrollToId } from '@/services/chat/timeline/message-flash';
import { FLASH_MS } from '@/constants/chat/timeline';

describe('mention scroll helpers', () => {
  afterEach(() => vi.useRealTimers());

  it('treats inputs, textareas and editable elements as typing targets', () => {
    expect(isTypingTarget(document.createElement('input'))).toBe(true);
    expect(isTypingTarget(document.createElement('textarea'))).toBe(true);
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(isTypingTarget(editable)).toBe(true);
    expect(isTypingTarget(document.createElement('button'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it('scrolls to a message and flashes it for a moment', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    const row = document.createElement('div');
    row.setAttribute('data-msg-id', 'abc');
    row.scrollIntoView = vi.fn();
    root.appendChild(row);
    root.scrollTo = vi.fn();
    Object.defineProperties(root, { clientHeight: { value: 400 }, scrollHeight: { value: 2400 }, clientTop: { value: 2 } });
    root.scrollTop = 200;
    root.getBoundingClientRect = () => new DOMRect(0, 72, 400, 404);
    row.getBoundingClientRect = () => new DOMRect(0, 674, 400, 50);
    expect(scrollToId(root, 'abc')).toBe(true);
    expect(root.scrollTo).toHaveBeenCalledWith({ behavior: 'smooth', top: 625 });
    expect(row.scrollIntoView).not.toHaveBeenCalled();
    expect(row.classList.contains('ring-lc-green')).toBe(true);
    vi.advanceTimersByTime(FLASH_MS);
    expect(row.classList.contains('ring-lc-green')).toBe(false);
    expect(scrollToId(root, 'missing')).toBe(false);
    expect(scrollToId(null, 'abc')).toBe(false);
  });

  it.each([[80, 20, 0], [520, 880, 450], [2050, 80, 1600]])('clamps a search hit at %i and keeps the start of tall messages visible', (y, height, expected) => {
    const root = document.createElement('div');
    root.innerHTML = '<div data-msg-id="hit"></div>';
    Object.defineProperties(root, { clientHeight: { value: 400 }, scrollHeight: { value: 2000 } });
    root.getBoundingClientRect = () => new DOMRect(0, 70, 400, 400);
    root.firstElementChild!.getBoundingClientRect = () => new DOMRect(0, y, 400, height);
    expect(landOnMessage(root, 'hit', 'relay::channel', 100)).toBe(true);
    expect(root.scrollTop).toBe(expected);
  });
});

describe('flashMessage', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('scrolls the message into view and removes the ring after the given time', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div data-msg-id="m1"></div><div data-channel-scroll><div data-msg-id="m1"></div><button></button></div>';
    const el = document.querySelector('[data-channel-scroll] [data-msg-id="m1"]') as HTMLElement;
    el.scrollIntoView = vi.fn();
    flashMessage(document.querySelector('button')!, 'm1', 1200);
    expect(el.scrollIntoView).not.toHaveBeenCalled();
    expect(document.body.firstElementChild).not.toHaveClass('ring-lc-green');
    expect(el.classList.contains('ring-lc-green')).toBe(true);
    vi.advanceTimersByTime(1200);
    expect(el.classList.contains('ring-lc-green')).toBe(false);
  });

  it('does nothing when the message is not on screen', () => {
    expect(flashMessage(document.body, 'missing', 1200)).toBe(false);
  });
});
