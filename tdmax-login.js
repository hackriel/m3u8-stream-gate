// TDMax's web app sends its public client token on every /external/ call;
// since December 2026 the login answers 401 "unauthorized!" without it.
// The value is published in the site's own script, so it is not a secret;
// TDMAX_PUBLIC_AUTH_TOKEN overrides it if the platform rotates it.
const DEFAULT_PUBLIC_AUTH_TOKEN = 'nMtIFbnCdQ5XR1leId1EsF4ozcksBIDTx';

export function tdmaxLoginHeaders({ userAgent, origin, referer, env = process.env } = {}) {
  return {
    'Content-Type': 'application/json',
    'User-Agent': userAgent,
    'Origin': origin,
    'Referer': referer,
    'Authorization': env.TDMAX_PUBLIC_AUTH_TOKEN || DEFAULT_PUBLIC_AUTH_TOKEN,
    'x-app-name': 'TDMAX',
    'x-app-platform': 'web',
    'x-app-version': '0.0.0',
  };
}

// Explains a login without token using only the status and the short
// code/message fields, never the credentials or the body.
export function describeLoginFailure(status, data = {}) {
  const bits = [`HTTP ${status}`];
  for (const key of ['code', 'message', 'error', 'errorMessage']) {
    const value = data?.[key];
    if (typeof value === 'string' || typeof value === 'number') bits.push(`${key}=${String(value).substring(0, 120)}`);
  }
  return bits.join(' · ');
}
