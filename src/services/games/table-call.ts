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
  private micTimer?: ReturnType<typeof setTimeout>;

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
      this.timer = setTimeout(() => this.close('network'), 30000);
      if (!await confirmTablePlayers(id, channel, startId, players, me, relay, this.approval.signal)) return this.close('network');
      if (this.ended) return;
      const client = new VoiceClient(`game:${startId}`, {
        fixedMembers: players, originRelayUrl: relay, signer, expectSfu: false,
        tableGrant: { visit: this.visit, active: this.approval.signal },
        uiSink: { ...silentVoiceUiSink(), setSignalingDegraded: degraded => {
          if (degraded) this.close('network');
        } },
        events: {
          onRemoteTracksChange: tracks => this.sync(tracks, players, me),
          onPeerConnectionStatesChange: states => this.patch({
            connected: players.filter(pk => pk !== me && states[pk] === 'connected').length,
          }),
          onLocalTracksChange: ({ mic }) => this.patch({ mic: mic && this.client?.getLocalTracks().mic?.readyState === 'live' }),
          onLeft: () => this.close('failed'),
        },
      });
      this.client = client;
      if (client.selfPubkey !== me) return this.close('failed');
      await client.join();
      clearTimeout(this.timer);
      if (!client.isJoined()) return this.close('failed');
      this.patch({ phase: 'joined' });
    } catch { this.close('failed'); }
  }

  async toggle() {
    if (this.ended || !this.client || this.state.phase !== 'joined' || this.state.pending) return;
    const client = this.client;
    const on = !this.state.mic;
    this.patch({ pending: true, error: undefined });
    // A permission sheet can stay open indefinitely. Leaving invalidates any
    // outstanding capture so a late permission grant cannot publish a track.
    this.micTimer = setTimeout(() => this.close(on ? 'denied' : 'failed'), 30000);
    try {
      const track = client.getLocalTracks().mic;
      if (!on && track) track.enabled = false;
      await client.setMicEnabled(on);
      if (this.ended) return;
      const source = client.getLocalTracks().mic;
      if (on && !source) return this.patch({ mic: false, error: 'denied' });
      if (on && source?.readyState !== 'live') return this.close('denied');
      if (on && source) source.addEventListener('ended', () => {
        if (this.client?.getLocalTracks().mic === source) this.close('denied');
      }, { once: true });
      this.patch({ mic: on });
    } catch {
      if (!on || this.client?.getLocalTracks().mic) this.close('failed');
      else this.patch({ error: 'denied' });
    } finally { clearTimeout(this.micTimer); this.patch({ pending: false }); }
  }

  private sync(tracks: RemoteTrack[], players: string[], me: string) {
    if (this.ended) return;
    const keep = new Map<string, MediaStreamTrack>();
    for (const { kind, pubkey, viaPubkey, trackId, stream } of tracks) {
      if (kind !== 'audio' || pubkey === me || pubkey !== viaPubkey || !players.includes(pubkey)) continue;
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
      audio.onpause = () => {
        if (!this.ended && this.outputs.get(track) === audio && track.readyState === 'live') {
          this.blocked.add(audio);
          this.patch({ blocked: true });
        }
      };
      this.play(audio);
    }
  }

  private play(audio: HTMLAudioElement) {
    void this.attemptPlayback(audio);
  }

  private async attemptPlayback(audio: HTMLAudioElement) {
    try {
      await audio.play();
      this.blocked.delete(audio);
    } catch {
      if (audio.srcObject && !this.ended) this.blocked.add(audio);
    }
    this.patch({ blocked: this.blocked.size > 0 });
  }

  resume() { for (const audio of this.blocked) this.play(audio); }

  close(error?: CallState['error']) {
    if (this.ended) return;
    this.ended = true;
    this.visit.removeEventListener('abort', this.onReset);
    this.approval.abort();
    clearTimeout(this.timer);
    clearTimeout(this.micTimer);
    for (const audio of this.outputs.values()) { audio.pause(); audio.srcObject = null; }
    this.outputs.clear();
    this.blocked.clear();
    void this.client?.leave(this.visit.aborted ? 'account-change' : undefined).catch(() => {});
    this.client = null;
    this.update({ phase: 'idle', connected: 0, mic: false, error });
  }
}
