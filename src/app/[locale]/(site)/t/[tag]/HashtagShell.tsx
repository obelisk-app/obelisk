import Container from '@/components/ui/layout/Container';
import type { ReactNode } from 'react';
import Card from '@/components/ui/layout/Card';

/** Leave space for the fixed site navigation. */
export default function HashtagShell({ children }: { children: ReactNode }) {
  return (
    <Container as="main" width="3xl" className="min-h-[70vh] pb-14 pt-16 text-lc-white sm:px-6 sm:pt-24">
      <Card surface="black" padding="none" radius="2xl" className="max-sm:rounded-none max-sm:border-x-0">{children}</Card>
    </Container>
  );
}
