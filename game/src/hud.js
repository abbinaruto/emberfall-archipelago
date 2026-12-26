// HUD and screens: compass, quest tracker, minimap, the full parchment map,
// inventory, dialogue, toasts, title and victory — the game's readable face.
import { LANDMARKS, REGIONS, ROADS, WORLD } from './world-data.js';
import { heightAt, terrainColor } from './terrain.js';
import { currentQuest, questObjectiveText, inventoryLines } from './quests.js';
import { VIEW_W, VIEW_H } from './render3d.js';

const FONT = 'system-ui, "Segoe UI", sans-serif';

function panel(ctx, x, y, w, h, alpha = 0.66) {
  ctx.fillStyle = `rgba(13,24,38,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(244,201,93,0.45)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.stroke();
}

function text(ctx, str, x, y, size, color, weight = 600, align = 'left') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// The map is painted once from the same height function the world is built on.
let mapCanvas = null;
export function buildMapCanvas() {
  if (mapCanvas) return mapCanvas;
  const size = 560;
  mapCanvas = document.createElement('canvas');
  mapCanvas.width = size; mapCanvas.height = size;
  const m = mapCanvas.getContext('2d');
  const cell = 4;
  for (let py = 0; py < size; py += cell) {
    for (let px = 0; px < size; px += cell) {
      const wx = (px / size - 0.5) * WORLD.bounds * 2;
      const wz = (py / size - 0.5) * WORLD.bounds * 2;
      const h = heightAt(wx, wz);
      m.fillStyle = h < WORLD.seaLevel
        ? (h < -3.4 ? '#2a6d94' : '#3f97b8')
        : terrainColor(wx, wz, h, 1.02, 0, [0, 0, 0]);
      m.fillRect(px, py, cell, cell);
    }
  }
  // Roads inked over the terrain.
  m.strokeStyle = 'rgba(122,84,44,0.85)';
  m.lineWidth = 2.4; m.lineCap = 'round';
  for (const road of ROADS) {
    m.beginPath();
    road.forEach(([x, z], i) => {
      const px = (x / (WORLD.bounds * 2) + 0.5) * size;
      const py = (z / (WORLD.bounds * 2) + 0.5) * size;
      if (i === 0) m.moveTo(px, py); else m.lineTo(px, py);
    });
    m.stroke();
  }
  return mapCanvas;
}

function worldToMap(x, z, size) {
  return [(x / (WORLD.bounds * 2) + 0.5) * size, (z / (WORLD.bounds * 2) + 0.5) * size];
}

export function drawMinimap(ctx, state) {
  const cx = VIEW_W - 112, cy = 112, R = 88;
  const map = buildMapCanvas();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
  // North-up window of the real map, centred on the player.
  const scale = 0.34; // map px per world unit
  const [px, py] = worldToMap(state.player.x, state.player.z, map.width);
  const srcR = R / scale * (map.width / (WORLD.bounds * 2));
  ctx.drawImage(map, px - srcR, py - srcR, srcR * 2, srcR * 2, cx - R, cy - R, R * 2, R * 2);
  const toMini = (x, z) => [cx + (x - state.player.x) * scale, cy + (z - state.player.z) * scale];
  // Route to the quest target.
  if (state.questTarget) {
    const [tx, ty] = toMini(state.questTarget.x, state.questTarget.z);
    ctx.strokeStyle = 'rgba(255,209,102,0.95)';
    ctx.lineWidth = 2.6; ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -state.time * 22;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.setLineDash([]);
    const clx = Math.max(cx - R + 12, Math.min(cx + R - 12, tx));
    const cly = Math.max(cy - R + 12, Math.min(cy + R - 12, ty));
    ctx.save(); ctx.translate(clx, cly); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ffd166'; ctx.fillRect(-6, -6, 12, 12);
    ctx.strokeStyle = '#7a4a10'; ctx.strokeRect(-6, -6, 12, 12);
    ctx.restore();
  }
  for (const lm of LANDMARKS) {
    if (!state.discovered.has(lm.id)) continue;
    const [lx, ly] = toMini(lm.x, lm.z);
    if (Math.hypot(lx - cx, ly - cy) > R - 8) continue;
    ctx.fillStyle = 'rgba(255,238,196,0.95)';
    ctx.font = `13px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(lm.icon, lx, ly + 4);
  }
  for (const e of state.enemies) {
    if (e.dead) continue;
    const [ex, ey] = toMini(e.x, e.z);
    if (Math.hypot(ex - cx, ey - cy) > R - 6) continue;
    ctx.fillStyle = '#ff5a4a';
    ctx.beginPath(); ctx.arc(ex, ey, 3.4, 0, 7); ctx.fill();
  }
  // Player arrow, pointing the way she faces.
  const bearing = Math.atan2(Math.sin(state.player.heading), -Math.cos(state.player.heading));
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(bearing);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#14665e'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(244,201,93,0.85)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
  ctx.strokeStyle = 'rgba(13,24,38,0.8)'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(cx, cy, R + 4, 0, 7); ctx.stroke();
  text(ctx, 'N', cx, cy - R - 12, 15, '#ffeec4', 800, 'center');
  const region = REGIONS.find((r) => Math.hypot(state.player.x - r.x, state.player.z - r.z) < r.r);
  if (region) text(ctx, region.name, cx, cy + R + 24, 14, '#ffeec4', 700, 'center');
}

export function drawCompass(ctx, state, camYaw) {
  const w = 430, x = VIEW_W / 2 - w / 2, y = 16;
  panel(ctx, x, y, w, 34, 0.5);
  const bearing = Math.atan2(Math.sin(camYaw), -Math.cos(camYaw)); // 0 = north
  const points = [[0, 'N'], [Math.PI / 4, 'NE'], [Math.PI / 2, 'E'], [3 * Math.PI / 4, 'SE'],
    [Math.PI, 'S'], [-3 * Math.PI / 4, 'SW'], [-Math.PI / 2, 'W'], [-Math.PI / 4, 'NW']];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 3, w - 8, 28, 10); ctx.clip();
  for (const [ang, label] of points) {
    let rel = ang - bearing;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) > 1.15) continue;
    const px = VIEW_W / 2 + rel / 1.15 * (w / 2 - 16);
    text(ctx, label, px, y + 23, label.length === 1 ? 16 : 12,
      label === 'N' ? '#ffd166' : '#dfeaf2', 800, 'center');
  }
  for (const lm of LANDMARKS) {
    const ang = Math.atan2(lm.x - state.player.x, -(lm.z - state.player.z));
    let rel = ang - bearing;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) > 1.15) continue;
    const px = VIEW_W / 2 + rel / 1.15 * (w / 2 - 16);
    const isQuest = state.questTarget && Math.hypot(lm.x - state.questTarget.x, lm.z - state.questTarget.z) < 30;
    text(ctx, isQuest ? '◆' : lm.icon, px, y + 13, 11, isQuest ? '#ffd166' : 'rgba(223,234,242,0.75)', 700, 'center');
  }
  ctx.restore();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(VIEW_W / 2 - 6, y + 34); ctx.lineTo(VIEW_W / 2 + 6, y + 34); ctx.lineTo(VIEW_W / 2, y + 43);
  ctx.fill();
}

export function drawHud(ctx, state, camYaw) {
  const p = state.player;
  // Vitals, top-left.
  panel(ctx, 18, 16, 288, 86);
  text(ctx, `Lv ${p.level}  Lantern-bearer`, 34, 42, 16, '#ffeec4', 800);
  text(ctx, `● ${p.gold}`, 292, 42, 15, '#ffd166', 800, 'right');
  const bar = (y, frac, color, label) => {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.roundRect(34, y, 256, 13, 6); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(34, y, Math.max(8, 256 * Math.max(0, Math.min(1, frac))), 13, 6); ctx.fill();
    text(ctx, label, 162, y + 11, 11, '#ffffff', 800, 'center');
  };
  bar(52, p.hp / p.maxHp, p.hp < 30 ? '#e4572e' : '#e8506a', `${Math.ceil(p.hp)} / ${p.maxHp} HP`);
  bar(70, p.stamina / 100, '#4fc38a', state.sailing ? 'SAILING — F to dock' : state.gliding ? 'GLIDING' : 'STAMINA');
  const xpNeed = p.level * 100;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(34, 88, 256, 5);
  ctx.fillStyle = '#b39bff';
  ctx.fillRect(34, 88, 256 * Math.min(1, p.xp / xpNeed), 5);

  // Quest tracker, left.
  const q = currentQuest(state);
  panel(ctx, 18, 114, 330, q ? 118 : 66, 0.6);
  text(ctx, q ? `MAIN QUEST ${state.questIndex + 1}/6` : 'EMBERFALL LIT', 34, 140, 12, '#ffd166', 800);
  text(ctx, q ? q.title : 'The Five Lanterns', 34, 163, 19, '#ffffff', 800);
  const objEnd = wrapText(ctx, questObjectiveText(state), 34, 186, 300, 15, '#dfeaf2');
  if (state.questTarget) {
    const d = Math.round(Math.hypot(state.questTarget.x - p.x, state.questTarget.z - p.z));
    text(ctx, `◆ ${state.questTarget.label} · ${d}m`, 34, objEnd + 24, 13, '#ffd166', 700);
  }

  drawCompass(ctx, state, camYaw);
  drawMinimap(ctx, state);

  // Clock and lanterns lit, under the minimap.
  const hh = Math.floor(state.timeOfDay), mm = Math.floor((state.timeOfDay - hh) * 60);
  const clock = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const phase = state.timeOfDay < 5.5 ? 'Night' : state.timeOfDay < 8 ? 'Dawn' : state.timeOfDay < 17 ? 'Day' : state.timeOfDay < 19.6 ? 'Dusk' : 'Night';
  panel(ctx, VIEW_W - 218, 226, 200, 40, 0.55);
  text(ctx, `${phase} ${clock}   ◆ ${state.litLanterns.size}/5 lit`, VIEW_W - 118, 252, 14, '#ffeec4', 700, 'center');

  // Hotbar, bottom-right.
  const slots = [
    { icon: '⚔', label: 'Click', count: null },
    { icon: '⚗', label: 'Q tonic', count: state.inventory.potion || 0 },
    { icon: '◆', label: 'shards', count: state.inventory.shard || 0 },
    { icon: '❀', label: 'C craft', count: state.inventory.herb || 0 },
    { icon: state.hasGlider ? '🪂' : '🔒', label: 'glider', count: null },
  ];
  slots.forEach((slot, i) => {
    const x = VIEW_W - 18 - (slots.length - i) * 66, y = VIEW_H - 84;
    panel(ctx, x, y, 58, 66, 0.62);
    text(ctx, slot.icon, x + 29, y + 34, 24, '#ffffff', 700, 'center');
    text(ctx, slot.label, x + 29, y + 56, 11, '#bcd2e2', 700, 'center');
    if (slot.count !== null) text(ctx, String(slot.count), x + 50, y + 18, 14, '#ffd166', 800, 'right');
  });

  // Controls hint, bottom-left.
  panel(ctx, 18, VIEW_H - 58, 470, 42, 0.45);
  text(ctx, 'WASD move · drag mouse camera · Shift sprint · Space jump/glide', 34, VIEW_H - 40, 13, '#dfeaf2', 600);
  text(ctx, 'F talk / sail / light · M map · I bag · Q tonic · C craft · P pause', 34, VIEW_H - 22, 13, '#9fb8cc', 600);

  if (state.interactPrompt) {
    const label = state.interactPrompt;
    ctx.font = `700 17px ${FONT}`;
    const w = ctx.measureText(label).width + 44;
    panel(ctx, VIEW_W / 2 - w / 2, VIEW_H - 150, w, 42, 0.78);
    text(ctx, label, VIEW_W / 2, VIEW_H - 122, 17, '#ffeec4', 700, 'center');
  }

  // Toasts stack above the hotbar.
  state.toasts.slice(-3).forEach((toast, i, arr) => {
    const y = VIEW_H - 176 - (arr.length - 1 - i) * 40;
    ctx.font = `700 15px ${FONT}`;
    const w = Math.min(760, ctx.measureText(toast.text).width + 40);
    ctx.globalAlpha = Math.max(0, Math.min(1, toast.life));
    panel(ctx, VIEW_W / 2 - w / 2, y, w, 34, 0.8);
    text(ctx, toast.text, VIEW_W / 2, y + 22, 15, '#ffeec4', 700, 'center');
    ctx.globalAlpha = 1;
  });

  if (state.dialogue) drawDialogue(ctx, state);
  if (state.showMap) drawFullMap(ctx, state);
  if (state.showBag) drawBag(ctx, state);
  if (state.mode === 'pause') drawPause(ctx, state);
}

function wrapText(ctx, str, x, y, maxW, size, color) {
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = color;
  const words = str.split(' ');
  let line = '', ly = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      ctx.fillText(line, x, ly); ly += size + 5; line = '';
    }
    line += word + ' ';
  }
  if (line) ctx.fillText(line, x, ly);
  return ly;
}

function drawDialogue(ctx, state) {
  const d = state.dialogue;
  panel(ctx, VIEW_W / 2 - 380, VIEW_H - 238, 760, 118, 0.88);
  text(ctx, `${d.name} — ${d.role}`, VIEW_W / 2 - 348, VIEW_H - 202, 17, '#ffd166', 800);
  wrapText(ctx, `“${d.line}”`, VIEW_W / 2 - 348, VIEW_H - 172, 696, 18, '#ffffff');
  text(ctx, 'F / click — continue', VIEW_W / 2 + 348, VIEW_H - 134, 13, '#9fb8cc', 700, 'right');
}

export function drawFullMap(ctx, state) {
  ctx.fillStyle = 'rgba(8,14,24,0.88)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const size = 620, x0 = VIEW_W / 2 - size / 2 - 90, y0 = 50;
  panel(ctx, x0 - 18, y0 - 18, size + 252, size + 36, 0.92);
  text(ctx, 'EMBERFALL ARCHIPELAGO', x0, y0 + 6, 24, '#ffeec4', 800);
  const map = buildMapCanvas();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x0, y0 + 22, size, size - 34, 12); ctx.clip();
  ctx.drawImage(map, x0, y0 + 22 - 17, size, size);
  // Dashed route to the quest target, across land and sea alike.
  if (state.questTarget) {
    const [px, py] = worldToMap(state.player.x, state.player.z, size);
    const [tx, ty] = worldToMap(state.questTarget.x, state.questTarget.z, size);
    ctx.setLineDash([10, 8]); ctx.lineDashOffset = -state.time * 26;
    ctx.strokeStyle = 'rgba(90,55,10,0.9)'; ctx.lineWidth = 6.5;
    ctx.beginPath(); ctx.moveTo(x0 + px, y0 + 5 + py); ctx.lineTo(x0 + tx, y0 + 5 + ty); ctx.stroke();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(x0 + px, y0 + 5 + py); ctx.lineTo(x0 + tx, y0 + 5 + ty); ctx.stroke();
    ctx.setLineDash([]);
    ctx.save(); ctx.translate(x0 + tx, y0 + 5 + ty); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ffd166'; ctx.fillRect(-8, -8, 16, 16);
    ctx.strokeStyle = '#7a4a10'; ctx.strokeRect(-8, -8, 16, 16);
    ctx.restore();
  }
  const regionLabelDy = { volcano: -52, village: 58, bay: -44, spire: -48, ruins: -46, forest: -50, shrine: -46 };
  for (const region of REGIONS) {
    const [rx, ry] = worldToMap(region.x, region.z, size);
    text(ctx, region.name.toUpperCase(), x0 + rx, y0 + 5 + ry + (regionLabelDy[region.id] || -40), 13, 'rgba(255,248,225,0.92)', 800, 'center');
  }
  for (const lm of LANDMARKS) {
    const [lx, ly] = worldToMap(lm.x, lm.z, size);
    const found = state.discovered.has(lm.id);
    ctx.fillStyle = found ? '#ffeec4' : 'rgba(255,238,196,0.45)';
    ctx.beginPath(); ctx.arc(x0 + lx, y0 + 5 + ly, 11, 0, 7); ctx.fill();
    text(ctx, found ? lm.icon : '?', x0 + lx, y0 + 10 + ly, 13, '#33415c', 800, 'center');
    if (found) {
      const dy = lm.id === 'greatlantern' ? 54 : lm.id === 'volcano' ? 30 : 32;
      text(ctx, lm.name, x0 + lx, y0 + dy + ly, 12, '#ffffff', 700, 'center');
    }
  }
  const [px, py] = worldToMap(state.player.x, state.player.z, size);
  const bearing = Math.atan2(Math.sin(state.player.heading), -Math.cos(state.player.heading));
  ctx.save(); ctx.translate(x0 + px, y0 + 5 + py); ctx.rotate(bearing);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#14665e'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  // Legend column.
  const lx = x0 + size + 26;
  text(ctx, 'LEGEND', lx, y0 + 30, 15, '#ffd166', 800);
  const legend = [['◆', 'Quest target'], ['⌂', 'Village'], ['⚓', 'Dock & boat'],
    ['☀', 'Lighthouse'], ['▲', 'Volcano'], ['✧', 'Sky Shrine'], ['♣', 'Whisperwood'],
    ['♜', 'Ruins'], ['—', 'Road'], ['➤', 'You']];
  legend.forEach(([icon, label], i) => {
    text(ctx, icon, lx + 8, y0 + 62 + i * 30, 16, '#ffeec4', 800, 'center');
    text(ctx, label, lx + 30, y0 + 62 + i * 30, 14, '#dfeaf2', 600);
  });
  const found = state.discovered.size, total = LANDMARKS.length;
  text(ctx, `Discovered ${found}/${total}`, lx, y0 + 392, 15, '#ffffff', 800);
  text(ctx, `Lanterns lit ${state.litLanterns.size}/5`, lx, y0 + 420, 15, '#ffd166', 800);
  wrapText(ctx, 'Click a discovered landmark to fast-travel (costs 10 gold). M / Esc closes.', lx, y0 + 458, 190, 13, '#9fb8cc');
}

export function mapClickToLandmark(state, mx, my) {
  const size = 620, x0 = VIEW_W / 2 - size / 2 - 90, y0 = 50;
  for (const lm of LANDMARKS) {
    if (!state.discovered.has(lm.id)) continue;
    const [lx, ly] = worldToMap(lm.x, lm.z, size);
    if (Math.hypot(mx - (x0 + lx), my - (y0 + 5 + ly)) < 22) return lm;
  }
  return null;
}

function drawBag(ctx, state) {
  panel(ctx, VIEW_W / 2 - 270, 120, 540, 430, 0.92);
  text(ctx, 'SATCHEL', VIEW_W / 2, 166, 24, '#ffeec4', 800, 'center');
  text(ctx, `Level ${state.player.level} · ${state.player.gold} gold · sword +${state.player.sword}`, VIEW_W / 2, 196, 15, '#dfeaf2', 700, 'center');
  const lines = inventoryLines(state);
  if (!lines.length) text(ctx, 'Empty — the road will provide.', VIEW_W / 2, 260, 16, '#9fb8cc', 600, 'center');
  lines.forEach((item, i) => {
    const y = 244 + i * 52;
    panel(ctx, VIEW_W / 2 - 228, y - 30, 456, 44, 0.5);
    text(ctx, item.icon, VIEW_W / 2 - 192, y, 24, item.color, 800, 'center');
    text(ctx, item.name, VIEW_W / 2 - 158, y, 17, '#ffffff', 700);
    text(ctx, `× ${item.count}`, VIEW_W / 2 + 196, y, 17, '#ffd166', 800, 'right');
  });
  wrapText(ctx, 'Q drink tonic (+45 HP) · C brew tonic from 2 moon-herbs · I / Esc closes. Progress autosaves as you play.',
    VIEW_W / 2 - 228, 512, 456, 14, '#9fb8cc');
}

function drawPause(ctx, state) {
  ctx.fillStyle = 'rgba(8,14,24,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 250, 190, 500, 320, 0.92);
  text(ctx, 'PAUSED', VIEW_W / 2, 250, 34, '#ffeec4', 800, 'center');
  const lines = [
    'WASD / arrows — move        Mouse drag — camera',
    'Click — sword swing          Shift — sprint',
    'Space — jump / glide         F — talk, sail, light',
    'M — map & fast travel        I — satchel',
    'Q — drink tonic              C — brew tonic',
    'Wheel — camera zoom          Esc / P — resume',
  ];
  lines.forEach((line, i) => text(ctx, line, VIEW_W / 2, 300 + i * 30, 15, '#dfeaf2', 600, 'center'));
  text(ctx, 'Progress autosaves. The lanterns wait for no one — well, except now.', VIEW_W / 2, 492, 13, '#9fb8cc', 600, 'center');
}

export function drawTitle(ctx, state, hasSaveGame) {
  const grad = ctx.createLinearGradient(0, VIEW_H * 0.42, 0, VIEW_H);
  grad.addColorStop(0, 'rgba(8,16,30,0)');
  grad.addColorStop(1, 'rgba(8,16,30,0.82)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, '◆  EMBERFALL ARCHIPELAGO  ◆', VIEW_W / 2, 118, 54, '#fff6dd', 800, 'center');
  text(ctx, 'The Five Lanterns — an open-world adventure', VIEW_W / 2, 156, 21, '#ffd166', 700, 'center');
  wrapText(ctx, 'Sail, glide and fight across seven regions. Light the five lanterns, from the Whisperwood to the volcano summit.',
    VIEW_W / 2 - 330, 192, 660, 16, '#eaf3fa');
  const buttons = titleButtons(hasSaveGame);
  for (const b of buttons) {
    const hover = state.mouse.x >= b.x && state.mouse.x <= b.x + b.w && state.mouse.y >= b.y && state.mouse.y <= b.y + b.h;
    ctx.fillStyle = hover ? 'rgba(244,201,93,0.95)' : 'rgba(13,24,38,0.78)';
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(244,201,93,0.8)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 14); ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + 34, 19, hover ? '#33415c' : '#ffeec4', 800, 'center');
  }
  text(ctx, 'WASD move · mouse camera · click sword · F interact · M map', VIEW_W / 2, VIEW_H - 34, 15, '#cfe0ee', 600, 'center');
}

export function titleButtons(hasSaveGame) {
  const buttons = [{ id: 'play', label: hasSaveGame ? '▶  Continue adventure' : '▶  Begin adventure', x: VIEW_W / 2 - 190, y: 470, w: 380, h: 54 }];
  if (hasSaveGame) buttons.push({ id: 'new', label: '↺  New game', x: VIEW_W / 2 - 190, y: 538, w: 380, h: 48 });
  buttons.push({ id: 'how', label: '✦  How to play', x: VIEW_W / 2 - 190, y: hasSaveGame ? 598 : 538, w: 380, h: 48 });
  return buttons;
}

export function drawVictory(ctx, state) {
  ctx.fillStyle = 'rgba(20,14,8,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 340, 170, 680, 330, 0.92);
  text(ctx, '◆  ALL FIVE LANTERNS BURN  ◆', VIEW_W / 2, 238, 34, '#ffd166', 800, 'center');
  wrapText(ctx, 'Ships steer by the Sunspire again, the Whisperwood glows, and the Great Lantern crowns the volcano. Emberfall is lit — because you crossed it.',
    VIEW_W / 2 - 290, 282, 580, 17, '#ffffff');
  const mins = Math.floor(state.playSeconds / 60), secs = Math.floor(state.playSeconds % 60);
  text(ctx, `Time ${mins}:${String(secs).padStart(2, '0')} · Level ${state.player.level} · ${state.player.gold} gold · Discovered ${state.discovered.size}/${LANDMARKS.length}`,
    VIEW_W / 2, 372, 16, '#ffeec4', 700, 'center');
  text(ctx, 'Press Enter to keep roaming the archipelago', VIEW_W / 2, 430, 17, '#dfeaf2', 700, 'center');
}
