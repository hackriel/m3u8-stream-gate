import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DISNEY8_DEFAULT_TDMAX_CHANNEL_ID,
  DISNEY8_TDMAX_CHANNELS,
  disney8RecoveryChannel,
  getDisney8TdmaxChannel,
  normalizeDisney8SourceMode,
} from '../disney8-source.js';

test('Disney 8 TDMax offers exactly FUTV, TDmas 1 and Teletica', () => {
  assert.deepEqual(DISNEY8_TDMAX_CHANNELS.map(channel => channel.name), ['FUTV', 'TDmas 1', 'Teletica']);
  assert.equal(DISNEY8_DEFAULT_TDMAX_CHANNEL_ID, getDisney8TdmaxChannel(DISNEY8_DEFAULT_TDMAX_CHANNEL_ID)?.id);
});

test('Disney 8 rejects unknown TDMax channels instead of changing the selected source', () => {
  assert.equal(getDisney8TdmaxChannel('unknown'), null);
  assert.equal(disney8RecoveryChannel('tdmax', 'unknown'), null);
});

test('Disney 8 recovery preserves the selected TDMax channel', () => {
  assert.deepEqual(disney8RecoveryChannel('tdmax', '66608d188f0839b8a740cfe9'), {
    channelId: '66608d188f0839b8a740cfe9',
    channelName: 'Disney 8 · TDmas 1',
  });
  assert.equal(disney8RecoveryChannel('official', DISNEY8_DEFAULT_TDMAX_CHANNEL_ID), null);
  assert.equal(disney8RecoveryChannel('telecable', DISNEY8_DEFAULT_TDMAX_CHANNEL_ID), null);
});

test('Disney 8 normalizes legacy source modes without confusing TDMax with Telecable', () => {
  assert.equal(normalizeDisney8SourceMode('tdmax'), 'tdmax');
  assert.equal(normalizeDisney8SourceMode('telecable_vlc'), 'telecable');
  assert.equal(normalizeDisney8SourceMode('scraping'), 'official');
  assert.equal(normalizeDisney8SourceMode(undefined), 'official');
});

test('Disney 8 server output is the dedicated HLS slug and never the legacy RTMP destination', () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const hlsOutputs = source.match(/const HLS_OUTPUT_PROCESSES = new Set\(\[([^\]]+)\]\)/);
  const slugMap = source.match(/const HLS_SLUG_MAP = \{([^\n]+)\};/);
  assert.ok(hlsOutputs);
  assert.ok(slugMap);
  assert.match(hlsOutputs[1], /'10'/);
  assert.match(slugMap[1], /'10': 'Disney8'/);
  assert.equal(source.includes('isDisney8RtmpCompatibility'), false);
  assert.equal(source.includes('disney8EncodingArgs('), false);
  const quickRetry = source.match(/const QUICK_RETRY_DISABLED_PROCESSES = new Set\(\[([^\]]+)\]\)/);
  const fast404 = source.match(/const TDMAX_FAST_404_PROCESSES = new Set\(\[([^\]]+)\]\)/);
  assert.ok(quickRetry);
  assert.ok(fast404);
  assert.match(quickRetry[1], /'10'/);
  assert.match(fast404[1], /'10'/);
  assert.match(source, /process_id !== '10' && TELECABLE_PROCESSES/);
  const panel = readFileSync(new URL('../src/components/EmisorM3U8Panel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /DISNEY8_PUBLIC_HLS_URL = 'http:\/\/216\.152\.154\.29:3001\/live\/Disney8\/playlist\.m3u8'/);
});
