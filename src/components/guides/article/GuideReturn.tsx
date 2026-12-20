'use client';
import Link from '@/components/ui/navigation/Link';
import { useGuideReturn } from '@/hooks/marketing/useGuideReturn';

export default function GuideReturn({ slug, featureId, backHref, backLabel, homeLabel }: {
  slug: string; featureId?: string; backHref: string; backLabel: string; homeLabel: string;
}) {
  const home = useGuideReturn(slug, featureId);
  return (
    <Link href={home ?? backHref} variant="button" buttonVariant="pillSecondary" size="sm"
      className="mb-6 inline-flex items-center gap-2 border border-white/20" data-testid="guide-return">
      {home ? homeLabel : <><span aria-hidden="true">←</span>{backLabel}</>}
    </Link>
  );
}
