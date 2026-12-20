import { expect, it, vi } from 'vitest';
import { RoomState } from '@/services/voice/room-state';
import { voiceStoreSink } from '@/services/voice/ui-sink';
import type { Peer } from '@/services/voice/peer';

function peer() {
  return { forward: vi.fn(async () => {}), stopForwarding: vi.fn() } as unknown as Peer;
}

it('shows silent guests from the host without dialing them or double-counting forwarded tracks', () => {
  const changed = vi.fn();
  const room = new RoomState('self', voiceStoreSink, { onParticipantsChange: changed }, 'host');
  room.hostedGuests = ['other'];
  room.connectedPubkeys.add('host');
  room.setRoster(['host']);
  expect(changed).toHaveBeenLastCalledWith(['host', 'other']);
  const track = { id: 'camera' } as MediaStreamTrack;
  room.addRemoteTrack({ pubkey: 'other', viaPubkey: 'host', trackId: track.id, stream: {} as MediaStream, kind: 'camera' }, track);
  expect(changed).toHaveBeenLastCalledWith(['host', 'other']);
  expect([...room.connectedPubkeys]).toEqual(['host']);
});

it.each(['host', 'guest', undefined])('only the elected browser forwards, without echoing to the sender (%s)', host => {
  const room = new RoomState('host', voiceStoreSink, {}, host);
  const sender = peer(), recipient = peer();
  room.peers.set('a', sender);
  room.peers.set('b', recipient);
  room.connectedPubkeys.add('a');
  room.connectedPubkeys.add('b');
  const track = { id: 'video' } as MediaStreamTrack;
  const stream = { getTracks: () => [track] } as MediaStream;
  room.addRemoteTrack({ pubkey: 'a', viaPubkey: 'a', trackId: track.id, stream, kind: 'camera' }, track);
  expect(sender.forward).not.toHaveBeenCalled();
  if (host === 'host') expect(recipient.forward).toHaveBeenCalledWith(track, 'camera', 'a');
  else expect(recipient.forward).not.toHaveBeenCalled();
  room.removeRemoteTracksFor('a');
  if (host === 'host') expect(recipient.stopForwarding).toHaveBeenCalledWith(track.id);
});
