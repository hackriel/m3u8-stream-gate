import test from 'node:test';
import assert from 'node:assert/strict';
import { tdmaxLoginHeaders, describeLoginFailure } from '../tdmax-login.js';

test('TDMax login sends the public client token and app headers', () => {
  const h = tdmaxLoginHeaders({ userAgent: 'UA', origin: 'https://www.app.tdmax.com', referer: 'https://www.app.tdmax.com/', env: {} });
  assert.ok(h.Authorization && h.Authorization.length > 10);
  assert.equal(h['x-app-name'], 'TDMAX');
  assert.equal(h['x-app-platform'], 'web');
  assert.equal(h['Content-Type'], 'application/json');
});

test('TDMax public token can be overridden from the environment', () => {
  const h = tdmaxLoginHeaders({ env: { TDMAX_PUBLIC_AUTH_TOKEN: 'rotated' } });
  assert.equal(h.Authorization, 'rotated');
});

test('Login failure description carries status and reason only', () => {
  assert.equal(describeLoginFailure(401, { code: 401, message: 'unauthorized!', accessToken: 'x' }), 'HTTP 401 · code=401 · message=unauthorized!');
});
