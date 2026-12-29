import test from 'node:test';
import assert from 'node:assert/strict';
import { OUTPUT_PROFILES, profileScaleFilter, profileLevelArgs, srtMaxrate, NATURAL_CADENCE_PROFILES, profileGopArgs, mergeFflags, profileAudioFilterArgs } from '../encoding-profiles.js';
import { laboratoryArgs } from '../laboratory.js';
import { disney8EncodingArgs } from '../disney8-output.js';

// Mirrors server.js main HLS re-encode path (input args + codec args).
function mainArgs(p, fps = 30, ingestFflags = '+genpts+discardcorrupt+igndts') {
  const gop = String(fps * 2);
  return ['-re', '-fflags', mergeFflags(ingestFflags, p), '-i', 'https://src/playlist.m3u8', '-map', '0:v:0?', '-map', '0:a:0?',
    '-c:v', 'libx264', '-preset', p.preset, '-profile:v', 'main', ...profileLevelArgs(p),
    '-threads', String(p.threads || 4), '-b:v', p.videoBitrate, '-maxrate', p.maxrate || p.videoBitrate, '-bufsize', p.bufsize,
    ...(p.x264Params ? ['-x264-params', p.x264Params] : []),
    '-vf', profileScaleFilter(p) + (p.denoise ? ',' + p.denoise : ''), '-vsync', 'passthrough',
    ...profileGopArgs(p, gop), ...profileAudioFilterArgs(p),
    '-c:a', 'aac', '-b:a', p.audioBitrate, '-ar', p.audioRate || '44100', ...(p.audioRate ? ['-ac', '2'] : [])];
}
const val = (a, f) => a[a.indexOf(f) + 1];

test('deportes1200 generates the exact corrected FFmpeg arguments', () => {
  const p = OUTPUT_PROFILES.deportes1200;
  const a = mainArgs(p, 30, '+genpts');
  const s = a.join(' ');
  assert.equal(p.label, 'Deportes · 540p');
  assert.ok(a.indexOf('-re') < a.indexOf('-i')); assert.ok(a.indexOf('-fflags') < a.indexOf('-i'));
  assert.equal(val(a, '-fflags'), '+genpts+discardcorrupt');
  assert.equal(val(a, '-vf'), 'bwdif=mode=send_frame:parity=auto:deint=interlaced,scale=-2:540:flags=lanczos,format=yuv420p');
  assert.equal(val(a, '-b:v'), '1250k'); assert.equal(val(a, '-maxrate'), '1600k'); assert.equal(val(a, '-bufsize'), '3200k');
  assert.equal(val(a, '-g'), '60'); assert.equal(val(a, '-sc_threshold'), '40'); assert.ok(!a.includes('-keyint_min'));
  assert.equal(val(a, '-force_key_frames'), 'expr:gte(t,n_forced*2)');
  assert.equal(val(a, '-preset'), 'medium'); assert.equal(val(a, '-level:v'), '3.1'); assert.equal(val(a, '-threads'), '4');
  assert.equal(val(a, '-x264-params'), 'rc-lookahead=40:bframes=3:b-adapt=2:ref=3:open-gop=0:aq-mode=3:aq-strength=0.9:qcomp=0.7:psy-rd=0.8,0:deblock=1,1');
  for (const banned of ['hqdn3d', 'zerolatency', '-qmax', 'ipratio', '-sc_threshold 0', 'fps=']) assert.ok(!s.includes(banned), banned);
  assert.equal(val(a, '-af'), 'aresample=async=1:first_pts=0');
  assert.equal(val(a, '-b:a'), '96k'); assert.equal(val(a, '-ar'), '48000'); assert.equal(val(a, '-ac'), '2');
  assert.ok(NATURAL_CADENCE_PROFILES.has('deportes1200'));
  assert.equal(srtMaxrate(p), '1600k');
});

test('deportes1200 fflags merge with ingest flags without duplicates', () => {
  const p = OUTPUT_PROFILES.deportes1200;
  assert.equal(mergeFflags('+genpts+discardcorrupt+nobuffer', p), '+genpts+discardcorrupt+nobuffer');
  assert.equal(mergeFflags('+genpts+discardcorrupt+igndts', p), '+genpts+discardcorrupt+igndts');
  const a = mainArgs(p);
  assert.equal(a.filter(x => x === '-fflags').length, 1);
  assert.equal(mergeFflags('+genpts', OUTPUT_PROFILES.normal), '+genpts');
});

test('Only one sports profile exists', () => {
  assert.deepEqual(Object.keys(OUTPUT_PROFILES).filter(k => k.startsWith('deportes')), ['deportes1200']);
});

test('Existing profiles are unchanged', () => {
  const expected = {
    passthrough: { key: 'passthrough', label: 'Passthrough (sin re-encode)', width: '', videoBitrate: '', bufsize: '', audioBitrate: '', preset: '', x264Params: '', passthrough: true },
    highquality: { key: 'highquality', label: 'Alta Calidad', width: '720', videoBitrate: '4000k', bufsize: '8000k', audioBitrate: '192k', preset: 'faster', x264Params: 'rc-lookahead=30:ref=3:bframes=2', threads: 6 },
    normal: { key: 'normal', label: 'Normal', width: '720', videoBitrate: '2000k', bufsize: '4000k', audioBitrate: '128k', preset: 'veryfast', x264Params: '', forceCfr: true },
    classic1000: { key: 'classic1000', label: 'Clásico 480p · 1000', width: '480', videoBitrate: '1000k', bufsize: '2000k', audioBitrate: '128k', audioRate: '48000', preset: 'fast', x264Params: 'rc-lookahead=30:ref=3:bframes=2:aq-mode=2:aq-strength=1.0:me=hex:subme=7:scenecut=0', denoise: 'hqdn3d=1.0:1.0:0:0', threads: 4 },
    classic1000plus: { key: 'classic1000plus', label: 'Clásico 480p · 1000 Plus', width: '480', videoBitrate: '1000k', bufsize: '2000k', audioBitrate: '128k', audioRate: '48000', preset: 'medium', x264Params: 'rc-lookahead=40:ref=4:bframes=3:aq-mode=2:aq-strength=1.0:me=umh:subme=8:scenecut=0', denoise: 'hqdn3d=1.0:1.0:0:0', threads: 6 },
  };
  for (const [k, v] of Object.entries(expected)) {
    assert.deepEqual(OUTPUT_PROFILES[k], v, k);
    assert.equal(profileScaleFilter(v), `scale=-2:${v.width}`);
    assert.deepEqual(profileLevelArgs(v), []);
    assert.equal(srtMaxrate(v), v.videoBitrate);
    assert.deepEqual(profileGopArgs(v, '60'), ['-g', '60', '-keyint_min', '60', '-sc_threshold', '0']);
    assert.deepEqual(profileAudioFilterArgs(v), []);
  }
});

test('Laboratory deportes1200 is VBR 1250k/1600k at 540p with 96k audio', () => {
  const a = laboratoryArgs('in', 'out', 'deportes1200');
  assert.equal(val(a, '-b:v'), '1250k'); assert.equal(val(a, '-maxrate'), '1600k'); assert.equal(val(a, '-bufsize'), '3200k');
  assert.equal(a.includes('-minrate'), false); assert.equal(val(a, '-b:a'), '96k');
  assert.equal(val(a, '-vf'), OUTPUT_PROFILES.deportes1200.scaleFilter);
  assert.ok(val(a, '-x264-params').includes('scenecut=40')); assert.ok(!val(a, '-x264-params').includes('ipratio'));
});

test('Disney 8 RTMP keeps deportes1200 bitrate, cap and 540p scale', () => {
  const out = disney8EncodingArgs(mainArgs(OUTPUT_PROFILES.deportes1200), OUTPUT_PROFILES.deportes1200, '29.97');
  assert.equal(val(out, '-b:v'), '1250k'); assert.equal(val(out, '-maxrate'), '1600k');
  assert.ok(val(out, '-vf').startsWith('bwdif=mode=send_frame:parity=auto:deint=interlaced,scale=-2:540:flags=lanczos'));
});

test('Evento Deportivo HD is 720p VBR 2600k/3000k with uniform frame cadence and proven tools', () => {
  const p = OUTPUT_PROFILES.eventodeportivohd;
  const a = mainArgs(p);
  assert.equal(p.label, 'Evento Deportivo HD');
  assert.equal(val(a, '-b:v'), '2600k'); assert.equal(val(a, '-maxrate'), '3000k'); assert.equal(val(a, '-bufsize'), '4500k');
  assert.equal(val(a, '-vf'), 'scale=-2:720'); assert.equal(val(a, '-preset'), 'faster'); assert.equal(val(a, '-b:a'), '128k');
  assert.deepEqual(profileGopArgs(p, '60'), ['-g', '60', '-keyint_min', '60', '-sc_threshold', '0']);
  // Ritmo uniforme: nunca cadencia natural (FUTV repetía marcas de tiempo cada ~33 s).
  assert.equal(p.forceCfr, true); assert.ok(!NATURAL_CADENCE_PROFILES.has('eventodeportivohd'));
  // Sin las herramientas de los perfiles retirados que rompían la imagen en la prueba.
  for (const banned of ['me=umh', 'ref=4', 'bframes=3', 'aq-mode=3', 'hqdn3d']) assert.ok(!a.join(' ').includes(banned), banned);
  assert.equal(srtMaxrate(p), '2600k');
  const lab = laboratoryArgs('in', 'out', 'eventodeportivohd');
  assert.equal(val(lab, '-b:v'), '2600k'); assert.equal(val(lab, '-maxrate'), '3000k'); assert.equal(val(lab, '-b:a'), '128k');
});

test('Normal and Evento Deportivo SD pace frames uniformly instead of copying source timestamps', () => {
  // Regla del usuario (Dic 2026): Normal corregido en todos los canales por URL.
  for (const k of ['normal', 'eventodeportivohd', 'eventodeportivosd']) {
    assert.equal(OUTPUT_PROFILES[k].forceCfr, true, k); assert.ok(!NATURAL_CADENCE_PROFILES.has(k), k);
  }
  const n = mainArgs(OUTPUT_PROFILES.normal);
  assert.equal(val(n, '-b:v'), '2000k'); assert.equal(val(n, '-maxrate'), '2000k'); assert.equal(val(n, '-preset'), 'veryfast'); assert.equal(val(n, '-vf'), 'scale=-2:720');
  const p = OUTPUT_PROFILES.eventodeportivosd; const a = mainArgs(p);
  assert.equal(p.label, 'Evento Deportivo SD');
  assert.equal(val(a, '-b:v'), '1500k'); assert.equal(val(a, '-maxrate'), '1800k'); assert.equal(val(a, '-bufsize'), '3600k');
  assert.equal(val(a, '-vf'), 'scale=-2:480'); assert.equal(val(a, '-preset'), 'faster'); assert.equal(val(a, '-b:a'), '128k');
  assert.equal(p.x264Params, OUTPUT_PROFILES.eventodeportivohd.x264Params);
  const lab = laboratoryArgs('in', 'out', 'eventodeportivosd');
  assert.equal(val(lab, '-b:v'), '1500k'); assert.equal(val(lab, '-maxrate'), '1800k'); assert.equal(val(lab, '-vf'), 'scale=-2:480');
});

test('Retired profiles are gone from the catalog and the laboratory', () => {
  for (const k of ['hd720', 'normalpro', 'eventodeportivo']) {
    assert.equal(OUTPUT_PROFILES[k], undefined, k);
    assert.throws(() => laboratoryArgs('in', 'out', k));
  }
});

test('el ritmo de salida depende del origen: Telecable natural, TDMax uniforme', async () => {
  const { resolveCadenceMode } = await import('../encoding-profiles.js');
  for (const k of ['normal', 'eventodeportivohd', 'eventodeportivosd']) {
    const profile = OUTPUT_PROFILES[k];
    assert.equal(resolveCadenceMode({ profile, telecableSource: true, urlSource: true }), 'natural', k);
    assert.equal(resolveCadenceMode({ profile, telecableSource: false, urlSource: true }), 'cfr', k);
    // SRT/RTMP nunca usan cadencia natural
    assert.equal(resolveCadenceMode({ profile, telecableSource: false, urlSource: false }), 'cfr', k);
  }
  // Los formatos de cadencia natural siguen igual con cualquier origen
  for (const k of ['highquality', 'classic1000', 'classic1000plus', 'deportes1200']) {
    assert.equal(resolveCadenceMode({ profile: OUTPUT_PROFILES[k], telecableSource: false, urlSource: true }), 'natural', k);
    assert.equal(resolveCadenceMode({ profile: OUTPUT_PROFILES[k], telecableSource: true, urlSource: true }), 'natural', k);
  }
  assert.equal(resolveCadenceMode({ profile: { key: 'passthrough', passthrough: true }, telecableSource: true, urlSource: true }), 'cfr');
});
