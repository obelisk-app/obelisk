import type { ReactNode } from 'react';
import Heading from '@/components/ui/layout/Heading';
import Card from '@/components/ui/layout/Card';

/** One titled block of the author context. */
export default function AuthorDetailsSection({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <Card as="section" padding="xl" radius="2xl" className="min-w-0" data-testid={testId}>
      <Heading as="h2" className="mb-3 text-base font-bold tracking-tight text-lc-white">{title}</Heading>
      {children}
    </Card>
  );
}
