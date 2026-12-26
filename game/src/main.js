// Emberfall Archipelago — game loop and systems: movement with weight,
// camera, sword combat, sailing, gliding, quests, weather and the day cycle.
// Cross the archipelago on foot, by boat and on the wind; light five lanterns.
import { LANDMARKS, ROADS, WORLD, ENEMY_TYPES } from './world-data.js';
import { heightAt } from './terrain.js';
import { scatterProps, makePickups, makeNpcs, makeEnemies, updateNpcs, updateEnemies } from './entities.js';
import { currentQuest, onTalkToNpc, onPickup, onSlay, onRing, gainXp, craftTonic, drinkTonic, completeQuest } from './quests.js';
import { renderWorld, makeCamera, cameraBasis, HOUSES, VIEW_W, VIEW_H } from './render3d.js';
import { drawHud, drawTitle, drawVictory, titleButtons, mapClickToLandmark, buildMapCanvas } from './hud.js';
import { initAudio, sfx, updateMusic, toggleMute } from './audio.js';
import { saveGame, loadGame, clearSave, hasSave } from './save.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

function lanternPostsAlongRoads() {
  const posts = [];
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.floor(len / 85);
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        const x = ax + (bx - ax) * t + 9, z = az + (bz - az) * t + 6;
        const y = heightAt(x, z);
        if (y > 1.2) posts.push({ x, z, y });
      }
    }
  }
  return posts;
}

function freshState() {
  return {
    mode: 'title', time: 0, timeOfDay: 9.4, playSeconds: 0,
    player: {
      x: WORLD.start.x, z: WORLD.start.z, y: heightAt(WORLD.start.x, WORLD.start.z),
      heading: WORLD.start.heading, hp: 100, maxHp: 100, stamina: 100,
      level: 1, xp: 0, gold: 35, sword: 6, vy: 0, moving: false,
      walkPhase: 0, swingT: 0, attackCd: 0, hurtCd: 0,
    },
    boat: { x: 218, z: 308, y: WORLD.seaLevel, heading: 1.35, speed: 0 },
    props: scatterProps(), pickups: makePickups(), npcs: makeNpcs(), enemies: makeEnemies(),
    lanternPosts: lanternPostsAlongRoads(),
    skyRings: [
      { x: -60, y: heightAt(-60, -330) + 34, z: -330, done: false },
      { x: 30, y: heightAt(30, -360) + 40, z: -360, done: false },
      { x: 130, y: heightAt(130, -395) + 36, z: -395, done: false },
      { x: 225, y: heightAt(225, -420) + 32, z: -420, done: false },
    ],
    particles: [], floatTexts: [], toasts: [],
    questIndex: 0, questProgress: 0, questTarget: null,
    inventory: { potion: 1 }, hasGlider: false, wardenDefeated: false,
    discovered: new Set(['village']), litLanterns: new Set(['village']),
    sailing: false, gliding: false, dialogue: null, interactPrompt: null,
    showMap: false, showBag: false, showHow: false,
    weather: 'clear', weatherT: 70, hurtFlash: 0, saveT: 8,
    mouse: { x: 0, y: 0, down: false, dragX: 0, dragY: 0, moved: 0 },
  };
}

const state = freshState();
const cam = makeCamera();
cam.yaw = state.player.heading;
buildMapCanvas();

function announce(text, sound) {
  state.toasts.push({ text, life: 4.6 });
  if (sound) sfx(sound);
}

function syncLitLanterns() {
  if (state.questIndex >= 2) state.litLanterns.add('forest');
  if (state.questIndex >= 4) state.litLanterns.add('lighthouse');
  if (state.questIndex >= 5) state.litLanterns.add('shrine');
  if (state.questIndex >= 6) state.litLanterns.add('greatlantern');
}

function refreshQuestTarget() {
  const q = currentQuest(state);
  state.questTarget = q ? q.target : null;
  syncLitLanterns();
}
refreshQuestTarget();

function burst(x, y, z, color, count = 14, speed = 9) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x, y, z, vx: Math.cos(a) * v, vy: 4 + Math.random() * 8, vz: Math.sin(a) * v,
      life: 0.7 + Math.random() * 0.6, maxLife: 1.2, color, size: 0.55 + Math.random() * 0.7,
    });
  }
}

function floatText(x, y, z, text, color = '#ffffff') {
  state.floatTexts.push({ x, y, z, text, color, life: 1.25 });
}

function applySave(saved) {
  const p = state.player;
  p.x = saved.x; p.z = saved.z; p.y = heightAt(p.x, p.z);
  p.hp = saved.hp; p.level = saved.level; p.xp = saved.xp; p.gold = saved.gold;
  p.maxHp = 100 + (p.level - 1) * 12; p.sword = 6 + (p.level - 1) * 3;
  state.questIndex = saved.quest; state.questProgress = saved.progress || 0;
  state.inventory = saved.inventory || { potion: 1 };
  state.discovered = new Set(saved.discovered || ['village']);
  state.litLanterns = new Set(saved.lit || ['village']);
  state.hasGlider = !!saved.glider;
  state.timeOfDay = saved.timeOfDay ?? 9.4;
  state.playSeconds = saved.playSeconds || 0;
  if (state.questIndex >= 6) state.wardenDefeated = true;
  refreshQuestTarget();
}

function startGame(fromSave) {
  initAudio();
  if (fromSave) {
    const saved = loadGame();
    if (saved) applySave(saved);
  }
  state.mode = 'play';
  cam.yaw = state.player.heading;
  announce(fromSave ? 'Welcome back, Lantern-bearer.' : 'Elder Mira waits by the village lantern. Follow the golden route!', 'quest');
}

// ---- Input ----
const keys = new Set();
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'tab'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  initAudio();
  if (state.mode === 'title') {
    if (k === 'enter') startGame(hasSave());
    if (k === 'escape') state.showHow = false;
    return;
  }
  if (state.mode === 'victory') {
    if (k === 'enter') state.mode = 'play';
    return;
  }
  if (k === 'escape' || k === 'p') {
    if (state.showMap) state.showMap = false;
    else if (state.showBag) state.showBag = false;
    else state.mode = state.mode === 'pause' ? 'play' : 'pause';
    return;
  }
  if (state.mode !== 'play') return;
  if (k === 'm') { state.showMap = !state.showMap; state.showBag = false; }
  if (k === 'i' || k === 'tab') { state.showBag = !state.showBag; state.showMap = false; }
  if (k === 'f') interact();
  if (k === 'q') { const msg = drinkTonic(state); if (msg) { announce(msg, 'craft'); burst(state.player.x, state.player.y + 7, state.player.z, '#ff8fab', 12, 5); } }
  if (k === 'c') announce(craftTonic(state), 'craft');
  if (k === 'n') announce(toggleMute() ? 'Sound off (N).' : 'Sound on (N).');
  if (k === ' ') tryJumpOrGlide();
});

addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return [(e.clientX - rect.left) / rect.width * VIEW_W, (e.clientY - rect.top) / rect.height * VIEW_H];
}

canvas.addEventListener('mousedown', (e) => {
  initAudio();
  const [mx, my] = canvasPos(e);
  state.mouse.x = mx; state.mouse.y = my;
  state.mouse.down = true; state.mouse.moved = 0;
  state.mouse.dragX = mx; state.mouse.dragY = my;
});
addEventListener('mousemove', (e) => {
  const [mx, my] = canvasPos(e);
  if (state.mouse.down && state.mode === 'play' && !state.showMap) {
    const dx = mx - state.mouse.dragX, dy = my - state.mouse.dragY;
    state.mouse.moved += Math.abs(dx) + Math.abs(dy);
    cam.yaw -= dx * 0.0052;
    cam.pitch = Math.max(-0.95, Math.min(0.42, cam.pitch - dy * 0.0042));
  }
  state.mouse.x = mx; state.mouse.y = my;
  state.mouse.dragX = mx; state.mouse.dragY = my;
});
addEventListener('mouseup', (e) => {
  const wasDrag = state.mouse.moved > 7;
  state.mouse.down = false;
  const [mx, my] = canvasPos(e);
  if (state.mode === 'title') {
    if (state.showHow) { state.showHow = false; return; }
    for (const b of titleButtons(hasSave())) {
      if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
        if (b.id === 'play') startGame(hasSave());
        else if (b.id === 'new') { clearSave(); Object.assign(state, freshState()); refreshQuestTarget(); startGame(false); }
        else if (b.id === 'how') state.showHow = true;
      }
    }
    return;
  }
  if (state.mode !== 'play' || wasDrag) return;
  if (state.showMap) {
    const lm = mapClickToLandmark(state, mx, my);
    if (lm) fastTravel(lm);
    return;
  }
  if (state.dialogue) { advanceDialogue(); return; }
  swingSword();
});
canvas.addEventListener('wheel', (e) => {
  cam.dist = Math.max(24, Math.min(86, cam.dist + Math.sign(e.deltaY) * 5));
}, { passive: true });

function fastTravel(lm) {
  if (state.player.gold < 10) { announce('Fast travel costs 10 gold — the ferryman is firm.'); return; }
  state.player.gold -= 10;
  state.sailing = false; state.gliding = false;
  state.player.x = lm.x + 14; state.player.z = lm.z + 14;
  state.player.y = heightAt(state.player.x, state.player.z);
  state.player.vy = 0;
  state.showMap = false;
  burst(state.player.x, state.player.y + 7, state.player.z, '#ffd166', 26, 8);
  announce(`Lantern-road: arrived at ${lm.name} (-10 gold).`, 'ring');
  saveGame(state);
}

function tryJumpOrGlide() {
  const p = state.player;
  if (state.sailing || state.dialogue || state.showMap || state.showBag) return;
  const ground = Math.max(heightAt(p.x, p.z), WORLD.seaLevel - 1.6);
  if (p.y <= ground + 0.6) {
    p.vy = 17.5;
    burst(p.x, p.y + 1, p.z, '#cfe8d8', 6, 4);
  } else if (state.hasGlider && p.vy < 3) {
    state.gliding = !state.gliding;
    if (state.gliding) announce('Glider out — steer with A/D, Space to fold.', 'ring');
  } else if (!state.hasGlider && p.vy < 0) {
    announce('A glider would help here… finish quest 3 to earn one.');
  }
}

function swingSword() {
  const p = state.player;
  if (state.sailing || p.attackCd > 0 || state.showMap || state.showBag) return;
  p.attackCd = 0.38; p.swingT = 0.32;
  sfx('swing');
  let hitAny = false;
  for (const e of state.enemies) {
    if (e.dead) continue;
    const dx = e.x - p.x, dz = e.z - p.z;
    const dist = Math.hypot(dx, dz);
    const reach = e.type === 'warden' ? 15 : 12.5;
    if (dist > reach) continue;
    const ang = Math.atan2(dx, dz);
    let rel = ang - p.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) > 1.25) continue;
    hitAny = true;
    const dmg = Math.round(13 + p.sword + Math.random() * 7);
    e.hp -= dmg; e.hurtT = 0.28;
    e.x += Math.sin(ang) * 3.2; e.z += Math.cos(ang) * 3.2;
    burst(e.x, e.y + 5, e.z, '#ffd166', 12, 8);
    floatText(e.x, e.y + 11, e.z, `-${dmg}`, '#ffe9a8');
    if (e.hp <= 0) killEnemy(e);
  }
  if (hitAny) sfx('hit');
}

function killEnemy(e) {
  e.dead = true; e.respawnT = 75;
  const spec = ENEMY_TYPES[e.type];
  burst(e.x, e.y + 5, e.z, e.type === 'wisp' ? '#ff9a3c' : '#9b8bd4', 30, 11);
  floatText(e.x, e.y + 13, e.z, `${spec.name} defeated`, '#ffd166');
  gainXp(state, spec.xp, announce);
  const gold = e.type === 'warden' ? 120 : 6 + Math.floor(Math.random() * 10);
  state.player.gold += gold;
  announce(`${spec.name} defeated (+${spec.xp} XP, +${gold} gold).`, 'pickup');
  onSlay(state, e.type, announce);
  refreshQuestTarget();
}

function nearestInteractable() {
  const p = state.player;
  if (state.sailing) {
    return heightAt(p.x, p.z) > WORLD.seaLevel - 2.2
      ? { kind: 'dock-boat', label: 'F — step ashore' } : null;
  }
  let best = null, bestD = 17;
  for (const npc of state.npcs) {
    const d = Math.hypot(npc.x - p.x, npc.z - p.z);
    if (d < bestD) { bestD = d; best = { kind: 'npc', npc, label: `F — talk to ${npc.name}` }; }
  }
  const boatD = Math.hypot(state.boat.x - p.x, state.boat.z - p.z);
  if (boatD < 21 && boatD < bestD + 6) best = { kind: 'boat', label: 'F — board the skiff (sail with WASD)' };
  const lightD = Math.hypot(560 - p.x, 300 - p.z);
  if (lightD < 30) best = { kind: 'lighthouse', label: state.litLanterns.has('lighthouse') ? 'F — tend the Sunspire flame' : 'F — LIGHT THE SUNSPIRE ◆' };
  const greatD = Math.hypot(-540 - p.x, -450 - p.z);
  if (greatD < 34) best = { kind: 'greatlantern', label: state.wardenDefeated ? 'F — LIGHT THE GREAT LANTERN ◆' : 'The Great Lantern — the Warden bars the way' };
  const shrineD = Math.hypot(-60 - p.x, -330 - p.z);
  if (shrineD < 26) best = { kind: 'shrine', label: 'F — rest at the Sky Shrine (heal & save)' };
  return best;
}

function interact() {
  if (state.dialogue) { advanceDialogue(); return; }
  const it = nearestInteractable();
  if (!it) return;
  const p = state.player;
  if (it.kind === 'npc') {
    const npc = it.npc;
    p.heading = Math.atan2(npc.x - p.x, npc.z - p.z);
    npc.heading = Math.atan2(p.x - npc.x, p.z - npc.z);
    state.dialogue = { npcId: npc.id, name: npc.name, role: npc.role, line: npc.lines[npc.lineIndex % npc.lines.length] };
    npc.lineIndex += 1;
    sfx('talk');
    onTalkToNpc(state, npc.id, announce);
    refreshQuestTarget();
  } else if (it.kind === 'boat') {
    state.sailing = true;
    announce('Aboard! W/S sail, A/D steer, F to step ashore near land.', 'splash');
  } else if (it.kind === 'dock-boat') {
    const ground = heightAt(p.x, p.z);
    if (ground > WORLD.seaLevel - 2.2) {
      state.sailing = false;
      p.x += Math.sin(state.boat.heading + Math.PI / 2) * 8;
      p.z += Math.cos(state.boat.heading + Math.PI / 2) * 8;
      p.y = Math.max(heightAt(p.x, p.z), WORLD.seaLevel);
      announce('Ashore. The skiff waits where you left her.', 'splash');
    } else announce('Too deep to step ashore — sail closer to land.');
  } else if (it.kind === 'lighthouse') {
    const q = currentQuest(state);
    if (q && q.kind === 'interact' && q.landmark === 'lighthouse') {
      completeQuest(state, announce);
      refreshQuestTarget();
      burst(560, heightAt(560, 300) + 60, 300, '#ffd166', 60, 16);
    } else announce('The Sunspire flame stands tall over Tideglass Bay.', 'ring');
    state.litLanterns.add('lighthouse');
    saveGame(state);
  } else if (it.kind === 'greatlantern') {
    if (!state.wardenDefeated) { announce('The Ember Warden bars the summit. Defeat it first!'); return; }
    const q = currentQuest(state);
    state.litLanterns.add('greatlantern');
    burst(-540, heightAt(-540, -450) + 22, -450, '#ffb03a', 90, 18);
    if (q && q.kind === 'boss') {
      completeQuest(state, announce);
      refreshQuestTarget();
      state.mode = 'victory';
    } else announce('The Great Lantern burns over Emberfall.', 'quest');
    saveGame(state);
  } else if (it.kind === 'shrine') {
    p.hp = p.maxHp; p.stamina = 100;
    burst(p.x, p.y + 8, p.z, '#7fd4c1', 30, 7);
    announce('Rested at the Sky Shrine. Health restored, game saved.', 'craft');
    saveGame(state);
  }
}

function advanceDialogue() {
  state.dialogue = null;
}

// ---- Simulation ----
function hurtPlayer(dmg, from) {
  const p = state.player;
  if (p.hurtCd > 0 || state.sailing) return;
  p.hurtCd = 0.55;
  p.hp -= dmg;
  state.hurtFlash = 1;
  sfx('hurt');
  burst(p.x, p.y + 7, p.z, '#ff6b5a', 12, 7);
  floatText(p.x, p.y + 13, p.z, `-${dmg}`, '#ff9a8a');
  if (from) {
    p.x += Math.sin(from.heading) * 2.4;
    p.z += Math.cos(from.heading) * 2.4;
  }
  if (p.hp <= 0) {
    p.hp = p.maxHp; p.gold = Math.max(0, p.gold - 10);
    p.x = WORLD.start.x; p.z = WORLD.start.z; p.y = heightAt(p.x, p.z); p.vy = 0;
    state.gliding = false;
    announce('You wake by the village lantern, singed but alive (-10 gold).', 'quest');
    saveGame(state);
  }
}

function updatePlayer(dt) {
  const p = state.player;
  p.attackCd = Math.max(0, p.attackCd - dt);
  p.swingT = Math.max(0, p.swingT - dt);
  p.hurtCd = Math.max(0, p.hurtCd - dt);
  if (state.dialogue || state.showMap || state.showBag) { p.moving = false; return; }

  if (state.sailing) {
    const b = state.boat;
    const thrust = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 0.55 : 0);
    const steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
    b.speed += (thrust * 46 - b.speed) * Math.min(1, dt * (thrust ? 0.7 : 0.45));
    b.heading += steer * dt * 0.85 * Math.min(1, Math.abs(b.speed) / 18 + 0.25);
    const nx = b.x + Math.sin(b.heading) * b.speed * dt;
    const nz = b.z + Math.cos(b.heading) * b.speed * dt;
    if (heightAt(nx, nz) < WORLD.seaLevel + 0.55) { b.x = nx; b.z = nz; }
    else { b.speed *= 0.35; if (Math.abs(b.speed) > 4) announce('Shallows! The keel scrapes — steer for deep water.'); }
    b.x = Math.max(-WORLD.bounds, Math.min(WORLD.bounds, b.x));
    b.z = Math.max(-WORLD.bounds, Math.min(WORLD.bounds, b.z));
    b.y = WORLD.seaLevel + Math.sin(state.time * 1.7) * 0.22;
    p.x = b.x; p.z = b.z; p.y = b.y + 1.2; p.heading = b.heading;
    p.moving = Math.abs(b.speed) > 3;
    if (p.moving && Math.random() < dt * 14) {
      burst(b.x - Math.sin(b.heading) * 12, WORLD.seaLevel + 0.7, b.z - Math.cos(b.heading) * 12, '#dff4ff', 2, 3.5);
    }
    cam.yaw += ((b.heading - cam.yaw + Math.PI * 3) % (Math.PI * 2) - Math.PI) * dt * 0.55;
    return;
  }

  const iz = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  const ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const groundH = heightAt(p.x, p.z);
  const inWater = groundH < WORLD.seaLevel - 0.8 && p.y <= WORLD.seaLevel + 0.4;
  const sprinting = keys.has('shift') && p.stamina > 1 && iz !== 0;
  if (sprinting) p.stamina = Math.max(0, p.stamina - dt * 26);
  else p.stamina = Math.min(100, p.stamina + dt * 17);

  let mx = 0, mz = 0;
  if (state.gliding) {
    const steer = (keys.has('a') ? 1 : 0) - (keys.has('d') ? 1 : 0);
    p.heading += steer * dt * 1.15;
    cam.yaw += ((p.heading - cam.yaw + Math.PI * 3) % (Math.PI * 2) - Math.PI) * dt * 1.6;
    mx = Math.sin(p.heading); mz = Math.cos(p.heading);
    p.x += mx * 37 * dt; p.z += mz * 37 * dt;
    p.vy = Math.max(p.vy - dt * 22, -4.6);
    p.moving = true;
    if (Math.random() < dt * 10) burst(p.x, p.y + 4, p.z, '#ffffff', 1, 1.6);
  } else if (ix !== 0 || iz !== 0) {
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    const rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
    mx = fx * iz + rx * ix; mz = fz * iz + rz * ix;
    const len = Math.hypot(mx, mz) || 1;
    mx /= len; mz /= len;
    const targetHeading = Math.atan2(mx, mz);
    let rel = targetHeading - p.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    p.heading += rel * Math.min(1, dt * 11);
    const uphill = Math.max(0, heightAt(p.x + mx * 8, p.z + mz * 8) - groundH);
    let speed = sprinting ? 34 : 21.5;
    if (inWater) speed *= 0.42;
    speed *= Math.max(0.45, 1 - uphill * 0.16);
    p.x += mx * speed * dt;
    p.z += mz * speed * dt;
    p.walkPhase += dt * (sprinting ? 13 : 9.5);
    p.moving = true;
    if (inWater && Math.random() < dt * 8) burst(p.x, WORLD.seaLevel + 0.6, p.z, '#bfe8ff', 2, 3);
  } else {
    p.moving = false;
  }

  // House walls are solid; the world edge is a polite current.
  for (const house of HOUSES) {
    const dx = p.x - house.x, dz = p.z - house.z;
    const d = Math.hypot(dx, dz), minD = Math.max(house.w, house.d) * 0.62;
    if (d < minD && d > 0.01 && p.y < heightAt(house.x, house.z) + house.h) {
      p.x = house.x + dx / d * minD;
      p.z = house.z + dz / d * minD;
    }
  }
  p.x = Math.max(-WORLD.bounds, Math.min(WORLD.bounds, p.x));
  p.z = Math.max(-WORLD.bounds, Math.min(WORLD.bounds, p.z));

  // Gravity, ground, swimming surface.
  const floor = Math.max(heightAt(p.x, p.z), WORLD.seaLevel - 1.7);
  p.vy -= 46 * dt;
  p.y += p.vy * dt;
  if (p.y <= floor) {
    if (p.vy < -26 && !state.gliding) {
      hurtPlayer(Math.round((-p.vy - 24) * 0.9), null);
      announce('Hard landing! Glide (Space mid-air) to fall soft.');
    }
    p.y = floor; p.vy = 0; state.gliding = false;
  }
}

function updateWorld(dt) {
  state.time += dt;
  if (state.mode === 'play') {
    state.playSeconds += dt;
    state.timeOfDay = (state.timeOfDay + dt / 20) % 24; // a full day in 8 minutes
    state.saveT -= dt;
    if (state.saveT <= 0) { state.saveT = 10; saveGame(state); }
    state.weatherT -= dt;
    if (state.weatherT <= 0) {
      state.weather = state.weather === 'rain' ? 'clear' : (Math.random() < 0.4 ? 'rain' : 'clear');
      state.weatherT = state.weather === 'rain' ? 26 : 80 + Math.random() * 60;
      if (state.weather === 'rain') announce('Rain sweeps in off Tideglass Bay.');
    }
  }
  updateNpcs(state.npcs, dt, state.time);
  if (state.mode === 'play') updateEnemies(state.enemies, state.player, dt, hurtPlayer);

  for (const pt of state.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= 13 * dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  for (const ft of state.floatTexts) { ft.life -= dt; ft.y += dt * 5.5; }
  state.floatTexts = state.floatTexts.filter((ft) => ft.life > 0);
  for (const toast of state.toasts) toast.life -= dt;
  state.toasts = state.toasts.filter((t) => t.life > 0);
  state.hurtFlash = Math.max(0, state.hurtFlash - dt * 2.2);

  if (state.mode !== 'play') return;
  const p = state.player;

  // Pickups.
  for (const pk of state.pickups) {
    if (pk.taken) continue;
    if (Math.hypot(pk.x - p.x, pk.z - p.z) < 7.5 && Math.abs(pk.y - p.y) < 9) {
      pk.taken = true;
      burst(pk.x, pk.y + 4, pk.z, '#ffd166', 16, 7);
      const names = { shard: 'Ember Shard ◆', herb: 'Moon-herb ❀', coin: 'Old Coin ● (+8 gold)' };
      if (pk.item === 'coin') p.gold += 8;
      floatText(pk.x, pk.y + 9, pk.z, names[pk.item] || pk.item, '#ffe9a8');
      sfx('pickup');
      onPickup(state, pk.item, announce);
      refreshQuestTarget();
    }
  }

  // Discovery: naming a place is its own reward.
  for (const lm of LANDMARKS) {
    if (state.discovered.has(lm.id)) continue;
    if (Math.hypot(lm.x - p.x, lm.z - p.z) < 135) {
      state.discovered.add(lm.id);
      announce(`Discovered: ${lm.name} ${lm.icon}  (+15 XP)`, 'ring');
      gainXp(state, 15, announce);
    }
  }

  // Sky rings.
  for (const ring of state.skyRings) {
    if (ring.done) continue;
    const d = Math.hypot(ring.x - p.x, ring.y - (p.y + 6), ring.z - p.z);
    if (d < 13.5 && (state.gliding || p.vy !== 0)) {
      ring.done = true;
      burst(ring.x, ring.y, ring.z, '#ffd166', 34, 10);
      floatText(ring.x, ring.y + 8, ring.z, 'SKY RING!', '#ffd166');
      sfx('ring');
      gainXp(state, 25, announce);
      onRing(state, announce);
      refreshQuestTarget();
    }
  }

  const it = nearestInteractable();
  state.interactPrompt = state.dialogue || state.showMap || state.showBag ? null : (it ? it.label : null);
  updateMusic(dt, state.timeOfDay > 19 || state.timeOfDay < 5.5);
}

function updateCamera(dt) {
  const p = state.player;
  if (state.mode === 'title') {
    const a = state.time * 0.045 + 2.2;
    const tx = -190, tz = 90;
    cam.eye = [tx + Math.sin(a) * 210, 86 + Math.sin(state.time * 0.11) * 14, tz + Math.cos(a) * 210];
    cam.yaw = Math.atan2(tx - cam.eye[0], tz - cam.eye[2]);
    cam.pitch = -0.24;
    p.x = -196; p.z = 150; p.y = heightAt(p.x, p.z); p.heading = 2.6; p.moving = false;
    return;
  }
  const basis = cameraBasis(cam);
  const target = [p.x, p.y + 9.5, p.z];
  const desired = [
    target[0] - basis.f[0] * cam.dist,
    target[1] - basis.f[1] * cam.dist,
    target[2] - basis.f[2] * cam.dist,
  ];
  const floorY = Math.max(heightAt(desired[0], desired[2]), WORLD.seaLevel) + 4.5;
  desired[1] = Math.max(desired[1], floorY);
  const k = shotMode ? 1 : Math.min(1, dt * 7);
  cam.eye = cam.eye.map((v, i) => v + (desired[i] - v) * k);
}

// ---- Screenshot presets: real game states, staged for the cover sheet ----
function applyShotPreset(name) {
  const p = state.player;
  state.mode = 'play';
  state.discovered = new Set(LANDMARKS.map((l) => l.id));
  if (name === 'vista') {
    state.questIndex = 3; state.inventory = { potion: 2, shard: 5, herb: 3 };
    state.hasGlider = true; state.timeOfDay = 16.9;
    p.x = 34; p.z = 244; p.y = heightAt(p.x, p.z);
    p.heading = Math.atan2(560 - p.x, 300 - p.z);
    p.level = 4; p.gold = 186; p.hp = 112; p.maxHp = 136;
    state.boat.x = 232; state.boat.z = 314; state.boat.heading = 1.2;
    cam.yaw = p.heading - 0.18; cam.pitch = -0.2; cam.dist = 46;
  } else if (name === 'map') {
    state.questIndex = 3; state.inventory = { potion: 2, shard: 5, herb: 3 };
    state.hasGlider = true; state.timeOfDay = 11;
    p.x = -150; p.z = 150; p.y = heightAt(p.x, p.z); p.heading = 1.4;
    state.showMap = true;
    cam.yaw = p.heading; cam.pitch = -0.3; cam.dist = 50;
  } else if (name === 'village') {
    state.questIndex = 1; state.questProgress = 2;
    state.inventory = { potion: 2, shard: 2, herb: 4 };
    state.timeOfDay = 17.9;
    p.x = -188; p.z = 162; p.y = heightAt(p.x, p.z);
    p.heading = Math.atan2(-186 - p.x, 104 - p.z);
    state.dialogue = { npcId: 'mira', name: 'Elder Mira', role: 'Keeper of Lanterns',
      line: 'Gather ember shards in the Whisperwood, then light the Sunspire across the bay.' };
    cam.yaw = p.heading - 0.34; cam.pitch = -0.17; cam.dist = 42;
  } else if (name === 'sail') {
    state.questIndex = 3; state.inventory = { potion: 2, shard: 5, herb: 2 };
    state.hasGlider = true; state.timeOfDay = 18.55;
    state.sailing = true;
    state.boat.x = 300; state.boat.z = 300; state.boat.heading = Math.atan2(560 - 300, 300 - 300);
    state.boat.speed = 30;
    p.x = state.boat.x; p.z = state.boat.z; p.y = WORLD.seaLevel + 1.2; p.heading = state.boat.heading;
    p.level = 4; p.gold = 210;
    cam.yaw = p.heading + 0.42; cam.pitch = -0.14; cam.dist = 58;
  }
  refreshQuestTarget();
  updateCamera(1);
}
if (shotMode) applyShotPreset(shotMode);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.mode === 'play') updatePlayer(dt);
  if (state.mode !== 'pause') updateWorld(dt);
  updateCamera(dt);
  renderWorld(ctx, state, cam);
  if (state.mode === 'title') {
    drawTitle(ctx, state, hasSave());
    if (state.showHow) { state.mode = 'pause'; drawHud(ctx, state, cam.yaw); state.mode = 'title'; }
  } else {
    drawHud(ctx, state, cam.yaw);
    if (state.mode === 'victory') drawVictory(ctx, state);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
