import fs from 'node:fs';
import path from 'node:path';
import { hasProcessExited } from './tdmax-recovery.js';

export function liveHlsWriters(slug, channelMap, processes) {
  return Object.entries(channelMap).filter(([id, output]) => {
    const entry = processes.get(id) ?? processes.get(Number(id));
    return output === slug && entry?.process && !hasProcessExited(entry.process);
  }).map(([id]) => id);
}

export function clearHlsOutput(root, slug, channelMap, processes, excludingId = null) {
  if (liveHlsWriters(slug, channelMap, processes).some(id => id !== String(excludingId))) return false;
  const dir = path.join(root, slug);
  if (!fs.existsSync(dir)) return false;
  // Keep the directory while a stalled writer is being terminated.
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile()) fs.unlinkSync(path.join(dir, entry.name));
  }
  return true;
}

export function hlsAvailabilityMiddleware({ channelMap, processes, lastFrames, isSrt, feedLossMs, now = Date.now }) {
  return (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    const slug = req.path.split('/').filter(Boolean)[0];
    const writers = liveHlsWriters(slug, channelMap, processes);
    const available = writers.some(id => {
      if (!isSrt(id)) return true;
      const last = lastFrames.get(id) ?? lastFrames.get(Number(id));
      return last != null && now() - last <= feedLossMs;
    });
    if (!available) return res.status(404).type('text/plain').send('Signal unavailable');
    next();
  };
}