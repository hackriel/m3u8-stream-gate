// Registro y contención de errores no capturados del emisor.
// Un error suelto en una tarea de fondo no debe apagar todas las emisiones;
// queda escrito con fecha en un archivo propio para poder investigarlo después.
import fs from 'fs';

export const CRASH_LOG_FILE = process.env.CRASH_LOG_FILE || '/var/log/m3u8-emitter-crash.log';

// Errores con los que el servicio no puede seguir: systemd debe reiniciarlo.
const FATAL_CODES = new Set(['EADDRINUSE', 'EACCES', 'ERR_MODULE_NOT_FOUND']);

export const isFatalError = (error) => FATAL_CODES.has(error?.code);

export const formatCrash = (kind, error, now = new Date()) => {
  const detail = error instanceof Error ? (error.stack || error.message) : (() => {
    try { return typeof error === 'string' ? error : JSON.stringify(error); } catch { return String(error); }
  })();
  return `[${now.toISOString()}] [${kind}] ${detail}\n`;
};

export const recordCrash = (kind, error, file = CRASH_LOG_FILE) => {
  const entry = formatCrash(kind, error);
  try { fs.appendFileSync(file, entry); } catch (_) { /* sin permiso o sin disco: queda en stderr */ }
  try { console.error(entry.trimEnd()); } catch (_) {}
  return entry;
};

export const installCrashGuard = ({ file = CRASH_LOG_FILE, onRecord, exit = (code) => process.exit(code) } = {}) => {
  const handle = (kind) => (error) => {
    const entry = recordCrash(kind, error, file);
    try { onRecord?.(kind, error, entry); } catch (_) {}
    if (isFatalError(error)) exit(1);
  };
  process.on('uncaughtException', handle('uncaughtException'));
  process.on('unhandledRejection', handle('unhandledRejection'));
};
