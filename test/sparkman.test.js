'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { createSimulation } = require('../simulation');
const { step, createSparkApi } = require('../backend/sparkman');

function fakeDatabase(state, failMovement = false) {
  let data = {
    game_id: crypto.randomUUID(), revision: 1, state,
    last_step: new Date('2026-01-01T00:00:00.000Z'), pending: [], last_request: null,
    last_fingerprint: null, credited_coins: '0', balance: '100', moves: []
  };
  let fail = failMovement;
  let now = new Date('2026-01-01T00:00:00.100Z');
  return {
    get data() { return data; },
    allowMovements() { fail = false; },
    advance(ms) { now = new Date(now.getTime() + ms); },
    async connect() {
      let copy;
      return {
        async query(sql, params = []) {
          if (sql === 'BEGIN') { copy = structuredClone(data); return {}; }
          if (sql.startsWith('SELECT set_config')) return {};
          if (sql === 'COMMIT') { data = copy; return {}; }
          if (sql === 'ROLLBACK') return {};
          if (sql.startsWith('SELECT * FROM sparkman_games')) return { rows: [copy] };
          if (sql.startsWith('SELECT clock_timestamp()')) return { rows: [{ current_time: now }] };
          if (sql.startsWith('SELECT id, balance::text')) return { rows: [{ id: 'wallet', balance: copy.balance }] };
          if (sql.startsWith('UPDATE omega_wallets')) { copy.balance = params[1]; return {}; }
          if (sql.startsWith('INSERT INTO omega_movements')) {
            if (fail) throw new Error('movement unavailable');
            copy.moves.push({ amount: params[1], balance: params[2], actor: params[4] });
            return {};
          }
          if (sql.startsWith('UPDATE sparkman_games')) {
            copy.state = JSON.parse(params[1]);
            copy.revision = params[2];
            copy.last_step = params[3];
            copy.pending = JSON.parse(params[4]);
            copy.last_request = params[5];
            copy.last_fingerprint = params[6];
            copy.credited_coins = params[7];
            return {};
          }
          throw new Error('Consulta inesperada: ' + sql);
        },
        release() {}
      };
    }
  };
}

function killingState() {
  const state = createSimulation().snapshot();
  state.p.x = 500;
  state.enemies = [{
    kind: 'crawler', hp: 1, max: 43, w: 46, h: 47, x: 540, y: 521, vy: 0,
    speed: 123, damage: 12, color: '#cbfa64', reward: 10, face: -1,
    ground: true, phase: 0, fire: 1, wind: 0, flash: 0
  }];
  state.plan = [];
  state.shots = [{ x: 540, y: 500, vx: 0, vy: 0, life: 1, friendly: true,
    attack: { kind: 'shoot', powered: false }, pierced: null }];
  return state;
}

function input(db) {
  return { version: 2, gameId: db.data.game_id, revision: db.data.revision, requestId: crypto.randomUUID(), held: [], pressed: [] };
}

function addFatalShot(state) {
  state.p.hp = 1;
  state.shots.push({ x: state.p.x, y: state.p.y - 36, vx: 0, vy: 0, life: 1, friendly: false, damage: 12 });
}

test('acumula durante la partida y acredita una sola vez al terminar', async () => {
  const db = fakeDatabase(killingState());
  const request = input(db);
  await assert.rejects(step(db, 'user', { ...request, coins: 999999 }), { status: 400 });
  assert.equal(db.data.balance, '100');
  const result = await step(db, 'user', request);
  assert.equal(result.state.coins, 10);
  assert.equal(result.state.state, 'playing');
  assert.equal(db.data.balance, '100');
  assert.equal(db.data.moves.length, 0);
  addFatalShot(db.data.state);
  db.advance(100);
  const endRequest = input(db);
  const ended = await step(db, 'user', endRequest);
  assert.equal(ended.state.state, 'over');
  assert.equal(db.data.balance, '110');
  assert.deepEqual(db.data.moves, [{ amount: '10', balance: '110', actor: 'user' }]);
  const duplicate = await step(db, 'user', endRequest);
  assert.equal(duplicate.state.coins, 10);
  assert.equal(db.data.moves.length, 1);
  await assert.rejects(step(db, 'user', { ...endRequest, requestId: crypto.randomUUID() }), { status: 409 });
  await assert.rejects(step(db, 'user', { ...endRequest, held: ['KeyA'] }), { status: 409 });
  assert.equal(db.data.balance, '110');
});

test('la recompensa coincide con el tipo de enemigo derrotado', async () => {
  for (const [kind, reward] of [['crawler', 1], ['brute', 10], ['eye', 20]]) {
    const state = killingState();
    state.enemies[0].kind = kind;
    state.enemies[0].reward = kind === 'crawler' ? undefined : reward;
    addFatalShot(state);
    const db = fakeDatabase(state);
    await step(db, 'user', input(db));
    assert.equal(db.data.balance, String(100 + reward), kind);
    assert.equal(db.data.moves[0].amount, String(reward), kind);
  }
});

test('fallos al registrar la recompensa revierten la partida y permiten reintentar', async () => {
  const state = killingState();
  addFatalShot(state);
  const db = fakeDatabase(state, true);
  const request = input(db);
  await assert.rejects(step(db, 'user', request), /movement unavailable/);
  assert.equal(db.data.balance, '100');
  assert.equal(db.data.revision, 1);
  assert.equal(db.data.state.coins, 0);
  db.allowMovements();
  await step(db, 'user', request);
  assert.equal(db.data.balance, '110');
  assert.equal(db.data.moves.length, 1);
});

test('una partida anterior no vuelve a pagar las monedas ya acreditadas', async () => {
  const state = killingState();
  state.coins = 5;
  addFatalShot(state);
  const db = fakeDatabase(state);
  db.data.credited_coins = '5';
  await step(db, 'user', input(db));
  assert.equal(db.data.state.coins, 15);
  assert.equal(db.data.balance, '110');
  assert.equal(db.data.credited_coins, '15');
});

test('la API exige sesión y origen autorizado antes de procesar controles', async t => {
  const state = killingState();
  addFatalShot(state);
  const db = fakeDatabase(state);
  let handler;
  const server = http.createServer((req, res) => handler(req, res, 'step'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const auth = {
    origin,
    currentUser: async req => req.headers.cookie === 'session=valid' ? { id: 'user' } : null,
    readBody: async req => {
      let body = '';
      for await (const chunk of req) body += chunk;
      return JSON.parse(body);
    }
  };
  handler = createSparkApi(db, auth);
  const body = JSON.stringify(input(db));
  const post = headers => fetch(origin, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
  assert.equal((await post({ Origin: 'https://otro.example', Cookie: 'session=valid' })).status, 403);
  assert.equal((await post({ Origin: origin })).status, 401);
  assert.equal((await fetch(origin)).status, 405);
  const oldClient = await fetch(origin, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: 'session=valid' },
    body: JSON.stringify({ ...input(db), version: undefined })
  });
  assert.equal(oldClient.status, 400);
  assert.match((await oldClient.json()).error, /Actualiza la página/);
  assert.equal(db.data.balance, '100');
  assert.equal((await post({ Origin: origin, Cookie: 'session=valid' })).status, 200);
  assert.equal(db.data.balance, '110');
});

test('las solicitudes rápidas no aceleran el reloj de juego', async () => {
  const db = fakeDatabase(createSimulation().snapshot());
  await step(db, 'user', input(db));
  const time = db.data.state.clock;
  for (let i = 0; i < 10; i++) await step(db, 'user', input(db));
  assert.equal(db.data.state.clock, time);
});

test('aplica los cambios de dirección y el salto en el orden recibido', async () => {
  const db = fakeDatabase(createSimulation().snapshot());
  const request = {
    ...input(db), held: ['KeyA'],
    frames: [
      { dt: .05, held: ['KeyD'], pressed: ['Space'] },
      { dt: .05, held: ['KeyA'], pressed: [] }
    ]
  };
  const result = await step(db, 'user', request);
  assert.ok(Math.abs(result.state.p.x - 540) < .001);
  assert.ok(result.state.p.y < 521);
  assert.deepEqual(await step(db, 'user', request), result);
  await assert.rejects(step(db, 'user', { ...request, frames: [] }), { status: 409 });
});

test('limita los controles enviados y conserva pulsaciones sin tiempo disponible', async () => {
  const db = fakeDatabase(createSimulation().snapshot());
  const frame = { dt: .1, held: ['KeyD'], pressed: ['Space'] };
  for (const frames of [[{ ...frame, dt: 1 }], [{ ...frame, dt: 0 }],
    [{ ...frame, held: ['Invalid'] }], Array(31).fill(frame)]) {
    await assert.rejects(step(db, 'user', { ...input(db), frames }), { status: 400 });
  }
  const result = await step(db, 'user', { ...input(db), frames: Array(30).fill({ ...frame, pressed: [] }) });
  assert.ok(Math.abs(result.state.clock - .1) < 1e-8);
  await step(db, 'user', { ...input(db), frames: [frame] });
  assert.deepEqual(db.data.pending, ['Space']);
  db.advance(100);
  const next = await step(db, 'user', input(db));
  assert.ok(next.state.p.y < 521);
  assert.deepEqual(db.data.pending, []);
});

test('tolera latencia moderada sin avanzar más de medio segundo por solicitud', async () => {
  const db = fakeDatabase(createSimulation().snapshot());
  db.advance(300);
  await step(db, 'user', input(db));
  assert.ok(Math.abs(db.data.state.clock - .4) < 1e-8);
  db.advance(5000);
  await step(db, 'user', input(db));
  assert.ok(Math.abs(db.data.state.clock - .9) < 1e-8);
});

test('las partidas antiguas asignan identificadores únicos a los enemigos existentes', () => {
  const saved = killingState();
  delete saved.nextEnemyId;
  saved.enemies.push({ ...saved.enemies[0], x: 700 });
  saved.plan = ['crawler'];
  saved.spawnIn = 0;
  const game = createSimulation(saved);
  const restored = game.snapshot();
  assert.deepEqual(restored.enemies.map(enemy => enemy.id), [1, 2]);
  assert.equal(restored.nextEnemyId, 3);
  game.step(1 / 60, [], []);
  assert.equal(game.snapshot().enemies.at(-1).id, 3);
});

test('la simulación restaurada conserva el comportamiento de una partida continua', () => {
  const originalRandom = Math.random;
  Math.random = () => .5;
  try {
    const continuous = createSimulation();
    let restored = createSimulation();
    for (let frame = 0; frame < 600; frame++) {
      const held = ['KeyZ'];
      const pressed = frame === 5 ? ['Space'] : [];
      continuous.step(1 / 60, held, pressed);
      restored.step(1 / 60, held, pressed);
      restored = createSimulation(JSON.parse(JSON.stringify(restored.snapshot())));
      assert.deepEqual(restored.snapshot(), continuous.snapshot());
    }
  } finally {
    Math.random = originalRandom;
  }
});
