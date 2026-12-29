import { useLocale } from 'next-intl';
import Link from '@/components/ui/navigation/Link';
import { cn } from '@/utils/style/cn';

const PATHS = {
  profile: { en: '/about', es: '/es/perfil' },
  home: { en: '/', es: '/es' },
  project: { en: '/projects/obelisk', es: '/es/proyectos/obelisk' },
} as const;

/** The portfolio publishes Spanish and English, with English as its default. */
export default function CreatorLink({ page }: { page: keyof typeof PATHS }) {
  const language = useLocale() === 'es' ? 'es' : 'en';
  return (
    <Link
      href={`https://www.fabriok.ar${PATHS[page][language]}`}
      hrefLang={language}
      target="_blank"
      className={cn(
        'underline-offset-4 hover:underline focus-visible:underline',
        page === 'project' ? 'text-lc-green' : 'text-lc-white hover:text-lc-green',
      )}
    >
      {/* i18n-exempt: creator's name */}Fabricio Acosta
    </Link>
  );
}
