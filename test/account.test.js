'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcrypt');
const { createAccountApi } = require('../backend/account');

test('inicio de sesión permite consultar la billetera de la cuenta autenticada', async t => {
  const id = '36a75a4f-1414-4216-9d06-2cf835475374';
  const hash = await bcrypt.hash('password123', 4);
  const pool = {
    query: async (sql, params) => {
      if (sql.includes('password_hash, session_version')) return { rows: [{ id, nickname: 'Ana_1', password_hash: hash, session_version: 0 }] };
      if (sql.startsWith('SELECT id, nickname, session_version')) return { rows: [{ id, nickname: 'Ana_1', session_version: 0 }] };
      if (sql.startsWith('SELECT id, balance::text')) {
        assert.equal(params[0], id);
        return { rows: [{ id: 'wallet', balance: '123' }] };
      }
      if (sql.startsWith('SELECT amount::text')) return { rows: [] };
      if (sql.startsWith('DELETE FROM blackjack_sessions') || sql.startsWith('INSERT INTO blackjack_sessions')) return { rows: [] };
      throw new Error('Consulta inesperada: ' + sql);
    }
  };
  const server = http.createServer((req, res) => handler(req, res, new URL(req.url, 'http://localhost').pathname));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const handler = createAccountApi({ pool, secret: 'x'.repeat(32), origin });
  assert.equal((await fetch(origin + '/api/profile/wallet')).status, 401);
  const login = await fetch(origin + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ email: 'ana@example.com', password: 'password123' })
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const wallet = await fetch(origin + '/api/profile/wallet', { headers: { Cookie: cookie } });
  assert.equal(wallet.status, 200);
  assert.equal((await wallet.json()).balance, '123');
});

test('Google solo inicia sesión para identidades vinculadas y verificadas', async t => {
    const id = '36a75a4f-1414-4216-9d06-2cf835475374';
    const queries = [];
    const pool = {
      query: async (sql, params) => {
        queries.push({ sql, params });
        if (sql.includes('WHERE google_sub')) {
          return { rows: params[0] === 'linked' ? [{ id, nickname: 'Ana_1', session_version: 0 }] : [] };
        }
        if (sql.startsWith('DELETE FROM blackjack_sessions') || sql.startsWith('INSERT INTO blackjack_sessions')) return { rows: [] };
        throw new Error('Consulta inesperada: ' + sql);
      }
    };
    const server = http.createServer((req, res) => handler(req, res, '/api/auth/google'));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const handler = createAccountApi({
      pool, secret: 'x'.repeat(32), origin,
      verifyGoogle: async credential => {
        if (credential === 'invalid') throw new Error('invalid token');
        return { sub: credential };
      }
    });
    const login = (credential, requestOrigin = origin) => fetch(origin + '/api/auth/google', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: requestOrigin },
      body: JSON.stringify({ credential })
    });
    assert.equal((await login('linked', 'https://otro.example')).status, 403);
    assert.equal((await login('invalid')).status, 401);
    assert.equal((await login('unlinked')).status, 401);
    assert.equal(queries.filter(q => q.sql.startsWith('INSERT')).length, 0);
    const response = await login('linked');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.id, id);
    assert.match(response.headers.get('set-cookie'), /HttpOnly/);
    assert.equal(queries.filter(q => q.sql.startsWith('INSERT')).length, 1);
});
