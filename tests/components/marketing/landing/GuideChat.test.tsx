import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider, translator } from '@tests/support/intl';
import GuideChat from '@/components/marketing/landing/GuideChat';
import { LANDING_VIDEOS } from '@/constants/marketing/videos';

describe('public guide questions', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['en', 'es', 'pt'] as const)('shares exactly the preview and two public guides in %s', async locale => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    const t = translator(locale);
    const root = `https://obelisk.ar${locale === 'en' ? '' : `/${locale}`}/guides/`;
    const sources = ['what-is-obelisk', 'how-obelisk-works'].map(slug => root + slug);
    const questions = new Set<string>();
    for (const video of LANDING_VIDEOS) {
      const { unmount } = render(<LocaleProvider initialLocale={locale}><GuideChat video={video} /></LocaleProvider>);
      const preview = screen.getByTestId('guide-message');
      const question = t(`marketing.landing.video.questions.${video}`);
      questions.add(question);
      expect(screen.getByRole('heading')).toHaveTextContent(question);
      const expected = [question, t('marketing.landing.video.instructions'), '', ...sources].join('\n');
      expect(preview.textContent).toBe(expected);
      expect([...preview.querySelectorAll('a')].map(a => a.href)).toEqual(sources);
      for (const [id, target] of [['chatgpt', 'https://chatgpt.com/'], ['claude', 'https://claude.ai/new']]) {
        const link = screen.getByTestId(`ask-${id}`);
        const url = new URL(link.getAttribute('href')!);
        expect(url.origin + url.pathname).toBe(target);
        expect([...url.searchParams]).toEqual([['q', expected]]);
        expect(link).toHaveAttribute('target', '_blank');
        expect(link.getAttribute('rel')?.split(' ')).toEqual(expect.arrayContaining(['nofollow', 'noopener', 'noreferrer']));
      }
      const copy = screen.getByTestId('copy-guide-message');
      expect(write).not.toHaveBeenCalled();
      await user.click(copy);
      expect(write).toHaveBeenCalledWith(expected);
      expect(within(copy).getByText(t('common.copied'))).toBeInTheDocument();
      write.mockClear();
      unmount();
    }
    expect(questions.size).toEqual(LANDING_VIDEOS.length);
  });

  it('reveals selectable text when clipboard access is denied', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    render(<LocaleProvider initialLocale="es"><GuideChat video="night" /></LocaleProvider>);
    const preview = screen.getByTestId('guide-message');
    expect(preview.closest('details')).not.toHaveAttribute('open');
    await user.click(screen.getByTestId('copy-guide-message'));
    expect(await screen.findByRole('alert')).toHaveTextContent('manualmente');
    expect(preview.closest('details')).toHaveAttribute('open');
    expect(preview).toBeVisible();
  });
});
