#!/usr/bin/env node
// Diagnóstico Telecable: compara canales que arrancan con canales que se
// quedan "sin primer frame". Solo lee; no reinicia ni cambia emisiones.
//
// USO (en el VPS):
//   cd /opt/m3u8-emitter
//   sudo node diag-telecable-compare.cjs                 # canales por defecto
//   sudo node diag-telecable-compare.cjs FOX TELETICA7   # canales elegidos
//   node diag-telecable-compare.cjs --url <master.m3u8>  # cualquier HLS (sin login)
//
// Duración: ~1 minuto por canal (unos 6 minutos en total). Las credenciales se leen del servicio.

const { spawn, execSync } = require('child_process');
const T = require('./telecable-inspect.cjs');

const API_BASE = 'https://api.srv.teleplus.c.mtvreg.com';
const CAPS_LOGIN = 'vast,normalize_id,category,deeplink,carousel,people,lowlatency';
const CAPS_PL = 'adaptive,webvtt,fmp4,vast,clientvast,alerts,carousel,lowlatency';
const UA = 'TPlay_iOS/20260122134025 CFNetwork/3860.600.12 Darwin/25.5.0';
const PLAYER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';
const QUALITY = parseInt(process.env.DIAG_QUALITY || '40', 10);
const TEST_SECONDS = parseInt(process.env.DIAG_SECONDS || '20', 10);
const DEFAULT_CHANNELS = ['MULTIMEDIOS', 'CDR', 'REPRETEL6', 'FOX', 'FOXPLUS', 'TELETICA7'];
const SERVICE = process.env.SERVICE_NAME || 'm3u8-emitter';

const argv = process.argv.slice(2);
const urlIdx = argv.indexOf('--url');
const directUrl = urlIdx >= 0 ? argv[urlIdx + 1] : null;
const channels = directUrl ? ['URL'] : (argv.filter(a => !a.startsWith('--')).length ? argv.filter(a => !a.startsWith('--')) : DEFAULT_CHANNELS);

// -async solo existe en FFmpeg anterior a la versión 5 (el VPS usa 4.4).
const FFMPEG_MAJOR = (() => {
  try { return parseInt((execSync('ffmpeg -version', { encoding: 'utf8' }).match(/ffmpeg version n?(\d+)/) || [])[1] || '0', 10); } catch (_) { return 0; }
})();
const TS_FIX_OUTPUT = ['-avoid_negative_ts', 'make_zero', ...(FFMPEG_MAJOR > 0 && FFMPEG_MAJOR < 5 ? ['-async', '1'] : [])];

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const log = (s = '') => console.log(T.redact(s));

function serviceEnv(name) {
  if (process.env[name]) return process.env[name];
  try {
    const env = execSync(`systemctl show ${SERVICE} -p Environment --value`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const m = env.match(new RegExp(`(?:^|\\s)${name}=(\\S+)`));
    return m ? m[1] : null;
  } catch (_) { return null; }
}

async function get(url, binary = false) {
  const t0 = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': PLAYER_UA, Accept: '*/*' }, signal: ctl.signal });
    const body = binary ? Buffer.from(await r.arrayBuffer()) : await r.text();
    return { ok: r.ok, status: r.status, finalUrl: r.url, body, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, status: 0, finalUrl: url, body: binary ? Buffer.alloc(0) : '', ms: Date.now() - t0, error: e.name === 'AbortError' ? 'timeout 15s' : e.message };
  } finally { clearTimeout(timer); }
}

async function resolveUrls() {
  const deviceId = serviceEnv('TELECABLE_DEVICE_ID');
  const password = serviceEnv('TELECABLE_DEVICE_PASSWORD');
  if (!deviceId || !password) throw new Error('No encontré las credenciales de Telecable. Ejecuta con sudo desde el VPS.');
  const loginUrl = `${API_BASE}/api/device-login?capabilities=${encodeURIComponent(CAPS_LOGIN)}&deviceId=${encodeURIComponent(deviceId)}&lang=es&password=${encodeURIComponent(password)}&unit=mastele&version=4.1.0`;
  const lr = await fetch(loginUrl, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  const lj = await lr.json().catch(() => ({}));
  if (!lr.ok || lj.status !== 1 || !lj.PHPSESSID) throw new Error(`Login Telecable falló: status=${lj.status} error=${lj.error || lr.status}`);
  const plUrl = `${API_BASE}/api/playlist?logosize=512&format=m3u8&capabilities=${encodeURIComponent(CAPS_PL)}&quality=${QUALITY}&radioFormat=m3u8&PHPSESSID=${encodeURIComponent(lj.PHPSESSID)}`;
  const pr = await fetch(plUrl, { headers: { 'User-Agent': UA, Accept: 'application/json', Cookie: `PHPSESSID=${lj.PHPSESSID}; _nss=1` } });
  const pj = await pr.json().catch(() => ({}));
  if (pj.status !== 1 || !Array.isArray(pj.channels)) throw new Error(`Lista de canales Telecable inválida (status=${pj.status})`);
  const map = {};
  for (const id of channels) map[id] = (pj.channels.find(c => c.id === id) || {}).url || null;
  return map;
}

async function inspectRendition(label, playlistUrl) {
  const out = { label, segments: 0 };
  const pl = await get(playlistUrl);
  out.host = (() => { try { return new URL(pl.finalUrl).host; } catch (_) { return '?'; } })();
  if (!pl.ok) { out.error = `lista ${label} HTTP ${pl.status} ${pl.error || ''}`.trim(); return out; }
  const media = T.parseMedia(pl.body, pl.finalUrl);
  Object.assign(out, { segments: media.segments.length, seq: media.mediaSequence, target: media.targetDuration, parts: media.parts, hasMap: !!media.mapUrl });
  out.lagS = media.liveEdgeMs != null ? (Date.now() - media.liveEdgeMs) / 1000 : null;
  const seg = T.ffmpegStartSegment(media);
  if (!seg) return out;
  out.startSeq = seg.seq;
  out.startPdt = seg.pdt;
  let timescale = null;
  if (media.mapUrl) {
    const init = await get(media.mapUrl, true);
    if (!init.ok) { out.error = `init ${label} HTTP ${init.status} ${init.error || ''}`.trim(); return out; }
    timescale = T.initTimescale(init.body);
    out.initBytes = init.body.length;
  }
  const sg = await get(seg.url, true);
  if (!sg.ok) { out.error = `fragmento ${label} HTTP ${sg.status} ${sg.error || ''}`.trim(); return out; }
  const info = T.inspectSegment(sg.body);
  Object.assign(out, { segBytes: sg.body.length, segMs: sg.ms, boxes: info.top.join(','), samples: media.mapUrl ? info.samples : null, moovInSegment: info.hasMoov });
  out.startS = (timescale && info.baseDecodeTime != null) ? info.baseDecodeTime / timescale : null;
  return out;
}

function runFfmpeg(url, extraInput, maps, outputOpts = []) {
  return new Promise(resolve => {
    const args = ['-hide_banner', '-nostdin', '-loglevel', 'info', '-rw_timeout', '15000000', '-user_agent', PLAYER_UA,
      ...extraInput, '-i', url, ...maps, ...outputOpts, '-t', String(TEST_SECONDS), '-f', 'null', '-'];
    const t0 = Date.now();
    const proc = spawn('ffmpeg', args);
    let firstMs = null; let frames = 0; let audioTime = false; let moov = 0; const errors = [];
    const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch (_) {} }, (TEST_SECONDS + 20) * 1000);
    let buf = '';
    proc.stderr.on('data', chunk => {
      buf += chunk.toString();
      const parts = buf.split(/[\r\n]/); buf = parts.pop();
      for (const line of parts) {
        const f = line.match(/frame=\s*(\d+)/);
        if (f) { frames = Math.max(frames, parseInt(f[1], 10)); if (frames > 0 && firstMs == null) firstMs = Date.now() - t0; }
        const tm = line.match(/size=.*time=(\d+):(\d+):(\d+)/);
        if (tm && (+tm[1] * 3600 + +tm[2] * 60 + +tm[3]) > 0) { audioTime = true; if (firstMs == null) firstMs = Date.now() - t0; }
        if (/duplicated MOOV/i.test(line)) moov++;
        else if (/HTTP error|Server returned|Invalid data|error while|non-existing|Failed to|Connection (refused|reset|timed)/i.test(line) && errors.length < 4) errors.push(line.trim().slice(0, 160));
      }
    });
    proc.on('close', () => { clearTimeout(timer); resolve({ frames, firstMs, progressed: frames > 0 || audioTime, moov, errors, wallS: (Date.now() - t0) / 1000 }); });
    proc.on('error', (e) => { clearTimeout(timer); resolve({ frames: 0, firstMs: null, progressed: false, moov: 0, errors: [`ffmpeg: ${e.message}`], wallS: 0 }); });
  });
}

async function diagnose(id, url) {
  log(`\n━━━━━━━━ ${id} ━━━━━━━━`);
  const m = { id };
  if (!url) { m.httpError = 'el canal no aparece en la lista de la cuenta'; log(`   ❌ ${m.httpError}`); return m; }
  if (/\/error\/.+\/error\.m3u8/i.test(url)) { m.httpError = 'Telecable devolvió su pantalla de error para este canal'; log(`   ❌ ${m.httpError}`); return m; }
  try { m.parallelLimit = new URL(url).searchParams.get('parallel-limit'); } catch (_) {}

  const master = await get(url);
  if (!master.ok) { m.httpError = `master HTTP ${master.status} ${master.error || ''}`.trim(); log(`   ❌ ${m.httpError}`); return m; }
  if (!/^\s*#EXTM3U/.test(master.body)) { m.httpError = 'la respuesta no es una lista HLS'; log(`   ❌ ${m.httpError}`); return m; }
  const parsed = T.parseMaster(master.body, master.finalUrl);
  log(`   master: HTTP ${master.status} en ${master.ms}ms, variantes=${parsed.variants.length}, audio aparte=${parsed.audio ? 'sí' : 'no'}`);
  if (parsed.isMaster) {
    m.video = await inspectRendition('video', parsed.video.url);
    if (parsed.audio) m.audio = await inspectRendition('audio', parsed.audio.url);
  } else {
    m.video = await inspectRendition('video', master.finalUrl);
  }
  for (const r of [m.video, m.audio].filter(Boolean)) {
    log(`   ${r.label}: host=${r.host} fragmentos=${r.segments} seq=${r.seq} dur=${r.target}s partes-LL=${r.parts} atraso=${r.lagS == null ? 'n/d' : r.lagS.toFixed(1) + 's'}`);
    if (r.error) { log(`      ❌ ${r.error}`); m.httpError = m.httpError || r.error; }
    else if (r.segBytes != null) log(`      fragmento inicial seq=${r.startSeq}: ${r.segBytes} bytes en ${r.segMs}ms, cajas=[${r.boxes}], muestras=${r.samples ?? 'n/d'}, inicio=${r.startS == null ? 'n/d' : r.startS.toFixed(3) + 's'}`);
  }
  if (m.video && m.audio && m.video.startS != null && m.audio.startS != null) {
    m.avOffsetS = m.audio.startS - m.video.startS;
    log(`   desfase audio−video en el punto de arranque: ${m.avOffsetS.toFixed(3)}s`);
  } else if (m.video && m.audio && m.video.startPdt != null && m.audio.startPdt != null) {
    m.avOffsetS = (m.audio.startPdt - m.video.startPdt) / 1000;
    log(`   desfase audio−video (por hora de lista): ${m.avOffsetS.toFixed(3)}s`);
  }
  if (m.httpError) return m;

  // A = ajustes de FOX/FOX+/Teletica/Canal 6; B = ajustes de Canal 8/Canal 2.
  log(`   FFmpeg ${TEST_SECONDS}s con ajustes de FOX/Teletica/Canal 6...`);
  const prod = await runFfmpeg(url, ['-fflags', '+genpts+discardcorrupt+igndts', '-analyzeduration', '3000000', '-probesize', '2000000'], ['-map', '0:v:0?', '-map', '0:a:0?'], TS_FIX_OUTPUT);
  m.ffmpeg = { frames: prod.frames, firstMs: prod.firstMs, moov: prod.moov, errors: prod.errors };
  log(`      imágenes=${prod.frames} primera=${prod.firstMs == null ? 'NUNCA' : (prod.firstMs / 1000).toFixed(1) + 's'} avisos-MOOV=${prod.moov}`);
  for (const e of prod.errors) log(`      ⚠️ ${e}`);
  log(`   FFmpeg ${TEST_SECONDS}s con ajustes de Canal 8...`);
  const plain = await runFfmpeg(url, ['-fflags', '+genpts', '-analyzeduration', '3000000', '-probesize', '2000000'], ['-map', '0:v:0?', '-map', '0:a:0?'], []);
  m.ffmpeg.plainFrames = plain.frames;
  log(`      imágenes=${plain.frames} primera=${plain.firstMs == null ? 'NUNCA' : (plain.firstMs / 1000).toFixed(1) + 's'}`);
  for (const e of plain.errors) log(`      ⚠️ ${e}`);
  if (prod.frames === 0 && plain.frames === 0) {
    log(`   FFmpeg ${TEST_SECONDS}s (solo video)...`);
    const v = await runFfmpeg(url, [], ['-map', '0:v:0'], []);
    m.ffmpeg.videoOnlyFrames = v.frames;
    log(`      imágenes=${v.frames}`);
    log(`   FFmpeg ${TEST_SECONDS}s (solo audio)...`);
    const au = await runFfmpeg(url, [], ['-map', '0:a:0'], []);
    m.ffmpeg.audioOnlyOk = au.progressed;
    log(`      audio=${au.progressed ? 'llega' : 'NO llega'}`);
  }
  return m;
}

(async () => {
  log('DIAGNÓSTICO TELECABLE — comparación entre canales');
  log(`Hora: ${new Date().toISOString()}  Canales: ${channels.join(', ')}`);
  try {
    const n = execSync("pgrep -a -x ffmpeg | grep -c telecable || true", { encoding: 'utf8' }).trim();
    log(`Señales Telecable leyéndose ahora en este servidor: ${n}`);
  } catch (_) {}
  let urls;
  try { urls = directUrl ? { URL: directUrl } : await resolveUrls(); }
  catch (e) { log(`❌ ${e.message}`); process.exit(1); }

  const results = [];
  for (const id of channels) {
    results.push(await diagnose(id, urls[id]));
    await sleep(2000);
  }

  log('\n════════ RESUMEN ════════');
  for (const m of results) {
    const v = T.verdict(m);
    const ff = m.ffmpeg ? `imágenes A=${m.ffmpeg.frames} B=${m.ffmpeg.plainFrames}` : 'sin prueba FFmpeg';
    const off = m.avOffsetS != null ? ` desfase=${m.avOffsetS.toFixed(1)}s` : '';
    log(`${v.code === 'ok' ? '✅' : '❌'} ${m.id.padEnd(12)} ${ff}${off}${m.parallelLimit ? ` límite-simultáneos=${m.parallelLimit}` : ''} → ${v.text}`);
  }
  log('\nCopia todo este resultado y envíalo.');
})();
