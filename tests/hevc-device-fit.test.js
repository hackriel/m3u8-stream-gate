import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyHevcFit, summarizeHevcFit, HEVC_FIT_VALUES } from '../hevc-device-fit.js';

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1',
  chromeWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  firefoxWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15',
  appleTV: 'AppleTV6,2/11.1',
  avPlayer: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) cfnetwork/1480',
  samsungTizen: 'Mozilla/5.0 (SmartTV; SAMSUNG SM-RB750, U) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/21.0 Chrome/108.0.5359.179 Safari/537.36',
  lgWebOS: 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36 WebAppManager',
  roku: 'Roku/DVP-10.5 (091050037005)',
  fireTV: 'Mozilla/5.0 (Linux; Android 9; AFTS Build/PS7623) AppleWebKit/537.36 (KHTML, like Gecko) Silk/96.3 like Chrome/96.0.4664.104 Safari/537.36',
  androidPhone: 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  xui: 'XUI-iptv-client/1.0',
  vlc: 'VLC/3.0.18 LibVLC/3.0.18',
  ffmpeg: 'Lavf/60.16.100',
  curl: 'curl/8.4.0',
  okhttp: 'okhttp/4.9.0',
  empty: '',
  unknown: 'SomePlayer/1.0',
};

test('Apple players are probable for HEVC', () => {
  assert.equal(classifyHevcFit(UA.iphoneSafari).fit, 'probable');
  assert.equal(classifyHevcFit(UA.macSafari).fit, 'probable');
  assert.equal(classifyHevcFit(UA.appleTV).fit, 'probable');
  assert.equal(classifyHevcFit(UA.avPlayer).fit, 'probable');
});

test('Desktop browsers are the solid "no" for HEVC in the web', () => {
  assert.equal(classifyHevcFit(UA.chromeWindows).fit, 'no');
  assert.equal(classifyHevcFit(UA.firefoxWindows).fit, 'no');
});

test('Smart TVs and brand decos stay "verificar", never a silent yes', () => {
  assert.equal(classifyHevcFit(UA.samsungTizen).fit, 'verificar');
  assert.equal(classifyHevcFit(UA.samsungTizen).family, 'Smart TV');
  assert.equal(classifyHevcFit(UA.lgWebOS).fit, 'verificar');
  assert.equal(classifyHevcFit(UA.roku).fit, 'verificar');
  assert.equal(classifyHevcFit(UA.fireTV).family, 'Deco de marca (Roku / Fire TV / Shield)');
});

test('An Android phone is not counted as a desktop browser just because it says Linux', () => {
  const c = classifyHevcFit(UA.androidPhone);
  assert.equal(c.fit, 'verificar');
  assert.equal(c.family, 'Android (app o navegador)');
});

test('Restreamers, downloads and unknown agents give no evidence either way', () => {
  assert.equal(classifyHevcFit(UA.ffmpeg).fit, 'desconocido');
  assert.equal(classifyHevcFit(UA.curl).fit, 'desconocido');
  assert.equal(classifyHevcFit(UA.empty).fit, 'desconocido');
  assert.equal(classifyHevcFit(UA.unknown).fit, 'desconocido');
  assert.equal(classifyHevcFit(UA.xui).fit, 'verificar');
  assert.equal(classifyHevcFit(UA.vlc).fit, 'verificar');
  assert.equal(classifyHevcFit(UA.okhttp).fit, 'verificar');
});

test('Every classification returns a known fit value', () => {
  for (const ua of Object.values(UA)) {
    assert.ok(HEVC_FIT_VALUES.includes(classifyHevcFit(ua).fit), `fit desconocido para ${ua}`);
  }
});

test('The summary counts devices and names how many would lose the picture', () => {
  const s = summarizeHevcFit([
    { user_agent: UA.chromeWindows },
    { user_agent: UA.chromeWindows },
    { user_agent: UA.iphoneSafari },
    { user_agent: UA.androidPhone },
  ]);
  assert.equal(s.total, 4);
  assert.deepEqual(s.counts, { probable: 1, verificar: 1, no: 2, desconocido: 0 });
  assert.match(s.verdict, /2 de 4/);
});

test('An empty viewer list says there is nothing to analyze', () => {
  const s = summarizeHevcFit([]);
  assert.equal(s.total, 0);
  assert.match(s.verdict, /Nadie está consultando/);
});
