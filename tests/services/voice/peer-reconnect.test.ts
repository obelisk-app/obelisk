import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installWebRtcMocks } from '@tests/support/mocks/webrtc';
import { Peer } from '@/services/voice/peer';
import { SIGNER_PEER_BUDGET, INTERACTIVE_PEER_BUDGET, INTERACTIVE_PEER_CONNECT_TIMEOUT_MS } from '@/constants/voice/client';
import { INITIAL_CONNECT_TIMEOUT_MS } from '@/constants/voice/peer';

let webrtc: ReturnType<typeof installWebRtcMocks>;

beforeEach(() => {
  webrtc = installWebRtcMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  webrtc.uninstall();
});

function peerWith(events: Partial<ConstructorParameters<typeof Peer>[0]['events']> = {}) {
  return new Peer({
    remotePubkey: 'b'.repeat(64),
    polite: false,
    sessionId: 'session',
    send: vi.fn(),
    events: {
      onRemoteTrack: vi.fn(),
      onRemoteTrackEnded: vi.fn(),
      onConnectionStateChange: vi.fn(),
      ...events,
    },
  });
}

describe('Peer lifecycle recovery hooks', () => {
  it.each(['connected', 'completed'])('bounds DTLS grace after ICE is %s', iceConnectionState => {
    const onPeerDead = vi.fn();
    const peer = peerWith({ onPeerDead });
    Object.assign(peer.pc, { connectionState: 'connecting', iceConnectionState });
    vi.advanceTimersByTime(INITIAL_CONNECT_TIMEOUT_MS);
    expect(onPeerDead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(onPeerDead).toHaveBeenCalledExactlyOnceWith('open-timeout');
    peer.close();
  });

  it('keeps a peer that completes DTLS during grace', () => {
    const onPeerDead = vi.fn();
    const peer = peerWith({ onPeerDead });
    Object.assign(peer.pc, { connectionState: 'connecting', iceConnectionState: 'connected' });
    vi.advanceTimersByTime(INITIAL_CONNECT_TIMEOUT_MS + 1000);
    (peer.pc as unknown as { forceState(state: string): void }).forceState('connected');
    vi.advanceTimersByTime(5000);
    expect(onPeerDead).not.toHaveBeenCalled();
    peer.close();
  });

  it('reports a connection that never opens so VoiceClient can redial it', () => {
    const onPeerDead = vi.fn();
    const peer = peerWith({ onPeerDead });
    vi.advanceTimersByTime(INITIAL_CONNECT_TIMEOUT_MS);
    expect(onPeerDead).toHaveBeenCalledWith('open-timeout');
    peer.close();
  });

  it('supports a longer non-trickle handshake for remote signers', () => {
    const onPeerDead = vi.fn();
    const peer = new Peer({
      remotePubkey: 'b'.repeat(64),
      polite: false,
      sessionId: 'session',
      trickle: false,
      connectTimeoutMs: 45_000,
      send: vi.fn(),
      events: {
        onRemoteTrack: vi.fn(),
        onRemoteTrackEnded: vi.fn(),
        onConnectionStateChange: vi.fn(),
        onPeerDead,
      },
    });
    const simple = (peer as unknown as { simple: { trickle: boolean } }).simple;
    expect(simple.trickle).toBe(false);
    vi.advanceTimersByTime(INITIAL_CONNECT_TIMEOUT_MS);
    expect(onPeerDead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(45_000 - INITIAL_CONNECT_TIMEOUT_MS);
    expect(onPeerDead).toHaveBeenCalledWith('open-timeout');
    peer.close();
  });

  it('keeps ordinary deadlines while allowing a bounded mobile approval, cancelled by leave', () => {
    expect(SIGNER_PEER_BUDGET.nsec).toEqual({ trickle: true });
    expect(SIGNER_PEER_BUDGET.nip07.connectTimeoutMs).toBe(20_000);
    expect(SIGNER_PEER_BUDGET.bunker.connectTimeoutMs).toBe(45_000);
    const dead = vi.fn();
    const make = () => new Peer({ remotePubkey: 'b'.repeat(64), polite: false, sessionId: 'mobile', ...INTERACTIVE_PEER_BUDGET, send: vi.fn(), events: { onRemoteTrack: vi.fn(), onRemoteTrackEnded: vi.fn(), onConnectionStateChange: vi.fn(), onPeerDead: dead } });
    const peer = make();
    vi.advanceTimersByTime(60_000);
    expect(dead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(INTERACTIVE_PEER_CONNECT_TIMEOUT_MS - 60_000);
    expect(dead).toHaveBeenCalledExactlyOnceWith('open-timeout');
    peer.close(); dead.mockClear();
    const cancelled = make();
    vi.advanceTimersByTime(10_000); cancelled.close();
    vi.advanceTimersByTime(INTERACTIVE_PEER_CONNECT_TIMEOUT_MS);
    expect(dead).not.toHaveBeenCalled();
  });

  it('emits established/lost edges from the underlying connection', () => {
    const onConnectionEstablished = vi.fn();
    const onConnectionLost = vi.fn();
    const peer = peerWith({ onConnectionEstablished, onConnectionLost });
    const pc = peer.pc as unknown as { forceState(state: RTCPeerConnectionState): void };
    pc.forceState('connected');
    pc.forceState('disconnected');
    expect(onConnectionEstablished).toHaveBeenCalledTimes(1);
    expect(onConnectionLost).toHaveBeenCalledTimes(1);
    peer.close();
  });
});
