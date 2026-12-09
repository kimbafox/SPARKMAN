"use strict";

(function (root) {
function createSimulation(saved) {
const W = 1080, H = 580, floor = 521;
const ledges = [
  { x: 140, y: 407, w: 216 }, { x: 429, y: 313, w: 222 },
  { x: 724, y: 407, w: 216 }, { x: -65, y: floor, w: W + 130 }
];
const kinds = {
  crawler: { hp: 43, w: 46, h: 47, speed: 123, damage: 12, color: "#cbfa64" },
  flyer: { hp: 39, w: 56, h: 36, speed: 148, damage: 11, color: "#64f3ff" },
  brute: { hp: 146, w: 75, h: 88, speed: 92, damage: 24, color: "#ff736e", reward: 10 },
  storm: { hp: 84, w: 60, h: 54, speed: 128, damage: 26, color: "#ed9bff" },
  eye: { hp: 570, w: 135, h: 107, speed: 97, damage: 28, color: "#ff547b", reward: 20 }
};
const dashDuration = .21;
const ultimateCost = 30, ultimateSpeed = 2580;
const shieldCapacity = 8, shieldCooldown = 50;
const leftEdge = 17, rightEdge = W - 17, ceiling = 73;
const comboWindow = 1.65, electric = "#78efff", beamHold = 5;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let p, enemies, shots, particles, impacts, effects, bolts, plan, wave, coins, clock, spawnIn, nextWave, banner, firstSide, combo, healthCoin, nextHealthCoin, nextEnemyId;
let state = "playing", keys = new Set(), taps = new Set();
const held = code => keys.has(code);
const active = code => held(code) || taps.has(code);
function reset() {
  p = { x: W / 2, y: floor, vy: 0, face: 1, hp: 100, ground: true, inv: 0,
    shot: 0, strike: 0, dash: 0, dashWait: 0, action: "", anim: 0, moving: false,
    vx: 0, jumpBuffer: 0, coyote: 0, dashUp: false, nextTrail: 0, charge: 0, superDash: null,
    shieldHits: 0, shieldReadyAt: 0, beamChargeTime: 0, beamFired: false };
  enemies = [];
  nextEnemyId = 1;
  shots = [];
  particles = [];
  impacts = [];
  effects = [];
  combo = { count: 0, last: "", until: 0 };
  bolts = [];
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
}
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
    return;
  }
  p.hp = Math.max(0, p.hp - amount);
  p.inv = .68;
  combo.until = 0;
  spark(p.x, p.y - 36, "#ff7495");
  effect("burst", p.x, p.y - 38, "#ff7495", .25);
  impact(p.x, p.y - 78, "¡ZAS!", "#ff7495");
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
  enemies.push({ ...spec, id: nextEnemyId++, speed: spec.speed * (1 + Math.min(.55, (wave - 1) * .055)),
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
  }
  if (move && !p.dash && !p.superDash) p.face = move;
  if (!p.superDash && p.charge === ultimateCost && taps.has("KeyQ")) {
    const up = active("KeyW");
    p.superDash = { up, to: up ? ceiling : p.face > 0 ? rightEdge : leftEdge, trail: 0 };
    p.charge = 0;
    p.dash = p.vy = p.jumpBuffer = p.coyote = p.anim = 0;
    p.action = "";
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
function update(dt, predicting) {
  clock += dt;
  banner -= dt;
  const previousX = p.x, previousY = p.y;
  playerStep(dt);
  updateHealthCoin(previousX, previousY);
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
  if (p.hp <= 0) {
    if (!predicting) state = "over";
  }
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
}

function snapshot() {
  return { p, enemies, shots: shots.map(shot => ({ ...shot, pierced: shot.pierced ? [...shot.pierced].map(enemy => enemies.indexOf(enemy)).filter(index => index >= 0) : null })), particles, impacts, effects, bolts, plan, wave, coins, clock, spawnIn, nextWave, banner, firstSide, combo, healthCoin, nextHealthCoin, nextEnemyId, state };
}
function load(saved) {
  ({ p, enemies, particles, impacts, effects, bolts, plan, wave, coins, clock, spawnIn, nextWave, banner, firstSide, combo, healthCoin, nextHealthCoin, state } = saved);
  nextEnemyId = saved.nextEnemyId || 1;
  for (const enemy of enemies) {
    if (enemy.id == null) enemy.id = nextEnemyId++;
    else nextEnemyId = Math.max(nextEnemyId, enemy.id + 1);
  }
  shots = saved.shots.map(shot => ({ ...shot, pierced: shot.pierced ? new Set(shot.pierced.map(index => enemies[index])) : null }));
}
if (saved) load(saved);
else reset();
return {
  snapshot,
  isPlaying: () => state === "playing",
  step(dt, heldKeys, pressedKeys, predicting = false) {
    if (state !== "playing") return;
    keys = new Set(heldKeys);
    taps = new Set(pressedKeys);
    update(dt, predicting);
  }
};
}
if (typeof module !== "undefined" && module.exports) module.exports = { createSimulation };
else root.SparkSimulation = { createSimulation };
})(typeof globalThis !== "undefined" ? globalThis : this);
