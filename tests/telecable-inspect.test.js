import { describe, expect, test } from 'bun:test';
import inspect from '../telecable-inspect.cjs';

const { parseMaster, parseMedia, ffmpegStartSegment, initTimescale, inspectSegment, verdict, redact } = inspect;

const box = (type, ...payload) => {
  const body = Buffer.concat(payload);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };

describe('telecable-inspect', () => {
  test('separa la variante de video y el audio aparte del master', () => {
    const master = [
      '#EXTM3U',
      '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="eng",DEFAULT=YES,URI="audio.m3u8?t=1"',
      '#EXT-X-STREAM-INF:BANDWIDTH=6557000,RESOLUTION=1280x720,AUDIO="aud"',
      'video.m3u8?t=1',
    ].join('\n');
    const m = parseMaster(master, 'https://cdn5.example/ch/master.m3u8');
    expect(m.video.url).toBe('https://cdn5.example/ch/video.m3u8?t=1');
    expect(m.audio.url).toBe('https://cdn5.example/ch/audio.m3u8?t=1');
  });

  test('arranca 3 fragmentos antes del final, como FFmpeg en vivo', () => {
    const media = parseMedia([
      '#EXTM3U', '#EXT-X-TARGETDURATION:2', '#EXT-X-MEDIA-SEQUENCE:100', '#EXT-X-MAP:URI="init.m4v"',
      ...[0, 1, 2, 3, 4].flatMap(i => [`#EXT-X-PROGRAM-DATE-TIME:2026-12-16T09:49:4${i * 2}.000-06:00`, '#EXTINF:2.0,', `s${i}.m4v`]),
    ].join('\n'), 'https://cdn/x/live.m3u8');
    expect(media.segments.length).toBe(5);
    expect(media.mapUrl).toBe('https://cdn/x/init.m4v');
    expect(ffmpegStartSegment(media).seq).toBe(102);
    expect(media.liveEdgeMs).toBe(Date.parse('2026-12-16T09:49:50.000-06:00'));
  });

  test('lee timescale, hora de inicio y muestras de un fragmento fMP4', () => {
    const init = box('moov', box('trak', box('mdia', box('mdhd', u32(0), u32(0), u32(0), u32(90000), u32(0)))));
    expect(initTimescale(init)).toBe(90000);
    const seg = Buffer.concat([
      box('moof', box('traf', box('tfdt', u32(0x01000000), u64(90000 * 20950)), box('trun', u32(0), u32(60)))),
      box('mdat', Buffer.alloc(32)),
    ]);
    const info = inspectSegment(seg);
    expect(info.top).toEqual(['moof', 'mdat']);
    expect(info.baseDecodeTime / 90000).toBe(20950);
    expect(info.samples).toBe(60);
  });

  test('el veredicto distingue desfase, fragmentos vacíos y lectura local', () => {
    const ok = { samples: 60, segments: 6, lagS: 3 };
    expect(verdict({ video: ok, audio: ok, avOffsetS: 0.02, ffmpeg: { frames: 700 } }).code).toBe('ok');
    expect(verdict({ video: ok, audio: ok, avOffsetS: 31, ffmpeg: { frames: 0 } }).code).toBe('desfase_av');
    expect(verdict({ video: { ...ok, samples: 0 }, audio: ok }).code).toBe('video_vacio');
    expect(verdict({ video: ok, audio: ok, avOffsetS: 0, ffmpeg: { frames: 0, videoOnlyFrames: 0, audioOnlyOk: false } }).code).toBe('lectura_local');
    expect(verdict({ video: ok, audio: ok, avOffsetS: 0, ffmpeg: { frames: 0, plainFrames: 500 } }).code).toBe('ajuste_lectura');
    expect(verdict({ httpError: 'master HTTP 403' }).code).toBe('rechazo');
  });

  test('oculta firmas y credenciales en la salida', () => {
    const out = redact('x?device-id=abc123&signature-hash=deadbeef&_cdn_token=77&lang=es');
    expect(out).toBe('x?device-id=***&signature-hash=***&_cdn_token=***&lang=es');
  });
});
