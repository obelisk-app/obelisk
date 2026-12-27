/**
 * The `obelisk-control` data channel of one `Peer`: the hello and the
 * periodic peer snapshots that drive transitive discovery, the ping/pong
 * heartbeat with its dead-peer timeout, and the fast bye. Rides the data
 * channel simple-peer opens beside the media.
 */
import {
  CONTROL_CHANNEL_LABEL,
  DEAD_PEER_TIMEOUT_MS,
  PEER_SNAPSHOT_INTERVAL_MS,
  PING_INTERVAL_MS,
} from '@/constants/voice/control-channel';
import type { ControlMessage } from '@/types/voice/control-channel';
import type { VoiceSignalPayload } from '@/types/voice/protocol';
import { pushVoiceDebug } from './debug';
import type { PeerEvents, PeerOptions } from '@/types/voice/peer';

export function decodeControl(data: unknown): ControlMessage | null {
  try {
    if (typeof data === 'string') return JSON.parse(data) as ControlMessage;
    if (data instanceof ArrayBuffer) return JSON.parse(new TextDecoder().decode(new Uint8Array(data))) as ControlMessage;
    if (ArrayBuffer.isView(data)) {
      return JSON.parse(new TextDecoder().decode(
        new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      )) as ControlMessage;
    }
    return JSON.parse(String(data)) as ControlMessage;
  } catch {
    return null;
  }
}

export interface ControlChannelHost {
  /** The data channel, as simple-peer exposes it. */
  readonly channel: { readonly connected: boolean; readonly _channel?: RTCDataChannel | null; send(data: string): void };
  readonly events: Pick<PeerEvents, 'onTransitivePeers' | 'onControlPeerSnapshot' | 'onControlPeerAdded' | 'onControlPeerRemoved' | 'onPeerDead'>;
  readonly sessionId: string;
  isClosed(): boolean;
  checkInbound?(): Promise<boolean> | undefined;
  onSignal?(payload: VoiceSignalPayload): void;
}

export class PeerControlChannel {
  private started = false;
  private receivedHello = false;
  private mediaStarted = false;
  private legacyTimer: ReturnType<typeof setTimeout> | null = null;
  private remoteSignals = false;
  private hostedPc?: RTCPeerConnection;
  private opening?: AbortController;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private snapshotTimer: ReturnType<typeof setInterval> | null = null;
  private deadTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly host: ControlChannelHost,
    private readonly control: PeerOptions['control'],
  ) {}

  isOpen(): boolean {
    if (this.host.channel.connected) return true;
    const raw = this.host.channel._channel;
    return this.hostedPc?.connectionState === 'connected' && raw?.label === CONTROL_CHANNEL_LABEL && raw.readyState === 'open';
  }

  // Chromium can leave the ICE indicator at "new" while the PC is connected
  // and the ordered channel already receives messages. simple-peer then
  // withholds `connect`, although its send() uses this open channel directly.
  watchHosted(pc: RTCPeerConnection): void {
    if (!this.control?.onMediaReady) return;
    this.hostedPc = pc;
    const { signal } = this.opening = new AbortController();
    const watch = (channel: RTCDataChannel) => {
      if (channel.label !== CONTROL_CHANNEL_LABEL) return;
      if (channel.readyState === 'open') this.tryHostedStart();
      else channel.addEventListener('open', () => this.tryHostedStart(), { once: true, signal });
    };
    const local = this.host.channel._channel;
    if (local) watch(local);
    else pc.addEventListener('datachannel', e => watch(e.channel), { signal });
  }

  tryHostedStart(): void {
    if (this.hostedPc && this.isOpen()) this.start();
  }

  // Hosted rooms negotiate the control channel first. Sending trackinfo on
  // the relay while rebuilding can lose the microphone before either peer
  // has a working route. Older clients may never send a hello.
  waitingForMedia(): boolean {
    return !!this.control?.onMediaReady && !this.mediaStarted;
  }

  private startMedia(): void {
    if (!this.started || this.host.isClosed() || !this.waitingForMedia()) return;
    if (this.legacyTimer) clearTimeout(this.legacyTimer);
    this.legacyTimer = null;
    this.mediaStarted = true;
    this.control?.onMediaReady?.();
  }

  /** Incoming RTP can keep flowing while the other tab's JS timers are
   * throttled. Only new packets count; a frozen counter still times out. */
  receivedMedia(): void {
    if (this.started && this.isOpen() && !this.host.isClosed()) this.armDeadTimer();
  }

  /** The data channel connected: say hello, start the heartbeat and the snapshots. */
  start(): void {
    if (!this.control || this.started || this.host.isClosed()) return;
    this.opening?.abort();
    this.started = true;
    this.broadcast({
      type: 'hello',
      peers: this.control.getCurrentPeers(),
      sessionId: this.host.sessionId,
      build: this.control.selfBuild,
      signalTransport: 1,
    });
    this.armDeadTimer();
    this.pingTimer = setInterval(
      () => this.broadcast({ type: 'ping', ts: Date.now() }),
      PING_INTERVAL_MS,
    );
    this.snapshotTimer = setInterval(
      () => this.broadcast({
        type: 'peerSnapshot',
        peers: this.control?.getCurrentPeers() ?? [],
        ts: Date.now(),
      }),
      PEER_SNAPSHOT_INTERVAL_MS,
    );
    this.control.metrics.controlChannel.opened++;
    if (this.receivedHello) this.startMedia();
    else if (this.waitingForMedia()) this.legacyTimer = setTimeout(() => this.startMedia(), 1500);
  }

  sendSignal(payload: VoiceSignalPayload): boolean {
    if (!this.control || !this.remoteSignals || this.host.isClosed()) return false;
    const sent = this.broadcast({ type: 'signal', payload });
    if (sent) pushVoiceDebug({ kind: 'control-msg', payload: { direction: 'send', type: payload.type, seq: payload.seq } });
    return sent;
  }

  broadcast(message: ControlMessage): boolean {
    if (!this.isOpen()) return false;
    // simple-peer throws on a channel that closed between the check and the
    // send; the message is best effort by design (the relay bye and the
    // heartbeat timeout cover a lost one).
    try { this.host.channel.send(JSON.stringify(message)); return true; } catch { return false; }
  }

  handle(message: ControlMessage | null): void {
    if (this.host.isClosed() || !message || typeof message.type !== 'string') return;
    this.armDeadTimer();
    switch (message.type) {
      case 'signal':
        if (this.control && this.remoteSignals && message.payload && typeof message.payload.type === 'string') {
          pushVoiceDebug({ kind: 'control-msg', payload: { direction: 'receive', type: message.payload.type, seq: message.payload.seq } });
          this.host.onSignal?.(message.payload);
        }
        break;
      case 'hello':
        this.receivedHello = true;
        this.remoteSignals = message.signalTransport === 1;
        this.startMedia();
        this.host.events.onTransitivePeers?.(Array.isArray(message.peers) ? message.peers : [], message.build ?? '');
        break;
      case 'peerSnapshot':
        this.host.events.onControlPeerSnapshot?.(Array.isArray(message.peers) ? message.peers : []);
        break;
      case 'peerAdded':
        if (typeof message.pubkey === 'string') this.host.events.onControlPeerAdded?.(message.pubkey);
        break;
      case 'peerRemoved':
        if (typeof message.pubkey === 'string') this.host.events.onControlPeerRemoved?.(message.pubkey);
        break;
      case 'bye':
        this.host.events.onPeerDead?.(`bye:${message.reason ?? 'remote-bye'}`);
        break;
      case 'ping':
        this.broadcast({ type: 'pong', ts: Date.now(), echoTs: message.ts });
        break;
      case 'pong':
        if (this.control) {
          this.control.metrics.controlChannel.pongRcvd++;
          this.control.metrics.controlChannel.lastRttMs = Math.max(0, Date.now() - message.echoTs);
        }
        break;
    }
  }

  /** Stop the heartbeat, the snapshots and the dead-peer timeout. */
  stop(): void {
    this.started = false;
    this.opening?.abort();
    this.hostedPc = undefined;
    if (this.legacyTimer) clearTimeout(this.legacyTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.snapshotTimer) clearInterval(this.snapshotTimer);
    if (this.deadTimer) clearTimeout(this.deadTimer);
  }

  private armDeadTimer(): void {
    if (!this.control) return;
    if (this.deadTimer) clearTimeout(this.deadTimer);
    const expire = () => {
      this.deadTimer = null;
      if (!this.host.isClosed()) this.host.events.onPeerDead?.('heartbeat-lost');
    };
    this.deadTimer = setTimeout(() => {
      // A throttled stats interval can run later than this timeout. Read
      // the receiver once before rebuilding. Never wait on a hung browser.
      const check = this.started && this.isOpen() && this.host.checkInbound?.();
      if (!check) return expire();
      const pending = this.deadTimer = setTimeout(expire, 750);
      void check.then(progress => {
        if (!this.started || this.deadTimer !== pending || this.host.isClosed()) return;
        clearTimeout(pending);
        if (progress && this.isOpen()) this.armDeadTimer();
        else expire();
      });
    }, DEAD_PEER_TIMEOUT_MS);
  }
}
