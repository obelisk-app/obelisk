import type { ImgHTMLAttributes, ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocaleProvider } from '@tests/support/intl';
import Page from '@/app/[locale]/(site)/page';

const serverLocale = vi.hoisted(() => ({ value: 'en' as 'en' | 'es' }));

vi.mock('next-intl/server', () => ({
  getLocale: async () => serverLocale.value,
  getTranslations: async () => (await import('@tests/support/intl')).translator(serverLocale.value),
}));
vi.mock('@/i18n/IntlScope', () => ({ default: ({ children }: { children: ReactNode }) => children }));

type MockImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & {
  src: string | { src: string };
  alt: string;
  priority?: boolean;
  sizes?: string;
};

vi.mock('@/i18n/navigation', async () => (await import('@tests/support/mocks/i18n-navigation')).navigationMock());

vi.mock('next/image', () => ({
  default: ({ src, alt, priority, sizes, ...props }: MockImageProps) => {
    void priority;
    void sizes;
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={typeof src === 'string' ? src : src.src} alt={alt} {...props} />
    );
  },
}));

vi.mock('@/components/marketing/site/Navbar', () => ({
  default: () => <nav data-testid="mock-navbar" />,
}));

vi.mock('@/components/ui/animations/ShootingStars', () => ({
  default: () => <div data-testid="mock-shooting-stars" />,
}));


class MockIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = '';
  readonly thresholds = [];
  disconnect = vi.fn();
  observe = vi.fn();
  takeRecords = vi.fn(() => []);
  unobserve = vi.fn();
}

describe('landing route', async () => {
  beforeEach(() => {
    serverLocale.value = 'en';
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
  });

  it('lays the copy beside the looping phone clip, with the highlight shimmering', async () => {
    render(
      <LocaleProvider initialLocale="en">
        {await Page()}
      </LocaleProvider>,
    );

    const hero = screen.getByTestId('landing-hero');
    const heading = within(hero).getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Your people. Your rules.');
    expect(heading.querySelector('.lc-shine-text')).toHaveTextContent('Your rules.');
    expect(within(hero).getByText(/Group chat, voice rooms and encrypted DMs/)).toBeInTheDocument();
    expect(within(hero).getByText(/No email or phone number required/)).toBeInTheDocument();

    const heroPreview = within(hero).getByTestId('hero-product-preview');
    expect(within(heroPreview).getByAltText(/Obelisk mobile relay switcher/i)).toHaveAttribute('src', '/landing/relay-switcher.webp');
    expect([...heroPreview.querySelectorAll('source')].map((s) => s.getAttribute('src'))).toEqual([
      '/landing/relay-switcher.webm', '/landing/relay-switcher.mp4',
    ]);
  });

  it('shows the desktop clip full width on its own stage right after the hero', async () => {
    render(
      <LocaleProvider initialLocale="en">
        {await Page()}
      </LocaleProvider>,
    );

    const hero = screen.getByTestId('landing-hero');
    const stage = screen.getByTestId('landing-stage');
    expect(hero.nextElementSibling).toBe(stage);
    expect(within(stage).getByAltText(/Plaza channel/i)).toHaveAttribute('src', '/landing/plaza.webp');
    expect([...stage.querySelectorAll('source')].map((s) => s.getAttribute('src'))).toEqual([
      '/landing/plaza.webm', '/landing/plaza.mp4',
    ]);
  });

  it('keeps both clips muted and lazy, never autoplaying', async () => {
    render(
      <LocaleProvider initialLocale="en">
        {await Page()}
      </LocaleProvider>,
    );

    const videos = [screen.getByTestId('hero-product-preview'), screen.getByTestId('landing-stage')]
      .flatMap((el) => [...el.querySelectorAll('video')]);
    expect(videos).toHaveLength(2);
    for (const video of videos) {
      expect(video.muted).toBe(true);
      expect(video).toHaveAttribute('preload', 'none');
      expect(video.hasAttribute('autoplay')).toBe(false);
    }
  });

  it('keeps the latest screenshot preview cards below the hero', async () => {
    render(
      <LocaleProvider initialLocale="en">
        {await Page()}
      </LocaleProvider>,
    );

    const desktopPreview = screen.getByTestId('landing-preview-desktop');
    const mobilePreview = screen.getByTestId('landing-preview-mobile');
    expect(within(desktopPreview).getByAltText(/Obelisk desktop screenshot/i)).toHaveAttribute(
      'src',
      '/landing/desktop-end.png',
    );
    expect(within(mobilePreview).getByAltText(/Obelisk mobile screenshot: a channel conversation/i)).toHaveAttribute(
      'src',
      '/landing/mobile-chat.png',
    );
  });

  it('embeds the demo video between the hero and the screenshot cards', async () => {
    render(
      <LocaleProvider initialLocale="en">
        {await Page()}
      </LocaleProvider>,
    );

    const hero = screen.getByTestId('landing-hero');
    const video = screen.getByTestId('landing-demo-video');
    const desktopPreview = screen.getByTestId('landing-preview-desktop');

    // Document order: hero -> video -> screenshots.
    expect(hero.compareDocumentPosition(video) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(video.compareDocumentPosition(desktopPreview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows both conference photos and keeps the technical links after FAQ in a native disclosure', async () => {
    const { container } = render(<LocaleProvider>{await Page()}</LocaleProvider>);
    const photos = container.querySelectorAll('#featured article img');
    expect(photos).toHaveLength(2);
    expect(photos[0]).toHaveAttribute('alt', expect.stringContaining('LABITCONF'));
    expect(photos[0]).toHaveAttribute('width', '800');
    expect(photos[0]).toHaveAttribute('height', '602');
    expect(photos[1]).toHaveAttribute('alt', '');
    expect(photos[1].parentElement).toHaveTextContent('Fabricio Acosta');
    const stack = container.querySelector('#faq + #stack details');
    expect(stack?.querySelector('summary')).toHaveTextContent('What is Obelisk built with?');
    expect(stack).not.toHaveAttribute('open');
    expect(stack?.querySelectorAll('a[target="_blank"]')).toHaveLength(8);
    expect(stack?.querySelector('a[href="/guides/how-obelisk-works"]')).toBeInTheDocument();
    expect(container.querySelectorAll('#features .lc-feature svg.feature-art[aria-hidden="true"]')).toHaveLength(6);
  });

  it('shows first-party demo posters without fetching video or starting sound', async () => {
    render(
      <LocaleProvider initialLocale="en">
        {await Page()}
      </LocaleProvider>,
    );

    const video = screen.getByTestId('landing-demo-video');
    // No third-party frame on first paint - the whole point of the facade.
    expect(video.querySelector('iframe')).toBeNull();

    expect(video.querySelector('video')).toHaveAttribute('poster', '/landing/night.webp');
    expect(video.querySelector('video')).toHaveAttribute('preload', 'none');
    expect(video.querySelector('video')).not.toHaveAttribute('autoplay');
  });

  it('selects the phone recording without autoplaying it', async () => {
    const user = userEvent.setup();
    render(
      <LocaleProvider initialLocale="en">
        {await Page()}
      </LocaleProvider>,
    );

    const video = screen.getByTestId('landing-demo-video');
    const original = screen.getByTestId('guide-message').textContent;
    await user.click(within(video).getByRole('button', { name: 'From server to chat' }));
    expect(screen.getByTestId('guide-message').textContent).not.toEqual(original);
    expect(screen.getByTestId('guide-message')).toHaveTextContent('Nostr identity');
    expect(video.querySelector('video')).toHaveAttribute('src', '/landing/pocket.mp4');
    expect(video.querySelector('video')).not.toHaveAttribute('autoplay');
  });

  it('lists the games among the features, in both locales', async () => {
    render(<LocaleProvider>{await Page()}</LocaleProvider>);
    expect(screen.getByRole('heading', { name: 'Games in chat' })).toBeInTheDocument();
    expect(screen.getByText(/Chain Reaction, Vesta and Stacker/)).toBeInTheDocument();
  });

  it('allows the Spanish hero headline to wrap on narrow screens', async () => {
    serverLocale.value = 'es';
    render(
      <LocaleProvider initialLocale="es">
        {await Page()}
      </LocaleProvider>,
    );

    const hero = screen.getByTestId('landing-hero');
    const heading = within(hero).getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Tu gente. Tus reglas.');
    expect(hero.querySelector('source')).toHaveAttribute('src', '/landing/es/relay-switcher.webm');
    expect(screen.getByTestId('landing-stage').querySelector('source')).toHaveAttribute('src', '/landing/es/plaza.webm');
    expect(heading.className).not.toContain('whitespace-nowrap');
  });

});
