import { describe, it, expect } from 'vitest';
import { render as rtlRender, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { LocaleProvider } from '@tests/support/intl';

/** Guide components link through the locale-aware `Link`, which needs the intl provider. */
const render = (ui: ReactElement) => rtlRender(<LocaleProvider initialLocale="en">{ui}</LocaleProvider>);
import ArticleShell from '@/components/guides/article/ArticleShell';
import GuideReturn from '@/components/guides/article/GuideReturn';

describe('ArticleShell', () => {
  it.each([
    ['#from-features', '/#feature-zaps'],
    ['#from-learn', '/#learn-bitcoin-zaps'],
    ['', '/guides'],
    ['#other', '/guides'],
  ])('returns to the originating card or guide index for %s', (hash, href) => {
    const original = window.location.href;
    try {
      window.history.replaceState(null, '', `/guides/bitcoin-zaps${hash}`);
      render(<GuideReturn slug="bitcoin-zaps" featureId="zaps" backLabel="All guides" backHref="/guides" homeLabel="Back home" />);
      const link = screen.getByTestId('guide-return');
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveTextContent(href === '/guides' ? 'All guides' : 'Back home');
    } finally {
      window.history.replaceState(null, '', original);
    }
  });
  const fm = {
    title: 'Hello',
    description: 'intro',
    heroComponent: 'wot',
    publishedAt: '2026-04-01',
    updatedAt: '2026-04-10',
    tags: ['a', 'b'],
  };

  it('renders title, description, tags, and body', () => {
    render(
      <ArticleShell
        frontmatter={fm}
        locale="en"
        slug="hello"
        readMinutes={5}
        backHref="/guides"
        backLabel="Back"
        readTimeLabel="min read"
        updatedLabel="Updated"
      >
        <p data-testid="body">body text</p>
      </ArticleShell>,
    );
    expect(screen.getByText('Hello')).toBeInTheDocument();
    expect(screen.getByText('intro')).toBeInTheDocument();
    expect(screen.getByText('#a')).toBeInTheDocument();
    expect(screen.getByText(/5 min read/)).toBeInTheDocument();
    expect(screen.getByTestId('body')).toHaveTextContent('body text');
  });

  it('does not render a per-article locale switcher', () => {
    render(
      <ArticleShell
        frontmatter={fm}
        locale="en"
        slug="hello"
        readMinutes={5}
        backHref="/guides"
        backLabel="Back"
        readTimeLabel="min read"
        updatedLabel="Updated"
      >
        <p>body</p>
      </ArticleShell>,
    );
    expect(screen.queryByText(/Leer en español/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Read in English/i)).not.toBeInTheDocument();
  });
});
