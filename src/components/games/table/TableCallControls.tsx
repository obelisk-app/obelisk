import { useTranslations } from 'next-intl';
import { HeadphonesIcon, MicIcon, MicOffIcon, PhoneIcon, PhoneOffIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import ModalFooter from '@/components/ui/overlays/ModalFooter';
import type { CallState } from '@/services/games/table-call';

export default function TableCallControls({ state, unavailable, join, leave, toggle, resume, review, open, dismiss }: {
  state: CallState; unavailable?: CallState['error']; review: boolean; open: () => void; dismiss: () => void;
  join: () => void; leave: () => void; toggle: () => void; resume: () => void;
}) {
  const t = useTranslations();
  const problem = unavailable ?? state.error;
  const status = state.phase === 'joining' ? t('games.voice.joining') : state.pending ? t('common.loading') : state.connected
    ? t('games.voice.connected', { count: state.connected + 1 }) : t('games.voice.waiting');
  return <div className="table-audio" data-phase={state.phase} data-connected={state.connected}>
    {state.phase === 'idle' ? <Button size="icon-touch" variant="ghost" data-testid="table-call" title={t('games.voice.title')}
      aria-label={t('games.voice.title')} onClick={open}><PhoneIcon size={19} /></Button> : <>
      {state.blocked ? <Button variant="outline" className="table-play-audio" data-testid="call-play" title={status}
        onClick={resume}><HeadphonesIcon size={18} />{t('games.voice.play')}</Button> :
        <span className="table-audio-state" role="status">{status}</span>}
      {state.phase === 'joined' && <Button variant="ghost" size="icon-touch" data-testid="call-mic" disabled={state.pending}
        aria-pressed={state.mic} aria-label={t(state.mic ? 'games.voice.mute' : 'games.voice.talk')}
        title={t(state.mic ? 'games.voice.mute' : 'games.voice.talk')} onClick={toggle}>
        {state.mic ? <MicIcon size={20} /> : <MicOffIcon size={20} />}
      </Button>}
      <Button size="icon-touch" variant="ghost" className="table-hangup" data-testid="call-leave" title={t('games.voice.leave')}
        aria-label={t('games.voice.leave')} onClick={leave}><PhoneOffIcon size={19} /></Button>
    </>}
    {state.error && !review && <div className="table-call-error" role="alert">{t(`games.voice.${state.error}`)}</div>}
    {review && <Modal testId="call-review" onClose={dismiss} layerClassName="z-[120]" panelClassName="duel-guide game-voice-dialog">
      <ModalHeader title={t('games.voice.title')} onClose={dismiss} />
      <div className="space-y-3 p-5 text-sm leading-relaxed text-lc-white">
        {problem && <div role="alert" className="text-amber-300">{t(`games.voice.${problem}`)}</div>}
        {!unavailable && <><div>{t('games.voice.players')}</div><div>{t('games.voice.privacy')}</div></>}
      </div>
      <ModalFooter cancel={{ onClick: dismiss }} actions={unavailable ? [] : [
        { label: t('games.voice.join'), testId: 'call-join', onClick: join },
      ]} />
    </Modal>}
  </div>;
}
