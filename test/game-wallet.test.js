'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSimulation } = require('../simulation');

test('predice controles, suaviza correcciones y solo confirma la partida desde el servidor', async () => {
  const listeners = new Map();
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        width: 1080, height: 580, textContent: '', hidden: false, children: [],
        style: { setProperty() {} }, listeners: {},
        addEventListener(name, callback) { this.listeners[name] = callback; },
        toggleAttribute() {}, removeAttribute() {},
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
    createElement: () => ({ getContext: () => ({}) }),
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
    requestAnimationFrame() {}, setTimeout, clearTimeout, structuredClone, performance, console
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
  vm.runInContext('predictionFrames = []; keys.add("KeyD"); taps.add("Space"); for (let i = 0; i < 6; i++) update(1 / 60);', context);
  const recorded = JSON.parse(vm.runInContext('JSON.stringify(networkFrames)', context));
  assert.equal(recorded.length, 1);
  assert.deepEqual(recorded[0].held, ['KeyD']);
  assert.deepEqual(recorded[0].pressed, ['Space']);
  assert.ok(Math.abs(recorded[0].dt - .1) < 1e-8);
  const before = vm.runInContext('p.x + playerCorrection.x', context);
  const serverResponse = createSimulation().snapshot();
  serverResponse.coins = 5;
  context.result = { gameId: 'game', revision: 2, state: serverResponse };
  vm.runInContext('applyServerGame(result, predictionFrames);', context);
  assert.ok(vm.runInContext('p.x', context) > serverResponse.p.x);
  assert.ok(vm.runInContext('p.vy', context) < 0);
  assert.ok(Math.abs(vm.runInContext('p.x + playerCorrection.x', context) - before) < .001);
  assert.equal(serverResponse.p.x, 540);
  vm.runInContext('enemies.push({id: 77, kind: "crawler", x: 400, y: 521});', context);
  const enemyResponse = createSimulation().snapshot();
  enemyResponse.enemies.push({ id: 77, kind: 'crawler', x: 430, y: 521 });
  context.result = { gameId: 'game', revision: 3, state: enemyResponse };
  vm.runInContext('applyServerGame(result);', context);
  assert.equal(vm.runInContext('enemies[0].x + enemyCorrections.get(77).x', context), 400);
  const predictedDeath = createSimulation().snapshot();
  predictedDeath.p.hp = 1;
  predictedDeath.shots.push({ x: predictedDeath.p.x, y: predictedDeath.p.y - 36, vx: 0, vy: 0,
    life: 1, friendly: false, damage: 12 });
  context.result = { gameId: 'game', revision: 4, state: predictedDeath };
  vm.runInContext('applyServerGame(result, [{dt: 1 / 60, held: [], pressed: []}]);', context);
  assert.equal(vm.runInContext('state', context), 'playing');
  assert.equal(vm.runInContext('p.hp', context), 0);
  assert.equal(vm.runInContext('simulation.isPlaying()', context), true);
  vm.runInContext('playerCorrection.x = 80;', context);
  const beforeMovement = vm.runInContext('p.x + playerCorrection.x', context);
  const beforePhysics = vm.runInContext('p.x', context);
  vm.runInContext('update(1 / 60);', context);
  assert.ok(vm.runInContext('p.x', context) > beforePhysics);
  assert.ok(vm.runInContext('p.x + playerCorrection.x', context) >= beforeMovement - 1e-8);
  assert.equal(element('coins-label').textContent, 'POR ACREDITAR');
  assert.equal(walletCalls, 1);
  const finished = createSimulation().snapshot();
  finished.coins = 5;
  finished.state = 'over';
  context.result = { gameId: 'game', revision: 5, state: finished };
  vm.runInContext('applyServerGame(result);', context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element('account-balance').textContent, '15');
  assert.equal(walletCalls, 2);
  context.result = { gameId: 'new-game', revision: 1, state: createSimulation().snapshot() };
  vm.runInContext('gameRequest = async () => result; pollGame = () => {};', context);
  await element('start').listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(walletCalls, 2);
  vm.runInContext('state = "paused";', context);
  context.result = { gameId: 'recovered-game', revision: 1, state: createSimulation().snapshot() };
  await element('start').listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(walletCalls, 3);
  context.backgroundRenders = 0;
  context.backgroundCopies = 0;
  vm.runInContext('background = () => { backgroundRenders++; }; ctx.drawImage = () => { backgroundCopies++; }; drawBackground(); drawBackground();', context);
  assert.equal(context.backgroundRenders, 1);
  assert.equal(context.backgroundCopies, 2);
});
