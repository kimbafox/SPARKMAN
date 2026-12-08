'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcrypt');
const { createAccountApi } = require('../backend/account');

test('registro valida el origen y crea perfil y billetera en una transacción', async t => {
  const statements = [];
  const pool = {
    connect: async () => ({
      query: async (sql, params) => {
        statements.push({ sql, params });
        if (sql.startsWith('INSERT INTO users')) return { rows: [{ id: '36a75a4f-1414-4216-9d06-2cf835475374' }] };
        return { rows: [] };
      },
      release() {}
    })
  };
  const server = http.createServer((req, res) => handler(req, res, '/api/auth/register'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const handler = createAccountApi({ pool, secret: 'x'.repeat(32), origin, adminEmails: ['admin@example.com'] });
  const register = (data, requestOrigin = origin) => fetch(origin + '/api/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: requestOrigin }, body: JSON.stringify(data)
  });
  const data = { nombre: 'Ana', apellidos: 'Perez', nickname: 'Ana_1', email: 'ana@example.com', password: 'password123' };
  assert.equal((await register(data, 'https://otro.example')).status, 403);
  assert.equal((await register({ ...data, email: 'admin@example.com' })).status, 403);
  assert.equal((await register({ ...data, nickname: '!' })).status, 400);
  assert.equal(statements.length, 0);
  const response = await register(data);
  assert.equal(response.status, 201);
  assert.match((await response.json()).message, /Inicia sesión/);
  assert.deepEqual(statements.map(x => x.sql.split(' ')[0]), ['BEGIN', 'INSERT', 'INSERT', 'INSERT', 'COMMIT']);
  assert.notEqual(statements[1].params[2], data.password);
  assert.match(statements[2].sql, /profiles/);
  assert.match(statements[3].sql, /omega_wallets/);
});

test('registro revierte la transacción si la billetera falla', async t => {
  const statements = [];
  const pool = {
    connect: async () => ({
      query: async sql => {
        statements.push(sql);
        if (sql.startsWith('INSERT INTO users')) return { rows: [{ id: '36a75a4f-1414-4216-9d06-2cf835475374' }] };
        if (sql.startsWith('INSERT INTO omega_wallets')) throw Object.assign(new Error('database'), { code: 'XX000' });
        return { rows: [] };
      },
      release() {}
    })
  };
  const server = http.createServer((req, res) => handler(req, res, '/api/auth/register'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const handler = createAccountApi({ pool, secret: 'x'.repeat(32), origin });
  const response = await fetch(origin, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ nombre: 'Ana', apellidos: 'Perez', nickname: 'Ana_1', email: 'ana@example.com', password: 'password123' })
  });
  assert.equal(response.status, 503);
  assert.equal(statements.at(-1), 'ROLLBACK');
});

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
