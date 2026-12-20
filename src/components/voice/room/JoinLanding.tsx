'use client';

/**
 * The pre-join landing of a voice channel: who is already in the call
 * (from the bridge's kind 20078 detector), the Join button, and the error
 * from the last attempt. Pure presentation.
 */
import type { ActiveCallInfo } from '@/services/nostr-bridge';
import type { VoiceErrorCode } from '@/utils/voice/errors';
import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import PassiveCallRoster from './PassiveCallRoster';
import StageBackdrop from './StageBackdrop';
import RoomHeader from './RoomHeader';
import { MicIcon, PhoneIcon, ScreenShareIcon, ShieldIcon } from '@/assets/icons';

export function JoinLanding({
  displayName, activeCall, passiveCount, passiveParticipantPubkeys, browsingWhileConnected,
  onJoin, error, chatSlot, isChatOpen, hosting,
}: {
  displayName: string;
  activeCall: ActiveCallInfo | null;
  passiveCount: number;
  passiveParticipantPubkeys: readonly string[];
  /** The user is in another channel's call while looking at this one. */
  browsingWhileConnected: boolean;
  onJoin: () => void;
  hosting?: { hosts: { pk: string; label: string }[]; start: () => void; join: (pk: string) => void };
  error: VoiceErrorCode | null;
  chatSlot?: React.ReactNode;
  isChatOpen?: boolean;
}) {
  const t = useTranslations();
  return (
    <div className="relative flex-1 flex min-h-0 p-2 sm:p-3 gap-2" data-testid="voice-channel">
      <div className="flex-1 flex flex-col min-h-0 relative overflow-hidden rounded-2xl border border-lc-border bg-gradient-to-br from-indigo-950 via-indigo-900 to-violet-800 shadow-2xl">
        <StageBackdrop />
        <RoomHeader name={displayName} count={passiveCount} />
        <div className="relative z-10 flex-1 flex min-h-0 overflow-y-auto items-center-safe justify-center px-3 py-5 sm:p-6">
          <div className="text-center w-full min-w-0 max-w-sm [overflow-wrap:anywhere]">
            <div className="mx-auto mb-5 w-16 h-16 rounded-2xl bg-lc-green/10 ring-1 ring-lc-green/30 flex items-center justify-center text-lc-green">
              <MicIcon size={30} strokeWidth={2} />
            </div>
            <div className="text-xl font-semibold text-lc-white mb-1">{displayName}</div>
            <div className="text-sm text-white/80 mb-5">
              {passiveCount > 0
                ? t('voice.landing.inCall', { count: passiveCount })
                : t(activeCall ? 'voice.landing.live' : 'voice.landing.empty')}
              {browsingWhileConnected && (
                <span className="block mt-1 text-lc-white/70">{t('voice.stayConnected')}</span>
              )}
            </div>
            <PassiveCallRoster
              pubkeys={passiveParticipantPubkeys}
              count={passiveCount}
              mode={activeCall?.mode}
            />
            {hosting?.hosts.length ? hosting.hosts.map(host => (
              <Button key={host.pk} variant="pill" size="sm" className="mt-3 min-h-12 w-full gap-2 whitespace-normal" onClick={() => hosting.join(host.pk)}>
                <PhoneIcon size={18} /><span className="min-w-0 truncate">{t('voice.hostJoin', { name: host.label })}</span>
              </Button>
            )) : <Button
              variant="pill"
              size="sm"
              onClick={onJoin}
              className="mt-3 w-full min-h-12 gap-2 shadow-lg shadow-lc-green/15"
              data-testid="join-voice-btn"
              data-tour="voice-join"
            >
              <PhoneIcon size={18} />{hosting ? t('voice.meshJoin') : t('voice.join')}
            </Button>}
            {hosting && <div className="mt-3 space-y-4">
              {!hosting.hosts.length && <Button variant="bare" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-violet-200/50 bg-indigo-950/70 px-4 py-2 text-sm font-semibold text-violet-100 transition hover:bg-violet-800 focus-visible:ring-2 focus-visible:ring-violet-200" onClick={hosting.start} data-testid="host-voice-btn">
                <ScreenShareIcon size={18} className="shrink-0" />{t('voice.hostStart')}
              </Button>}
              <div className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-black/20 p-3.5 text-left text-xs leading-relaxed text-white/85">
                <ShieldIcon size={17} className="mt-0.5 shrink-0 text-violet-200" />{t('voice.hostNotice')}
              </div>
            </div>}
            {error && <div className="mt-4 text-xs text-red-300">{t(`voice.error.${error}`)}</div>}
          </div>
        </div>
      </div>
      {chatSlot && isChatOpen && (
        <div className="contents max-md:!block max-md:absolute max-md:inset-0 max-md:z-30 max-md:bg-lc-black/80 max-md:backdrop-blur-sm">
          {chatSlot}
        </div>
      )}
    </div>
  );
}
