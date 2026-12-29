# Uploads - Blossom storage and event URLs

Obelisk has no local upload route, upload table, or backend file store. Browser
clients upload directly to Blossom and publish the returned URL in signed Nostr
events.

## Upload flow

`@nostr-wot/blossom` owns the upload protocol (BUD-02 uploads and BUD-11 authorization). `src/services/media/blossom.ts` selects Obelisk’s signer and server lists and passes account-lifecycle checks to the SDK:

Public images (`BLOSSOM_IMAGE_SERVERS` in `src/constants/media/blossom.ts`):

1. Read the selected image once. For each destination sign a separate kind
   `24242` with `t=upload`, `x` containing the SHA-256 of those bytes, the
   destination hostname in `server` and an expiration 300 seconds after creation.
2. Try `https://blossom.band`, `https://blossom.primal.net`, then
   `https://blossom.yakihonne.com`, in order. Each `PUT /upload` has a 40-second
   timeout starting after signature approval. Redirects are disabled.
3. Continue on network failure, storage refusal (including 401/403), timeout
   or an invalid descriptor. Stop at the first HTTPS URL on the requested
   origin whose filename, hash, size, MIME type and timestamp pass validation.
   Only that URL goes into the draft. Cancelling the upload, declining a
   signature or replacing the signing identity stops the sequence.

Signup uses the backed-up generated identity. Choosing a photo starts an
upload immediately. During profile editing, Save starts the upload with the
active signer. Both forms list the destinations before upload. A failed
upload leaves the draft available and does not publish a profile. Signup can
continue without a photo. A storage refusal is independent of NIP-42 and
relay membership: it never triggers login or changes relay access. The
restricted `blossom.obelisk.ar` is outside this public image list.

Other public files keep the two `BLOSSOM_SERVERS` destinations, Band and
Primal, and the SDK's existing upload settings. Public relay visitors remain
subject to the relay's text-only rules. Encrypted attachments have their own
upload path below.

## URL and privacy contract

Blossom media URLs are public by possession. Anyone who receives a message,
pack, profile, or relay-setting event can fetch its media URL, and retaining the
URL may preserve access after relay membership changes. Do not use chat uploads
for private documents, regulated data, or content that requires revocable
access. An earlier destination may retain a copy even when the response times
out or fails validation. Cancelling or leaving the editor cannot revoke bytes
already received by a storage provider.

Obelisk validates HTTP(S) URLs before accepting media-pack, sticker, and voice
markers. Availability, retention, abuse controls, and deletion remain policies
of the selected Blossom server.

## Encrypted DM attachments

DM files and voice notes use the SDK’s `uploadEncryptedBlob` through the same app adapter. It uploads AES-256-GCM **ciphertext** as `application/octet-stream` to its own
server list (`ENCRYPTED_BLOSSOM_SERVERS`: nostr.download,
blossom.yakihonne.com; the media hosts above sniff uploads and refuse bytes
that aren't a recognisable image/video/audio, which ciphertext never is), signs the
kind `24242` auth with a throwaway key minted per upload (so the server never
learns the uploader's npub), and binds each attempt to its server with a
`server` tag. The key travels only inside the NIP-17 gift wrap. The ciphertext
URL is still public by possession and cannot be revoked; it is just useless
without the key. See [direct-messages.md](direct-messages.md#files-voice-notes-stickers).

## Media packs

Emoji, GIF, and sticker pack files use this same flow. For an individual
favorite, the picker and library check the original session and the favorites
revision again before saving the URL. Closing the picker or library cancels
outstanding uploads. Named packs, item favorites, and server favorites store
only Blossom URLs in Nostr tags. See
[media-packs.md](media-packs.md) for the complete event contract and migration
flow.

## Voice notes

The composer records microphone audio with the browser MediaRecorder API, shows a live elapsed timer, uploads the finished file through Blossom, and publishes a kind 9 group message. The message content remains the Blossom HTTP URL for client compatibility.

Obelisk adds an explicit event-local marker so an audio-only WebM is never guessed to be video:

~~~json
["voice", "https://blossom.example/<hash>.webm", "5"]
~~~

The third value is the rounded duration in seconds. Clients accept the marker only when the URL is HTTP(S), the trimmed message content exactly matches it, and the duration is between 0 and 3600 seconds. Invalid markers fall back to normal URL rendering.

Tagged voice notes render as a WhatsApp-style dark bubble with a white play/pause control, vertically centered gray/cyan seekable waveform, reserved spacing before the sender avatar and microphone badge, duration, and message time rather than a native video canvas. While recording, the composer shows the elapsed timer, a finish button, and a trash button; trashing at this stage stops the microphone without uploading. After upload, the same waveform appears as a send preview with a second trash action that clears the draft.

For compatibility with voice notes published before the `voice` marker existed, an untagged `.webm` is probed after metadata loads: files with no video track use the voice bubble, while actual WebM video remains in the video player.

Code map:

~~~text
src/components/chat/composer/VoiceNoteButton.tsx  recorder and live timer
src/utils/media/tags/voice-note-tags.ts              marker validation
src/services/nostr-bridge/facade/client.ts          event parsing and optimistic state
src/components/chat/message/MessageContent.tsx  compact audio player
~~~

## Size limits

Per-mime caps (bytes) live in `src/utils/attachments/attachments.ts`:

- Images: 10 MB
- Video: 50 MB
- Documents: 25 MB
- Audio: 25 MB

These caps apply to composer attachments. The media-pack editor accepts image
files and delegates final upload acceptance to the selected Blossom server.
