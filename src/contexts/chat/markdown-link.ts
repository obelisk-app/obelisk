'use client';

import { createContext } from 'react';

/** Link labels, including nested emphasis, must not contain profile buttons. */
export const MarkdownLinkContext = createContext(false);
