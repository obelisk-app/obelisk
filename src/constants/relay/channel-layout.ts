/**
 * Relay: channel layout. Values the code in `services/relay/channel-layout.ts`
 * reads, kept here so every reader imports the one copy.
 */

import type { ChannelLayout } from '@/services/relay/channel-layout';

export const EMPTY_LAYOUT: ChannelLayout = { categories: [], channels: [], updatedAt: 0 };

// Local staging seed only. A signed layout (including an empty one) supersedes it.
export const TEST_GROUPS = [
  ['inicio', 'Inicio', ['qa17-bienvenida', 'qa17-anuncios']],
  ['comunidad', 'Comunidad', ['qa17-general', 'qa17-bitcoin', 'qa17-equipo']],
  ['taller', 'Taller', ['qa17-desarrollo', 'qa20-laboratorio', 'qa20-galeria']],
  ['publicaciones', 'Publicaciones', ['qa17-propuestas', 'qa17-errores', 'qa20-ideas']],
  ['voz', 'Voz y video', ['qa17-mate', 'qa20-cafe', 'qa17-reunion', 'qa20-auditorio', 'e6511758ad9f3280']],
] as const;
