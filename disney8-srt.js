export const DISNEY8_SRT = Object.freeze({
  id: 30,
  port: 9007,
  slug: 'Disney8',
  streamId: 'disney8',
  latencyMs: 2000,
  defaultProfile: 'passthrough',
});

export function disney8PeerId(id) {
  if (String(id) === '10') return '30';
  if (String(id) === '30') return '10';
  return null;
}

// If both switches were enabled on different devices, URL wins at boot.
export function disney8AutomaticStartAllowed(id, rows = [], peerBusy = false) {
  const peer = disney8PeerId(id);
  if (!peer) return true;
  if (peerBusy) return false;
  return String(id) !== '30' || !rows.some(row => Number(row.id) === 10 && row.always_on === true);
}

export function disney8SrtConfig(env = {}) {
  return {
    label: 'Disney 8 SRT',
    slug: DISNEY8_SRT.slug,
    port: Number.parseInt(env.DISNEY8_SRT_PORT || String(DISNEY8_SRT.port), 10),
    latencyMs: Number.parseInt(env.DISNEY8_SRT_LATENCY_MS || String(DISNEY8_SRT.latencyMs), 10),
    transportWindow: 'ffs=83886080',
    passphrase: env.DISNEY8_SRT_PASSPHRASE || '',
    bufferDir: '/tmp/disney8-srt-buffer-30',
  };
}