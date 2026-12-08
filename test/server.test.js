'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { server } = require('../backend/server');

test('sirve el juego y sus recursos sin exponer archivos del backend', async t => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(origin + '/');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /account-ui\.js/);
  assert.match(html, /id="google-button"/);
  assert.doesNotMatch(html, /id="register-form"/);
  const sprite = await fetch(origin + '/sprite%20corriendo/sparkman_run_01.png');
  assert.equal(sprite.status, 200);
  assert.equal(sprite.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(origin + '/backend/account.js')).status, 404);
  assert.equal((await fetch(origin + '/api/auth/register', { method: 'POST' })).status, 405);
  assert.equal((await fetch(origin + '/blackjack/assets%5c..%5caccount.js')).status, 404);
});
