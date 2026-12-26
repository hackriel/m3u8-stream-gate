import test from 'node:test';
import assert from 'node:assert/strict';
import { telecableInputArgs, classifyStreamFailure, quickRetryAllowed, legacyProxyPathAllowed, timestampFixAllowed, masterHasSeparateAudio } from '../streaming-transport.js';
import { compressionFinding, labSuggestion, normalizeHistoricalProfile } from '../channel-life-rules.js';
test('Telecable never reconnects segment EOF or streamed byte offsets', () => {
  const args = telecableInputArgs();
  assert.equal(args.includes('-reconnect_at_eof'), false);
  assert.equal(args.includes('-reconnect_streamed'), false);
  assert.equal(args[args.indexOf('-rw_timeout') + 1], '15000000');
  assert.equal(args[args.indexOf('-reconnect_on_http_error') + 1], '5xx');
});
test('Telecable skips the legacy same-URL/Pi5 quick retry', () => {
  assert.equal(quickRetryAllowed({ hasRecoveryChannel: true, quickRetryDisabled: false, telecableMode: true }), false);
  assert.equal(legacyProxyPathAllowed({ proxyProcess: true, telecableMode: true }), false);
});
test('TDMax proxy channels keep quick retry when it is enabled', () => {
  assert.equal(quickRetryAllowed({ hasRecoveryChannel: true, quickRetryDisabled: false, telecableMode: false }), true);
  assert.equal(quickRetryAllowed({ hasRecoveryChannel: true, quickRetryDisabled: true, telecableMode: false }), false);
  assert.equal(legacyProxyPathAllowed({ proxyProcess: true, telecableMode: false }), true);
});
test('Input EOF and output write failures are different causes', () => {
  assert.equal(classifyStreamFailure('CDN EOF'), 'input');
  assert.equal(classifyStreamFailure('av_interleaved_write_frame(): Broken pipe'), 'output');
  assert.equal(classifyStreamFailure('Conversion failed!'), 'unknown');
});
test('Retired historical output IDs map to available profiles', () => {
  assert.equal(normalizeHistoricalProfile('mid576', { normalpro: {} }, { mid576: 'normalpro' }), 'normalpro');
  assert.equal(normalizeHistoricalProfile('obsolete', { normal: {} }, {}), null);
});
test('Laboratory recommendations only target running FUTV or FOX and 120 seconds', () => {
  assert.equal(labSuggestion({ slug: 'fox', running: true, q: 33 }).seconds, 120);
  assert.equal(labSuggestion({ slug: 'Teletica', running: true, q: 33 }), null);
  assert.equal(labSuggestion({ slug: 'futv', running: false, q: 33 }), null);
  assert.equal(compressionFinding(18, 'Normal'), null);
  assert.equal(compressionFinding(33, 'Normal').level, 'warn');
});test('Telecable sources skip the extra timestamp repair that other listed channels keep', () => {
  assert.equal(timestampFixAllowed({ listedProcess: true, telecableSource: true }), false);
  assert.equal(timestampFixAllowed({ listedProcess: true, telecableSource: false }), true);
  assert.equal(timestampFixAllowed({ listedProcess: false, telecableSource: false }), false);
});
test('A master with audio in a separate list is not pinned to its video child', () => {
  const split = ['#EXTM3U', '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="en",DEFAULT=YES,URI="audio.m3u8?t=1"', '#EXT-X-STREAM-INF:BANDWIDTH=6557000,AUDIO="aud"', 'video.m3u8?t=1'].join('\n');
  const muxed = ['#EXTM3U', '#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720', 'chunks.m3u8'].join('\n');
  const noUri = ['#EXTM3U', '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="en",DEFAULT=YES', '#EXT-X-STREAM-INF:BANDWIDTH=2000000,AUDIO="aud"', 'chunks.m3u8'].join('\n');
  assert.equal(masterHasSeparateAudio(split), true);
  assert.equal(masterHasSeparateAudio(muxed), false);
  assert.equal(masterHasSeparateAudio(noUri), false);
});
