"use strict";

const get = id => document.getElementById(id);
const canvas = get("game");
let ctx = canvas.getContext("2d");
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
let state = "menu", p, enemies, shots, particles, impacts, effects, bolts, wave, coins, clock, nextWave, banner;
const dashDuration = .21;
const ultimateCost = 30;
const shieldCapacity = 8, shieldCooldown = 50;
const comboWindow = 1.65, electric = "#78efff";
const beamHold = 5;
let combo;
let healthCoin;
let online = false, earnedCoins = 0, onlineGame = null, networkTimer = null, inFlight = null;
const networkFrames = [];
let predictionFrames = null;
const playerCorrection = { x: 0, y: 0 };
let enemyCorrections = new Map();
let displayedHp = null;

let simulation;
function syncSimulation(authoritative = false) {
  const snapshot = simulation.snapshot();
  ({ p, enemies, shots, particles, impacts, effects, bolts, wave, coins, clock, nextWave, banner, combo, healthCoin } = snapshot);
  if (snapshot.state === "over" && (authoritative || !online) && state !== "menu" && state !== "over") switchState("over");
}
function reset() {
  playerCorrection.x = playerCorrection.y = 0;
  enemyCorrections.clear();
  simulation = SparkSimulation.createSimulation();
  syncSimulation();
  centerCamera(1);
  updateHUD();
}
function updateHUD() {
  if (displayedHp !== p.hp) {
    displayedHp = p.hp;
    get("hp").textContent = p.hp + " / 100";
    for (const [index, heart] of heartIcons.entries()) {
      const fill = clamp((p.hp - index * 20) * 5, 0, 100);
      heart.style.setProperty("--fill", fill + "%");
      heart.toggleAttribute("data-full", fill > 0);
    }
    hearts.toggleAttribute("data-low", p.hp <= 30);
  }
  setText("wave", String(wave).padStart(2, "0"));
  setText("coins", online ? earnedCoins : coins);
  setText("coins-label", online ? (state === "over" ? "ACREDITADAS" : "POR ACREDITAR") : "MONEDAS DE PARTIDA");
  updateUltimateHUD();
  updateShieldHUD();
}
function setText(id, value) {
  const element = get(id), text = String(value);
  if (element.textContent !== text) element.textContent = text;
}
function updateUltimateHUD() {
  const ready = p.charge === ultimateCost;
  setText("charge", ready ? "LISTA" : p.charge + " / " + ultimateCost);
  if (get("charge-bar").value !== p.charge) get("charge-bar").value = p.charge;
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
  get("guest-start").hidden = next === "paused";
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
    const total = online ? earnedCoins : coins;
    get("caption").textContent = "Oleada " + wave + " · " + total +
      (online ? " OmegaCoins acreditadas" : " monedas de partida (no acreditadas)");
    get("start").textContent = "Jugar de nuevo";
  }
  get("start").focus();
}
function clearInput() {
  keys.clear();
  taps.clear();
  networkFrames.length = 0;
  fingers.clear();
  mouseAttacks.clear();
  p.beamChargeTime = 0;
  p.beamFired = false;
  for (const button of input) button.removeAttribute("data-held");
  resetJoystick();
}
async function gameRequest(action, input) {
  const response = await fetch("/api/sparkman/" + action, {
    method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input)
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || "No se pudo conectar con el servidor.");
    error.status = response.status;
    throw error;
  }
  return result;
}
function applyServerGame(result, frames = []) {
  const wasOver = state === "over";
  const smooth = state === "playing" && result.state.state === "playing";
  const oldPlayer = smooth ? { x: p.x + playerCorrection.x, y: p.y + playerCorrection.y } : null;
  const oldEnemies = new Map();
  if (smooth) for (const enemy of enemies) {
    const offset = enemyCorrections.get(enemy.id) || { x: 0, y: 0 };
    oldEnemies.set(enemy.id, { x: enemy.x + offset.x, y: enemy.y + offset.y });
  }
  onlineGame = result;
  earnedCoins = result.state.coins;
  simulation = SparkSimulation.createSimulation(structuredClone(result.state));
  if (smooth) for (const frame of frames) simulation.step(frame.dt, frame.held, frame.pressed, true);
  syncSimulation(result.state.state === "over");
  playerCorrection.x = oldPlayer ? clamp(oldPlayer.x - p.x, -120, 120) : 0;
  playerCorrection.y = oldPlayer ? clamp(oldPlayer.y - p.y, -120, 120) : 0;
  enemyCorrections = new Map();
  if (smooth) for (const enemy of enemies) {
    const previous = oldEnemies.get(enemy.id);
    if (previous) enemyCorrections.set(enemy.id, {
      x: clamp(previous.x - enemy.x, -120, 120),
      y: clamp(previous.y - enemy.y, -120, 120)
    });
  }
  updateHUD();
  if (!wasOver && state === "over") window.dispatchEvent(new Event("spark-wallet-updated"));
}
async function sendStep(input) {
  try {
    return await gameRequest("step", input);
  } catch (error) {
    if (error.status) throw error;
    await new Promise(resolve => setTimeout(resolve, 300));
    return gameRequest("step", input);
  }
}
async function pollGame() {
  if (!online || state !== "playing") return;
  const sentAt = performance.now();
  const input = {
    version: 2, gameId: onlineGame.gameId, revision: onlineGame.revision, requestId: crypto.randomUUID(),
    held: [...controlCodes].filter(held), pressed: [], frames: networkFrames.splice(0)
  };
  predictionFrames = [];
  inFlight = sendStep(input);
  try {
    const result = await inFlight;
    applyServerGame(result, predictionFrames);
  } catch (error) {
    if (state === "playing") switchState("paused");
    get("game-status").textContent = "Error al guardar la partida: " + error.message;
  } finally {
    inFlight = null;
    predictionFrames = null;
    if (online && state === "playing") networkTimer = setTimeout(pollGame, Math.max(0, 120 - (performance.now() - sentAt)));
  }
}
get("start").addEventListener("click", async () => {
  const resume = state === "paused";
  get("start").disabled = true;
  get("guest-start").disabled = true;
  get("game-status").textContent = "Conectando...";
  try {
    if (resume && !online) {
      get("game-status").textContent = "Modo invitado: inicia sesión antes de jugar para ganar OmegaCoins.";
      switchState("playing");
      return;
    }
    if (inFlight) {
      try { await inFlight; } catch (error) { console.error("No se pudo completar la última actualización:", error.message); }
    }
    if (resume && state === "over") return;
    try {
      const result = await gameRequest("start", { version: 2 });
      const recoveredFinishedGame = resume && online && onlineGame && result.gameId !== onlineGame.gameId;
      online = true;
      earnedCoins = result.state.coins;
      applyServerGame(result);
      if (recoveredFinishedGame) window.dispatchEvent(new Event("spark-wallet-updated"));
      get("game-status").textContent = "Partida conectada: las recompensas se acreditan al finalizar.";
    } catch (error) {
      if (error.status !== 401 || (resume && online)) throw error;
      online = false;
      onlineGame = null;
      if (!resume) reset();
      get("game-status").textContent = "Modo invitado: inicia sesión antes de jugar para ganar OmegaCoins.";
    }
    switchState("playing");
    if (online) pollGame();
  } catch (error) {
    get("game-status").textContent = "Error: " + error.message;
  } finally {
    get("start").disabled = false;
    get("guest-start").disabled = false;
  }
});
get("guest-start").addEventListener("click", () => {
  clearTimeout(networkTimer);
  online = false;
  onlineGame = null;
  reset();
  get("game-status").textContent = "Modo invitado: las monedas de esta partida no se acreditan.";
  switchState("playing");
});
function togglePause() {
  if (state === "playing") {
    clearTimeout(networkTimer);
    switchState("paused");
  } else if (state === "paused") get("start").click();
}
get("pause").addEventListener("click", togglePause);
window.addEventListener("keydown", event => {
  if (state !== "playing" || !controlCodes.has(event.code)) return;
  event.preventDefault();
  if (!keys.has(event.code)) recordTap(event.code);
  keys.add(event.code);
});
window.addEventListener("keyup", event => keys.delete(event.code));
window.addEventListener("blur", () => {
  if (state === "playing") togglePause();
});
function recordTap(code) {
  taps.add(code);
}
for (const button of input) {
  const code = button.dataset.key;
  button.addEventListener("pointerdown", event => {
    if (state !== "playing") return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, code);
    button.setAttribute("data-held", "");
    recordTap(code);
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
      if (!joystickKeys.has(code)) recordTap(code);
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
  recordTap(code);
});
window.addEventListener("mouseup", event => mouseAttacks.delete(mouseAttack(event.button)));
const held = code => keys.has(code) || mouseAttacks.has(code) || joystickKeys.has(code) || [...fingers.values()].includes(code);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const beamLength = Math.hypot(W, H) + 100;
function update(dt) {
  if (dt <= 0) return;
  const heldKeys = [...controlCodes].filter(held), pressedKeys = [...taps];
  if (online && state === "playing") {
    const last = networkFrames[networkFrames.length - 1];
    if (last && !pressedKeys.length && last.dt + dt <= .1 &&
        last.held.length === heldKeys.length && last.held.every((key, index) => key === heldKeys[index])) {
      last.dt += dt;
    } else {
      if (networkFrames.length === 30) networkFrames.shift();
      networkFrames.push({ dt, held: heldKeys, pressed: pressedKeys });
    }
  }
  if (predictionFrames) {
    if (predictionFrames.length === 60) predictionFrames.shift();
    predictionFrames.push({ dt, held: heldKeys, pressed: pressedKeys });
  }
  const previousX = p.x;
  simulation.step(dt, heldKeys, pressedKeys, online);
  taps.clear();
  syncSimulation();
  const fade = Math.exp(-14 * dt);
  const movement = p.x - previousX;
  const xFade = playerCorrection.x * fade;
  playerCorrection.x = playerCorrection.x * movement > 0
    ? Math.sign(playerCorrection.x) * Math.max(Math.abs(xFade), Math.abs(playerCorrection.x) - Math.abs(movement))
    : xFade;
  playerCorrection.y *= fade;
  for (const correction of enemyCorrections.values()) {
    correction.x *= fade;
    correction.y *= fade;
  }
  centerCamera(1 - Math.exp(-(p.superDash ? 38 : 7) * dt));
  updateHUD();
}
function centerCamera(follow) {
  const visibleWidth = canvas.width / camera.zoom;
  const visibleHeight = canvas.height / camera.zoom;
  camera.x += (clamp(p.x + playerCorrection.x + p.face * 25 - visibleWidth / 2, 0, W - visibleWidth) - camera.x) * follow;
  camera.y += (clamp(p.y + playerCorrection.y - 46 - visibleHeight * .65, 0, H - visibleHeight) - camera.y) * follow;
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
let backgroundCanvas;
function drawBackground() {
  if (!backgroundCanvas) {
    const cached = document.createElement("canvas");
    cached.width = W;
    cached.height = H;
    const original = ctx;
    ctx = cached.getContext("2d");
    try {
      background();
    } finally {
      ctx = original;
    }
    backgroundCanvas = cached;
  }
  ctx.drawImage(backgroundCanvas, 0, 0);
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
  drawBackground();
  if (healthCoin) drawHealthCoin();
  for (const bolt of bolts) drawBolt(bolt);
  for (const enemy of enemies) {
    const offset = enemyCorrections.get(enemy.id);
    ctx.save();
    if (offset) ctx.translate(offset.x, offset.y);
    if (enemy.beam) drawEyeBeam(enemy);
    drawEnemy(enemy);
    ctx.restore();
  }
  for (const e of effects) if (e.kind === "trail") drawCombatEffect(e);
  ctx.save();
  ctx.translate(playerCorrection.x, playerCorrection.y);
  if (p.shieldHits) drawShield();
  drawPlayer();
  drawBeamCharge();
  ctx.restore();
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
