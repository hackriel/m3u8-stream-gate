// Refresco diario de señales con "Encendido siempre": una sola ventana,
// en hora de Costa Rica (UTC-6, sin horario de verano).
export const REFRESH_HOURS_CR = [4];
export const REFRESH_WINDOW_MINUTES = 5;
export const REFRESH_LABEL = REFRESH_HOURS_CR.map((h) => `${String(h).padStart(2, '0')}:00`).join(' y ');

export const costaRicaTime = (now = new Date()) => ({
  hour: (now.getUTCHours() - 6 + 24) % 24,
  minute: now.getUTCMinutes(),
});

// El refresco solo se dispara en los primeros minutos de la hora programada.
export const isRefreshWindow = (hour, minute) => (
  REFRESH_HOURS_CR.includes(hour) && minute >= 0 && minute < REFRESH_WINDOW_MINUTES
);
