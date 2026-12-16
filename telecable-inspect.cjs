// Lectura pura (sin red) de playlists HLS y fragmentos fMP4 de Telecable.
// La usa diag-telecable-compare.cjs para comparar canales que arrancan con
// canales que se quedan sin primer frame. No toca emisiones.

function attrs(line) {
  const out = {};
  const re = /([A-Z0-9-]+)=("([^"]*)"|[^,]*)/g;
  let m;
  while ((m = re.exec(line))) out[m[1]] = m[3] !== undefined ? m[3] : m[2];
  return out;
}

const abs = (uri, base) => { try { return new URL(uri, base).toString(); } catch (_) { return uri; } };

// Master → variante de video de mayor ancho de banda + rendición de audio aparte.
function parseMaster(text, baseUrl) {
  const lines = String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const variants = [];
  const audios = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('#EXT-X-STREAM-INF:')) {
      const a = attrs(l.slice(18));
      const uri = lines.slice(i + 1).find(x => !x.startsWith('#'));
      if (uri) variants.push({ bandwidth: parseInt(a.BANDWIDTH || '0', 10), resolution: a.RESOLUTION || null, audioGroup: a.AUDIO || null, url: abs(uri, baseUrl) });
    } else if (l.startsWith('#EXT-X-MEDIA:')) {
      const a = attrs(l.slice(13));
      if (a.TYPE === 'AUDIO' && a.URI) audios.push({ group: a['GROUP-ID'] || null, isDefault: a.DEFAULT === 'YES', url: abs(a.URI, baseUrl) });
    }
  }
  const isMaster = variants.length > 0;
  const video = [...variants].sort((x, y) => y.bandwidth - x.bandwidth)[0] || null;
  const audio = video
    ? (audios.find(x => x.group === video.audioGroup && x.isDefault) || audios.find(x => x.group === video.audioGroup) || audios[0] || null)
    : null;
  return { isMaster, variants, video, audio };
}

// Playlist de medios → secuencia, segmentos, init (EXT-X-MAP) y hora del borde en vivo.
function parseMedia(text, baseUrl) {
  const lines = String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const out = { mediaSequence: 0, targetDuration: 0, mapUrl: null, segments: [], parts: 0, endList: false };
  let dur = null; let pdt = null;
  for (const l of lines) {
    if (l.startsWith('#EXT-X-MEDIA-SEQUENCE:')) out.mediaSequence = parseInt(l.split(':')[1], 10) || 0;
    else if (l.startsWith('#EXT-X-TARGETDURATION:')) out.targetDuration = parseFloat(l.split(':')[1]) || 0;
    else if (l.startsWith('#EXT-X-MAP:')) out.mapUrl = abs(attrs(l.slice(11)).URI, baseUrl);
    else if (l.startsWith('#EXT-X-PART:')) out.parts++;
    else if (l.startsWith('#EXT-X-ENDLIST')) out.endList = true;
    else if (l.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) { const t = Date.parse(l.slice(25)); pdt = Number.isNaN(t) ? null : t; }
    else if (l.startsWith('#EXTINF:')) dur = parseFloat(l.slice(8)) || 0;
    else if (!l.startsWith('#')) {
      out.segments.push({ url: abs(l, baseUrl), duration: dur || 0, pdt, seq: out.mediaSequence + out.segments.length });
      dur = null; pdt = null;
    }
  }
  const last = out.segments[out.segments.length - 1] || null;
  out.liveEdgeMs = last && last.pdt != null ? last.pdt + last.duration * 1000 : null;
  return out;
}

// Mismo punto de arranque que FFmpeg 4.4 en vivo: 3 segmentos antes del final.
function ffmpegStartSegment(media) {
  const n = media.segments.length;
  if (!n) return null;
  return media.segments[Math.max(n - 3, 0)];
}

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'moof', 'traf', 'minf', 'stbl', 'mvex']);

function walkBoxes(buf, start = 0, end = buf.length, depth = 0, out = []) {
  let p = start;
  while (p + 8 <= end) {
    let size = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    let header = 8;
    if (size === 1 && p + 16 <= end) { size = Number(buf.readBigUInt64BE(p + 8)); header = 16; }
    else if (size === 0) size = end - p;
    if (size < header || !/^[\x20-\x7e]{4}$/.test(type)) break;
    const boxEnd = Math.min(p + size, end);
    out.push({ type, depth, start: p, body: p + header, end: boxEnd, truncated: p + size > end });
    if (CONTAINERS.has(type)) walkBoxes(buf, p + header, boxEnd, depth + 1, out);
    p += size;
  }
  return out;
}

// Init (moov) → timescale de la pista.
function initTimescale(buf) {
  const mdhd = walkBoxes(buf).find(b => b.type === 'mdhd');
  if (!mdhd) return null;
  const version = buf.readUInt8(mdhd.body);
  const off = mdhd.body + 4 + (version === 1 ? 16 : 8);
  return off + 4 <= buf.length ? buf.readUInt32BE(off) : null;
}

// Fragmento (moof/mdat) → cajas de primer nivel, hora de inicio y muestras.
function inspectSegment(buf) {
  const boxes = walkBoxes(buf);
  const top = boxes.filter(b => b.depth === 0).map(b => b.type);
  const tfdt = boxes.find(b => b.type === 'tfdt');
  let baseDecodeTime = null;
  if (tfdt) {
    const version = buf.readUInt8(tfdt.body);
    baseDecodeTime = version === 1 ? Number(buf.readBigUInt64BE(tfdt.body + 4)) : buf.readUInt32BE(tfdt.body + 4);
  }
  let samples = 0;
  for (const b of boxes) if (b.type === 'trun') samples += buf.readUInt32BE(b.body + 4);
  const mdatBytes = boxes.filter(b => b.type === 'mdat').reduce((s, b) => s + (b.end - b.body), 0);
  return { top, baseDecodeTime, samples, mdatBytes, hasMoov: top.includes('moov'), fragments: top.filter(t => t === 'moof').length };
}

// Veredicto por canal a partir de las mediciones (todas opcionales).
function verdict(m) {
  if (m.httpError) return { code: 'rechazo', text: `Telecable rechazó la petición (${m.httpError})` };
  if (m.video && m.video.segments === 0) return { code: 'sin_segmentos', text: 'La lista de video llegó sin fragmentos' };
  if (m.video && m.video.samples === 0) return { code: 'video_vacio', text: 'Los fragmentos de video llegan sin imágenes (solo cabeceras)' };
  if (m.audio && m.audio.samples === 0) return { code: 'audio_vacio', text: 'Los fragmentos de audio llegan sin muestras' };
  if (m.avOffsetS != null && Math.abs(m.avOffsetS) > 6) {
    const who = m.avOffsetS > 0 ? 'el audio va adelantado al video' : 'el video va adelantado al audio';
    return { code: 'desfase_av', text: `Audio y video llegan desfasados ${Math.abs(m.avOffsetS).toFixed(1)}s (${who}): FFmpeg espera al atrasado y no arranca` };
  }
  if (m.video && m.video.lagS != null && m.video.lagS > 60) return { code: 'lista_congelada', text: `La lista de video está detenida hace ${Math.round(m.video.lagS)}s` };
  if (m.ffmpeg && m.ffmpeg.frames === 0 && m.ffmpeg.plainFrames > 0) return { code: 'ajuste_lectura', text: 'Con los ajustes de Canal 8 sí arranca y con los de este canal no: la causa es nuestro ajuste de lectura' };
  if (m.ffmpeg && m.ffmpeg.frames === 0) {
    if (m.ffmpeg.videoOnlyFrames > 0 && !m.ffmpeg.audioOnlyOk) return { code: 'audio_no_llega', text: 'El video llega pero el audio no: FFmpeg no arranca sin audio' };
    if (m.ffmpeg.audioOnlyOk && !m.ffmpeg.videoOnlyFrames) return { code: 'video_no_llega', text: 'El audio llega pero el video no' };
    return { code: 'lectura_local', text: 'Los fragmentos son válidos pero FFmpeg no produce imágenes: ajuste de lectura de nuestro lado' };
  }
  return { code: 'ok', text: 'Recepción correcta' };
}

const redact = (s) => String(s).replace(/((?:signature-hash|device-id|_cdn_token|PHPSESSID|password|deviceId|_cdn_session)=)[^&\s'"]+/gi, '$1***');

module.exports = { parseMaster, parseMedia, ffmpegStartSegment, walkBoxes, initTimescale, inspectSegment, verdict, redact };
