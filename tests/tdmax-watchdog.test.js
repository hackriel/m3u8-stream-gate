import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const constants = source.slice(source.indexOf('const WATCHDOG_STALL_TIMEOUT ='), source.indexOf('const RECOVERY_SCRAPE_ATTEMPTS ='));
const watchdog = source.slice(source.indexOf('// Watchdog interval: detecta'), source.indexOf('}, WATCHDOG_CHECK_INTERVAL);') + '}, WATCHDOG_CHECK_INTERVAL);'.length);
const sourceExpression = source.match(/tdmaxSource: (.+)\n/)[1];

function tick({ pid = '11', stalledMs, tdmaxSource = true, srt = false, status = 'running', runtimeMs = 200000 }) {
  let callback;
  const kills = [];
  const now = 1000000;
  runInNewContext(constants + watchdog, {
    setInterval: fn => { callback = fn; },
    Date: { now: () => now },
    ffmpegProcesses: new Map([[pid, { process: { kill: signal => kills.push(signal) }, tdmaxSource, startTime: now - runtimeMs }]]),
    hasProcessExited: () => false,
    lastFrameTime: new Map([[pid, now - stalledMs]]),
    lastFrameNumber: new Map(),
    emissionStatuses: new Map([[pid, status]]),
    getRecoveryChannelConfig: id => ['1','3','4','6','10','11','13','14','15','24','25'].includes(id) ? {} : null,
    STABLE_SOURCE_PROCESSES: new Set(['0','5','10','15','19']),
    PROXY_PROCESSES: new Set(['15','24','25']),
    isSrtIngestProcess: () => srt,
    TIGO_USE_HDMI: false,
    sendLog: () => {},
    detectedErrors: new Map(),
    supabase: null,
    console,
  });
  callback();
  return kills;
}

test('TDMax reconnects after 40s without video across URL and multi-source tabs', () => {
  for (const pid of ['1','3','4','6','10','11','13','14','15','24','25']) {
    assert.deepEqual(tick({ pid, stalledMs: 40000 }), [], pid);
    assert.deepEqual(tick({ pid, stalledMs: 40001 }), ['SIGKILL'], pid);
    assert.deepEqual(tick({ pid, stalledMs: 24000 }), [], pid);
  }
});

test('Telecable retains each existing timeout, including FOX and Disney 8', () => {
  for (const [pid, timeout] of [['10',60000],['15',60000],['24',120000],['25',120000],['26',30000],['27',30000],['28',30000],['29',30000]]) {
    assert.deepEqual(tick({ pid, stalledMs: timeout, tdmaxSource: false }), [], pid);
    assert.deepEqual(tick({ pid, stalledMs: timeout + 1, tdmaxSource: false }), ['SIGKILL'], pid);
  }
});

test('SRT and manual sources keep their existing margins', () => {
  assert.deepEqual(tick({ pid: '18', srt: true, stalledMs: 180000 }), []);
  assert.deepEqual(tick({ pid: '18', srt: true, stalledMs: 180001 }), ['SIGKILL']);
  assert.deepEqual(tick({ pid: '0', tdmaxSource: false, stalledMs: 60000 }), []);
  assert.deepEqual(tick({ pid: '0', tdmaxSource: false, stalledMs: 60001 }), ['SIGKILL']);
});

test('the 40s rule does not apply to startup or non-running signals', () => {
  assert.deepEqual(tick({ stalledMs: 50000, status: 'starting' }), []);
  assert.deepEqual(tick({ stalledMs: 50000, status: 'idle' }), []);
});

test('the child captures TDMax origin only for scraped, non-Telecable, non-SRT input', () => {
  const origin = (isSrtIngest, isTelecableSource, configured) => runInNewContext(sourceExpression, {
    isSrtIngest, isTelecableSource, process_id: '10', getRecoveryChannelConfig: () => configured ? {} : null,
  });
  assert.equal(origin(false, false, true), true);
  assert.equal(origin(false, true, true), false);
  assert.equal(origin(true, false, true), false);
  assert.equal(origin(false, false, false), false);
});