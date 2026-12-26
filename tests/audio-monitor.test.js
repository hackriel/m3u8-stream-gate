import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { audioState, classifyAudioPackets, AUDIO_FRESH_MS } from '../audio-status.js';
import { createAudioMonitor, latestAudioSegment, probeAudioFile } from '../audio-monitor.js';

test('Blue requires audio packets, not just an audio codec declaration', () => {
  assert.deepEqual(classifyAudioPackets({ streams: [{ codec_type: 'audio', codec_name: 'aac', nb_read_packets: '12' }] }), { state: 'present', codec: 'aac' });
  assert.equal(classifyAudioPackets({ streams: [{ codec_type: 'video', nb_read_packets: '20' }, { codec_type: 'audio', nb_read_packets: '0' }] }).state, 'missing');
});
test('Unreadable probes and expired observations stay unverified, not blue or missing', () => {
  assert.equal(classifyAudioPackets({ streams: [] }).state, 'unknown');
  assert.equal(classifyAudioPackets({ streams: [{ codec_type: 'audio', codec_name: 'aac' }] }).state, 'unknown');
  assert.equal(audioState({ state: 'present', checkedAt: 1000 }, 1000 + AUDIO_FRESH_MS + 1), 'unknown');
  assert.equal(audioState({ state: 'present', checkedAt: 1001 }, 1000), 'unknown');
  assert.equal(audioState(undefined, 1000), 'unknown');
});

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-monitor-'));
  const dir = path.join(root, 'Disney7');
  fs.mkdirSync(dir);
  const time = 1700000000000;
  function segment(name = 's.ts', ts = time + 1000) {
    fs.writeFileSync(path.join(dir, name), 'synthetic probe input');
    fs.utimesSync(path.join(dir, name), ts / 1000, ts / 1000);
    fs.writeFileSync(path.join(dir, 'playlist.m3u8'), `#EXTM3U\n#EXTINF:4,\n${name}\n`);
    fs.utimesSync(path.join(dir, 'playlist.m3u8'), ts / 1000, ts / 1000);
  }
  return { root, dir, time, segment, clean: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test('Only fresh completed local segments are inspected; never remote URLs or escaped paths', () => {
  const f = fixture();
  try {
    f.segment();
    assert.ok(latestAudioSegment(f.dir, f.time + 2000, f.time));
    assert.equal(latestAudioSegment(f.dir, f.time + 32000), null);
    assert.equal(latestAudioSegment(f.dir, f.time + 2000, f.time + 1500), null);
    for (const name of ['https://example.com/audio.ts', '../escape.ts', 'unfinished.ts']) {
      fs.writeFileSync(path.join(f.dir, 'playlist.m3u8'), name === 'unfinished.ts' ? name : `#EXTINF:4,\n${name}`);
      assert.equal(latestAudioSegment(f.dir, Date.now()), null);
    }
  } finally { f.clean(); }
});

test('Sequential monitoring clears audio after stop, takeover, stale segment and probe failure', async () => {
  const f = fixture();
  let time = f.time;
  let session = {};
  let failure = false;
  let calls = 0;
  const monitor = createAudioMonitor({ outputDir: f.root, channels: { '0': 'Disney7' }, getSession: () => session,
    now: () => time, probe: async () => { calls++; if (failure) throw new Error('unreadable'); return { state: 'present', codec: 'aac' }; } });
  try {
    await monitor.tick();
    f.segment(); time += 2000;
    await monitor.tick();
    assert.equal(monitor.get('0').state, 'present');
    await monitor.tick(); assert.equal(calls, 1);
    session = {}; assert.equal(monitor.get('0').state, 'unknown');
    await monitor.tick(); assert.equal(monitor.get('0').state, 'unknown');
    time += 2000; f.segment('b.ts', time); await monitor.tick();
    assert.equal(monitor.get('0').state, 'present');
    time += 31000; await monitor.tick(); assert.equal(monitor.get('0').state, 'unknown');
    failure = true; f.segment('c.ts', time); await monitor.tick(); assert.equal(monitor.get('0').state, 'unknown');
    session = null; assert.equal(monitor.get('0').state, 'unknown');
  } finally { f.clean(); }
});

test('A stop during a probe cannot reintroduce a blue indicator and overlapping ticks do not spawn more probes', async () => {
  const f = fixture();
  let time = f.time;
  let session = {};
  let release;
  let calls = 0;
  const monitor = createAudioMonitor({ outputDir: f.root, channels: { '0': 'Disney7' }, now: () => time,
    getSession: () => session, probe: () => { calls++; return new Promise(resolve => { release = resolve; }); } });
  try {
    await monitor.tick(); f.segment(); time += 2000;
    const pending = monitor.tick();
    await monitor.tick(); assert.equal(calls, 1);
    session = null; monitor.clear('0'); release({ state: 'present' }); await pending;
    assert.equal(monitor.get('0').state, 'unknown');
  } finally { f.clean(); }
});

test('Real FFmpeg transport streams: audible and silent AAC have packets; video alone has no audio', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-real-'));
  try {
    for (const kind of ['tone', 'silence', 'video']) {
      const file = path.join(root, `${kind}.ts`);
      const args = ['-v', 'error', '-f', 'lavfi', '-i', 'color=size=160x90:rate=10'];
      if (kind !== 'video') args.push('-f', 'lavfi', '-i', kind === 'tone' ? 'sine=frequency=440:sample_rate=48000' : 'anullsrc=r=48000:cl=stereo');
      args.push('-t', '2', '-c:v', 'libx264', '-threads', '1', '-preset', 'ultrafast');
      if (kind !== 'video') args.push('-c:a', 'aac');
      args.push('-f', 'mpegts', file);
      execFileSync('ffmpeg', args, { timeout: 15000, stdio: 'pipe' });
      assert.equal((await probeAudioFile(file)).state, kind === 'video' ? 'missing' : 'present');
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});