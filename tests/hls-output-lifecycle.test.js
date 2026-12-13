import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { clearHlsOutput, hlsAvailabilityMiddleware, liveHlsWriters } from '../hls-output-lifecycle.js';

const channels = { '0': 'Disney7', '16': 'Disney7', '10': 'Disney8', '30': 'Disney8', '18': 'futv' };
const alive = () => ({ process: { exitCode: null, signalCode: null, killed: false } });
const dead = () => ({ process: { exitCode: 0, signalCode: null } });
function fixture(slug = 'Disney7') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hls-lifecycle-'));
  const dir = path.join(root, slug);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'playlist.m3u8'), '#EXTM3U\n#EXT-X-TARGETDURATION:8\n#EXTINF:8,\nold.ts\n');
  fs.writeFileSync(path.join(dir, 'old.ts'), 'old video');
  fs.writeFileSync(path.join(dir, 'playlist.m3u8.tmp'), 'late partial');
  return { root, dir, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}
test('Disney7 stop without a child removes the playlist, segments and partial files', () => {
  const f = fixture();
  try {
    assert.equal(clearHlsOutput(f.root, 'Disney7', channels, new Map(), '16'), true);
    assert.deepEqual(fs.readdirSync(f.dir), []);
  } finally { f.cleanup(); }
});
test('A dead Disney7 normal peer in the map does not prevent SRT cleanup', () => {
  const f = fixture();
  try {
    assert.equal(clearHlsOutput(f.root, 'Disney7', channels, new Map([['0', dead()]]), '16'), true);
    assert.equal(fs.existsSync(path.join(f.dir, 'playlist.m3u8')), false);
  } finally { f.cleanup(); }
});
test('Stopping Disney8 SRT never removes media from the live Disney8 URL peer', () => {
  const f = fixture('Disney8');
  try {
    assert.equal(clearHlsOutput(f.root, 'Disney8', channels, new Map([[10, alive()]]), '30'), false);
    assert.equal(fs.existsSync(path.join(f.dir, 'old.ts')), true);
  } finally { f.cleanup(); }
});
test('Sending SIGTERM does not make a live shared-output peer count as dead', () => {
  const peer = alive();
  peer.process.killed = true;
  assert.deepEqual(liveHlsWriters('Disney7', channels, new Map([['0', peer]])), ['0']);
});

async function serve(root, processes, lastFrames, now = () => 20000) {
  const app = express();
  app.use('/live', hlsAvailabilityMiddleware({ channelMap: channels, processes, lastFrames,
    isSrt: id => ['16', '18', '30'].includes(id), feedLossMs: 8000, now }),
    express.static(root), (_req, res) => res.sendStatus(404));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return { url: `http://127.0.0.1:${address.port}/live`, close: () => new Promise(resolve => server.close(resolve)) };
}
test('Orphaned Disney7 playlist and segments return uncached HTTP 404, not old video or HTML', async () => {
  const f = fixture();
  const http = await serve(f.root, new Map(), new Map());
  try {
    for (const name of ['playlist.m3u8', 'old.ts']) {
      const response = await fetch(`${http.url}/Disney7/${name}`);
      assert.equal(response.status, 404);
      assert.match(response.headers.get('cache-control'), /no-store/);
      assert.equal(await response.text(), 'Signal unavailable');
    }
  } finally { await http.close(); f.cleanup(); }
});
test('SRT listener with no frames cannot serve a previous session playlist', async () => {
  const f = fixture('Disney8');
  const http = await serve(f.root, new Map([['30', alive()]]), new Map());
  try { assert.equal((await fetch(`${http.url}/Disney8/playlist.m3u8`)).status, 404); }
  finally { await http.close(); f.cleanup(); }
});
test('SRT stops serving after 8 seconds without frames and resumes with fresh frames', async () => {
  const f = fixture();
  const frames = new Map([['16', 12000]]);
  let time = 20000;
  const http = await serve(f.root, new Map([['16', alive()]]), frames, () => time);
  try {
    assert.equal((await fetch(`${http.url}/Disney7/playlist.m3u8`)).status, 200);
    time = 20001;
    assert.equal((await fetch(`${http.url}/Disney7/playlist.m3u8`)).status, 404);
    frames.set('16', time);
    assert.equal((await fetch(`${http.url}/Disney7/playlist.m3u8`)).status, 200);
  } finally { await http.close(); f.cleanup(); }
});
test('Live Disney8 URL continues to serve when its shared SRT peer is dead', async () => {
  const f = fixture('Disney8');
  const http = await serve(f.root, new Map([['10', alive()], ['30', dead()]]), new Map());
  try { assert.equal((await fetch(`${http.url}/Disney8/playlist.m3u8`)).status, 200); }
  finally { await http.close(); f.cleanup(); }
});
test('Real FFmpeg HLS is available while running, returns 404 after exit and removes late final files', async () => {
  const f = fixture();
  const processes = new Map();
  const http = await serve(f.root, processes, new Map());
  const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-re', '-f', 'lavfi', '-i',
    'testsrc2=size=160x90:rate=30', '-t', '20', '-c:v', 'libx264', '-threads', '1',
    '-preset', 'ultrafast', '-g', '30', '-f', 'hls', '-hls_time', '1', '-hls_list_size', '3',
    '-y', path.join(f.dir, 'playlist.m3u8')]);
  let errors = '';
  child.stderr.on('data', data => { errors += data; });
  const closed = once(child, 'close');
  processes.set('0', { process: child });
  try {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && !fs.existsSync(path.join(f.dir, 'playlist0.ts'))) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(fs.existsSync(path.join(f.dir, 'playlist0.ts')), errors);
    assert.equal((await fetch(`${http.url}/Disney7/playlist.m3u8`)).status, 200);
    child.kill('SIGTERM');
    await closed;
    assert.equal((await fetch(`${http.url}/Disney7/playlist.m3u8`)).status, 404);
    assert.equal(clearHlsOutput(f.root, 'Disney7', channels, processes), true);
    assert.deepEqual(fs.readdirSync(f.dir), []);
  } finally {
    if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await closed; }
    await http.close(); f.cleanup();
  }
});