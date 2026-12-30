import { describe, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, getPublicKey, type Event } from 'nostr-tools';
import { RoomMembership } from '@/services/voice/membership';
import { applyAudioSenderParams } from '@/services/voice/peer-sender-params';
import { fixedVoiceEvent, publishViaBridge } from '@/services/voice/transport-core';
import { AUDIO_MAX_BITRATE } from '@/constants/voice/quality';
import { KIND_VOICE_PRESENCE, KIND_VOICE_SIGNAL } from '@/constants/nostr/nip-kinds';
import { fakeBridge } from '@tests/support/fake-bridge';

const key = generateSecretKey();
const peer = getPublicKey(key);
const me = 'a'.repeat(64);
const members = new Set([me, peer]);
const at = 1723456789;
const tags = [['e', `game:${'c'.repeat(64)}`], ['t', 'obelisk-voice-presence'], ['expiration', String(at + 150)]];
const sign = (fields: string[][], content = '', kind = KIND_VOICE_PRESENCE, date = at): Event =>
  finalizeEvent({ kind, created_at: date, content, tags: fields }, key);
const accept = (event: Event) => fixedVoiceEvent(event, 'roster', members, at);

describe('a fixed table roster', () => {
  it('takes a copy and refuses new admins, open rooms, SFU, passive and test exceptions', () => {
    const seats = [...members];
    const allowed = { isKnownSfu: () => true, isKnownMeshTestPeer: () => true, hasPassiveHint: () => true };
    const room = new RoomMembership(me, { fixedMembers: seats, open: true, admins: ['guest'] });
    seats.push('guest');
    expect(room.open).toBe(false);
    expect(room.setOpen(true)).toBe(false);
    room.update(['guest'], ['guest']);
    expect(room.canJoin()).toBe(true);
    expect(room.isMember(peer, allowed)).toBe(true);
    expect(room.isMember('guest', allowed)).toBe(false);
    expect(room.isAdmin('guest')).toBe(false);
    const spectator = new RoomMembership('guest', { fixedMembers: [...members] });
    expect(spectator.canJoin()).toBe(false);
    expect(spectator.isMember(me, allowed)).toBe(false);
  });

  it('checks actual signatures and the expiration window before admitting a peer', () => {
    const valid = sign(tags);
    expect(accept(valid)).toBe(true);
    expect(accept(JSON.parse(JSON.stringify({ ...valid, sig: '0'.repeat(128) })))).toBe(false);
    expect(fixedVoiceEvent(valid, 'roster', new Set([me]), at)).toBe(false);
    expect(accept(sign(tags, 'payload'))).toBe(false);
    expect(accept(sign(tags, '', KIND_VOICE_PRESENCE, at + 16))).toBe(false);
    for (const until of [at - 1, at, at + 152, Infinity]) {
      expect(accept(sign([...tags.slice(0, 2), ['expiration', String(until)]]))).toBe(false);
    }
    expect(accept(sign([...tags, tags[2]]))).toBe(false);
    expect(accept(sign([...tags, tags[1]]))).toBe(false);
  });

  it.each([['v', 'camera'], ['browser-host', me], ['sfu', '1'], ['test-peer', 'mesh'], ['client', 'obelisk-mesh-test-peer']])(
    'excludes the %s tag even from an active player', (k, v) => {
      expect(accept(sign([...tags, [k, v]]))).toBe(false);
    });

  it('keeps signals and presence separate, including expired signals and oversized bodies', () => {
    const fields = [tags[0], ['t', 'obelisk-voice-signal'], ['p', me]];
    const signal = (body = '{}', date = at) => sign(fields, body, KIND_VOICE_SIGNAL, date);
    expect(fixedVoiceEvent(signal(), 'signals', members, at)).toBe(true);
    expect(fixedVoiceEvent(signal('{}', at - 46), 'signals', members, at)).toBe(false);
    expect(fixedVoiceEvent(signal('x'.repeat(65537)), 'signals', members, at)).toBe(false);
    expect(accept(signal())).toBe(false);
  });

  it('refuses a stale signer or a non-player destination before asking for a signature', async () => {
    const publishEvent = vi.fn();
    const bridge = fakeBridge({ myPubkey: me }, { publishEvent });
    const send = (pk: string) => publishViaBridge(bridge, { kind: KIND_VOICE_SIGNAL, tags: [['p', pk]], content: '{}' },
      { owner: me, fixedMembers: members, relayUrl: 'wss://relay.invalid' });
    await expect(send('spectator')).rejects.toMatchObject({ name: 'AbortError' });
    await send(peer);
    const opts = publishEvent.mock.calls[0][1];
    expect(opts).toMatchObject({ extraRelays: ['wss://relay.invalid'], mode: 'replace' });
    bridge.stores.myPubkey.set(peer);
    expect(() => opts.assertCurrent()).toThrow();
    await expect(send(peer)).rejects.toMatchObject({ name: 'AbortError' });
    expect(publishEvent).toHaveBeenCalledTimes(1);
  });

  it('cancels a queued signature on hangup and also cancels goodbye on a relay round trip', async () => {
    const publishEvent = vi.fn();
    const relayUrl = 'wss://relay.invalid';
    const bridge = fakeBridge({ myPubkey: me, currentRelayUrl: relayUrl }, { publishEvent });
    const visit = new AbortController(), active = new AbortController();
    const options = { owner: me, relayUrl, fixedMembers: members, tableGrant: { visit: visit.signal, active: active.signal } };
    const beacon = { kind: KIND_VOICE_PRESENCE, tags, content: '' };
    await publishViaBridge(bridge, beacon, options);
    const delayed = publishEvent.mock.calls[0][1].assertCurrent;
    expect(delayed).not.toThrow();
    active.abort();
    expect(delayed).toThrow();
    await expect(publishViaBridge(bridge, beacon, options)).rejects.toMatchObject({ name: 'AbortError' });
    await publishViaBridge(bridge, { ...beacon, tags: [...tags, ['status', 'left']] }, options, undefined, true);
    visit.abort();
    expect(publishEvent.mock.calls[1][1].assertCurrent).toThrow();
    expect(publishEvent).toHaveBeenCalledTimes(2);
  });

  it('waits for an audio encoding and caps that same encoding only once', async () => {
    const track = {} as MediaStreamTrack;
    const encodings: RTCRtpEncodingParameters[] = [];
    const setParameters = vi.fn();
    const pc = { getSenders: () => [{ track, getParameters: () => ({ encodings }), setParameters }] } as unknown as RTCPeerConnection;
    await applyAudioSenderParams(pc, track);
    expect(encodings).toEqual([]);
    expect(setParameters).not.toHaveBeenCalled();
    encodings.push({ active: true });
    await applyAudioSenderParams(pc, track);
    await applyAudioSenderParams(pc, track);
    expect(setParameters).toHaveBeenCalledTimes(1);
    expect(encodings).toEqual([{ active: true, maxBitrate: AUDIO_MAX_BITRATE }]);
  });
});
