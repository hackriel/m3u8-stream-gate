export const DISNEY8_PROCESS_ID = '10';
export const DISNEY8_DEFAULT_TDMAX_CHANNEL_ID = '641cba02e4b068d89b2344e3';

export const DISNEY8_TDMAX_CHANNELS = Object.freeze([
  Object.freeze({ id: '641cba02e4b068d89b2344e3', name: 'FUTV' }),
  Object.freeze({ id: '66608d188f0839b8a740cfe9', name: 'TDmas 1' }),
  Object.freeze({ id: '617c2f66e4b045a692106126', name: 'Teletica' }),
]);

export function getDisney8TdmaxChannel(channelId) {
  return DISNEY8_TDMAX_CHANNELS.find(channel => channel.id === String(channelId || '')) || null;
}

export function normalizeDisney8SourceMode(mode) {
  if (mode === 'telecable' || mode === 'telecable_vlc') return 'telecable';
  if (mode === 'tdmax') return 'tdmax';
  return 'official';
}

export function disney8RecoveryChannel(mode, channelId) {
  if (normalizeDisney8SourceMode(mode) !== 'tdmax') return null;
  const channel = getDisney8TdmaxChannel(channelId);
  if (!channel) return null;
  return { channelId: channel.id, channelName: `Disney 8 · ${channel.name}` };
}
