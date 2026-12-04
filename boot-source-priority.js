// Prioridad de fuentes FUTV durante el arranque del servidor.
// Las fuentes URL (11/17) con always_on son recuperadas por el flujo normal
// unos segundos después; SRT (18) no debe tomar antes su salida compartida.
export const shouldAutoStartFutvSrt = (rows = []) => !rows.some((row) => (
  (Number(row?.id) === 11 || Number(row?.id) === 17) && row?.always_on === true
));
