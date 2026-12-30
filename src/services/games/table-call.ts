import { VoiceClient } from '@/services/voice/client';
import { silentVoiceUiSink } from '@/services/voice/ui-sink';
import { MAX_PARTICIPANTS, type VoiceSigner } from '@/constants/voice/client';
import type { RemoteTrack } from '@/services/voice/room-state';
import { confirmTablePlayers } from './confirm-table';
import { currentRelayVisit } from '@/services/common/reset';

export type CallState = {
  phase: 'idle' | 'joining' | 'joined';
  connected: number;
  mic: boolean;
  pending?: boolean;
  blocked?: boolean;
  error?: 'failed' | 'denied' | 'otherCall' | 'limit' | 'signer' | 'network';
};

/** Only mounted while playing. Keep audio separate from the channel call's
 * background sink. A stale permission result must never re-open a table. */
export class TableCall {
  private client: VoiceClient | null = null;
  private outputs = new Map<MediaStreamTrack, HTMLAudioElement>();
  private blocked = new Set<HTMLAudioElement>();
  private state: CallState = { phase: 'joining', connected: 0, mic: false };
  private ended = false;
  private readonly approval = new AbortController();
  private readonly visit = currentRelayVisit();
  private readonly onReset = () => this.close();
  private started = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly update: (state: CallState) => void) {}

  private patch(change: Partial<CallState>) {
    if (this.ended) return;
    this.state = { ...this.state, ...change };
    this.update(this.state);
  }

  async join(me: string, startId: string, players: string[], relay: string, signer: VoiceSigner, id: string, channel: string) {
    if (this.ended || this.started) return;
    if (this.visit.aborted) return this.close();
    this.visit.addEventListener('abort', this.onReset, { once: true });
    this.started = true;
    if (!relay || !/^[a-f0-9]{64}$/.test(startId) || !players.includes(me) || players.length < 2 ||
      new Set(players).size !== players.length || players.some(pk => !/^[a-f0-9]{64}$/.test(pk))) return this.close('failed');
    if (players.length > MAX_PARTICIPANTS) return this.close('limit');
    try {
      if (!await confirmTablePlayers(id, channel, startId, players, me, relay, this.approval.signal)) return this.close('network');
      if (this.ended) return;
      const client = new VoiceClient(`game:${startId}`, {
        fixedMembers: players, originRelayUrl: relay, signer, expectSfu: false,
        tableGrant: { visit: this.visit, active: this.approval.signal },
        uiSink: { ...silentVoiceUiSink(), setSignalingDegraded: degraded => {
          if (degraded) this.close('network');
        } },
        events: {
          onRemoteTracksChange: tracks => this.sync(tracks, players),
          onPeerConnectionStatesChange: states => this.patch({
            connected: players.filter(pk => pk !== me && states[pk] === 'connected').length,
          }),
          onLocalTracksChange: ({ mic }) => this.patch({ mic }),
          onLeft: () => this.close('failed'),
        },
      });
      this.client = client;
      if (client.selfPubkey !== me) return this.close('failed');
      this.timer = setTimeout(() => this.close('network'), 30000);
      await client.join();
      clearTimeout(this.timer);
      if (!this.ended && client.isJoined()) this.patch({ phase: 'joined' });
    } catch { this.close('failed'); }
  }

  async toggle() {
    if (this.ended || !this.client || this.state.phase !== 'joined' || this.state.pending) return;
    this.patch({ pending: true, error: undefined });
    const on = !this.state.mic;
    try {
      const track = this.client.getLocalTracks().mic;
      if (!on && track) track.enabled = false;
      await this.client.setMicEnabled(on);
      const source = this.client.getLocalTracks().mic;
      if (on && source && !this.ended) source.addEventListener('ended', () => {
        if (this.client?.getLocalTracks().mic === source) this.close('denied');
      }, { once: true });
    } catch {
      if (!on || this.client?.getLocalTracks().mic) this.close('failed');
      else this.patch({ error: 'denied' });
    } finally { this.patch({ pending: false }); }
  }

  private sync(tracks: RemoteTrack[], players: string[]) {
    if (this.ended) return;
    const keep = new Map<string, MediaStreamTrack>();
    for (const { kind, pubkey, viaPubkey, trackId, stream } of tracks) {
      if (kind !== 'audio' || pubkey !== viaPubkey || !players.includes(pubkey)) continue;
      const track = stream.getAudioTracks().find(t => t.id === trackId && t.readyState === 'live');
      if (track) keep.set(pubkey, track);
    }
    const active = new Set(keep.values());
    for (const [track, audio] of this.outputs) {
      if (active.has(track)) continue;
      audio.pause();
      audio.srcObject = null;
      this.outputs.delete(track);
      this.blocked.delete(audio);
    }
    this.patch({ blocked: this.blocked.size > 0 });
    for (const track of active) {
      if (this.outputs.has(track)) continue;
      const audio = new Audio();
      audio.srcObject = new MediaStream([track]);
      this.outputs.set(track, audio);
      this.play(audio);
    }
  }

  private play(audio: HTMLAudioElement) {
    void audio.play().then(() => this.blocked.delete(audio), () => {
      if (audio.srcObject) this.blocked.add(audio);
    }).finally(() => this.patch({ blocked: this.blocked.size > 0 }));
  }

  resume() { for (const audio of this.blocked) this.play(audio); }

  close(error?: CallState['error']) {
    if (this.ended) return;
    this.ended = true;
    this.visit.removeEventListener('abort', this.onReset);
    this.approval.abort();
    clearTimeout(this.timer);
    for (const audio of this.outputs.values()) { audio.pause(); audio.srcObject = null; }
    this.outputs.clear();
    this.blocked.clear();
    void this.client?.leave(this.visit.aborted ? 'account-change' : undefined).catch(() => {});
    this.client = null;
    this.update({ phase: 'idle', connected: 0, mic: false, error });
  }
}
