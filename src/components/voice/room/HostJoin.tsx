'use client';

import { useTranslations } from 'next-intl';
import { PhoneIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import { useParticipantProfile } from '@/hooks/voice/room/useParticipantProfile';

export default function HostJoin({ pubkey, join }: { pubkey: string; join: (pk: string) => void }) {
  const t = useTranslations();
  const { name } = useParticipantProfile(pubkey, true);
  return (
    <Button variant="pill" size="sm" className="mt-3 min-h-12 w-full gap-2 whitespace-normal" onClick={() => join(pubkey)}>
      <PhoneIcon size={18} /><span className="min-w-0 truncate">{t('voice.hostJoin', { name })}</span>
    </Button>
  );
}
