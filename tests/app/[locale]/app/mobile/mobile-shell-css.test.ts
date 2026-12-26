import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'src/app/[locale]/app/mobile', 'mobile-shell.css'), 'utf8');

const ruleBody = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'm'));
  if (!match) throw new Error(`Missing CSS rule for ${selector}`);
  return match[1];
};

describe('mobile shell CSS', () => {
  it('reserves a row for profile controls above the full cover, including the safe area', () => {
    const toolbar = ruleBody('.obelisk-mobile .profile-view-topbar');
    expect(toolbar).toContain('env(safe-area-inset-top)');
    expect(toolbar).toContain('grid-template-columns: 44px minmax(0, 1fr) 44px');
    expect(toolbar).not.toContain('position: absolute');
    expect(ruleBody('.obelisk-mobile .profile-view-banner')).not.toContain('safe-area-inset-top');
  });

  it('keeps edit beside the avatar and keeps navigation under the active sheet', () => {
    const edit = ruleBody('.obelisk-mobile .profile-edit-pill');
    expect(edit).toContain('min-height: 44px');
    expect(edit).toContain('var(--profile-overlap)');
    for (const name of ['switch-account', 'msg-actions']) {
      expect(ruleBody(`.obelisk-mobile:has(.sheet-host[data-screen='${name}']) .bottom-nav`)).toContain('display: none');
    }
    expect(ruleBody('.obelisk-mobile .ma-quick-react')).toContain('width: 44px');
  });
  it('keeps the DM title as tall as the enabled action row', () => {
    const title = ruleBody(".obelisk-mobile [data-screen='dms-list'] .app-header h2");
    expect(title).toContain('min-height: 44px');
    expect(title).toContain('align-items: center');
  });
  it('keeps inline mentions compact without shrinking ordinary controls', () => {
    expect(ruleBody('.obelisk-mobile button.message-mention')).toContain('min-height: 24px');
    expect(ruleBody(".obelisk-mobile [role='button']")).toContain('min-height: 44px');
  });
  it('aligns banner and header actions with the channel content inset', () => {
    expect(ruleBody('.obelisk-mobile .server-banner-actions')).toContain('right: 18px');
    const meta = ruleBody('.obelisk-mobile .server-banner-meta');
    expect(meta).toContain('left: 18px');
    expect(meta).toContain('right: 18px');
    expect(ruleBody('.obelisk-mobile .chat-header')).toContain('padding: 10px 18px 12px');
    expect(ruleBody('.obelisk-mobile .chat-actions')).toContain('flex-shrink: 0');
    const picker = ruleBody('.obelisk-mobile .relay-deck-change');
    expect(picker).toContain('min-height: 44px');
    expect(picker).toContain('background: #b4f953');
    expect(picker).toContain('color: #0a0a0a');
    expect(picker).toContain('border-radius: 999px');
    expect(css).toMatch(/prefers-reduced-motion: no-preference[^@]+animation: relay-rise/);
  });

  it('rounds the mobile server channel pane top-left corner like desktop', () => {
    const pane = ruleBody('.obelisk-mobile .server-channel-pane');
    expect(pane).toContain('border-top-left-radius: 0.75rem');
    expect(pane).toContain('border-left: 1px solid var(--app-line-soft)');
    expect(pane).toContain('border-top: 1px solid var(--app-line-soft)');
    expect(pane).toContain('overflow: hidden');
  });

  it('uses compositor-only page transitions with containment and no laggy CSS animations', () => {
    const anim = ruleBody('.obelisk-mobile .screen-anim');
    expect(anim).toContain('will-change: transform, opacity');
    expect(anim).toContain('contain: layout paint style');
    expect(anim).toContain('backface-visibility: hidden');
    expect(anim).toContain('transform: translate3d(0, 0, 0)');

    expect(ruleBody('.obelisk-mobile .screen-anim.slide-forward')).not.toContain('animation:');
    expect(ruleBody('.obelisk-mobile .screen-anim.slide-back')).not.toContain('animation:');
    expect(css).not.toContain('@keyframes obelisk-slide-from-right');
    expect(css).not.toContain('@keyframes obelisk-slide-from-left');
  });

  it('parks hidden carousel screens off-canvas so their controls cannot flash over DMs', () => {
    const hidden = ruleBody('.obelisk-mobile .drag-slot.drag-hidden');
    expect(hidden).toContain('transform: translateX(200%)');
    expect(hidden).toContain('opacity: 0');
    expect(hidden).toContain('visibility: hidden');
    expect(hidden).toContain('pointer-events: none');
  });

  it('locks the mobile PWA shell to native-feeling touch and viewport behavior', () => {
    const root = ruleBody('.obelisk-mobile');
    expect(root).toContain('height: calc(100dvh - var(--kb-inset, 0px))');
    expect(root).toContain('overscroll-behavior: none');
    expect(root).toContain('touch-action: manipulation');
    expect(root).toContain('-webkit-tap-highlight-color: transparent');
    expect(root).toContain('-webkit-touch-callout: none');
    expect(root).toContain('user-select: none');

    const host = ruleBody('.obelisk-mobile .screens-host');
    expect(host).toContain('min-width: 0');
    expect(host).toContain('min-height: 0');
    expect(host).toContain('overflow: hidden');

    const nav = ruleBody('.obelisk-mobile .bottom-nav');
    expect(nav).toContain('env(safe-area-max-inset-bottom, env(safe-area-inset-bottom, 0px))');
  });

  it('keeps scroll surfaces momentum-friendly without blocking vertical pans in horizontal lists', () => {
    const nativeY = ruleBody('.obelisk-mobile :where(.native-scroll-y)');
    expect(nativeY).toContain('-webkit-overflow-scrolling: touch');
    expect(nativeY).toContain('overscroll-behavior-y: contain');
    // NOT `scroll-behavior: smooth`: as a property on the scroller it
    // animates programmatic scrolls too, so a deep link into a long feed
    // crawled down hundreds of rows instead of arriving. Callers that want
    // the animation ask for it per call.
    // Anchored: `overscroll-behavior-y` contains the same substring.
    expect(nativeY).not.toMatch(/(^|[\s;])scroll-behavior\s*:/);

    const nativeX = ruleBody('.obelisk-mobile :where(.native-scroll-x)');
    expect(nativeX).toContain('-webkit-overflow-scrolling: touch');
    expect(nativeX).toContain('touch-action: pan-x pan-y');
    expect(nativeX).toContain('overscroll-behavior-x: contain');
    expect(nativeX).toContain('overscroll-behavior-y: auto');
    expect(nativeX).not.toMatch(/(^|[\s;])scroll-behavior\s*:/);
    expect(css).not.toContain('touch-action: pan-x;');
  });

  it('restores selection only where mobile users need text entry or message copy', () => {
    const selectable = ruleBody(`.obelisk-mobile input,
.obelisk-mobile textarea,
.obelisk-mobile [contenteditable='true'],
.obelisk-mobile [data-testid="message-content"]`);
    expect(selectable).toContain('user-select: text');
    expect(selectable).toContain('-webkit-user-select: text');
  });

  it('keeps reply previews and message headers from expanding mobile rows', () => {
    const reply = ruleBody('.obelisk-mobile .msg-reply-row');
    expect(reply).toContain('display: grid');
    expect(reply).toContain('grid-template-columns: auto minmax(0, min(36%, 11rem)) minmax(0, 1fr)');
    expect(reply).toContain('min-width: 0');
    expect(reply).toContain('min-height: 0');
    expect(reply).toContain('white-space: nowrap');

    const replyName = ruleBody('.obelisk-mobile .msg-reply-row .msg-reply-name');
    expect(replyName).toContain('min-width: 0');
    expect(replyName).toContain('overflow: hidden');
    expect(replyName).toContain('text-overflow: ellipsis');

    const head = ruleBody('.obelisk-mobile .msg-head');
    expect(head).toContain('flex-wrap: nowrap');
    expect(head).toContain('min-width: 0');

    const name = ruleBody('.obelisk-mobile .msg-name');
    expect(name).toContain('display: block');
    expect(name).toContain('flex: 1 1 auto');
    expect(name).toContain('min-width: 0');
    expect(name).toContain('min-height: 0');
    expect(name).toContain('text-overflow: ellipsis');
    expect(name).toContain('max-width: none');

    const avatar = ruleBody('.obelisk-mobile .msg > .msg-ava');
    expect(avatar).toContain('min-width: 36px');
    expect(avatar).toContain('min-height: 36px');

    const more = ruleBody('.obelisk-mobile .msg-more');
    expect(more).toContain('min-width: 28px');
    expect(more).toContain('min-height: 28px');
  });

  it('constrains composer reply author previews on narrow screens', () => {
    const reply = ruleBody('.obelisk-mobile .composer-reply');
    expect(reply).toContain('min-width: 0');

    const label = ruleBody('.obelisk-mobile .composer-reply-label');
    expect(label).toContain('display: block');
    expect(label).toContain('text-overflow: ellipsis');

    const author = ruleBody('.obelisk-mobile .composer-reply-author');
    expect(author).toContain('max-width: min(44vw, 12rem)');
    expect(author).toContain('overflow: hidden');
    expect(author).toContain('text-overflow: ellipsis');

    const close = ruleBody('.obelisk-mobile .composer-reply-close');
    expect(close).toContain('min-width: 28px');
    expect(close).toContain('min-height: 28px');
  });

  it('gives chat operations consistent lightweight tap feedback', () => {
    expect(css).toContain('.obelisk-mobile .ma-action,');
    expect(css).toContain('.obelisk-mobile .composer-send,');
    expect(css).toContain('.obelisk-mobile .reaction,');
    expect(css).toContain('.obelisk-mobile .btn-primary,');
    expect(css).toContain('transform 120ms cubic-bezier(0.2, 0.8, 0.2, 1)');
    expect(css).toContain('.obelisk-mobile .ma-action:active,');
    expect(css).toContain('.obelisk-mobile .composer-send:active,');
    expect(css).toContain('.obelisk-mobile .reaction:active,');
  });

  it('uses the server header touch targets in chat, DMs and back navigation', () => {
    const control = ruleBody('.obelisk-mobile :is(.icon-btn, .back-btn, .dm-header-action, .mark-all-read)');
    expect(control).toContain('width: 44px');
    expect(control).toContain('height: 44px');
    expect(control).toContain('border-radius: 50%');
    expect(control).toContain('color: var(--app-text)');
    expect(css).not.toMatch(/\.icon-btn\.action-\w+\s*\{[^}]*background:/);
  });

  it("fills the mobile viewport with every login modal step", () => {
    expect(ruleBody(".nui-modal")).toContain("min-height: 100dvh");
    expect(css).not.toContain(".obelisk-share-modal { min-height: 100dvh; }");
  });

});

describe('the sub-screen overlay must not eat taps', () => {
  it('lets pointer events through the overlay slot', () => {
    // The slot is `position: absolute; inset: 0` at z-index 1, so it covered
    // the whole viewport including the header underneath - and swallowed
    // taps meant for the back button.
    expect(ruleBody('.obelisk-mobile .drag-slot.drag-overlay')).toContain('pointer-events: none');
  });

  it('gives them back to the screen inside it', () => {
    expect(ruleBody('.obelisk-mobile .drag-slot.drag-overlay > .screen-anim'))
      .toContain('pointer-events: auto');
  });

  it('parks off-screen neighbours out of the hit-test too', () => {
    expect(ruleBody(`.obelisk-mobile .drag-slot.drag-prev,
.obelisk-mobile .drag-slot.drag-next`)).toContain('pointer-events: none');
  });
});

describe('server rail labels', () => {
  it('wraps to a second line instead of ellipsing distinct names', () => {
    // 74px of rail left ~58px of text, so every relay read `Obelisk …`.
    const body = ruleBody('.obelisk-mobile .space-name');
    expect(body).toContain('-webkit-line-clamp: 2');
    expect(body).not.toContain('white-space: nowrap');
  });

  it('starts the message list below the floating history pill (top 12px + 32px tall)', () => {
    const top = Number(ruleBody('.obelisk-mobile .messages').match(/padding:\s*(\d+)px/)?.[1]);
    expect(top).toBeGreaterThanOrEqual(12 + 32 + 8);
  });

  it('keeps the composer placeholder on one line with an ellipsis', () => {
    for (const selector of ['.obelisk-mobile .composer-input::placeholder', '.obelisk-mobile .composer-input:placeholder-shown']) {
      const body = ruleBody(selector);
      expect(body).toContain('white-space: nowrap');
      expect(body).toContain('text-overflow: ellipsis');
      expect(body).toContain('overflow: hidden');
    }
    expect(ruleBody('.obelisk-mobile .composer-input')).not.toContain('white-space: nowrap');
  });
});
