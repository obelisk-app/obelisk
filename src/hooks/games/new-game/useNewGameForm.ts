'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CRSizeKey } from '@/lib/games/chain-reaction/chain-reaction';
import { readResumeState, playerCountOf } from '@/lib/games/vesta/resume';
import type { GameInfo } from '@/lib/games/core/catalog';
import { useMyPubkey } from '@/hooks/session/useSession';
import { newGameForm } from '@/services/games/new-game-form';
import { useForm } from '@/hooks/common/useForm';
import { currentRelayVisit, registerRelayResetHook } from '@/services/common/reset';
import type { Practice } from '@/lib/games/session/practice';
import { stackerMatchKey } from '@/utils/games/stacker/stacker-table-view';

/**
 * The new-table form: the common form over `newGameForm` (its options, who
 * plays, the clock, and the publishes that open the table), plus the two
 * steps it is shown in. It stays a hook because picking a game resets the
 * options to that game's own defaults, and a Vesta save file is read and
 * checked here before it becomes a value.
 */
export function useNewGameForm({
  channelId,
  onClose,
  onPostMarker,
}: {
  channelId: string;
  onClose: () => void;
  onPostMarker: (marker: string) => void;
}) {
  const t = useTranslations();
  const [selected, setSelected] = useState<GameInfo | null>(null);
  const myPubkey = useMyPubkey();
  const [practice, setPractice] = useState<Practice | null>(null);
  const [playing, setPlaying] = useState(false);
  const run = practice?.session.match ? stackerMatchKey(`${practice.session.startId}:${practice.session.id}`, practice.session.participants[0]) : null;
  // Back leaves the practice in this picker. Ending, replacing or closing
  // it releases its board without pulling the runner into other games.
  useEffect(() => {
    if (!run) return;
    return () => { void import('@/lib/games/stacker/run-registry').then(({ releaseRun }) => releaseRun(run)); };
  }, [run]);
  const visit = currentRelayVisit();
  useEffect(() => registerRelayResetHook(() => {
    setPractice(null);
    setPlaying(false);
    setSelected(null);
  }), []);
  const openPractice = (next: Practice) => {
    if (visit.aborted) return;
    setPractice(next);
    setSelected(null);
    setPlaying(true);
  };
  const form = useForm(newGameForm({
    channelId, selected, myPubkey, onPostMarker, onClose, onPractice: openPractice,
    playerLabel: (n) => t('games.newGame.player', { n }),
  }));
  const { values } = form;

  function choose(info: GameInfo) {
    setSelected(info);
    form.setError(null);
    // Each game brings its own sane clock: Chain Reaction is one click a turn,
    // a Vesta turn is a whole sequence of decisions.
    form.setValues({ resume: null, timeout: info.defaultTurnTimeoutS, localPlayers: 0, practice: false });
  }

  async function loadSave(file: File) {
    form.setError(null);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const state = readResumeState(parsed);
      if (!state) {
        form.setError(t('games.newGame.notVestaSave'));
        return;
      }
      form.set('resume', { data: parsed, players: playerCountOf(parsed) ?? state.players.length, name: file.name });
    } catch {
      form.setError(t('games.newGame.readFailed'));
    }
  }

  return {
    selected, setSelected, choose,
    practice, playing,
    changePractice: (next: Practice) => setPractice(prev => prev === practice && !visit.aborted ? next : prev),
    pausePractice: () => setPlaying(false), resumePractice: () => setPlaying(true),
    endPractice: () => { setPlaying(false); setPractice(null); },
    privateGame: values.practice,
    setPrivateGame: (value: boolean) => form.setValues({
      practice: value, localPlayers: value ? values.localPlayers || selected?.minPlayers || 1 : 0,
    }),
    size: values.size, setSize: (value: CRSizeKey) => form.set('size', value),
    seed: values.seed, setSeed: (value: string) => form.set('seed', value),
    // Typing a seed starts a fresh board, so it drops a loaded save.
    editVestaSeed: (value: string) => form.setValues({ seed: value, resume: null }),
    resume: values.resume, loadSave,
    timeout: values.timeout, setTimeoutS: (value: number) => form.set('timeout', value),
    localPlayers: values.localPlayers, setLocalPlayers: (value: number) => form.set('localPlayers', value),
    busy: form.submitting, error: form.error, create: () => void form.submit(),
  };
}

export type NewGameForm = ReturnType<typeof useNewGameForm>;
