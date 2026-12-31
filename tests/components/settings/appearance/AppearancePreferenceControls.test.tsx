import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('AppearancePreferenceControls', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('updates accent, background, and button colors', async () => {
    const user = userEvent.setup();
    const { default: AppearancePreferenceControls } = await import('@/components/settings/appearance/AppearancePreferenceControls');
    const { getAppearancePreferences } = await import('@/services/preferences/appearance');
    const { LocaleProvider } = await import('@tests/support/intl');

    render(<LocaleProvider initialLocale="en"><AppearancePreferenceControls /></LocaleProvider>);

    await user.clear(screen.getByTestId('appearance-accent-color'));
    await user.type(screen.getByTestId('appearance-accent-color'), '#7ec8ff');
    await user.clear(screen.getByTestId('appearance-background-color'));
    await user.type(screen.getByTestId('appearance-background-color'), '#111827');
    await user.clear(screen.getByTestId('appearance-button-color'));
    await user.type(screen.getByTestId('appearance-button-color'), '#f0c14a');
    await user.clear(screen.getByTestId('appearance-bubble-color'));
    await user.type(screen.getByTestId('appearance-bubble-color'), '#ff7ad9');
    await user.selectOptions(screen.getByTestId('appearance-bubble-animation'), 'drift');

    expect(getAppearancePreferences()).toMatchObject({
      accentColor: '#7ec8ff',
      backgroundColor: '#111827',
      buttonColor: '#f0c14a',
      bubbleColor: '#ff7ad9',
      bubbleAnimation: 'drift',
    });
  });

  it('renders the compact mobile controls and resets to defaults', async () => {
    const user = userEvent.setup();
    const { default: AppearancePreferenceControls } = await import('@/components/settings/appearance/AppearancePreferenceControls');
    const { getAppearancePreferences, setAppearancePreference } = await import('@/services/preferences/appearance');
    const { LocaleProvider } = await import('@tests/support/intl');
    setAppearancePreference('accentColor', '#7ec8ff');
    setAppearancePreference('backgroundColor', '#111827');
    setAppearancePreference('buttonColor', '#f0c14a');
    setAppearancePreference('bubbleColor', '#ff7ad9');
    setAppearancePreference('bubbleAnimation', 'orbit');

    render(<LocaleProvider initialLocale="en"><AppearancePreferenceControls variant="mobile" /></LocaleProvider>);

    expect(screen.getByTestId('appearance-controls')).toHaveClass('settings-section');

    await user.click(screen.getByRole('button', { name: /reset appearance/i }));

    expect(getAppearancePreferences()).toMatchObject({
      accentColor: '#b4f953',
      backgroundColor: '#0a0a0a',
      buttonColor: '#b4f953',
      bubbleColor: '#b4f953',
      bubbleAnimation: 'float',
    });
  });

  it('resets only the requested color and restores an incomplete draft without changing other controls', async () => {
    const user = userEvent.setup();
    const { default: AppearancePreferenceControls } = await import('@/components/settings/appearance/AppearancePreferenceControls');
    const { getAppearancePreferences, setAppearancePreference } = await import('@/services/preferences/appearance');
    const { LocaleProvider } = await import('@tests/support/intl');
    setAppearancePreference('accentColor', '#ff6633');
    setAppearancePreference('backgroundColor', '#112244');
    render(<LocaleProvider initialLocale="en"><AppearancePreferenceControls /></LocaleProvider>);
    const field = screen.getByTestId('appearance-accent-color');
    const reset = screen.getByRole('button', { name: 'Reset color: Accent' });
    await user.click(reset);
    expect(reset).toBeDisabled();
    expect(getAppearancePreferences()).toMatchObject({ accentColor: '#b4f953', backgroundColor: '#112244' });
    await user.clear(field);
    expect(field).toBeInvalid();
    await user.click(reset);
    expect(field).toHaveValue('#b4f953');
    expect(field).toBeValid();
  });

  it('clears unfinished colors on a full reset even if nothing was saved', async () => {
    const user = userEvent.setup();
    const { default: AppearancePreferenceControls } = await import('@/components/settings/appearance/AppearancePreferenceControls');
    const { LocaleProvider } = await import('@tests/support/intl');
    render(<LocaleProvider initialLocale="en"><AppearancePreferenceControls /></LocaleProvider>);
    const accent = screen.getByTestId('appearance-accent-color');
    const background = screen.getByTestId('appearance-background-color');
    await user.clear(accent);
    await user.type(accent, '#12');
    await user.clear(background);
    expect(accent).toBeInvalid();
    expect(background).toBeInvalid();
    await user.click(screen.getByRole('button', { name: /reset appearance/i }));
    expect(accent).toHaveValue('#b4f953');
    expect(background).toHaveValue('#0a0a0a');
    expect(accent).toBeValid();
    expect(background).toBeValid();
  });

  it('keeps each shell skin on the migrated controls', async () => {
    const { default: AppearancePreferenceControls } = await import('@/components/settings/appearance/AppearancePreferenceControls');
    const { LocaleProvider } = await import('@tests/support/intl');
    const { unmount } = render(<LocaleProvider initialLocale="en"><AppearancePreferenceControls /></LocaleProvider>);
    expect(screen.getByTestId('appearance-accent-color')).toHaveClass('w-24', 'rounded-md', 'bg-lc-dark', 'font-mono');
    expect(screen.getByTestId('appearance-bubble-animation')).toHaveClass('w-full', 'bg-lc-dark', 'text-xs');
    unmount();
    render(<LocaleProvider initialLocale="en"><AppearancePreferenceControls variant="mobile" /></LocaleProvider>);
    expect(screen.getByTestId('appearance-accent-color').className).toBe('appearance-hex-input');
    expect(screen.getByTestId('appearance-bubble-animation').className).toBe('appearance-select');
    expect(screen.getByTestId('appearance-bubble-animation')).toHaveAccessibleName();
  });

  it('keeps a half-typed colour as a draft, stores a whole one lowercased, and shows a reset', async () => {
    const user = userEvent.setup();
    const { default: AppearancePreferenceControls } = await import('@/components/settings/appearance/AppearancePreferenceControls');
    const { getAppearancePreferences } = await import('@/services/preferences/appearance');
    const { LocaleProvider } = await import('@tests/support/intl');
    render(<LocaleProvider initialLocale="en"><AppearancePreferenceControls /></LocaleProvider>);

    const before = getAppearancePreferences().accentColor;
    const field = screen.getByTestId('appearance-accent-color');
    await user.clear(field);
    await user.type(field, '#12');
    expect(field).toHaveValue('#12');
    expect(getAppearancePreferences().accentColor).toBe(before);
    await user.type(field, 'ABCD');
    expect(getAppearancePreferences().accentColor).toBe('#12abcd');
    expect(field).toHaveValue('#12abcd');

    await user.click(screen.getByRole('button', { name: /reset appearance/i }));
    expect(field).toHaveValue('#b4f953');
  });
});
