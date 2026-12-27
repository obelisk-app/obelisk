/** Run with node scripts/e2e/voice/hosted-local.mjs [--reverse] [--soak | --drop | --guest-drop] [--stale-ice].
 * Four isolated Chromium profiles. Only synthetic signed events, in memory.
 * Never log identities, wire data, descriptions or candidates. */
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const origin = 'https://voice-fixture.test/';
const relay = 'wss://voice-fixture.test';
const soak = process.argv.includes('--soak');
const drop = process.argv.includes('--drop');
const guestDrop = process.argv.includes('--guest-drop');
const staleIce = process.argv.includes('--stale-ice');
assert([soak, drop, guestDrop].filter(Boolean).length <= 1, 'Run the uninterrupted and forced rebuild checks separately');
const keys = Array.from({ length: 4 }, () => generateSecretKey())
  .sort((a, b) => getPublicKey(a).localeCompare(getPublicKey(b)));
if (process.argv.includes('--reverse')) keys.reverse();
const people = keys.map(getPublicKey);

// Runs inside each isolated tab. Keep the real VoiceClient, peer, roster,
// forwarding, admission and media implementations. Replace only the network.
function boot(VoiceClient, subscribeRoster) {
  const { me, people, relay } = window;
  const subs = new Set();
  const errors = [];
  const audio = new AudioContext();
  const sinks = new Map();
  let client, left = 0;
  window.bridge = {
    getPublicKey: () => me,
    currentRelayUrl: { get: () => relay },
    subscribeActiveCallByChannel: () => () => {},
    waitForRelayAuth: async () => true,
    subscribeVoiceFilterWatched(filter, receive, options) {
      if (options.relayMode !== 'replace' || options.relays.join() !== relay) throw Error('Wrong subscription');
      const sub = { filter, receive };
      subs.add(sub);
      return () => subs.delete(sub);
    },
    async publishEvent(event, options) {
      if (options.mode !== 'replace' || options.extraRelays.join() !== relay) throw Error('Wrong destination');
      if (window.refused) throw Error('restricted: fixture');
      await window.publish(event);
    },
  };
  window.deliver = event => {
    for (const { filter, receive } of subs) {
      if (filter.kinds.includes(event.kind) && ['e', 'p'].every(k => !filter['#' + k] ||
        event.tags.some(([key, v]) => key === k && filter['#' + k].includes(v)))) receive(event);
    }
  };
  window.discover = async () => {
    window.stopDiscovery = await subscribeRoster('hosted:lobby', roster => {
      window.found = roster.length === 1 && roster[0].pubkey === people[0];
    }, { relayUrl: relay, findHosts: true });
  };
  function render(tracks) {
    for (const [id, { node, source }] of sinks) {
      if (tracks.some(t => t.trackId === id && t.stream === node.srcObject)) continue;
      source?.disconnect();
      node.srcObject = null;
      node.remove();
      sinks.delete(id);
    }
    for (const { trackId, kind, stream } of tracks) {
      if (sinks.has(trackId)) continue;
      const node = document.createElement(kind === 'audio' ? 'audio' : 'video');
      node.autoplay = true;
      node.muted = true;
      node.srcObject = stream;
      document.body.append(node);
      if (kind !== 'audio') { sinks.set(trackId, { node }); continue; }
      const source = audio.createMediaStreamSource(stream);
      const analyser = audio.createAnalyser();
      const gain = audio.createGain();
      gain.gain.value = 0;
      source.connect(analyser).connect(gain).connect(audio.destination);
      sinks.set(trackId, { node, source, analyser });
    }
  }
  window.join = async hosted => {
    await audio.resume();
    client = window.client = new VoiceClient('lobby', {
      originRelayUrl: relay, members: people, browserHost: hosted ? people[0] : undefined,
      events: { onRemoteTracksChange: render, onError: code => errors.push(code), onLeft: () => left++ },
    });
    await client.join();
  };
  window.state = () => ({ joined: client.isJoined(), left, errors, subscriptions: subs.size,
    peers: Object.values(client.getPeerConnectionStates()) });
  window.diagnostics = () => {
    const { events, metrics } = window.__obeliskVoiceDebug;
    const reasons = ['open-timeout', 'heartbeat-lost', 'reset-requested', 'remote-session-changed', 'connected',
      'connecting', 'failed', 'disconnected', 'closed', 'peer-error', 'media-attach-failed', 'ERR_ICE_CONNECTION_FAILURE',
      'ERR_CONNECTION_FAILURE', 'ERR_DATA_CHANNEL', 'ERR_SET_REMOTE_DESCRIPTION', 'ERR_SET_LOCAL_DESCRIPTION'];
    const changes = events.filter(e => ['pc-state', 'peer-torn-down'].includes(e.kind)).slice(-24);
    return { peers: metrics?.peers, changes: changes.map(({ ts, peer, kind, payload }) => {
      const reason = payload?.reason ?? payload?.event ?? payload;
      return [Math.round((Date.now() - ts) / 1000), people.indexOf(peer), reasons.includes(reason) ? reason : kind,
        payload?.ice, payload?.signaling];
    }) };
  };
  window.sample = async () => {
    const tracks = client.getRemoteTracks();
    const media = {};
    for (const [via, peer] of client.room.peers) {
      for (const stat of (await peer.pc.getStats()).values()) {
        if (stat.type !== 'inbound-rtp') continue;
        const track = tracks.find(t => t.trackId === stat.trackIdentifier);
        if (!track) continue;
        const source = people.indexOf(track.pubkey);
        const key = `${source}:${track.kind}`;
        if (media[key]) throw Error('Duplicate media');
        const sample = media[key] = { via: people.indexOf(via), bytes: stat.bytesReceived, frames: stat.framesDecoded };
        if (track.kind === 'audio') {
          const { analyser } = sinks.get(track.trackId);
          const spectrum = new Float32Array(analyser.frequencyBinCount);
          analyser.getFloatFrequencyData(spectrum);
          const level = Math.max(...spectrum);
          sample.hz = level > -75 ? spectrum.indexOf(level) * audio.sampleRate / analyser.fftSize : 0;
        }
      }
    }
    return { ...window.state(), media };
  };
}

async function browserCode() {
  const mocks = {
    '@/services/nostr-bridge': `export const getBridgeImpl=()=>window.bridge,getBridge=async()=>window.bridge,
      isImportableRelayUrl=()=>false,resubscribeOnQuotaClose=f=>f({alive(){},onQuotaOrRateLimitClose(){}});`,
    './ice-config': `export const ICE_SERVERS=[],ICE_TRANSPORT_POLICY='all',HAS_TURN=false;`,
    '@/services/wot/engine': `export const wotEngine={isAllowed:()=>true};`,
  };
  const result = await build({
    absWorkingDir: root, bundle: true, platform: 'browser', write: false, tsconfig: root + 'tsconfig.json',
    stdin: { resolveDir: root, contents: `import {VoiceClient} from './src/services/voice/client';
      import {subscribeRoster} from './src/services/voice/transport';
      import {configureFakeMedia} from './scripts/e2e/voice/lib-voice';
      configureFakeMedia(220 + 160 * window.people.indexOf(window.me));
      (${boot})(VoiceClient,subscribeRoster);` },
    alias: { events: 'next/dist/compiled/events' },
    banner: { js: 'window.global=window;window.process={browser:true,env:{},nextTick:(f,...a)=>queueMicrotask(()=>f(...a))};' },
    define: { __dirname: '"/"', 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'isolated', setup(b) {
      b.onResolve({ filter: /.*/ }, args => Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: 'fixture' } : null);
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: mocks[args.path] }));
    } }],
  });
  return result.outputFiles[0].text;
}

async function run(browser) {
  const code = await browserCode();
  const pages = [];
  let blocked = false, errors = 0, events = 0, rebuilding = false, relayTracks = 0;
  for (const [i, me] of people.entries()) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', r => r.request().url() === origin
      ? r.fulfill({ contentType: 'text/html', body: '<title>Hosted voice fixture</title>' }) : r.abort());
    await context.routeWebSocket(/.*/, socket => socket.close());
    const page = await context.newPage();
    pages.push(page);
    page.on('pageerror', () => errors++);
    let first = true;
    await page.exposeFunction('publish', async event => {
      if (i === 2 && first) { first = false; await delay(180); }
      assert([20078, 25050].includes(event.kind));
      if (rebuilding && event.kind === 25050 && JSON.parse(event.content).type === 'trackinfo') {
        relayTracks++;
        throw Error('Track announcement lost during reconnect');
      }
      const signed = finalizeEvent({ ...event, created_at: Math.floor(Date.now() / 1000) }, keys[i]);
      assert(verifyEvent(structuredClone(signed)));
      events++;
      await Promise.all(pages.map((p, j) => blocked && (i === 1 || j === 1) ? null : p.evaluate(ev => window.deliver(ev), signed)));
    });
    await page.goto(origin);
    // Reproduce a connected transport with an open control channel and a
    // stale ICE indicator. The actual peer connections and media stay real.
    if (staleIce && i === 0) await page.evaluate(() => {
      Object.defineProperty(RTCPeerConnection.prototype, 'iceConnectionState', { get: () => 'new' });
    });
    await page.evaluate(args => { Object.assign(window, args); }, { me, people, relay });
    await page.addScriptTag({ content: code });
    assert.equal(errors, 0);
    assert(await page.evaluate(() => ['getUserMedia', 'getDisplayMedia'].every(key =>
      Object.hasOwn(navigator.mediaDevices, key) && !String(navigator.mediaDevices[key]).includes('[native code]'))));
  }
  const [a, b, c, d] = pages;
  const room = [a, b, c];
  await d.evaluate(async () => {
    window.refused = true;
    await window.join(true).catch(() => {});
    window.refused = false;
  });
  assert(await d.evaluate(() => !window.state().joined && window.state().subscriptions === 0));
  await Promise.all([b, c].map(p => p.evaluate(() => window.discover())));
  await a.evaluate(() => window.join(true));
  for (const p of [b, c]) {
    await p.waitForFunction(() => window.found);
    await p.evaluate(() => window.stopDiscovery());
  }
  await d.evaluate(() => window.join(false));
  for (const p of [b, c]) await p.evaluate(() => window.join(true));
  await a.evaluate(() => window.client.publishBeacon());
  await Promise.all(room.map((p, i) => p.waitForFunction(n => window.state().peers.filter(x => x === 'connected').length === n, i ? 1 : 2)));
  assert.equal(await d.evaluate(() => window.state().peers.length), 0);
  await d.evaluate(() => window.client.leave());
  for (const p of room) await p.evaluate(() => window.client.setMicEnabled(true));
  await b.evaluate(() => window.client.setCameraEnabled(true));
  await c.evaluate(() => window.client.setScreenShareEnabled(true));
  for (const [p, kind] of [[b, 'screen'], [c, 'camera']]) {
    await p.waitForFunction(k => window.client.getRemoteTracks().some(t => t.kind === k), kind, { timeout: 15000 });
  }
  if (staleIce) assert(await a.evaluate(() => [...window.client.room.peers.values()].every(p =>
    p.pc.iceConnectionState === 'new' && p.pc.connectionState === 'connected' && !p.simple.connected && p.isControlOpen())));
  for (const p of room) assert.equal(await p.evaluate(() => window.client.metrics.peers.tornDown), 0, 'unplanned rebuild during join');
  const sample = () => Promise.all(room.map(p => p.evaluate(() => window.sample())));
  if (drop || guestDrop) {
    rebuilding = true;
    await Promise.all(room.map(p => p.evaluate(() => {
      window.previousPeers = new Map(window.client.room.peers);
      window.previousTracks = window.client.getRemoteTracks();
    })));
    await Promise.all((guestDrop ? [b] : room).map(p => p.evaluate(() => {
      for (const peer of window.previousPeers.values()) peer.simple.destroy();
    })));
    await Promise.all(room.map((p, i) => p.waitForFunction(({ i, guestDrop }) => {
      const now = window.client.room.peers;
      const tracks = window.client.getRemoteTracks();
      for (const [key, previous] of window.previousPeers) {
        const replaced = !guestDrop || i === 1 || key === window.people[1];
        if (now.get(key)?.pc.connectionState !== 'connected' || (now.get(key) !== previous) !== replaced) return false;
      }
      return now.size === (i ? 1 : 2) && tracks.length === (i ? 3 : 4) && tracks.every(t =>
        t.stream.getTracks().some(track => track.id === t.trackId && track.readyState === 'live') &&
        (t.pubkey !== window.people[1] || !window.previousTracks.some(old => old.stream === t.stream)));
    }, { i, guestDrop }, { timeout: 18000 })));
    assert.equal(relayTracks, 0);
  }
  let previous = await sample();
  // A sleeping tab can stop sending control heartbeats while Chrome's
  // WebRTC stack still receives audio and video. Keep explicit byes intact.
  if (soak) await b.evaluate(() => {
    const control = window.client.room.peers.get(window.people[0]).control;
    const receive = control.handle.bind(control);
    let skipped = 0;
    control.handle = message => {
      if (['ping', 'pong', 'peerSnapshot'].includes(message?.type)) { skipped++; return; }
      receive(message);
    };
    window.restoreControl = () => { control.handle = receive; return skipped; };
  });
  for (let step = 0; step < (soak ? 30 : 2); step++) {
    blocked = step < (soak ? 10 : 1);
    await (blocked ? a : b).bringToFront();
    await delay(soak ? 20000 : 2500);
    if (soak && step === 1) assert(await b.evaluate(() => window.restoreControl() > 0));
    const rows = await sample();
    for (const [i, row] of rows.entries()) {
      assert(row.joined && !row.left && !row.errors.length);
      assert.deepEqual(row.peers, i ? ['connected'] : ['connected', 'connected'], `sample ${step}, participant ${i}`);
      for (const key of ['0:audio', '1:audio', '2:audio', '1:camera', '2:screen']) {
        const source = Number(key[0]);
        if (source === i) continue;
        const current = row.media[key], last = previous[i].media[key];
        const context = `sample ${step}, participant ${i}, stream ${key}`;
        assert(current && current.bytes > (last?.bytes ?? 0), context);
        assert.equal(current.via, i ? 0 : source, context);
        if (key.endsWith('audio')) assert(Math.abs(current.hz - (220 + 160 * source)) < 35, context);
        else assert(current.frames > (last?.frames ?? 0), context);
      }
    }
    previous = rows;
  }
  for (const [i, p] of room.entries()) {
    const expected = i ? 1 : 2;
    const { ever, tornDown } = await p.evaluate(() => window.client.metrics.peers);
    const replaced = drop ? expected : guestDrop && i < 2 ? 1 : 0;
    assert.equal(tornDown, replaced);
    assert.equal(ever, expected + replaced);
  }
  if (drop) console.log('PASS hosted rebuild, four peer endpoints replaced, relay track announcements:', relayTracks);
  if (guestDrop) console.log('PASS guest rebuild, other guest uninterrupted, relay track announcements:', relayTracks);
  await c.evaluate(() => window.client.leave());
  await a.waitForFunction(() => window.state().peers.length === 1);
  assert(await b.evaluate(() => window.state().joined));
  await a.evaluate(() => window.client.leave());
  await b.waitForFunction(() => window.state().left === 1);
  assert.deepEqual(await b.evaluate(() => window.state().errors), ['hostLeft']);
  for (const p of room) assert(await p.evaluate(() => !window.state().subscriptions && !window.state().joined));
  assert.equal(errors, 0);
  if (staleIce) console.log('PASS hosted media with stale ICE indicator');
  console.log('PASS hosted voice', { events, samples: soak ? 30 : 2, errors });
}

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND',
    '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
try { await run(browser); } catch (e) {
  for (const ctx of browser.contexts()) {
    const events = await ctx.pages()[0]?.evaluate(() => window.diagnostics?.()).catch(() => undefined);
    if (events) console.error(JSON.stringify(events));
  }
  throw e;
} finally { await browser.close(); }
