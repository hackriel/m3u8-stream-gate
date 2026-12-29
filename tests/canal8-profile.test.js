import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const panel = readFileSync(new URL('../src/components/EmisorM3U8Panel.tsx', import.meta.url), 'utf8');
const tracked = JSON.parse(readFileSync(new URL('../output-profiles.json', import.meta.url), 'utf8'));

function serverProfile(state, id) {
  const srt = server.match(/const SRT_INGEST_DEFAULT_PASSTHROUGH_IDS = (.+);/)[1];
  const hls = server.match(/const HLS_DEFAULT_PASSTHROUGH_IDS = (.+);/)[1];
  const getter = server.match(/const getStoredOutputProfile = (\(processId\) => \{[\s\S]*?\n\});/)[1];
  return runInNewContext(`const SRT_INGEST_DEFAULT_PASSTHROUGH_IDS = ${srt}; const HLS_DEFAULT_PASSTHROUGH_IDS = ${hls}; (${getter})(id)`, {
    outputProfileState: state, id, DISNEY8_SRT: { id: 30 }, normalizeOutputProfile: p => p,
  });
}

test('Canal 8 defaults to Normal after a restart without local state or after update resets the tracked state', () => {
  assert.equal(serverProfile({}, '27'), 'normal');
  assert.equal(serverProfile(tracked, '27'), 'normal');
  assert.equal(serverProfile({ '27': 'normal' }, '27'), 'normal');
});

test('Canal 2 and SRT keep Passthrough defaults and explicit selections remain respected', () => {
  assert.equal(serverProfile({}, '28'), 'passthrough');
  for (const id of ['16','18','20','21','22','23','30']) assert.equal(serverProfile({}, id), 'passthrough');
  assert.equal(serverProfile({ '27': 'eventodeportivohd' }, '27'), 'eventodeportivohd');
  assert.equal(serverProfile({ '27': 'passthrough' }, '27'), 'passthrough');
});

test('the panel defaults Canal 8 to Normal, keeping Canal 2 and SRT in Passthrough', () => {
  const hls = panel.match(/const HLS_PASSTHROUGH_DEFAULT_INDEXES = new Set<number>\((\[[^\]]*\])\)/)[1];
  const srt = panel.match(/const SRT_INGEST_INDEXES = new Set<number>\((\[[^\]]*\])\)/)[1];
  const getter = panel.match(/const getDefaultOutputProfile = \(processIndex: number\): OutputProfile =>([\s\S]*?);/)[1];
  const get = runInNewContext(`const HLS_PASSTHROUGH_DEFAULT_INDEXES = new Set(${hls}); const SRT_INGEST_INDEXES = new Set(${srt}); (processIndex) => ${getter}`, { DISNEY8_SRT_INDEX: 30, DEFAULT_OUTPUT_PROFILE: 'normal' });
  assert.equal(get(27), 'normal');
  assert.equal(get(28), 'passthrough');
  assert.equal(get(30), 'passthrough');
});