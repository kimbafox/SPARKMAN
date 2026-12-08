'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const account = require('./account').fromEnvironment(process.env);
const blackjack = require('./game');
const gameApi = account.handler ? blackjack.createGameApi(account.pool, account.handler) : null;
const sparkman = require('./sparkman');
const sparkApi = account.handler ? sparkman.createSparkApi(account.pool, account.handler) : null;
const root = path.resolve(__dirname, '..');
const files = new Set([
  'index.html', 'style.css', 'game.js', 'simulation.js', 'account-ui.js', 'lgoo.png',
  'omegacoin.png', 'monedahop.png', 'Superhéroe miniatura estilizado con armadura plateada.png'
]);
const sprite = /^(sprite corriendo|sprite dash|sprite disparando|sprite golpes|sprite jump|sprites disparando arriba)\/sparkman_[a-z_]+_0[1-8]\.png$/;
const routes = new Set(['/api/auth/config', '/api/auth/login', '/api/auth/google',
  '/api/auth/logout', '/api/me', '/api/profile/wallet']);
const suits = ['clubs', 'diamonds', 'hearts', 'spades'];
const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const norm = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');
function blackjackAssets() {
  const map = {};
  for (const suit of [...suits, 'jokers']) {
    const dir = path.join(root, 'frontend', suit);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!/\.(png|webp|jpe?g|svg|gif)$/i.test(file)) continue;
      for (const rank of suit === 'jokers' ? ['red-joker', 'black-joker'] : ranks) {
        const word = { A: 'ace', J: 'jack', Q: 'queen', K: 'king' }[rank] || rank;
        const keys = suit === 'jokers' ? [norm(rank), norm(rank.split('-').reverse().join('-'))]
          : [rank, word, rank + 'of' + suit, word + 'of' + suit, rank + suit, word + suit, suit + rank, suit + word].map(norm);
        if (keys.includes(norm(path.parse(file).name))) map[suit + '/' + rank] = '/blackjack/' + suit + '/' + encodeURIComponent(file);
      }
    }
  }
  return map;
}

const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self'; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  const json = (status, error) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error }));
  };
  let url;
  try { url = new URL(req.url, 'http://localhost'); }
  catch { return json(400, 'Solicitud inválida.'); }
  if (url.pathname === '/api/sparkman/start' || url.pathname === '/api/sparkman/step') {
    if (!sparkApi) return json(503, 'Servicio de juego no configurado.');
    sparkApi(req, res, url.pathname.slice('/api/sparkman/'.length));
    return;
  }
  if (url.pathname === '/api/profile/daily' || url.pathname === '/blackjack/api/game') {
    if (!gameApi) return json(503, 'Servicio de juego no configurado.');
    gameApi(req, res, url.pathname, url.searchParams.get('action'));
    return;
  }
  if (routes.has(url.pathname)) {
    if (!account.handler) return json(503, 'Servicio de cuentas no configurado.');
    account.handler(req, res, url.pathname);
    return;
  }
  if (url.pathname === '/blackjack') {
    res.writeHead(308, { Location: '/blackjack/' });
    return res.end();
  }
  if (url.pathname === '/blackjack/api/assets' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(blackjackAssets()));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, 'Método no permitido.');
  let name;
  try { name = decodeURIComponent(url.pathname.slice(1)); }
  catch { return json(400, 'Solicitud inválida.'); }
  if (name.includes('\\')) return json(404, 'No encontrado.');
  if (!name) name = 'index.html';
  let file;
  if (name.startsWith('blackjack/')) {
    let route = name.slice('blackjack/'.length) || 'index.html';
    if (!/^(index\.html|account\.js|partetrasera\.png|assets\/[^/]+\.(png|webp|jpe?g|svg|gif)|(clubs|diamonds|hearts|spades|jokers)\/[^/]+\.(png|webp|jpe?g|svg|gif))$/i.test(route) || route.includes('..')) return json(404, 'No encontrado.');
    file = path.join(root, 'frontend', route);
  } else {
    if (!files.has(name) && !sprite.test(name)) return json(404, 'No encontrado.');
    file = path.join(root, name);
  }
  fs.readFile(file, (error, content) => {
    if (error) {
      if (error.code !== 'ENOENT') console.error('[static] Error al leer archivo:', error.code);
      return json(404, 'No encontrado.');
    }
    const type = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png',
      '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.gif': 'image/gif' }[path.extname(file).toLowerCase()];
    res.writeHead(200, { 'Content-Type': type + (type.startsWith('text/') ? '; charset=utf-8' : '') });
    res.end(req.method === 'HEAD' ? undefined : content);
  });
});

if (require.main === module) {
  if (account.error) {
    console.error(account.error);
    process.exitCode = 1;
  } else {
    blackjack.initialize(account.pool).then(() => sparkman.initialize(account.pool))
      .then(() => server.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('Sparkman iniciado')))
      .catch(async error => {
        console.error('[database] No se pudieron preparar las sesiones:', error.code || error.name);
        await account.pool.end();
        process.exitCode = 1;
      });
  }
}
module.exports = { ...blackjack, server };
