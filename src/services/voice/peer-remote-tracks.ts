/**
 * What a `Peer` knows about the tracks the remote sends it: the voice kind
 * and origin each track id was announced with (`trackinfo` arrives before
 * the track), and the grace period a muted remote video gets before it is
 * reported ended.
 */
import type { VoiceTrackKind } from '@/types/voice/protocol';
import type { PeerEvents } from '@/types/voice/peer';
import { REMOTE_VIDEO_MUTE_GRACE_MS } from '@/constants/voice/peer-remote-tracks';

export class PeerRemoteTracks {
  private readonly kinds = new Map<string, VoiceTrackKind>();
  private readonly origins = new Map<string, string>();
  private readonly streams = new Map<string, string>();
  private readonly detach = new Map<string, () => void>();

  constructor(private readonly events: Pick<PeerEvents, 'onRemoteTrack' | 'onRemoteTrackEnded'>) {}

  /** A `trackinfo` signal named the kind (and origin) of an incoming track id. */
  announce(trackId: string, kind: VoiceTrackKind, originPubkey?: string, streamId?: string): void {
    if (streamId) this.streams.set(streamId, trackId);
    this.kinds.set(trackId, kind);
    if (originPubkey) this.origins.set(trackId, originPubkey);
    else this.origins.delete(trackId);
  }

  handleTrack(track: MediaStreamTrack, stream: MediaStream): void {
    // A reused transceiver retains its receiver track id. Obelisk puts each
    // published track in its own stream, whose msid survives renegotiation.
    const id = this.streams.get(stream.id) ?? track.id;
    const kind = this.kinds.get(id) ?? (track.kind === 'audio' ? 'audio' : 'camera');
    // Renegotiation can remove audio from its stream while the receiver
    // stays live. Listen to the current stream only: the same receiver can
    // be rebound before the previous stream's removal event arrives.
    this.detach.get(track.id)?.();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unmute = () => { clearTimeout(timer); };
    const mute = () => { unmute(); timer = setTimeout(ended, REMOTE_VIDEO_MUTE_GRACE_MS); };
    const removed = (e: MediaStreamTrackEvent) => { if (e.track === track) ended(); };
    const detach = () => {
      unmute();
      track.removeEventListener('ended', ended);
      track.removeEventListener('mute', mute);
      track.removeEventListener('unmute', unmute);
      stream.removeEventListener?.('removetrack', removed);
      this.detach.delete(track.id);
    };
    const ended = () => {
      if (this.detach.get(track.id) !== detach) return;
      detach();
      this.events.onRemoteTrackEnded(track.id);
    };
    this.detach.set(track.id, detach);
    track.addEventListener('ended', ended);
    stream.addEventListener?.('removetrack', removed);
    if (kind === 'camera' || kind === 'screen') {
      track.addEventListener('mute', mute);
      track.addEventListener('unmute', unmute);
    }
    this.events.onRemoteTrack(track, stream, kind, this.origins.get(id));
  }

  /** Drop listeners and pending mute-grace timers. */
  stop(): void {
    for (const detach of this.detach.values()) detach();
  }
}
