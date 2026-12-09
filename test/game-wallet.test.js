'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSimulation } = require('../simulation');

test('al terminar una partida conectada se actualiza el saldo aunque no haya nuevas monedas', async () => {
  const listeners = new Map();
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        width: 1080, height: 580, textContent: '', hidden: false, children: [],
        style: { setProperty() {} }, addEventListener() {}, toggleAttribute() {}, removeAttribute() {},
        focus() {}, blur() {}, getBoundingClientRect: () => ({ width: 1080, height: 580 }),
        getContext: () => ({
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} })
        })
      });
    }
    return elements.get(id);
  }
  element('hearts').children = Array.from({ length: 5 }, (_, i) => element('heart-' + i));
  const document = {
    getElementById: element, querySelectorAll: () => [], querySelector: element,
    activeElement: { blur() {} }
  };
  const window = {
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(callback);
    },
    dispatchEvent(event) {
      for (const callback of listeners.get(event.type) || []) callback(event);
    }
  };
  let balance = '10', walletCalls = 0;
  const fetch = async url => {
    if (url === '/api/me') return { ok: true, json: async () => ({ user: { nickname: 'Tester' } }) };
    if (url === '/api/profile/wallet') {
      walletCalls++;
      return { ok: true, json: async () => ({ balance }) };
    }
    throw new Error('Solicitud inesperada: ' + url);
  };
  const context = vm.createContext({
    document, window, fetch, SparkSimulation: { createSimulation },
    Event: class { constructor(type) { this.type = type; } },
    Image: class {}, ResizeObserver: class { observe() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame() {}, setTimeout, clearTimeout, console
  });
  for (const file of ['game.js', 'account-ui.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
  }
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element('account-balance').textContent, '10');
  balance = '15';
  const playing = createSimulation().snapshot();
  playing.coins = 5;
  context.result = { gameId: 'game', revision: 1, state: playing };
  vm.runInContext('online = true; state = "playing"; earnedCoins = 0; applyServerGame(result);', context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element('account-balance').textContent, '10');
  assert.equal(element('coins-label').textContent, 'POR ACREDITAR');
  assert.equal(walletCalls, 1);
  const finished = createSimulation().snapshot();
  finished.coins = 5;
  finished.state = 'over';
  context.result = { gameId: 'game', revision: 2, state: finished };
  vm.runInContext('applyServerGame(result);', context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element('account-balance').textContent, '15');
  assert.equal(walletCalls, 2);
});
