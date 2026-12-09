'use strict';

const crypto = require('node:crypto');
const { createSimulation } = require('../simulation');

const controls = new Set(['KeyA', 'KeyS', 'KeyD', 'KeyW', 'KeyZ', 'KeyX', 'KeyE', 'KeyQ', 'Space', 'ShiftLeft', 'ShiftRight']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxBalance = 9223372036854775807n;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

async function initialize(pool) {
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(1330460482, 2)');
    await client.query(`CREATE TABLE IF NOT EXISTS sparkman_games (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      game_id UUID NOT NULL, state JSONB NOT NULL, revision INTEGER NOT NULL DEFAULT 0,
      last_step TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), pending JSONB NOT NULL DEFAULT '[]'::jsonb,
      last_request UUID, last_fingerprint TEXT, credited_coins BIGINT NOT NULL DEFAULT 0 CHECK (credited_coins >= 0)
    )`);
    const column = await client.query(
      "SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'sparkman_games'::regclass AND attname = 'credited_coins' AND NOT attisdropped) AS present"
    );
    if (!column.rows[0].present) {
      await client.query('ALTER TABLE sparkman_games ADD COLUMN credited_coins BIGINT NOT NULL DEFAULT 0 CHECK (credited_coins >= 0)');
      await client.query("UPDATE sparkman_games SET credited_coins = (state->>'coins')::bigint");
    }
    await client.query(`CREATE OR REPLACE FUNCTION sparkman_require_payout_version() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF current_setting('sparkman.payout_version', true) IS DISTINCT FROM '2' THEN
          RAISE EXCEPTION 'La versión anterior de Sparkman no puede modificar partidas' USING ERRCODE = '55000';
        END IF;
        RETURN NEW;
      END $$`);
    await client.query(`DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'sparkman_games'::regclass
                       AND tgname = 'sparkman_payout_version' AND NOT tgisinternal) THEN
          CREATE TRIGGER sparkman_payout_version BEFORE INSERT OR UPDATE ON sparkman_games
            FOR EACH ROW EXECUTE FUNCTION sparkman_require_payout_version();
        END IF;
      END $$`);
  });
}

async function transaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('sparkman.payout_version', '2', true)");
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function validateInput(input) {
  const validControls = keys => Array.isArray(keys) && keys.length <= controls.size &&
    keys.every(key => typeof key === 'string' && controls.has(key)) && new Set(keys).size === keys.length;
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['version', 'gameId', 'revision', 'requestId', 'held', 'pressed', 'frames'].includes(key)) ||
      input.version !== 2 ||
      typeof input.gameId !== 'string' || !uuid.test(input.gameId) ||
      typeof input.requestId !== 'string' || !uuid.test(input.requestId) ||
      !Number.isSafeInteger(input.revision) || input.revision < 0 ||
      !validControls(input.held) || !validControls(input.pressed) ||
      (input.frames !== undefined && (!Array.isArray(input.frames) || input.frames.length > 30 ||
        !input.frames.every(frame => frame && typeof frame === 'object' && !Array.isArray(frame) &&
          Object.keys(frame).every(key => ['dt', 'held', 'pressed'].includes(key)) &&
          typeof frame.dt === 'number' && Number.isFinite(frame.dt) && frame.dt > 0 && frame.dt <= .1 &&
          validControls(frame.held) && validControls(frame.pressed))))) {
    fail(400, 'Controles o identificadores inválidos.');
  }
}

function view(row) {
  return { gameId: row.game_id, revision: row.revision, state: row.state };
}

async function start(pool, userId) {
  return transaction(pool, async client => {
    const initial = createSimulation().snapshot();
    await client.query(
      'INSERT INTO sparkman_games (user_id, game_id, state) VALUES ($1, $2, $3::jsonb) ON CONFLICT (user_id) DO NOTHING',
      [userId, crypto.randomUUID(), JSON.stringify(initial)]
    );
    const row = (await client.query('SELECT * FROM sparkman_games WHERE user_id = $1 FOR UPDATE', [userId])).rows[0];
    if (row.state.state === 'over') {
      row.game_id = crypto.randomUUID();
      row.state = initial;
      row.credited_coins = '0';
    }
    row.revision++;
    await client.query(
      `UPDATE sparkman_games SET game_id = $2, state = $3::jsonb, revision = $4,
       last_step = clock_timestamp(), pending = '[]'::jsonb, last_request = NULL, last_fingerprint = NULL,
       credited_coins = $5 WHERE user_id = $1`,
      [userId, row.game_id, JSON.stringify(row.state), row.revision, row.credited_coins]
    );
    return view(row);
  });
}

async function step(pool, userId, input) {
  validateInput(input);
  const fingerprintParts = [input.version, input.gameId, input.revision, input.held, input.pressed];
  if (input.frames !== undefined) fingerprintParts.push(input.frames);
  const fingerprint = JSON.stringify(fingerprintParts);
  return transaction(pool, async client => {
    const row = (await client.query('SELECT * FROM sparkman_games WHERE user_id = $1 FOR UPDATE', [userId])).rows[0];
    if (!row || row.game_id !== input.gameId) fail(409, 'La partida ya no está disponible. Inicia de nuevo.');
    if (row.last_request === input.requestId) {
      if (row.last_fingerprint !== fingerprint) fail(409, 'Identificador de solicitud reutilizado.');
      return view(row);
    }
    if (row.revision !== input.revision) fail(409, 'La partida cambió en otra ventana. Vuelve a iniciarla.');
    if (row.state.state !== 'playing') fail(409, 'La partida ya terminó.');

    const game = createSimulation(row.state);
    const previousCoins = row.state.coins;
    const databaseTime = (await client.query('SELECT clock_timestamp() AS current_time')).rows[0].current_time;
    const currentTime = new Date(Math.max(databaseTime.getTime(), row.last_step.getTime()));
    let remaining = Math.min(.5, Math.max(0, (currentTime.getTime() - row.last_step.getTime()) / 1000));
    const pending = new Set([...row.pending, ...input.pressed]);
    function advance(duration, held) {
      while (duration > 0 && remaining > 0 && game.isPlaying()) {
        const dt = Math.min(duration, remaining, 1 / 60);
        game.step(dt, held, [...pending]);
        pending.clear();
        duration -= dt;
        remaining -= dt;
      }
    }
    if (input.frames) for (const frame of input.frames) {
      for (const key of frame.pressed) pending.add(key);
      advance(frame.dt, frame.held);
    }
    advance(remaining, input.held);
    const state = game.snapshot();
    if (!Number.isSafeInteger(state.coins) || state.coins < previousCoins) throw new Error('La recompensa de la simulación es inválida.');
    const earned = BigInt(state.coins);
    const alreadyCredited = BigInt(row.credited_coins);
    if (alreadyCredited < 0n || alreadyCredited > earned) throw new Error('El registro de recompensas es inválido.');
    const reward = state.state === 'over' ? earned - alreadyCredited : 0n;
    if (reward > 0n) {
      const wallet = (await client.query(
        'SELECT id, balance::text AS balance FROM omega_wallets WHERE user_id = $1 FOR UPDATE', [userId]
      )).rows[0];
      if (!wallet) fail(404, 'No existe una billetera para esta cuenta.');
      const balance = BigInt(wallet.balance) + reward;
      if (balance > maxBalance) fail(409, 'El saldo excedería el máximo permitido.');
      await client.query('UPDATE omega_wallets SET balance = $2, updated_at = NOW() WHERE id = $1', [wallet.id, balance.toString()]);
      await client.query(
        'INSERT INTO omega_movements (wallet_id, amount, balance_after, reason, actor_id, created_at) VALUES ($1, $2, $3, $4, $5, clock_timestamp())',
        [wallet.id, reward.toString(), balance.toString(), 'Sparkman Survival: fin de partida', userId]
      );
    }
    row.state = state;
    row.revision++;
    await client.query(
      `UPDATE sparkman_games SET state = $2::jsonb, revision = $3, last_step = $4,
       pending = $5::jsonb, last_request = $6, last_fingerprint = $7, credited_coins = $8 WHERE user_id = $1`,
      [userId, JSON.stringify(state), row.revision, currentTime, JSON.stringify([...pending]), input.requestId, fingerprint,
        (state.state === 'over' ? earned : alreadyCredited).toString()]
    );
    return view(row);
  });
}

function createSparkApi(pool, auth) {
  const requests = new Map();
  return async (req, res, action) => {
    const json = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    try {
      if (req.method !== 'POST') return json(405, { error: 'Método no permitido.' });
      if (req.headers.origin !== auth.origin || req.headers['sec-fetch-site'] === 'cross-site') return json(403, { error: 'Origen no autorizado.' });
      const user = await auth.currentUser(req);
      if (!user) return json(401, { error: 'Debes iniciar sesión.' });
      const now = Date.now();
      for (const [id, entry] of requests) if (now - entry.start >= 1000) requests.delete(id);
      if (!requests.has(user.id) && requests.size >= 10000) return json(429, { error: 'Servidor ocupado. Inténtalo más tarde.' });
      const entry = requests.get(user.id) || { start: now, count: 0 };
      requests.set(user.id, entry);
      if (++entry.count > 30) return json(429, { error: 'Demasiadas solicitudes. Inténtalo más tarde.' });
      const input = await auth.readBody(req);
      if (action === 'start') {
        if (input.version !== 2 || Object.keys(input).length !== 1) return json(400, { error: 'Actualiza la página para usar la nueva versión del juego.' });
        return json(200, await start(pool, user.id));
      }
      if (action === 'step') {
        if (input.version !== 2) return json(400, { error: 'Actualiza la página para usar la nueva versión del juego.' });
        return json(200, await step(pool, user.id, input));
      }
      return json(404, { error: 'Acción desconocida.' });
    } catch (error) {
      if (error.status) return json(error.status, { error: error.message });
      console.error('[sparkman] Error al procesar la partida:', error.code || error.name);
      return json(503, { error: 'No se pudo guardar la partida o la recompensa. Inténtalo de nuevo.' });
    }
  };
}

module.exports = { initialize, createSparkApi, start, step };
