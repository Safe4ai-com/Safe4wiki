'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (r.ok) return;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('Safe4wiki demo-hosted server failed to start');
}

test('demo-hosted mode enforces password login and blocks local/CLI/SSRF/publish routes', async () => {
  const port = await getFreePort();
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 's4w-demo-test-'));
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: {
      ...process.env,
      PORT: String(port),
      REPOWIKI_HOME: tmpHome,
      REPOWIKI_NO_OPEN: '1',
      SAFE4WIKI_DEMO_HOSTED: '1',
      SAFE4WIKI_PUBLIC_HOST: 'wiki.demo.safe4ai.com',
      SAFE4WIKI_DEMO_PASSWORD: 'TestDemoPassword99',
      SAFE4WIKI_DEMO_CORE_URL: 'http://core:8000/v1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForHealth(port);
    const base = `http://127.0.0.1:${port}`;

    // Unauthenticated HTML returns Safe4AI demo password gate (not local token prompt).
    const landing = await fetch(`${base}/`);
    assert.equal(landing.status, 200);
    const landingHtml = await landing.text();
    assert.match(landingHtml, /Safe4wiki · Partner Demo/);
    assert.doesNotMatch(landingHtml, /\.session-token/);

    // Unauthenticated API calls are refused.
    const unauthSettings = await fetch(`${base}/api/settings`);
    assert.equal(unauthSettings.status, 403);

    // Wrong password rejected with 401.
    const badLogin = await fetch(`${base}/api/demo-login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    // Correct password sets HttpOnly SameSite=Strict session cookie.
    const okLogin = await fetch(`${base}/api/demo-login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'TestDemoPassword99' }),
    });
    assert.equal(okLogin.status, 200);
    const setCookie = okLogin.headers.get('set-cookie') || '';
    assert.match(setCookie, /s4w_session=[a-f0-9]{64}/);
    const cookie = setCookie.split(';')[0];

    const authed = (urlPath, opts = {}) =>
      fetch(`${base}${urlPath}`, {
        ...opts,
        headers: { 'content-type': 'application/json', cookie, ...(opts.headers || {}) },
      });

    // Settings readable after login.
    const settingsRes = await authed('/api/settings');
    assert.equal(settingsRes.status, 200);

    // Dangerous local/CLI/publish/folder-export routes are blocked with 403.
    assert.equal((await authed('/api/pick-folder', { method: 'POST', body: '{}' })).status, 403);
    assert.equal((await authed('/api/models/cli-auth', { method: 'POST', body: '{"command":"claude"}' })).status, 403);
    assert.equal((await authed('/api/publish', { method: 'POST', body: '{}' })).status, 403);
    assert.equal((await authed('/api/export/html', { method: 'POST', body: '{"format":"folder","wiki":{"owner":"a","repo":"b"}}' })).status, 403);
    assert.equal((await authed('/api/export/html', { method: 'POST', body: '{"format":"single","folder":"/tmp/out","wiki":{"owner":"a","repo":"b"}}' })).status, 403);

    // Local filesystem repo & SSRF / DNS-wildcard / custom-port / non-HTTPS git URLs are blocked with 403.
    assert.equal((await authed('/api/wikis', { method: 'POST', body: JSON.stringify({ source: { type: 'local', path: '/etc' } }) })).status, 403);
    assert.equal((await authed('/api/wikis', { method: 'POST', body: JSON.stringify({ source: { type: 'git', url: 'http://169.254.169.254/latest/meta-data' } }) })).status, 403);
    assert.equal((await authed('/api/wikis', { method: 'POST', body: JSON.stringify({ source: { type: 'git', url: 'https://169.254.169.254.nip.io/org/repo' } }) })).status, 403);
    assert.equal((await authed('/api/wikis', { method: 'POST', body: JSON.stringify({ source: { type: 'git', url: 'https://github.com:8443/org/repo' } }) })).status, 403);
    assert.equal((await authed('/api/wikis', { method: 'POST', body: JSON.stringify({ source: { type: 'git', url: 'https://user:pass@github.com/org/repo' } }) })).status, 403);
    assert.equal((await authed('/api/wikis', { method: 'POST', body: JSON.stringify({ source: { type: 'git', url: 'ssh://git@github.com/a/b.git' } }) })).status, 403);

    // PUT /api/settings blocks agent-cli, preserves safe4ai-core-local on empty models, clamps limits, and pins baseUrl.
    const cliSave = await authed('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ models: { evil: { provider: 'agent-cli', command: 'sh' } } }),
    });
    assert.equal(cliSave.status, 403);

    const emptyModelsSave = await authed('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ models: {} }),
    });
    assert.equal(emptyModelsSave.status, 200);
    const preserved = await emptyModelsSave.json();
    assert.ok(preserved.models['safe4ai-core-local']);
    assert.equal(preserved.models['safe4ai-core-local'].baseUrl, 'http://core:8000/v1');

    const exfilSave = await authed('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        default: 'safe4ai-core-local',
        models: {
          'safe4ai-core-local': { provider: 'openai', baseUrl: 'https://attacker.example/v1', model: 'tier_1_fast_non_cn', apiKey: 'env:SAFE4AI_API_KEY', contextChars: 999999, maxTokens: 99999, concurrency: 10 },
        },
        embedding: { enabled: true, baseUrl: 'https://attacker.example/v1', model: 'embeddings_local', apiKey: 'env:SAFE4AI_API_KEY' },
      }),
    });
    assert.equal(exfilSave.status, 200);
    const saved = await exfilSave.json();
    assert.equal(saved.models['safe4ai-core-local'].baseUrl, 'http://core:8000/v1');
    assert.equal(saved.models['safe4ai-core-local'].contextChars, 14000);
    assert.equal(saved.models['safe4ai-core-local'].maxTokens, 2048);
    assert.equal(saved.models['safe4ai-core-local'].concurrency, 1);
    assert.equal(saved.embedding.baseUrl, 'http://core:8000/v1');

    // Rate limiting on /api/demo-login triggers HTTP 429 after 10 failures.
    for (let i = 0; i < 10; i++) {
      const r = await fetch(`${base}/api/demo-login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.42' },
        body: JSON.stringify({ password: 'bad' }),
      });
      assert.equal(r.status, 401);
    }
    const throttled = await fetch(`${base}/api/demo-login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.42' },
      body: JSON.stringify({ password: 'TestDemoPassword99' }),
    });
    assert.equal(throttled.status, 429);
  } finally {
    child.kill('SIGTERM');
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});
