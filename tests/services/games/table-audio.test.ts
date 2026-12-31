import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { VoiceClientEvents } from '@/services/voice/room-state';
import type { VoiceClientOptions } from '@/services/voice/client-options';
import { TableCall, type CallState } from '@/services/games/table-call';

const me = 'a'.repeat(64), peer = 'b'.repeat(64), other = 'c'.repeat(64), start = 'd'.repeat(64);
const relay = 'wss://relay.invalid';
const leave = vi.fn(async () => {});
let events: VoiceClientEvents;
let mic: MediaStreamTrack | null;
const capture = vi.fn(async (on: boolean) => { mic = on ? audioTrack() : null; });
const audioTrack = () => Object.assign(new EventTarget(), { id: 'android-mic', enabled: true, readyState: 'live' }) as MediaStreamTrack;

vi.mock('@/services/games/confirm-table', () => ({ confirmTablePlayers: async () => true }));
vi.mock('@/services/voice/client', () => ({ VoiceClient: class {
  selfPubkey = me;
  constructor(room: string, opts: VoiceClientOptions) {
    expect(room).toBe(`game:${start}`);
    expect(opts).toMatchObject({ fixedMembers: [me, peer], originRelayUrl: relay, expectSfu: false });
    events = opts.events!;
  }
  join = async () => {};
  isJoined = () => true;
  getLocalTracks = () => ({ mic });
  setMicEnabled = capture;
  leave = leave;
} }));

let state: CallState;
let call: TableCall;
beforeEach(async () => {
  mic = null;
  call = new TableCall(next => { state = next; });
  await call.join(me, start, [me, peer], relay, 'nsec', 'e'.repeat(64), 'plaza');
  expect(state).toMatchObject({ phase: 'joined', mic: false, connected: 0 });
  expect(capture).not.toHaveBeenCalled();
});
afterEach(() => { call.close(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('counts only live remote seats, handles denial and releases the mic on mute', async () => {
  events.onPeerConnectionStatesChange!({ [me]: 'connected', [other]: 'connected', [peer]: 'connecting' });
  expect(state.connected).toBe(0);
  events.onPeerConnectionStatesChange!({ [peer]: 'connected' });
  expect(state.connected).toBe(1);
  capture.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
  await call.toggle();
  expect(state).toMatchObject({ phase: 'joined', error: 'denied', pending: false, mic: false });
  await call.toggle();
  const first = mic!;
  expect(state.mic).toBe(true);
  await call.toggle();
  expect(first.enabled).toBe(false);
  expect(state.mic).toBe(false);
  await call.toggle();
  first.dispatchEvent(new Event('ended'));
  expect(state.mic).toBe(true);
  mic!.dispatchEvent(new Event('ended'));
  expect(state).toMatchObject({ phase: 'idle', mic: false, error: 'denied' });
  expect(leave).toHaveBeenCalledOnce();
});

it('recovers interrupted playback and never mixes in a forwarded, off-table or local track', async () => {
  const play = vi.fn(async () => {}).mockRejectedValueOnce(new Error('autoplay'));
  const pause = vi.fn();
  const outputs: HTMLAudioElement[] = [];
  vi.stubGlobal('Audio', class { play = play; pause = pause; constructor() { outputs.push(this as unknown as HTMLAudioElement); } });
  vi.stubGlobal('MediaStream', class { constructor(public tracks: MediaStreamTrack[]) {} });
  const track = audioTrack();
  const stream = { getAudioTracks: () => [track] } as MediaStream;
  const entry = { kind: 'audio' as const, pubkey: peer, viaPubkey: peer, stream, trackId: track.id };
  events.onRemoteTracksChange!([{ ...entry, viaPubkey: other }, { ...entry, pubkey: other, viaPubkey: other }, { ...entry, pubkey: me, viaPubkey: me }]);
  expect(play).not.toHaveBeenCalled();
  events.onRemoteTracksChange!([entry, entry]);
  await vi.waitFor(() => expect(state.blocked).toBe(true));
  call.resume();
  await vi.waitFor(() => expect(state.blocked).toBe(false));
  outputs[0].onpause?.(new Event('pause'));
  expect(state.blocked).toBe(true);
  call.resume();
  expect(play).toHaveBeenCalledTimes(3);
  call.close();
  expect(pause).toHaveBeenCalledOnce();
  expect(outputs[0].srcObject).toBeNull();
  events.onRemoteTracksChange!([entry]);
  expect(outputs).toHaveLength(1);
});

it('expires a stalled microphone prompt and ignores a late answer', async () => {
  vi.useFakeTimers();
  let resolve!: () => void;
  capture.mockImplementationOnce(() => new Promise<void>(done => { resolve = done; }));
  const waiting = call.toggle();
  await call.toggle();
  expect(capture).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(30000);
  resolve();
  await waiting;
  expect(state).toMatchObject({ phase: 'idle', mic: false, error: 'denied' });
  expect(leave).toHaveBeenCalledOnce();
});
