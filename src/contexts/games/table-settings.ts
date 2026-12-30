import { createContext } from 'react';

/** Let a lazy board put its own controls in the menu without moving or restarting the board. */
export const TableSettings = createContext<{ target: HTMLElement | null; covered: boolean }>({ target: null, covered: false });
