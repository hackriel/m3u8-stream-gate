import test from 'node:test';
import assert from 'node:assert/strict';
import { DISNEY8_SRT, disney8PeerId, disney8AutomaticStartAllowed, disney8SrtConfig } from '../disney8-srt.js';
import { trackedProcessIds } from '../process-telemetry.js';

test('Disney 8 SRT has its own ID 30 and UDP port 9007', () => {
  assert.equal(DISNEY8_SRT.id, 30);
  assert.equal(disney8SrtConfig().port, 9007);
  assert.equal(disney8SrtConfig().latencyMs * 1000, 2000000);
  assert.equal(DISNEY8_SRT.defaultProfile, 'passthrough');
});
test('Disney 8 SRT shares the exact Disney8 output with process 10', () => {
  assert.equal(DISNEY8_SRT.slug, 'Disney8');
  assert.equal(disney8PeerId(30), '10');
  assert.equal(disney8PeerId(10), '30');
  assert.equal(disney8PeerId(16), null);
});
test('Disney 8 SRT is included in bulk uptime telemetry', () => {
  const ids = trackedProcessIds({ '10': 'Disney8', [DISNEY8_SRT.id]: DISNEY8_SRT.slug });
  assert.equal(ids.length, 31);
  assert.ok(ids.includes('30'));
});
test('Disney 8 URL reservation prevents SRT taking its output during automatic recovery', () => {
  assert.equal(disney8AutomaticStartAllowed(30, [{ id: 10, always_on: true }]), false);
  assert.equal(disney8AutomaticStartAllowed(30, [{ id: 10, always_on: false }]), true);
  assert.equal(disney8AutomaticStartAllowed(10, [{ id: 30, always_on: true }]), true);
});
test('Neither Disney 8 automatic path takes output from a live or starting peer', () => {
  assert.equal(disney8AutomaticStartAllowed(10, [], true), false);
  assert.equal(disney8AutomaticStartAllowed(30, [], true), false);
});
test('Disney 8 SRT environment overrides do not affect Disney 7', () => {
  const cfg = disney8SrtConfig({ DISNEY8_SRT_PORT: '9017', DISNEY8_SRT_LATENCY_MS: '3000', DISNEY7_SRT_PORT: '9001' });
  assert.equal(cfg.port, 9017);
  assert.equal(cfg.latencyMs, 3000);
});

test('Real single-FFmpeg Disney 8 SRT ingest receives H264/AAC and produces playable HLS', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { spawn, execFileSync } = await import('node:child_process');
  const { runInNewContext } = await import('node:vm');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'disney8-srt-test-'));
  const source = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const start = source.indexOf('const startSrtIngest = (process_id) => {');
  const end = source.indexOf('\nconst waitForTigoBufferReady', start);
  assert.ok(start > 0 && end > start);
  const cfg = { ...disney8SrtConfig(), latencyUs: 2000000 };
  let receiver;
  let caller;
  let receiverLog = '';
  let callerLog = '';
  try {
    const startIngest = runInNewContext(source.slice(start, end) + '\nstartSrtIngest;', {
      getSrtConfig: () => cfg, ensureSrtPortFree: () => {},
      HLS_SLUG_MAP: { '30': DISNEY8_SRT.slug }, HLS_OUTPUT_DIR: root,
      fs, path, execSync: () => {}, resetTigoSrtMetric: () => {},
      updateTigoSrtMetric: () => {}, spawn,
      getOutputProfileConfig: () => ({ passthrough: true }),
      getStoredOutputProfile: () => 'passthrough', mergeFflags: flags => flags,
      profileLevelArgs: () => [], srtMaxrate: () => '2000k', isVbrSportsProfile: () => false,
      profileScaleFilter: () => 'scale=-2:720', profileGopArgs: () => [],
      profileAudioFilterArgs: () => [],
    });
    const ingest = startIngest('30');
    receiver = ingest.process;
    receiver.stderr.on('data', chunk => { receiverLog += chunk; });
    assert.equal(ingest.args[ingest.args.indexOf('-c:v') + 1], 'copy');
    assert.ok(ingest.args[ingest.args.indexOf('-i') + 1].startsWith('srt://0.0.0.0:9007?mode=listener&latency=2000000'));
    await new Promise(resolve => setTimeout(resolve, 300));
    caller = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-re',
      '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
      '-t', '18', '-c:v', 'libx264', '-threads', '2', '-preset', 'ultrafast',
      '-g', '60', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k',
      '-f', 'mpegts', 'srt://127.0.0.1:9007?mode=caller&latency=2000000&pkt_size=1316']);
    caller.stderr.on('data', chunk => { callerLog += chunk; });
    const code = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { caller.kill('SIGKILL'); reject(new Error('SRT caller timed out')); }, 30000);
      caller.on('error', reject);
      caller.on('close', code => { clearTimeout(timer); resolve(code); });
    });
    assert.equal(code, 0, `Caller: ${callerLog}\nReceiver: ${receiverLog}`);
    const playlist = path.join(root, 'Disney8', 'playlist.m3u8');
    assert.ok(fs.existsSync(playlist));
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', playlist], { encoding: 'utf8', timeout: 10000 }));
    assert.equal(probe.streams.find(stream => stream.codec_type === 'video')?.codec_name, 'h264');
    assert.equal(probe.streams.find(stream => stream.codec_type === 'audio')?.codec_name, 'aac');
    assert.ok(Number(probe.format.duration) >= 6);
  } finally {
    for (const child of [caller, receiver]) {
      if (!child || child.exitCode !== null) continue;
      const closed = new Promise(resolve => child.once('close', resolve));
      child.kill('SIGKILL');
      await closed;
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});