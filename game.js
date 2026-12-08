"use strict";

const get = id => document.getElementById(id);
const canvas = get("game"), ctx = canvas.getContext("2d");
const W = canvas.width, H = canvas.height, floor = 521;
const ledges = [
  { x: 140, y: 407, w: 216 }, { x: 429, y: 313, w: 222 },
  { x: 724, y: 407, w: 216 }, { x: -65, y: floor, w: W + 130 }
];
const sequences = {
  run: ["sprite corriendo", "run", .18, [425,425,421,413,425,425,425,421]],
  jump: ["sprite jump", "jump", .18, [421,417,413,357,317,393,413,421]],
  dash: ["sprite dash", "dash", .31, [329,325,325,309,329,317,317,337]],
  shoot: ["sprite disparando", "shoot", .31, [357,357,357,357,321,321,321,321]],
  up: ["sprites disparando arriba", "shoot_up", .31, [357,357,357,357,329,325,325,329]],
  punch: ["sprite golpes", "punch", .31, [357,357,357,357,329,329,329,329]]
};
const frames = {};
for (const [name, [folder, file]] of Object.entries(sequences)) {
  frames[name] = Array.from({ length: 8 }, (_, i) => {
    const img = new Image();
    img.src = folder + "/sparkman_" + file + "_0" + (i + 1) + ".png";
    return img;
  });
}
const idle = new Image();
idle.src = "Superhéroe miniatura estilizado con armadura plateada.png";
const coinImage = new Image();
coinImage.src = "omegacoin.png";
const healthCoinImage = new Image();
healthCoinImage.src = "monedahop.png";

const kinds = {
  crawler: { hp: 43, w: 46, h: 47, speed: 123, damage: 12, color: "#cbfa64" },
  flyer: { hp: 39, w: 56, h: 36, speed: 148, damage: 11, color: "#64f3ff" },
  brute: { hp: 146, w: 75, h: 88, speed: 92, damage: 24, color: "#ff736e", reward: 10 },
  storm: { hp: 84, w: 60, h: 54, speed: 128, damage: 26, color: "#ed9bff" },
  eye: { hp: 570, w: 135, h: 107, speed: 97, damage: 28, color: "#ff547b", reward: 20 }
};
const keys = new Set(), taps = new Set(), fingers = new Map();
const mouseAttacks = new Set();
const input = [...document.querySelectorAll("[data-key]")];
const joystick = get("joystick");
const joystickKeys = new Set();
let joystickPointer = null;
const controlCodes = new Set(["KeyA", "KeyS", "KeyD", "KeyW", "KeyZ", "KeyX", "KeyE", "KeyQ", "Space", "ShiftLeft", "ShiftRight"]);
const ultimateButton = document.querySelector('[data-key="KeyQ"]');
const shieldButton = document.querySelector('[data-key="KeyE"]');
const shieldHUD = get("shield"), shieldStatus = get("shield-status");
const hearts = get("hearts");
const heartIcons = [...hearts.children];
const portrait = matchMedia("(pointer:coarse) and (orientation:portrait)");
const camera = { x: 0, y: 0, zoom: 1.56 };
let state = "menu", p, enemies, shots, particles, impacts, effects, bolts, plan, wave, coins, clock, spawnIn, nextWave, banner, firstSide;
const dashDuration = .21;
const ultimateCost = 30, ultimateSpeed = 2580;
const shieldCapacity = 8, shieldCooldown = 50;
const leftEdge = 17, rightEdge = W - 17, ceiling = 73;
const comboWindow = 1.65, electric = "#78efff";
const beamHold = 5;
let combo;
let healthCoin, nextHealthCoin;

function reset() {
  p = { x: W / 2, y: floor, vy: 0, face: 1, hp: 100, ground: true, inv: 0,
    shot: 0, strike: 0, dash: 0, dashWait: 0, action: "", anim: 0, moving: false,
    vx: 0, jumpBuffer: 0, coyote: 0, dashUp: false, nextTrail: 0, charge: 0, superDash: null,
    shieldHits: 0, shieldReadyAt: 0, beamChargeTime: 0, beamFired: false };
  enemies = [];
  shots = [];
  particles = [];
  impacts = [];
  effects = [];
  combo = { count: 0, last: "", until: 0 };
  bolts = [];
  centerCamera(1);
  wave = coins = clock = 0;
  healthCoin = null;
  nextHealthCoin = 14 + Math.random() * 9;
  firstSide = 1;
  beginWave();
}
function beginWave() {
  wave++;
  banner = 2.05;
  spawnIn = .55;
  nextWave = 2.5;
  plan = Array.from({ length: Math.min(28, 3 + wave * 2) }, (_, i) => {
    if (wave >= 4 && i % 6 === 4) return "storm";
    if (wave >= 3 && i % 5 === 2) return "brute";
    if (wave >= 2 && i % 3 !== 0) return "flyer";
    return "crawler";
  });
  if (wave % 10 === 0) plan.unshift("eye");
  updateHUD();
}
function updateHUD() {
  get("hp").textContent = p.hp + " / 100";
  for (const [index, heart] of heartIcons.entries()) {
    const fill = clamp((p.hp - index * 20) * 5, 0, 100);
    heart.style.setProperty("--fill", fill + "%");
    heart.toggleAttribute("data-full", fill > 0);
  }
  hearts.toggleAttribute("data-low", p.hp <= 30);
  get("wave").textContent = String(wave).padStart(2, "0");
  get("coins").textContent = coins;
  updateUltimateHUD();
  updateShieldHUD();
}
function updateUltimateHUD() {
  const ready = p.charge === ultimateCost;
  get("charge").textContent = ready ? "LISTA" : p.charge + " / " + ultimateCost;
  get("charge-bar").value = p.charge;
  get("ultimate").toggleAttribute("data-ready", ready);
  ultimateButton.disabled = !ready || state !== "playing" || Boolean(p.superDash);
}
function updateShieldHUD() {
  const remaining = Math.max(0, Math.ceil(p.shieldReadyAt - clock));
  const ready = !p.shieldHits && !remaining;
  const label = p.shieldHits ? p.shieldHits + " / " + shieldCapacity : ready ? "LISTO" : remaining + " s";
  if (shieldStatus.textContent !== label) shieldStatus.textContent = label;
  shieldHUD.toggleAttribute("data-ready", ready);
  shieldHUD.toggleAttribute("data-active", p.shieldHits > 0);
  shieldButton.disabled = !ready || state !== "playing";
}
function switchState(next) {
  state = next;
  updateUltimateHUD();
  updateShieldHUD();
  clearInput();
  get("overlay").hidden = next === "playing";
  get("pause").disabled = next === "menu" || next === "over";
  if (next === "playing") {
    document.activeElement.blur();
    return;
  }
  if (next === "paused") {
    get("title").textContent = "Pausa";
    get("caption").textContent = "Continúa cuando estés listo.";
    get("start").textContent = "Continuar";
  }
  if (next === "over") {
    get("title").textContent = "Fin de partida";
    get("caption").textContent = "Oleada " + wave + " · " + coins + (coins === 1 ? " moneda de partida" : " monedas de partida") + " (no acreditadas)";
    get("start").textContent = "Jugar de nuevo";
  }
  get("start").focus();
}
function clearInput() {
  keys.clear();
  taps.clear();
  fingers.clear();
  mouseAttacks.clear();
  p.beamChargeTime = 0;
  p.beamFired = false;
  for (const button of input) button.removeAttribute("data-held");
  resetJoystick();
}
get("start").addEventListener("click", () => {
  if (state !== "paused") reset();
  switchState("playing");
});
function togglePause() {
  if (state === "playing") switchState("paused");
  else if (state === "paused") switchState("playing");
}
get("pause").addEventListener("click", togglePause);
window.addEventListener("keydown", event => {
  if (state !== "playing" || !controlCodes.has(event.code)) return;
  event.preventDefault();
  if (!keys.has(event.code)) taps.add(event.code);
  keys.add(event.code);
});
window.addEventListener("keyup", event => keys.delete(event.code));
window.addEventListener("blur", () => {
  if (state === "playing") switchState("paused");
});
for (const button of input) {
  const code = button.dataset.key;
  button.addEventListener("pointerdown", event => {
    if (state !== "playing") return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, code);
    button.setAttribute("data-held", "");
    taps.add(code);
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(name, event => {
      fingers.delete(event.pointerId);
      button.toggleAttribute("data-held", [...fingers.values()].includes(code));
    });
  }
}
function resetJoystick() {
  joystickPointer = null;
  joystickKeys.clear();
  joystick.style.setProperty("--dx", "0px");
  joystick.style.setProperty("--dy", "0px");
}
function steer(event) {
  const pad = joystick.getBoundingClientRect();
  const x = (event.clientX - pad.left - pad.width / 2) / (pad.width * .33);
  const y = (event.clientY - pad.top - pad.height / 2) / (pad.height * .33);
  const reach = Math.max(1, Math.hypot(x, y));
  joystick.style.setProperty("--dx", x / reach * pad.width * .27 + "px");
  joystick.style.setProperty("--dy", y / reach * pad.height * .27 + "px");
  for (const [code, pressed] of [["KeyA", x < -.32], ["KeyD", x > .32], ["KeyW", y < -.4], ["KeyS", y > .45]]) {
    if (pressed) {
      if (!joystickKeys.has(code)) taps.add(code);
      joystickKeys.add(code);
    } else joystickKeys.delete(code);
  }
}
joystick.addEventListener("pointerdown", event => {
  if (state !== "playing" || joystickPointer !== null) return;
  event.preventDefault();
  joystick.setPointerCapture(event.pointerId);
  joystickPointer = event.pointerId;
  steer(event);
});
joystick.addEventListener("pointermove", event => {
  if (event.pointerId === joystickPointer) steer(event);
});
for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
  joystick.addEventListener(name, event => {
    if (event.pointerId === joystickPointer) resetJoystick();
  });
}
const mouseAttack = button => button === 0 ? "KeyX" : button === 2 ? "KeyZ" : "";
canvas.addEventListener("contextmenu", event => event.preventDefault());
// Mousedown also fires when a second mouse button is pressed while one is held.
canvas.addEventListener("mousedown", event => {
  const code = mouseAttack(event.button);
  if (state !== "playing" || !code) return;
  event.preventDefault();
  mouseAttacks.add(code);
  taps.add(code);
});
window.addEventListener("mouseup", event => mouseAttacks.delete(mouseAttack(event.button)));
const held = code => keys.has(code) || mouseAttacks.has(code) || joystickKeys.has(code) || [...fingers.values()].includes(code);
const active = code => held(code) || taps.has(code);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function land(actor, previous, platforms) {
  actor.ground = false;
  if (actor.vy < 0) return;
  for (const platform of platforms) {
    if (actor.x > platform.x - 8 && actor.x < platform.x + platform.w + 8 &&
        previous <= platform.y + .01 && actor.y >= platform.y) {
      actor.y = platform.y;
      actor.vy = 0;
      actor.ground = true;
      return;
    }
  }
}
function spark(x, y, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2, speed = 45 + Math.random() * 235;
    particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      life: .24 + Math.random() * .25, color, size: 1.5 + Math.random() * 2.5 });
  }
}
function effect(kind, x, y, color, duration, angle = 0, face = 1) {
  effects.push({ kind, x, y, color, duration, life: duration, angle, face });
}
function hurt(amount) {
  if (p.inv > 0 || p.dash > 0 || p.superDash || p.hp <= 0) return;
  if (p.shieldHits) {
    p.shieldHits--;
    p.inv = .3;
    const broken = p.shieldHits === 0;
    if (broken) p.shieldReadyAt = clock + shieldCooldown;
    effect(broken ? "blast" : "arc", p.x, p.y - 38, electric, .34);
    spark(p.x, p.y - 38, electric, broken ? 24 : 10);
    if (broken) impact(p.x, p.y - 90, "¡ESCUDO ROTO!", electric);
    updateShieldHUD();
    return;
  }
  p.hp = Math.max(0, p.hp - amount);
  p.inv = .68;
  combo.until = 0;
  spark(p.x, p.y - 36, "#ff7495");
  effect("burst", p.x, p.y - 38, "#ff7495", .25);
  impact(p.x, p.y - 78, "¡ZAS!", "#ff7495");
  updateHUD();
}
function hit(enemy, damage, attack) {
  if (enemy.hp <= 0) return;
  if (attack) {
    if (!attack.connected) {
      attack.connected = true;
      if (clock >= combo.until) combo.count = 1;
      else if (combo.last !== attack.kind || attack.powered) combo.count = Math.min(8, combo.count + 1);
      combo.last = attack.kind;
      combo.until = clock + comboWindow;
      attack.multiplier = 1 + (combo.count - 1) * .09;
    }
    damage = Math.round(damage * attack.multiplier);
  }
  enemy.hp -= damage;
  enemy.flash = .12;
  const y = enemy.y - enemy.h / 2;
  spark(enemy.x, y, enemy.color, enemy.hp <= 0 ? 26 : 8);
  effect(enemy.hp <= 0 ? "blast" : "burst", enemy.x, y, enemy.color, enemy.hp <= 0 ? .42 : .2);
  if (attack && (attack.powered || attack.multiplier > 1)) {
    effect("arc", enemy.x, y, electric, .28);
    spark(enemy.x, y, electric, 12);
  }
  if (enemy.hp <= 0) {
    const reward = enemy.reward ?? 1;
    coins += reward;
    p.charge = Math.min(ultimateCost, p.charge + 1);
    impact(enemy.x, enemy.y - enemy.h - 38, "+" + reward, "#ffdc62", true);
    updateHUD();
  }
  if (damage > 18) impact(enemy.x, enemy.y - enemy.h - 14, "¡PUM!", "#ffe275");
}
function impact(x, y, label, color, coin = false) {
  impacts.push({ x, y, label, color, coin, life: coin ? .8 : .5 });
}
function spawn(kind) {
  const spec = kinds[kind], side = firstSide;
  firstSide *= -1;
  const hp = spec.hp + Math.max(0, wave - 3) * (kind === "brute" ? 7 : 3);
  enemies.push({ ...spec, speed: spec.speed * (1 + Math.min(.55, (wave - 1) * .055)),
    kind, hp, max: hp, x: kind === "eye" ? W / 2 : side < 0 ? -42 : W + 42,
    y: kind === "eye" ? 230 : kind === "flyer" || kind === "storm" ? 260 : floor,
    vy: 0, face: -side, ground: true, phase: Math.random() * 6,
    fire: 1.25 + Math.random(), wind: 0, flash: 0, volleys: 0, beam: null });
}
function playerStep(dt) {
  const move = Number(held("KeyD")) - Number(held("KeyA"));
  p.moving = move !== 0;
  const wasAscendingDash = p.dash > 0 && p.dashUp;
  for (const timer of ["shot", "strike", "dash", "dashWait", "inv"]) p[timer] = Math.max(0, p[timer] - dt);
  if (wasAscendingDash && !p.dash) p.vy = Math.max(p.vy, -115);
  p.anim += dt;
  if (taps.has("KeyE") && !p.shieldHits && clock >= p.shieldReadyAt) {
    p.shieldHits = shieldCapacity;
    effect("blast", p.x, p.y - 38, electric, .36);
    impact(p.x, p.y - 90, "¡ESCUDO!", electric);
    updateShieldHUD();
  }
  if (move && !p.dash && !p.superDash) p.face = move;
  if (!p.superDash && p.charge === ultimateCost && taps.has("KeyQ")) {
    const up = active("KeyW");
    p.superDash = { up, to: up ? ceiling : p.face > 0 ? rightEdge : leftEdge, trail: 0 };
    p.charge = 0;
    p.dash = p.vy = p.jumpBuffer = p.coyote = p.anim = 0;
    p.action = "";
    updateUltimateHUD();
    impact(p.x, p.y - 89, "¡SUPERDASH!", "#ffe275");
    effect("blast", p.x, p.y - 38, electric, .45);
  }
  if (p.superDash) {
    superDashStep(dt);
    return;
  }
  chargeBeam(dt);
  p.coyote = p.ground ? .105 : Math.max(0, p.coyote - dt);
  p.jumpBuffer = taps.has("Space") ? .15 : Math.max(0, p.jumpBuffer - dt);
  if (taps.has("KeyS") && p.ground && p.y < floor) {
    p.y += 2;
    p.ground = false;
    p.jumpBuffer = p.coyote = 0;
  } else if (p.jumpBuffer && p.coyote && !p.dash) {
    p.vy = -680;
    p.ground = false;
    p.jumpBuffer = p.coyote = 0;
  }
  if ((taps.has("ShiftLeft") || taps.has("ShiftRight")) && !p.dashWait) {
    p.dash = dashDuration;
    p.dashUp = active("KeyW");
    p.dashAttack = false;
    p.dashWait = .85;
    p.nextTrail = 0;
    p.action = "dash";
    p.anim = 0;
    spark(p.x, p.y - 16, "#66d9ff");
    effect("blast", p.x, p.y - 30, "#60daff", .28);
  }
  if (p.dash && !p.dashAttack && (active("KeyX") || active("KeyZ"))) {
    p.dashAttack = true;
    if (active("KeyX")) {
      p.strike = Math.max(p.strike, .35);
      p.shot = Math.max(p.shot, .2);
      punch(true);
    } else {
      firePlayer(true, p.dashUp || active("KeyW"));
    }
  } else if (!p.dash && active("KeyX") && !p.strike) {
    p.strike = .38;
    p.shot = Math.max(.18, p.shot);
    p.action = "punch";
    p.anim = 0;
  } else if (!p.dash && active("KeyZ") && !p.shot && p.strike < .16) {
    const up = active("KeyW");
    p.action = up ? "up" : "shoot";
    p.anim = 0;
    firePlayer(false, up);
  }
  if (p.dash && p.anim >= p.nextTrail) {
    effect("trail", p.x, p.y, "#76e9ff", .22, p.dashUp ? -Math.PI / 2 : 0, p.face);
    p.nextTrail += .038;
  }
  p.vx = p.dash ? (p.dashUp ? 0 : p.face * 650) : move * 310;
  p.x = clamp(p.x + p.vx * dt, leftEdge, rightEdge);
  const previous = p.y;
  if (p.dash && p.dashUp) p.vy = -790;
  else p.vy += (p.vy < 0 && !held("Space") ? 1900 : 1450) * dt;
  p.y = Math.max(ceiling, p.y + p.vy * dt);
  if (p.y === ceiling) p.vy = Math.max(0, p.vy);
  land(p, previous, ledges);
  if (p.action === "punch" && p.anim >= .105 && p.anim - dt < .105) {
    punch(false);
  }
}
function superDashStep(dt) {
  const dash = p.superDash;
  const previousX = p.x, previousY = p.y;
  const from = dash.up ? p.y : p.x;
  const distance = dash.to - from;
  const step = ultimateSpeed * dt;
  const next = Math.abs(distance) <= step ? dash.to : from + Math.sign(distance) * step;
  if (dash.up) p.y = next;
  else p.x = next;
  p.vx = dash.up ? 0 : (p.x - previousX) / dt;
  p.ground = !dash.up && p.y === floor;
  if (clock >= dash.trail) {
    effect("trail", previousX, previousY, electric, .33, dash.up ? -Math.PI / 2 : 0, p.face);
    effect("arc", previousX, previousY - 37, electric, .36, dash.up ? -Math.PI / 2 : p.face < 0 ? Math.PI : 0);
    dash.trail = clock + .029;
  }
  const left = Math.min(previousX, p.x) - 21, right = Math.max(previousX, p.x) + 21;
  const top = Math.min(previousY, p.y) - 70, bottom = Math.max(previousY, p.y) + 5;
  for (const enemy of enemies) {
    if (enemy.hp <= 0 || enemy.x + enemy.w / 2 < left || enemy.x - enemy.w / 2 > right ||
        enemy.y < top || enemy.y - enemy.h > bottom) continue;
    effect("arc", enemy.x, enemy.y - enemy.h / 2, "#ffe275", .34);
    hit(enemy, enemy.hp);
  }
  if (next === dash.to) {
    p.superDash = null;
    effect("blast", p.x, p.y - 38, electric, .4);
    updateUltimateHUD();
  }
}
function firePlayer(powered, up) {
  const speed = powered ? 920 : 720;
  const shot = { x: p.x + (up ? 9 : 23) * p.face, y: p.y - (up ? 61 : 45),
    vx: up ? 0 : p.face * speed, vy: up ? -speed : 0, life: 1.55, friendly: true,
    attack: { kind: "shoot", powered }, pierced: powered ? new Set() : null };
  shots.push(shot);
  p.shot = powered ? .36 : .265;
  const angle = Math.atan2(shot.vy, shot.vx);
  effect("muzzle", shot.x, shot.y, electric, .14, angle);
  if (powered) {
    effect("arc", shot.x, shot.y, electric, .3, angle);
    impact(p.x, p.y - 89, "¡RAYO DASH!", electric);
  }
}
function chargeBeam(dt) {
  if (!held("KeyZ")) {
    p.beamChargeTime = 0;
    p.beamFired = false;
    return;
  }
  if (p.beamFired) return;
  p.beamChargeTime += dt;
  if (p.beamChargeTime + 1e-8 < beamHold) return;
  p.beamFired = true;
  p.shot = Math.max(p.shot, .42);
  if (p.dash) p.dashAttack = true;
  const up = active("KeyW") || (p.dash && p.dashUp);
  const x = p.x, y = p.y - 44;
  const angle = up ? -Math.PI / 2 : p.face < 0 ? Math.PI : 0;
  const length = up ? y : p.face > 0 ? W - x : x;
  const radius = 24;
  const attack = { kind: "shoot", powered: true };
  effects.push({ kind: "beam", x, y, color: electric, angle, face: 1,
    life: .4, duration: .4, length });
  effect("blast", x, y, electric, .33);
  impact(p.x, p.y - 89, "¡RAYO CARGADO!", electric);
  for (const enemy of enemies) {
    const left = enemy.x - enemy.w / 2, right = enemy.x + enemy.w / 2, top = enemy.y - enemy.h;
    const crosses = up
      ? left <= x + radius && right >= x - radius && enemy.y >= 0 && top <= y
      : top <= y + radius && enemy.y >= y - radius &&
        (p.face > 0 ? right >= x && left <= W : left <= x && right >= 0);
    if (crosses) hit(enemy, 118, attack);
  }
}
function punch(powered) {
  const attack = { kind: "punch", powered };
  const up = powered && p.dashUp;
  const x = p.x + (up ? 0 : 46 * p.face);
  const y = p.y - (up ? 88 : 40);
  spark(x, y, powered ? electric : "#ffe275", powered ? 22 : 8);
  effect("slash", up ? x : p.x + 20 * p.face, y, powered ? electric : "#ffe275",
    powered ? .33 : .24, up ? -Math.PI / 2 : 0, up ? 1 : p.face);
  if (powered) {
    effect("arc", x, y, electric, .33, up ? -Math.PI / 2 : 0);
    impact(p.x, p.y - 104, "¡PUÑO TRUENO!", electric);
  }
  for (const enemy of enemies) {
    const dx = (enemy.x - p.x) * p.face;
    const dy = enemy.y - enemy.h / 2 - y;
    const inRange = up ? Math.abs(enemy.x - x) < 52 + enemy.w / 2 && Math.abs(dy) < enemy.h / 2 + 56 :
      dx > -enemy.w * .27 && dx < (powered ? 112 : 76) + enemy.w / 2 &&
      Math.abs(dy) < enemy.h / 2 + (powered ? 42 : 21);
    if (inRange) hit(enemy, powered ? 76 : 43, attack);
  }
}
function enemyStep(enemy, dt) {
  if (enemy.kind === "eye") {
    eyeStep(enemy, dt);
    return;
  }
  const dx = p.x - enemy.x, distance = Math.abs(dx);
  const centerY = enemy.y - enemy.h * .54;
  enemy.face = dx < 0 ? -1 : 1;
  enemy.flash -= dt;
  enemy.fire -= dt;
  const flyer = enemy.kind === "flyer", brute = enemy.kind === "brute", storm = enemy.kind === "storm";
  if (flyer || storm) {
    if (distance > (storm ? 215 : 165)) enemy.x += enemy.face * enemy.speed * dt;
    const hover = clamp(p.y - 153, 140, 377) + Math.sin(clock * 3 + enemy.phase) * 23;
    enemy.y += clamp(hover - enemy.y, -110, 110) * dt * 2;
  } else {
    const onSameLevel = Math.abs(p.y - enemy.y) < 42;
    if (onSameLevel && distance < enemy.w / 2 + 31 && brute) {
      enemy.wind += dt;
      if (enemy.wind >= .34) {
        hurt(enemy.damage);
        enemy.wind = -.45;
        spark(enemy.x + enemy.face * 48, enemy.y - 31, enemy.color);
      }
    } else {
      enemy.wind = 0;
      if (distance > 12) enemy.x += enemy.face * enemy.speed * dt;
      if (enemy.ground && p.y > enemy.y + 45 && distance < 28) enemy.y += 1;
      if (enemy.ground && p.y < enemy.y - 45 && distance < 165) enemy.vy = -650;
    }
    const previous = enemy.y;
    enemy.vy += 1450 * dt;
    enemy.y += enemy.vy * dt;
    land(enemy, previous, ledges);
    if (!brute && distance < 29 && Math.abs(p.y - enemy.y) < 37) hurt(enemy.damage);
  }
  if (enemy.fire > 0 || enemy.x <= 10 || enemy.x >= W - 10) return;
  if (storm) {
    const x = clamp(p.x + clamp(p.vx * .26, -94, 94), 32, W - 32);
    bolts.push({ x, width: 53, timer: .79, hit: false, damage: enemy.damage });
    enemy.fire = Math.max(1.8, 3.4 - wave * .09);
  } else if (flyer || brute) {
    const lead = clamp(p.vx * .2, -65, 65);
    const aim = Math.atan2(p.y - 37 - centerY, dx + lead);
    const speed = flyer ? 305 : 320;
    for (const spread of brute ? [-.17, 0, .17] : [0]) {
      const angle = aim + spread;
      shots.push({ x: enemy.x, y: centerY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 5, friendly: false, damage: flyer ? 11 : 16, heavy: brute });
    }
    if (brute && wave >= 5 && enemy.ground && enemy.y === floor) {
      shots.push({ x: enemy.x, y: enemy.y - 9, vx: enemy.face * 420, vy: 0,
        life: 2, friendly: false, damage: 21, shock: true });
    }
    enemy.fire = Math.max(.95, (flyer ? 1.8 : 2.35) - wave * .055) + Math.random() * .35;
  }
}
const beamCharge = 1.1, beamDuration = 4, beamLength = Math.hypot(W, H) + 100;
function eyeStep(eye, dt) {
  eye.flash -= dt;
  const dx = p.x - eye.x;
  const originY = eye.y - eye.h / 2;
  const aim = Math.atan2(p.y - 36 - originY, dx);
  if (eye.beam) {
    const beam = eye.beam;
    if (clock >= beam.ends) {
      eye.beam = null;
      eye.fire = 1;
    } else if (clock >= beam.starts) {
      const x = p.x - eye.x, y = p.y - 36 - originY;
      const forward = x * beam.dx + y * beam.dy;
      const across = Math.abs(x * beam.dy - y * beam.dx);
      if (forward >= 0 && forward <= beamLength && across < 27) hurt(eye.damage);
    }
    return;
  }
  if (Math.abs(dx) > 145) eye.x += Math.sign(dx) * eye.speed * dt;
  const hover = clamp(p.y - 102, 183, 419) + Math.sin(clock * 1.8 + eye.phase) * 19;
  eye.y += (hover - eye.y) * Math.min(1, dt * 2.2);
  eye.fire -= dt;
  if (eye.fire > 0) return;
  if (eye.volleys === 2) {
    eye.beam = { dx: Math.cos(aim), dy: Math.sin(aim), starts: clock + beamCharge,
      ends: clock + beamCharge + beamDuration };
    eye.volleys = 0;
    return;
  }
  for (const spread of [-.38, -.19, 0, .19, .38]) {
    const angle = aim + spread;
    shots.push({ x: eye.x, y: eye.y - eye.h / 2, vx: Math.cos(angle) * 350, vy: Math.sin(angle) * 350,
      life: 4, friendly: false, damage: 17, heavy: true });
  }
  eye.volleys++;
  eye.fire = 1.35;
}
function projectileStep(shot, dt) {
  shot.x += shot.vx * dt;
  shot.y += shot.vy * dt;
  shot.life -= dt;
  if (shot.friendly) {
    for (const target of enemies) {
      if (target.hp <= 0 || shot.pierced?.has(target) ||
          Math.abs(shot.x - target.x) >= target.w / 2 + 5 ||
          shot.y <= target.y - target.h - 5 || shot.y >= target.y + 4) continue;
      hit(target, shot.pierced ? 42 : 18, shot.attack);
      if (shot.pierced) shot.pierced.add(target);
      else {
        shot.life = 0;
        break;
      }
    }
  } else if (Math.abs(shot.x - p.x) < 21 && shot.y > p.y - 70 && shot.y < p.y + 3) {
    hurt(shot.damage);
    effect("burst", shot.x, shot.y, "#f998f9", .17);
    shot.life = 0;
  }
}
function update(dt) {
  clock += dt;
  if (p.shieldReadyAt > 0 && !p.shieldHits) updateShieldHUD();
  banner -= dt;
  const previousX = p.x, previousY = p.y;
  playerStep(dt);
  updateHealthCoin(previousX, previousY);
  centerCamera(1 - Math.exp(-(p.superDash ? 38 : 7) * dt));
  if (plan.length) {
    spawnIn -= dt;
    if (spawnIn <= 0) {
      spawn(plan.shift());
      spawnIn = Math.max(.35, .91 - wave * .055);
    }
  }
  for (const enemy of enemies) if (enemy.hp > 0) enemyStep(enemy, dt);
  for (const shot of shots) projectileStep(shot, dt);
  for (const bolt of bolts) {
    bolt.timer -= dt;
    if (bolt.timer <= 0 && bolt.timer > -.23 && !bolt.hit && Math.abs(p.x - bolt.x) < bolt.width / 2 + 13) {
      if (p.inv <= 0 && p.dash <= 0 && !p.superDash) {
        hurt(bolt.damage);
        bolt.hit = true;
      }
    }
  }
  bolts = bolts.filter(bolt => bolt.timer > -.23);
  shots = shots.filter(s => s.life > 0 && s.x > -65 && s.x < W + 65 && s.y > -45 && s.y < H + 30);
  enemies = enemies.filter(e => e.hp > 0);
  for (const effect of particles) {
    effect.x += effect.vx * dt;
    effect.y += effect.vy * dt;
    effect.vy += 280 * dt;
    effect.life -= dt;
  }
  particles = particles.filter(effect => effect.life > 0);
  for (const effect of effects) effect.life -= dt;
  effects = effects.filter(effect => effect.life > 0);
  for (const effect of impacts) {
    effect.y -= 39 * dt;
    effect.life -= dt;
  }
  impacts = impacts.filter(effect => effect.life > 0);
  if (p.hp <= 0) switchState("over");
  else if (!plan.length && !enemies.length) {
    nextWave -= dt;
    if (nextWave <= 0) beginWave();
  }
  taps.clear();
}
function updateHealthCoin(previousX, previousY) {
  if (!healthCoin && clock >= nextHealthCoin) {
    const platform = ledges[Math.floor(Math.random() * ledges.length)];
    const left = Math.max(45, platform.x + 22);
    const right = Math.min(W - 45, platform.x + platform.w - 22);
    healthCoin = { x: left + Math.random() * (right - left), y: platform.y - 32 };
  }
  if (!healthCoin || p.hp >= 100 ||
      healthCoin.x < Math.min(previousX, p.x) - 29 || healthCoin.x > Math.max(previousX, p.x) + 29 ||
      healthCoin.y < Math.min(previousY, p.y) - 79 || healthCoin.y > Math.max(previousY, p.y) + 12) return;
  const heal = Math.min(20, 100 - p.hp);
  p.hp += heal;
  effect("blast", healthCoin.x, healthCoin.y, "#85ffc1", .39);
  spark(healthCoin.x, healthCoin.y, "#85ffc1", 15);
  impact(p.x, p.y - 85, "+" + heal + " VIDA", "#85ffc1");
  healthCoin = null;
  nextHealthCoin = clock + 15 + Math.random() * 10;
  updateHUD();
}
function centerCamera(follow) {
  const visibleWidth = canvas.width / camera.zoom;
  const visibleHeight = canvas.height / camera.zoom;
  camera.x += (clamp(p.x + p.face * 25 - visibleWidth / 2, 0, W - visibleWidth) - camera.x) * follow;
  camera.y += (clamp(p.y - 46 - visibleHeight * .65, 0, H - visibleHeight) - camera.y) * follow;
}
function resizeView() {
  const bounds = canvas.getBoundingClientRect();
  const tall = portrait.matches && bounds.width > 0 && bounds.height > 0;
  const height = tall ? 760 : H;
  const width = tall ? Math.max(1, Math.round(height * bounds.width / bounds.height)) : W;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  camera.zoom = tall ? Math.max(1.64, width / W) : 1.56;
  centerCamera(1);
}


function polygon(points, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}
function rect(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
const sky = ctx.createLinearGradient(0, 0, 0, H);
sky.addColorStop(0, "#120e29");
sky.addColorStop(.68, "#452350");
sky.addColorStop(1, "#9d4a50");
const glow = ctx.createRadialGradient(540, 310, 20, 540, 310, 390);
glow.addColorStop(0, "#de72983b");
glow.addColorStop(1, "#de729800");
const stars = Array.from({ length: 90 }, (_, i) => ({
  x: (i * 137.51 + i * i * 3.9) % W, y: (i * 63.01 + i * i * 1.6) % 405, size: i % 13 === 0 ? 2 : 1
}));
function background() {
  rect(0, 0, W, H, sky);
  rect(0, 0, W, H, glow);
  for (const star of stars) rect(star.x, star.y, star.size, star.size, "#fbc0e677");
  ctx.save();
  ctx.translate(550, 234);
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.fillStyle = "#f2a09f29";
  ctx.fill();
  ctx.clip();
  for (let y = 10; y < 96; y += 7) rect(-100, y, 200, 2, "#33193790");
  ctx.restore();
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < 24; i++) {
      const x = i * 49 + layer * 19 - 16;
      const height = (i * 73 + i * i * 9 + layer * 31) % 117 + 20;
      const y = 505 - height - (layer === 0 ? 65 : 0);
      rect(x, y, 37 + i % 3 * 5, H - y, layer ? "#211633" : "#382043");
      rect(x + 9, y - 10, 19, 10, layer ? "#211633" : "#382043");
      for (let cell = 0; cell < 7; cell++) {
        if ((cell + i) % 4 === 0) continue;
        rect(x + 7 + cell % 2 * 13, y + 10 + Math.floor(cell / 2) * 15, 4, 2,
          layer ? "#a95e783d" : "#d793a945");
      }
    }
  }
  for (const x of [52, W - 76]) {
    rect(x, 82, 24, floor - 82, "#1e172eaa");
    rect(x + 3, 82, 1, floor - 82, "#9b669a65");
    for (let y = 120; y < floor; y += 32) {
      polygon([[x+3,y],[x+20,y+21],[x+20,y+25],[x+3,y+4]], "#493253");
    }
  }
  for (const platform of ledges) {
    const { x, y, w } = platform;
    rect(x, y, w, y === floor ? H - y : 17, "#171225");
    rect(x, y, w, 3, "#bd86bd");
    rect(x, y + 4, w, 2, "#663f79");
    for (let i = x + 12; i < x + w - 7; i += 26) {
      polygon([[i,y+9],[i+12,y+9],[i+8,y+14],[i-4,y+14]], "#e7a85b");
    }
    if (y === floor) {
      rect(0, y + 22, W, 2, "#633e6b");
      for (let i = 17; i < W; i += 41) rect(i, y + 33, 28, 3, "#35243f");
    }
  }
}
function drawEnemy(e) {
  ctx.save();
  ctx.translate(e.x, e.y - e.h * .5);
  ctx.scale(e.face, 1);
  ctx.lineWidth = 2.4;
  const outline = "#181124";
  const bright = e.flash > 0 ? "#ffffff" : e.color;
  const gait = Math.sin(clock * e.speed / 9 + e.phase) * 5;
  if (e.kind === "eye") {
    const charged = e.beam && clock >= e.beam.starts;
    ctx.shadowColor = e.color;
    ctx.shadowBlur = e.beam ? 28 : 13;
    polygon([[-70,0],[-52,-31],[-27,-44],[0,-52],[27,-44],[52,-31],[70,0],
      [55,26],[29,41],[0,47],[-29,41],[-55,26]], "#4c234d", bright);
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 33, 0, 0, 2 * Math.PI);
    ctx.fillStyle = "#fff0e9";
    ctx.fill();
    const pupil = e.beam ? Math.abs(e.beam.dx) * 16 : clamp((p.x - e.x) * e.face * .23, -16, 16);
    ctx.beginPath();
    ctx.ellipse(pupil, 0, 23, 29, 0, 0, 2 * Math.PI);
    ctx.fillStyle = charged ? "#fff4a2" : bright;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(pupil, 0, 8, 21, 0, 0, 2 * Math.PI);
    ctx.fillStyle = charged ? "#fff" : "#280c26";
    ctx.fill();
  } else if (e.kind === "storm") {
    polygon([[-27,-7],[-14,-24],[13,-24],[27,-7],[20,14],[0,27],[-20,14]],
      "#492363", bright);
    polygon([[-4,-17],[10,-17],[3,-4],[13,-4],[-9,18],[-3,3],[-13,3]], bright, outline);
    rect(-32, -6 + gait, 6, 9, bright);
    rect(26, -6 - gait, 6, 9, bright);
  } else if (e.kind === "flyer") {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      polygon([[5,-8],[27,-15+gait],[36,-5+gait],[23,6],[9,7]], "#374877", "#96a8d7");
      rect(19, -3 + gait * .3, 8, 3, bright);
      ctx.restore();
    }
    polygon([[-18,-9],[-10,-17],[10,-17],[19,-8],[18,9],[7,16],[-9,16],[-18,7]], "#22304d", outline);
    polygon([[-6,-5],[15,-5],[11,2],[0,4]], bright);
    rect(-4, 9, 9, 3, "#6f719d");
  } else if (e.kind === "brute") {
    polygon([[-29,6],[-8,7],[-12,39+gait],[-34,42+gait]], "#552d46", outline);
    polygon([[9,9],[30,12],[34,42-gait],[10,42-gait]], "#6b3e53", outline);
    polygon([[-35,-17],[-21,-31],[15,-30],[32,-16],[26,21],[5,29],[-24,19]], "#76445e", outline);
    polygon([[-28,-21],[-11,-43],[-6,-32],[15,-30],[29,-43],[35,-22],[24,-5],[-17,-6]], "#9d5968", outline);
    polygon([[-6,-24],[28,-24],[22,-15],[0,-14]], bright);
    polygon([[-39,-18],[-22,-15],[-24,10],[-41,15],[-49,4]], "#955770", outline);
    const fist = e.wind > .25 ? 15 : 0;
    polygon([[23,-10],[42,-9],[49+fist,8],[45+fist,22],[25,21],[19,8]], e.wind > .25 ? bright : "#af6574", outline);
    rect(2, 2, 9, 12, bright);
  } else {
    polygon([[-20,5],[-8,9],[-8,22+gait],[-25,22+gait]], "#385844", outline);
    polygon([[3,8],[17,5],[23,21-gait],[6,22-gait]], "#42674d", outline);
    polygon([[-24,-7],[-17,-20],[-1,-25],[17,-18],[25,-7],[21,12],[4,20],[-17,12]], "#5f875e", outline);
    polygon([[-10,-16],[-7,-26],[-2,-16],[12,-14],[23,-21],[23,-7]], "#8faa70", outline);
    polygon([[-6,-9],[24,-7],[17,0],[4,2]], bright);
    rect(6, 8, 15, 3, outline);
  }
  ctx.restore();
  if (e.hp < e.max || e.kind === "brute" || e.kind === "eye") {
    const width = e.w * .73;
    rect(e.x - width / 2 - 1, e.y - e.h - 10, width + 2, 5, "#171020");
    rect(e.x - width / 2, e.y - e.h - 9, width * e.hp / e.max, 3, e.color);
  }
}
function drawPlayer() {
  if (!p.superDash && !p.shieldHits && p.inv && Math.floor(p.inv * 23) % 2) return;
  const actionDuration = { dash: dashDuration, punch: .34, shoot: .265, up: .265 };
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.face, 1);
  let name = p.superDash ? "dash" : p.anim < actionDuration[p.action] ? p.action : "";
  let frame = 0;
  if (p.superDash) frame = 2 + Math.floor(p.anim * 25) % 4;
  else if (name) frame = Math.min(7, Math.floor(p.anim * 8 / actionDuration[name]));
  else if (!p.ground) {
    name = "jump";
    frame = clamp(Math.floor((p.vy + 655) / 165), 0, 7);
  } else if (p.moving) {
    name = "run";
    frame = Math.floor(clock * 16) % 8;
  }
  if (name) {
    const [, , scale, feet] = sequences[name];
    const img = frames[name][frame];
    if (img.complete && img.naturalWidth) {
      if (name === "dash" && (p.superDash ? p.superDash.up : p.dashUp)) {
        ctx.translate(0, -32);
        ctx.rotate(-p.face * Math.PI / 2);
        ctx.translate(0, 32);
      }
      if (p.superDash) {
        ctx.shadowColor = electric;
        ctx.shadowBlur = 21;
      }
      ctx.drawImage(img, -222 * scale, -feet[frame] * scale, 443 * scale, 443 * scale);
      ctx.restore();
      return;
    }
  }
  if (idle.complete && idle.naturalWidth) ctx.drawImage(idle, 405, 350, 390, 706, -20, -72, 40, 72);
  else rect(-13, -60, 26, 60, "#ffde68");
  ctx.restore();
}
function drawBeamCharge() {
  if (!p.beamChargeTime || p.beamFired) return;
  const level = Math.min(1, p.beamChargeTime / beamHold);
  const radius = 6 + level * 13;
  ctx.save();
  ctx.translate(p.x + p.face * 25, p.y - 44);
  ctx.shadowColor = electric;
  ctx.shadowBlur = 6 + level * 17;
  ctx.beginPath();
  ctx.arc(0, 0, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * level);
  ctx.lineWidth = 3;
  ctx.strokeStyle = electric;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 2 + level * 5, 0, Math.PI * 2);
  ctx.fillStyle = "#f1ffff";
  ctx.fill();
  ctx.restore();
}
function drawShield() {
  ctx.save();
  ctx.translate(p.x, p.y - 37);
  ctx.beginPath();
  ctx.ellipse(0, 0, 41, 49, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.inv > 0 ? "#78efff55" : "#5fc2ff25";
  ctx.fill();
  ctx.strokeStyle = "#78efff66";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.shadowColor = electric;
  ctx.shadowBlur = 10;
  ctx.lineWidth = 3;
  ctx.strokeStyle = p.inv > 0 ? "#e8ffff" : electric;
  const span = Math.PI * 2 / shieldCapacity;
  for (let i = 0; i < p.shieldHits; i++) {
    const angle = clock * 1.25 + i * span;
    ctx.beginPath();
    ctx.ellipse(0, 0, 41, 49, 0, angle, angle + span * .7);
    ctx.stroke();
  }
  ctx.restore();
}
function drawCombatEffect(e) {
  const progress = 1 - e.life / e.duration;
  ctx.save();
  ctx.translate(e.x, e.y - (e.kind === "trail" ? 32 : 0));
  ctx.globalAlpha = 1 - progress;
  ctx.rotate(e.angle);
  ctx.scale(e.face, 1);
  if (e.kind === "trail") {
    const img = frames.dash[3];
    ctx.globalAlpha *= .32;
    if (img.complete && img.naturalWidth) {
      ctx.drawImage(img, -69, -64, 137, 137);
    }
  } else if (e.kind === "slash") {
    ctx.rotate(-.55 + progress * .8);
    const reach = 34 + progress * 22;
    polygon([[0,-15],[reach*.72,-33],[reach+22,-8],[reach+3,16],[reach*.48,28],
      [reach*.86,2],[reach*.58,-13]], e.color, "#9c4e45");
    polygon([[reach*.48,-20],[reach+10,-8],[reach*.74,9],[reach*.87,-7]], "#fff9db");
  } else if (e.kind === "muzzle") {
    const length = 19 * (1 + progress);
    polygon([[-8,0],[0,-7],[7,-4],[length,0],[7,4],[0,7]], e.color);
    polygon([[-4,0],[3,-3],[length*.72,0],[3,3]], "#fff");
  } else if (e.kind === "beam") {
    const width = 38 * (1 - progress) + 4;
    ctx.shadowColor = electric;
    ctx.shadowBlur = 23;
    rect(0, -width / 2, e.length, width, "#399fff");
    rect(0, -width / 4, e.length, width / 2, electric);
    rect(0, -width / 9, e.length, 2 * width / 9, "#f6ffff");
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 13; x < e.length; x += 13) {
        ctx.lineTo(x, side * (width / 2 + Math.sin(x * .39 + progress * 19) * 10));
      }
      ctx.strokeStyle = electric;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else if (e.kind === "arc") {
    ctx.shadowColor = "#64bfff";
    ctx.shadowBlur = 13;
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      const length = 51 + progress * 48;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      for (let joint = 1; joint <= 6; joint++) {
        const x = length * joint / 6 - 12;
        ctx.lineTo(x, side * (8 + joint * 2) * Math.sin(joint * 4.1 + progress * 9));
      }
      ctx.stroke();
    }
  } else {
    const radius = 6 + (e.kind === "blast" ? 48 : 22) * progress;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.lineWidth = 4 * (1 - progress) + 1;
    ctx.strokeStyle = e.color;
    ctx.stroke();
    if (progress < .65) {
      const ray = radius * 1.25;
      polygon([[-ray,0],[-4,-4],[0,-ray],[4,-4],[ray,0],[4,4],[0,ray],[-4,4]], e.color);
      polygon([[-9,0],[0,-10],[9,0],[0,10]], "#fff9ec");
    }
  }
  ctx.restore();
}
function draw() {
  ctx.save();
  if (state !== "menu" || portrait.matches) {
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
  }
  background();
  if (healthCoin) drawHealthCoin();
  for (const bolt of bolts) drawBolt(bolt);
  for (const enemy of enemies) if (enemy.beam) drawEyeBeam(enemy);
  for (const enemy of enemies) drawEnemy(enemy);
  for (const e of effects) if (e.kind === "trail") drawCombatEffect(e);
  if (p.shieldHits) drawShield();
  drawPlayer();
  drawBeamCharge();
  for (const s of shots) {
    const color = s.friendly ? electric : s.shock ? "#ffdb7c" : s.heavy ? "#ff7764" : "#f998f9";
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.atan2(s.vy, s.vx));
    ctx.shadowBlur = 15;
    ctx.shadowColor = color;
    if (s.pierced) {
      polygon([[-38,12],[-22,-2],[-45,-12],[-4,-8],[20,0],[-5,8],[-13,4]], color);
      polygon([[-23,1],[0,-4],[14,0],[-3,4]], "#fff");
    } else if (s.shock) {
      polygon([[-23,7],[-12,-5],[-6,2],[2,-13],[13,7]], color, "#271224");
    } else {
      rect(s.friendly ? -20 : -8, s.heavy ? -5 : -3, s.friendly ? 26 : 14, s.heavy ? 10 : 6, color);
      rect(-4, -1, 9, 2, "#fff4ed");
    }
    ctx.restore();
  }
  for (const e of effects) if (e.kind !== "trail") drawCombatEffect(e);
  for (const e of particles) {
    ctx.globalAlpha = Math.min(1, e.life * 4);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(Math.atan2(e.vy, e.vx));
    rect(-e.size, -1, e.size * 2.4, e.size * .65, e.color);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  for (const effect of impacts) {
    ctx.save();
    ctx.translate(effect.x, effect.y);
    ctx.rotate(-.16);
    ctx.globalAlpha = Math.min(1, effect.life * 6);
    ctx.font = "italic 1000 24px system-ui";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#140c24";
    const hasIcon = effect.coin && coinImage.complete && coinImage.naturalWidth;
    const label = effect.coin && !hasIcon ? effect.label + " Ω" : effect.label;
    const labelX = hasIcon ? -17 : 0;
    ctx.strokeText(label, labelX, 0);
    ctx.fillStyle = effect.color;
    ctx.fillText(label, labelX, 0);
    if (hasIcon) ctx.drawImage(coinImage, 145, 150, 955, 965, 7, -23, 29, 29);
    ctx.restore();
  }
  ctx.restore();
  if (state === "playing") drawEnemyWarnings();
  if (state === "playing" && combo.count > 1 && clock < combo.until) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "italic 1000 27px system-ui";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#130d23";
    ctx.fillStyle = electric;
    const x = canvas.width / 2, y = canvas.height - 30;
    ctx.strokeText(combo.count + "× COMBO", x, y);
    ctx.fillText(combo.count + "× COMBO", x, y);
    rect(x - 59, y + 8, 118 * (combo.until - clock) / comboWindow, 3, electric);
    ctx.restore();
  }
  if (state === "playing" && (banner > 0 || nextWave < 2.5)) {
    ctx.textAlign = "center";
    ctx.font = "900 24px system-ui";
    ctx.fillStyle = "#ffeb9b";
    ctx.shadowColor = "#1a0e27";
    ctx.shadowBlur = 10;
    const event = wave % 10 === 0 ? " · OJO GIGANTE" : wave === 4 ? " · RAYOS" : wave === 5 ? " · ONDAS DE CHOQUE" : "";
    ctx.fillText(banner > 0 ? "OLEADA " + wave + event : "SIGUIENTE OLEADA", canvas.width / 2, 119, canvas.width - 44);
    ctx.shadowBlur = 0;
  }
}
function drawHealthCoin() {
  const bob = Math.sin(clock * 4.5) * 5;
  ctx.save();
  ctx.translate(healthCoin.x, healthCoin.y + bob);
  ctx.shadowColor = "#73ffb8";
  ctx.shadowBlur = 17;
  if (healthCoinImage.complete && healthCoinImage.naturalWidth) {
    const scale = 47 / Math.max(healthCoinImage.naturalWidth, healthCoinImage.naturalHeight);
    const w = healthCoinImage.naturalWidth * scale, h = healthCoinImage.naturalHeight * scale;
    ctx.drawImage(healthCoinImage, -w / 2, -h / 2, w, h);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, 2 * Math.PI);
    ctx.fillStyle = "#277d5b";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#a1ffba";
    ctx.stroke();
    rect(-8, -2, 16, 4, "#e1ffe7");
    rect(-2, -8, 4, 16, "#e1ffe7");
  }
  ctx.restore();
}
function drawEyeBeam(eye) {
  const { dx, dy, starts } = eye.beam;
  const firing = clock >= starts;
  ctx.save();
  ctx.translate(eye.x, eye.y - eye.h / 2);
  ctx.rotate(Math.atan2(dy, dx));
  if (firing) {
    ctx.shadowColor = "#ff436b";
    ctx.shadowBlur = 12;
    rect(0, -15, beamLength, 30, "#ff315cb5");
    rect(0, -6, beamLength, 12, "#fff0f8");
  } else {
    rect(0, -15, beamLength, 30, "#ff547b35");
    for (let x = 0; x < beamLength; x += 28) rect(x, -1, 16, 2, "#ffb1c9");
  }
  ctx.restore();
}
function drawBolt(bolt) {
  const { x, width, timer } = bolt;
  const left = x - width / 2;
  rect(left, 0, width, floor, timer > 0 ? "#e382ff32" : "#e382ff87");
  if (timer > 0) {
    rect(left, 0, 2, floor, "#eea9ff99");
    rect(left + width - 2, 0, 2, floor, "#eea9ff99");
    for (let y = 35; y < floor; y += 88) {
      polygon([[x-7,y],[x+9,y],[x,y+12]], "#f5b4ff");
    }
    return;
  }
  const path = [[x,0],[x-16,96],[x+15,167],[x-12,233],[x+19,306],[x-14,389],[x+8,floor]];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...path[0]);
  for (const point of path.slice(1)) ctx.lineTo(...point);
  ctx.shadowColor = "#f1a5ff";
  ctx.shadowBlur = 20;
  ctx.strokeStyle = "#b956ff";
  ctx.lineWidth = 18;
  ctx.stroke();
  ctx.strokeStyle = "#fff2ff";
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();
}
function drawEnemyWarnings() {
  const screenWidth = canvas.width / camera.zoom;
  for (const side of [-1, 1]) {
    const edge = side < 0 ? camera.x : camera.x + screenWidth;
    const threat = enemies.filter(enemy => (enemy.x - edge) * side > 9)
      .sort((a, b) => Math.abs(a.x - edge) - Math.abs(b.x - edge))[0];
    if (!threat) continue;
    const x = side < 0 ? 23 : canvas.width - 23;
    const y = clamp((threat.y - threat.h / 2 - camera.y) * camera.zoom, 133, canvas.height - 44);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(side, 1);
    ctx.lineWidth = 3;
    polygon([[-12,-12],[3,-12],[15,0],[3,12],[-12,12]], threat.color, "#140c24");
    polygon([[-4,-6],[6,0],[-4,6]], "#140c24");
    ctx.restore();
  }
}
reset();
resizeView();
new ResizeObserver(resizeView).observe(canvas);
portrait.addEventListener("change", resizeView);
let previousTime = null;
function loop(time) {
  if (previousTime !== null && state === "playing") update(Math.min((time - previousTime) / 1000, 1 / 30));
  previousTime = time;
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
