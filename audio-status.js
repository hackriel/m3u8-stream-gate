// Shared by the panel and VPS. Packet presence is not audible loudness.
export const AUDIO_FRESH_MS = 45000;

export function audioState(sample, now = Date.now()) {
  if (!sample || !Number.isFinite(sample.checkedAt) || now < sample.checkedAt || now - sample.checkedAt > AUDIO_FRESH_MS) return 'unknown';
  return sample.state === 'present' || sample.state === 'missing' ? sample.state : 'unknown';
}

export function classifyAudioPackets(result) {
  const streams = result?.streams;
  if (!Array.isArray(streams)) return { state: 'unknown' };
  const audio = streams.find(s => s.codec_type === 'audio' && Number(s.nb_read_packets) > 0);
  if (audio) return { state: 'present', codec: String(audio.codec_name || '') };
  // A failed/unreadable probe must not be reported as missing audio.
  return { state: streams.some(s => s.codec_type === 'video' && Number(s.nb_read_packets) > 0) ? 'missing' : 'unknown' };
}