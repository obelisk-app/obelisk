'use client';

import { createContext } from 'react';

/** Only public viewers offer sign-in. Signed-in readers and other hosts get null. */
export const ViewerLoginContext = createContext<(() => void) | null>(null);
