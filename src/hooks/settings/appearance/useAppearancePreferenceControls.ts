'use client';

import { useState } from 'react';
import { useAppearancePreferences } from '@/hooks/preferences/useAppearancePreferences';
import { resetAppearancePreferences } from '@/services/preferences/appearance';

/** Reset also discards unfinished hex edits when the saved colors are already the defaults. */
export function useAppearancePreferenceControls() {
  const prefs = useAppearancePreferences();
  const [resetVersion, setResetVersion] = useState(0);
  const reset = () => {
    resetAppearancePreferences();
    setResetVersion(version => version + 1);
  };
  return { prefs, reset, resetVersion };
}
