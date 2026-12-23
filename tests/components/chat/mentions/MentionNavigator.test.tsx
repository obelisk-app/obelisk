import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useRef } from 'react';
import MentionNavigator from '@/components/chat/mentions/MentionNavigator';
import { LocaleProvider } from '@tests/support/intl';

/** The component reads its copy from the dictionary, so it needs a provider. */
const renderLocalized = (ui: React.ReactElement) => render(
  <LocaleProvider initialLocale="en">{ui}</LocaleProvider>,
);


// CSS.escape exists in jsdom but make sure
beforeEach(() => {
  if (typeof CSS === 'undefined' || !CSS.escape) {
    (globalThis as { CSS: { escape: (s: string) => string } }).CSS = { escape: (s: string) => s };
  }
});

function Harness({ eventIds }: { eventIds: ReadonlyArray<string> }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} style={{ height: 200, overflow: 'auto' }}>
      {eventIds.map((id) => (
        <div key={id} data-msg-id={id} style={{ height: 60 }}>
          msg {id}
        </div>
      ))}
      <MentionNavigator scrollRef={ref} eventIds={eventIds} />
    </div>
  );
}

describe('MentionNavigator', () => {
  it('jumps to a single pending reply through the count button', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
    try {
      const { container } = renderLocalized(<Harness eventIds={['only']} />);
      fireEvent.click(screen.getByRole('button', { name: '1 mention or reply' }));
      expect(container.querySelector('[data-msg-id="only"]')).toHaveClass('ring-lc-green');
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });

  it('renders nothing when there are no highlights and user is at the bottom', () => {
    renderLocalized(<Harness eventIds={[]} />);
    expect(screen.queryByLabelText(/Mention navigation/i)).toBeNull();
    // Jump-to-latest also hidden because we haven't scrolled.
    expect(screen.queryByLabelText(/Jump to latest message/i)).toBeNull();
  });

  it('renders the count widget when highlights exist', () => {
    renderLocalized(<Harness eventIds={['a', 'b', 'c']} />);
    expect(screen.getByLabelText(/Mention navigation/i)).toBeInTheDocument();
    // Format: "1 / 3 mentions"
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3 mentions or replies' })).toBeInTheDocument();
  });

  it('disables prev at the start and next at the end', () => {
    renderLocalized(<Harness eventIds={['a', 'b']} />);
    const prev = screen.getByLabelText(/Previous mention/i) as HTMLButtonElement;
    const next = screen.getByLabelText(/Next mention/i) as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(prev.disabled).toBe(false);
    expect(next.disabled).toBe(true);
  });

  it('clicking next advances and highlights the next id within the timeline', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(() => {});
    try {
      const { container } = renderLocalized(<Harness eventIds={['a', 'b', 'c']} />);
      fireEvent.click(screen.getByLabelText(/Next mention/i));
      expect(container.querySelector('[data-msg-id="b"]')).toHaveClass('ring-lc-green');
      expect(spy).not.toHaveBeenCalled();
      // Index should have advanced from 1/3 to 2/3.
      expect(screen.getByText('2')).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });

  it('F7 advances, Shift+F7 goes back (Discord parity)', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(() => {});
    try {
      const { container } = renderLocalized(<Harness eventIds={['a', 'b', 'c']} />);
      const positionEl = () => container.querySelector('.text-lc-green')?.textContent;
      expect(positionEl()).toBe('1');
      fireEvent.keyDown(window, { key: 'F7' });
      expect(positionEl()).toBe('2');
      fireEvent.keyDown(window, { key: 'F7' });
      expect(positionEl()).toBe('3');
      fireEvent.keyDown(window, { key: 'F7', shiftKey: true });
      expect(positionEl()).toBe('2');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('does not hijack F7 when focused inside an input', () => {
    renderLocalized(
      <>
        <input data-testid="composer" />
        <Harness eventIds={['a', 'b']} />
      </>,
    );
    const inp = screen.getByTestId('composer');
    inp.focus();
    fireEvent.keyDown(inp, { key: 'F7' });
    // Index unchanged at 1.
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('clamps the index when eventIds shrinks (e.g. user acked one)', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(() => {});
    try {
      const { container, rerender } = renderLocalized(<Harness eventIds={['a', 'b', 'c']} />);
      const positionEl = () => container.querySelector('.text-lc-green')?.textContent;
      fireEvent.click(screen.getByLabelText(/Next mention/i));
      fireEvent.click(screen.getByLabelText(/Next mention/i));
      expect(positionEl()).toBe('3');
      // Now shrink the list: pointer should clamp to within bounds.
      rerender(<LocaleProvider initialLocale="en">{<><Harness eventIds={['a']} /></>}</LocaleProvider>);
      expect(positionEl()).toBe('1');
    } finally {
      spy.mockRestore();
    }
  });
});
