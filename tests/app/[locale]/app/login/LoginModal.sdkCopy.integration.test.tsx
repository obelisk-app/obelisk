/**
 * Against the REAL @nostr-wot/ui login widget, in Spanish: the widget's own
 * copy (methods, paste step, new key, profile step) reads in the reader's
 * language, including the accessible labels in the app-owned profile form.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { lastKeyFileName, saveNewKeyFile } from '@tests/support/login-key-file';
import LoginModal from '@/app/[locale]/app/login/LoginModal';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

const push = vi.hoisted(() => vi.fn());

vi.mock('@/i18n/navigation', async () => (await import('@tests/support/mocks/i18n-navigation')).navigationMock({ useRouter: () => ({ push }) }));
vi.mock('@nostr-wot/data', async (importOriginal) => ({
  ...await importOriginal<typeof import('@nostr-wot/data')>(),
  getPool: () => ({ publish: vi.fn(() => [Promise.resolve('ok')]) }),
}));
vi.mock('@/services/media/blossom', () => ({ uploadToBlossom: vi.fn() }));

const renderEs = (methods: Array<'nip07' | 'import' | 'generate'>) => renderWithBridge(
  <LoginModal methods={methods} />,
  fakeBridge({ isLoggedIn: false, myPubkey: null }, { loginWithNsec: vi.fn(), loginWithNip07: vi.fn(), loginWithBunker: vi.fn() }),
  { locale: 'es' },
);

const dialogText = () => document.querySelector('.obelisk-login-modal')?.textContent ?? '';

describe('the SDK login widget in Spanish (real SDK)', () => {
  it('names every method and the extension offer in Spanish', async () => {
    renderEs(['nip07', 'import', 'generate']);
    expect(await screen.findByText('Crear una cuenta nueva')).toBeInTheDocument();
    // No extension in jsdom: its method is left out, and only the offer to install one shows.
    expect(screen.queryByText('Usar la extensión')).toBeNull();
    expect(screen.getByText('Ya tengo una cuenta')).toBeInTheDocument();
    expect(screen.getByText('Usar mi copia o clave privada')).toBeInTheDocument();
    expect(screen.getByText('Elegí tu archivo o pegá tu clave.')).toBeInTheDocument();
    expect(screen.getByText('Sin correo ni teléfono.')).toBeInTheDocument();
    expect(screen.getByText(/Instalá la extensión Nostr WoT/)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-label', 'Entrá a Obelisk');
    expect(dialogText()).not.toMatch(/Browser extension|Private key or key file|Create a new account|I already have|\u2014/);
  });

  it('shows the paste step in Spanish', async () => {
    renderEs(['import']);
    fireEvent.click(await screen.findByText('Usar mi copia o clave privada'));
    expect(await screen.findByPlaceholderText('nsec1… o hex de 64 caracteres')).toBeInTheDocument();
    expect(screen.getByText('Elegir archivo de respaldo')).toBeInTheDocument();
    expect(screen.getByText('El .txt que guardaste al crear la cuenta')).toBeInTheDocument();
    await waitFor(() => expect(dialogText()).toContain('Hacelo solo en un dispositivo propio.'));
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver' })).toBeInTheDocument();
    const key = screen.getByPlaceholderText(/nsec1/);
    fireEvent.change(key, { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Revisá tu clave');
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Usar mi copia o clave privada')).toBeInTheDocument();
  });

  it('shows the new key and the profile step in Spanish, without em dashes', async () => {
    renderEs(['generate']);
    fireEvent.click(await screen.findByText('Crear una cuenta nueva'));
    expect(await screen.findByText('Guardá tu copia')).toBeInTheDocument();
    await waitFor(() => expect(dialogText()).toContain('Si perdés tu clave, Obelisk no puede recuperarla.'));
    expect(screen.getByText('Mostrar clave privada')).toBeInTheDocument();
    expect(screen.queryByText(/nsec1/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Descargar .txt' })).toBeNull();
    expect(screen.getByText(/Para continuar, tenés que descargar/)).toBeInTheDocument();
    expect(screen.getByText(/El archivo .txt contiene tu clave privada/)).toBeInTheDocument();
    expect(dialogText()).not.toContain('\u2014');

    const ack = screen.getByRole('checkbox', { name: /Guardé el archivo/ });
    expect(ack).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    const file = await saveNewKeyFile();
    expect(file).toMatch(/nsec1[02-9ac-hj-np-z]{58}/);
    expect(lastKeyFileName).toMatch(/^obelisk-npub1[02-9ac-hj-np-z]{58}\.txt$/);
    expect(await screen.findByRole('button', { name: 'Volver a descargar' })).toBeInTheDocument();
    expect(screen.getByText(/Buscá obelisk-npub/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    fireEvent.click(ack);
    expect(ack).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByText('Armá tu perfil')).toBeInTheDocument();
    const about = await screen.findByPlaceholderText('Programo, cocino, salgo en bici.');
    expect(about).toHaveAccessibleName('Sobre mí (opcional)');
    expect(screen.getByRole('button', { name: 'Guardar el perfil y continuar' })).toBeInTheDocument();
  });
});
