import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createViteServer } from 'vite';

// Catch cross-host API overrides and missing proxy cookie forwarding without
// using the real database, credentials, SMTP, or signing material.
const backend = createHttpServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/api/auth/login' && req.method === 'POST') {
    res.setHeader('Set-Cookie', 'pac_auth_token=test-session; HttpOnly; SameSite=Strict; Path=/');
    res.end(JSON.stringify({ user: { username: 'fixture' } }));
  } else if (req.url === '/api/auth/me' && req.headers.cookie === 'pac_auth_token=test-session') {
    res.end(JSON.stringify({ username: 'fixture' }));
  } else {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: 'No session' }));
  }
});
await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve));
const priorTarget = process.env.API_PROXY_TARGET;
const priorBase = process.env.VITE_API_BASE_URL;
const originalFetch = globalThis.fetch;
process.env.API_PROXY_TARGET = `http://127.0.0.1:${backend.address().port}`;
process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5000/api';
let vite;
try {
  vite = await createViteServer({ server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  let cookie;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input, origin);
    assert.equal(url.origin, origin, 'Browser API requests must stay same-origin despite a legacy absolute override');
    assert.equal(options.credentials, 'include');
    const headers = new Headers(options.headers);
    if (cookie) headers.set('Cookie', cookie);
    const response = await originalFetch(url, { ...options, headers });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      assert.match(setCookie, /HttpOnly/);
      assert.match(setCookie, /SameSite=Strict/);
      cookie = setCookie.split(';')[0];
    }
    return response;
  };
  const { apiPortalService } = await vite.ssrLoadModule('/src/services/apiPortalService.ts');
  const login = await apiPortalService.login('fixture', 'Fixture123');
  assert.equal(login.user.username, 'fixture');
  assert.equal(cookie, 'pac_auth_token=test-session', 'The proxy must preserve the session cookie');
  assert.equal((await apiPortalService.getCurrentUser()).username, 'fixture');
  console.log('PASS: same-origin login + cookie forwarding + authenticated follow-up request');
} finally {
  globalThis.fetch = originalFetch;
  if (priorTarget === undefined) delete process.env.API_PROXY_TARGET;
  else process.env.API_PROXY_TARGET = priorTarget;
  if (priorBase === undefined) delete process.env.VITE_API_BASE_URL;
  else process.env.VITE_API_BASE_URL = priorBase;
  await vite?.close();
  await new Promise(resolve => backend.close(resolve));
}
