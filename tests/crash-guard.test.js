import { test, expect } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { formatCrash, isFatalError, recordCrash } from '../crash-guard.js';

test('un error suelto no es fatal; puerto ocupado sí', () => {
  expect(isFatalError(new TypeError('x is not a function'))).toBe(false);
  expect(isFatalError(Object.assign(new Error('listen'), { code: 'EADDRINUSE' }))).toBe(true);
  expect(isFatalError(undefined)).toBe(false);
});

test('la entrada lleva fecha, tipo y traza', () => {
  const entry = formatCrash('unhandledRejection', new Error('boom'), new Date('2026-12-15T12:31:55Z'));
  expect(entry.startsWith('[2026-12-15T12:31:55.000Z] [unhandledRejection] Error: boom')).toBe(true);
  expect(entry).toContain('crash-guard.test.js');
  expect(formatCrash('uncaughtException', { a: 1 })).toContain('{"a":1}');
});

test('recordCrash agrega al archivo sin sobrescribir', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'crash-')), 'crash.log');
  const quiet = console.error; console.error = () => {};
  try {
    recordCrash('uncaughtException', new Error('uno'), file);
    recordCrash('unhandledRejection', 'dos', file);
  } finally { console.error = quiet; }
  const lines = fs.readFileSync(file, 'utf8');
  expect(lines).toContain('Error: uno');
  expect(lines).toContain('[unhandledRejection] dos');
});
