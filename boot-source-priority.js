// Prioridad de fuentes FUTV durante el arranque del servidor.
// Las fuentes URL (11/17) con always_on son recuperadas por el flujo normal
// unos segundos después; SRT (18) no debe tomar antes su salida compartida.
export const shouldAutoStartFutvSrt = (rows = []) => !rows.some((row) => (
  (Number(row?.id) === 11 || Number(row?.id) === 17) && row?.always_on === true
));

// Regla general: un SRT no se autoarranca si otra fuente del mismo destino
// tiene always_on, porque esa fuente se recupera sola segundos después.
export const shouldAutoStartSrt = (rows = [], priorityIds = []) => !rows.some((row) => (
  priorityIds.includes(Number(row?.id)) && row?.always_on === true
));

// Disney 7 (0) y RANDOM Disney 7 (19) comparten la salida con Disney 7 SRT (16).
export const DISNEY7_SRT_PRIORITY_IDS = [0, 19];
