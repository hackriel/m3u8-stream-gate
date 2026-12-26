import { Volume2, VolumeX, Volume } from 'lucide-react';
import { audioState } from '../../audio-status.js';

export type AudioSample = { state?: string; checkedAt?: number; codec?: string };

export function AudioIndicator({ audio, now = Date.now() }: { audio?: AudioSample; now?: number }) {
  const state = audioState(audio, now);
  const Icon = state === 'present' ? Volume2 : state === 'missing' ? VolumeX : Volume;
  const label = state === 'present' ? 'Audio detectado' : state === 'missing' ? 'Sin audio detectado' : 'Audio sin verificar';
  const detail = state === 'present'
    ? `Paquetes de audio${audio?.codec ? ` (${audio.codec.toUpperCase()})` : ''} detectados en un fragmento reciente de salida. No mide volumen ni garantiza sonido en cada cliente.`
    : state === 'missing' ? 'El fragmento reciente de salida contiene video, pero no paquetes de audio. No provoca reinicios.'
    : 'No hay una medición reciente de audio. Puede estar arrancando, detenido o pendiente de actualizar el VPS.';
  const color = state === 'present' ? 'audio-indicator-present' : state === 'missing' ? 'audio-indicator-missing' : 'text-muted-foreground border-border bg-muted/20';
  return (
    <span role="img" aria-label={label} title={detail} className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-semibold ${color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}