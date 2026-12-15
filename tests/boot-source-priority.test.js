import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldAutoStartFutvSrt, shouldAutoStartSrt, DISNEY7_SRT_PRIORITY_IDS } from '../boot-source-priority.js';

test('FUTV URL con always-on impide el autoarranque de FUTV SRT', () => {
  assert.equal(shouldAutoStartFutvSrt([
    { id: 11, is_emitting: true, always_on: true },
    { id: 18, is_emitting: false, always_on: false },
  ]), false);
});

test('FUTV Alterno con always-on también conserva la prioridad aunque su tab esté oculto', () => {
  assert.equal(shouldAutoStartFutvSrt([{ id: 17, always_on: true }]), false);
});

test('FUTV SRT conserva su autoarranque cuando ninguna fuente URL tiene always-on', () => {
  assert.equal(shouldAutoStartFutvSrt([
    { id: 11, is_emitting: false, always_on: false },
    { id: 17, is_emitting: false, always_on: false },
    { id: 18, is_emitting: false, always_on: false },
  ]), true);
  assert.equal(shouldAutoStartFutvSrt([]), true);
});

test('El panel oculta FUTV Alterno sin ocultar FUTV URL ni FUTV SRT', async () => {
  const { readFile } = await import('node:fs/promises');
  const panel = await readFile(new URL('../src/components/EmisorM3U8Panel.tsx', import.meta.url), 'utf8');
  const hidden = panel.match(/const HIDDEN_PROCESSES = new Set\(\[([^\]]+)\]\);/);
  assert.ok(hidden, 'Debe existir la lista de procesos ocultos');
  const entries = hidden[1].split(',').map((part) => part.trim());
  const ids = entries.filter((part) => /^\d+$/.test(part)).map(Number);
  assert.ok(entries.includes('FUTV_ALTERNO_INDEX'));
  assert.ok(!ids.includes(11));
  assert.ok(!ids.includes(18));
});

test('El autoarranque de FUTV SRT consulta la prioridad persistida antes de emitir', async () => {
  const { readFile } = await import('node:fs/promises');
  const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  const block = server.slice(server.indexOf('// Auto-arranque FUTV SRT'), server.indexOf('// Loop de refresh proactivo Telecable'));
  assert.ok(block.includes('shouldAutoStartFutvSrt'));
  assert.ok(block.includes(".in('id', [11, 17])"));
  assert.ok(block.indexOf('shouldAutoStartFutvSrt') < block.indexOf("process_id: '18'"));
});

test('Disney 7 SRT no se autoarranca si Disney 7 o RANDOM Disney 7 tienen always-on', () => {
  assert.equal(shouldAutoStartSrt([{ id: 19, always_on: true }], DISNEY7_SRT_PRIORITY_IDS), false);
  assert.equal(shouldAutoStartSrt([{ id: 0, always_on: true }], DISNEY7_SRT_PRIORITY_IDS), false);
  assert.equal(shouldAutoStartSrt([{ id: 0, always_on: false }, { id: 19, always_on: false }], DISNEY7_SRT_PRIORITY_IDS), true);
  assert.equal(shouldAutoStartSrt([{ id: 11, always_on: true }], DISNEY7_SRT_PRIORITY_IDS), true);
});
