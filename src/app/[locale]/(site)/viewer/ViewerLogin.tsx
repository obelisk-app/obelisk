'use client';

import { lazy, Suspense, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ViewerLoginContext } from '@/contexts/social/viewer-login';
import { useViewerLogin } from '@/hooks/social/viewer/useViewerLogin';
import Spinner from '@/components/ui/feedback/Spinner';

const LoginModal = lazy(() => import('../../app/login/LoginModal'));

/** One on-demand login for the whole document, including its streamed sidebar. */
export default function ViewerLogin({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const { requestLogin, open, dismiss } = useViewerLogin();
  return (
    <ViewerLoginContext.Provider value={requestLogin}>
      {children}
      {open && (
        <Suspense fallback={<Spinner label={t('common.loading')} className="fixed left-1/2 top-1/2 z-50" />}>
          <LoginModal onClose={dismiss} onSuccess={dismiss} />
        </Suspense>
      )}
    </ViewerLoginContext.Provider>
  );
}
