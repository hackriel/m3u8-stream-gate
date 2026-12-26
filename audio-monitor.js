import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { audioState, classifyAudioPackets } from './audio-status.js';

const execute = promisify(execFile);
const MAX_AGE_MS = 30000;
const MAX_BYTES = 16 * 1024 * 1024;

export async function probeAudioFile(file) {
  // Local transport stream only, never a playlist or upstream URL.
  const { stdout } = await execute('ffprobe', [
    '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mpegts',
    '-read_intervals', '%+5', '-count_packets',
    '-show_entries', 'stream=codec_type,codec_name,nb_read_packets', '-of', 'json', file,
  ], { timeout: 4000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 });
  return classifyAudioPackets(JSON.parse(stdout));
}

export function latestAudioSegment(dir, now, startedAt = 0) {
  const playlist = path.join(dir, 'playlist.m3u8');
  const playlistStat = fs.lstatSync(playlist);
  if (!playlistStat.isFile() || playlistStat.size > 256 * 1024 || now - playlistStat.mtimeMs > MAX_AGE_MS || fs.realpathSync(playlist) !== playlist) return null;
  const text = fs.readFileSync(playlist, 'utf8');
  if (Buffer.byteLength(text) > 256 * 1024) return null;
  let complete = false;
  let name = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#EXTINF:')) { complete = Number(line.slice(8).split(',')[0]) > 0; continue; }
    if (!line || line.startsWith('#')) continue;
    if (complete && /^[\w.-]+\.ts$/.test(line)) name = line;
    complete = false;
  }
  if (!name) return null;
  const file = path.join(dir, name);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_BYTES || now - stat.mtimeMs > MAX_AGE_MS || stat.mtimeMs < startedAt) return null;
  // No symlink escape through either segment or channel directory.
  if (fs.realpathSync(file) !== file) return null;
  return { file, stamp: `${file}:${stat.mtimeMs}:${stat.size}`, mtime: stat.mtimeMs };
}

export function createAudioMonitor({ outputDir, channels, getSession, probe = probeAudioFile, now = Date.now }) {
  const samples = new Map();
  const sessions = new Map();
  let busy = false;
  function clear(pid) { samples.delete(String(pid)); sessions.delete(String(pid)); }
  function get(pid) {
    pid = String(pid);
    const sample = samples.get(pid);
    if (!getSession(pid) || sample?.session !== getSession(pid) || audioState(sample?.value, now()) === 'unknown') return { state: 'unknown' };
    return sample.value;
  }
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      for (const [pid, slug] of Object.entries(channels)) {
        const session = getSession(pid);
        if (!session) { clear(pid); continue; }
        if (sessions.get(pid)?.session !== session) {
          sessions.set(pid, { session, startedAt: now() });
          samples.delete(pid);
        }
        try {
          const segment = latestAudioSegment(path.join(outputDir, slug), now(), sessions.get(pid).startedAt);
          if (!segment) { samples.delete(pid); continue; }
          if (samples.get(pid)?.stamp === segment.stamp) continue;
          const result = await probe(segment.file);
          // Stop or shared-slug takeover during probing cannot restore old audio.
          if (getSession(pid) !== session || sessions.get(pid)?.session !== session) continue;
          samples.set(pid, { session, stamp: segment.stamp, value: { ...result, checkedAt: segment.mtime } });
        } catch { samples.delete(pid); }
      }
    } finally { busy = false; }
  }
  return { tick, get, clear };
}