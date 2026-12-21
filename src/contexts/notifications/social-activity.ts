'use client';

import { createContext } from 'react';
import type { useSocialActivity } from '@/hooks/notifications/useSocialActivity';

export const SocialActivityContext = createContext<ReturnType<typeof useSocialActivity> | null>(null);
