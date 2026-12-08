'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'account-ui.js'), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function setup(clientId) {
  const ids = ['account-status', 'account-signed-in', 'account-signed-out', 'google-status', 'google-button',
    'account-balance', 'login-form', 'account-refresh', 'account-logout'];
  const elements = Object.fromEntries(ids.map(id => [id, {
    hidden: true, textContent: '', addEventListener() {}
  }]));
  let googleOptions;
  let rendered = false;
  let loggedIn = false;
  let googleBody;
  const google = { accounts: { id: {
    initialize: options => { googleOptions = options; },
    renderButton: element => { rendered = element === elements['google-button']; }
  } } };
  const document = {
    getElementById: id => elements[id],
    createElement: () => ({}),
    head: { appendChild: script => { script.onload(); } }
  };
  const response = (status, data) => ({ status, ok: status < 400, json: async () => data });
  const fetch = async (url, options) => {
    if (url === '/api/auth/config') return response(200, { googleClientId: clientId });
    if (url === '/api/me') return loggedIn
      ? response(200, { user: { nickname: 'Ana' } })
      : response(401, { error: 'Debes iniciar sesión.' });
    if (url === '/api/auth/google') {
      googleBody = JSON.parse(options.body);
      if (googleBody.credential === 'unlinked') return response(401, { error: 'Cuenta no vinculada.' });
      loggedIn = true;
      return response(200, {});
    }
    if (url === '/api/profile/wallet') return response(200, { balance: '123' });
    throw new Error('Solicitud inesperada: ' + url);
  };
  vm.runInNewContext(source, { document, window: { google, addEventListener() {} }, fetch, FormData, console });
  return { elements, getOptions: () => googleOptions, isRendered: () => rendered, getBody: () => googleBody };
}

test('el botón de Google envía la credencial y muestra el saldo', async () => {
  const ui = setup('client-id');
  await settle();
  assert.equal(ui.isRendered(), true);
  assert.equal(ui.getOptions().client_id, 'client-id');
  await ui.getOptions().callback({ credential: 'unlinked' });
  assert.match(ui.elements['account-status'].textContent, /Cuenta no vinculada/);
  await ui.getOptions().callback({ credential: 'verified-token' });
  assert.equal(ui.getBody().credential, 'verified-token');
  assert.equal(ui.elements['account-signed-in'].hidden, false);
  assert.equal(ui.elements['account-balance'].textContent, '123');
});

test('sin ID de Google muestra el problema de configuración', async () => {
  const ui = setup('');
  await settle();
  assert.equal(ui.isRendered(), false);
  assert.match(ui.elements['google-status'].textContent, /no está configurado/);
});
