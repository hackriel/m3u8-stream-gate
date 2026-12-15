import { test, expect } from 'bun:test';
import { REFRESH_HOURS_CR, costaRicaTime, isRefreshWindow } from '../refresh-schedule.js';

test('el refresco diario es una sola vez, a las 4:00 am de Costa Rica', () => {
  expect(REFRESH_HOURS_CR).toEqual([4]);
  expect(isRefreshWindow(4, 0)).toBe(true);
  expect(isRefreshWindow(4, 4)).toBe(true);
  expect(isRefreshWindow(4, 5)).toBe(false);
  expect(isRefreshWindow(3, 0)).toBe(false);
  expect(isRefreshWindow(5, 0)).toBe(false);
  expect(isRefreshWindow(6, 0)).toBe(false);
});

test('las 10:00 UTC son las 4:00 am en Costa Rica', () => {
  expect(costaRicaTime(new Date('2026-12-16T10:00:30Z'))).toEqual({ hour: 4, minute: 0 });
  expect(costaRicaTime(new Date('2026-12-16T03:15:00Z'))).toEqual({ hour: 21, minute: 15 });
});
