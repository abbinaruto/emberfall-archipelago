// Renderer: a hand-built painter's-algorithm 3D engine on Canvas2D.
// Low-poly terrain mesh, prism buildings, billboard flora and characters,
// day-night sky, fog and lantern glow — no library, no assets, all code.
import { LANDMARKS, WORLD } from './world-data.js';
import { heightAt, terrainColor } from './terrain.js';

export const VIEW_W = 1280, VIEW_H = 720;
const FOCAL = 640;

export function makeCamera() {
  return { eye: [0, 30, 0], yaw: 0, pitch: -0.32, dist: 46 };
}

export function cameraBasis(cam) {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const f = [Math.sin(cam.yaw) * cp, sp, Math.cos(cam.yaw) * cp];
  const r = [-Math.cos(cam.yaw), 0, Math.sin(cam.yaw)];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { f, r, u };
}

export function toCameraSpace(cam, basis, x, y, z) {
  const dx = x - cam.eye[0], dy = y - cam.eye[1], dz = z - cam.eye[2];
  return [
    dx * basis.r[0] + dy * basis.r[1] + dz * basis.r[2],
    dx * basis.u[0] + dy * basis.u[1] + dz * basis.u[2],
    dx * basis.f[0] + dy * basis.f[1] + dz * basis.f[2],
  ];
}

export function project(cam, basis, x, y, z) {
  const c = toCameraSpace(cam, basis, x, y, z);
  if (c[2] < 1.5) return null;
  const s = FOCAL / c[2];
  return { x: VIEW_W / 2 + c[0] * s, y: VIEW_H / 2 - c[1] * s, scale: s, depth: c[2] };
}

// Sutherland–Hodgman clip against the near plane, in camera space.
function clipNear(points) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const ain = a[2] > 1.6, bin = b[2] > 1.6;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (1.6 - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1.6]);
    }
  }
  return out;
}

export function drawPolygon3D(ctx, cam, basis, points, color) {
  const camPts = points.map((p) => toCameraSpace(cam, basis, p[0], p[1], p[2]));
  const clipped = clipNear(camPts);
  if (clipped.length < 3) return;
  ctx.beginPath();
  clipped.forEach((c, i) => {
    const s = FOCAL / c[2];
    const sx = VIEW_W / 2 + c[0] * s, sy = VIEW_H / 2 - c[1] * s;
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  });
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f), g = Math.min(255, ((n >> 8) & 255) * f), b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function lerp(a, b, t) { return a + (b - a) * t; }
function mixColor(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}
function css(c, a = 1) { return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; }

// Sky palettes keyed by hour: [top, horizon, fog, sunStrength]
const SKY_KEYS = [
  [0, [10, 16, 44], [30, 42, 78], [26, 36, 66], 0.12],
  [5, [16, 24, 58], [64, 62, 96], [44, 48, 80], 0.2],
  [6.5, [74, 110, 168], [250, 176, 120], [206, 164, 140], 0.75],
  [9, [62, 140, 214], [178, 226, 240], [168, 206, 228], 1],
  [15, [58, 138, 212], [186, 228, 238], [172, 208, 228], 1],
  [18.2, [76, 104, 178], [252, 164, 104], [216, 166, 136], 0.8],
  [19.6, [30, 38, 92], [150, 92, 110], [96, 78, 104], 0.3],
  [21, [10, 16, 44], [30, 42, 78], [26, 36, 66], 0.12],
  [24, [10, 16, 44], [30, 42, 78], [26, 36, 66], 0.12],
];

export function skyAt(hour) {
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1];
    if (hour >= a[0] && hour <= b[0]) {
      const t = (hour - a[0]) / (b[0] - a[0] || 1);
      return {
        top: mixColor(a[1], b[1], t), horizon: mixColor(a[2], b[2], t),
        fog: mixColor(a[3], b[3], t), sun: lerp(a[4], b[4], t),
      };
    }
  }
  const k = SKY_KEYS[0];
  return { top: k[1], horizon: k[2], fog: k[3], sun: k[4] };
}

export function sunDirection(hour) {
  const t = (hour - 6) / 12; // 0 sunrise east, 0.5 noon, 1 sunset west
  const az = lerp(-Math.PI / 2, Math.PI / 2, Math.max(-0.2, Math.min(1.2, t)));
  const el = Math.sin(Math.max(0, Math.min(1, t)) * Math.PI) * 0.95 - 0.08;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el) * 0.45];
}

function drawSky(ctx, state, cam, basis, sky) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.72);
  grad.addColorStop(0, css(sky.top));
  grad.addColorStop(0.62, css(mixColor(sky.top, sky.horizon, 0.55)));
  grad.addColorStop(1, css(sky.horizon));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const night = 1 - Math.min(1, sky.sun * 1.6);
  if (night > 0.25) {
    ctx.fillStyle = `rgba(255,255,255,${0.75 * night})`;
    for (let i = 0; i < 150; i++) {
      const sx = ((i * 7919) % 1280), sy = ((i * 104729) % 380);
      const tw = 0.5 + 0.5 * Math.sin(state.time * 2 + i);
      ctx.globalAlpha = night * (0.35 + 0.65 * tw);
      ctx.fillRect(sx, sy, i % 7 === 0 ? 2.4 : 1.4, i % 7 === 0 ? 2.4 : 1.4);
    }
    ctx.globalAlpha = 1;
  }
  // Sun and moon ride the same arc, twelve hours apart.
  const sd = sunDirection(state.timeOfDay);
  const sunPos = project(cam, basis, cam.eye[0] + sd[0] * 3000, cam.eye[1] + sd[1] * 3000, cam.eye[2] + sd[2] * 3000);
  if (sunPos && sd[1] > -0.12) {
    const glow = ctx.createRadialGradient(sunPos.x, sunPos.y, 4, sunPos.x, sunPos.y, 190);
    glow.addColorStop(0, 'rgba(255,236,180,0.95)');
    glow.addColorStop(0.18, 'rgba(255,205,120,0.55)');
    glow.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunPos.x - 200, sunPos.y - 200, 400, 400);
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(sunPos.x, sunPos.y, 30, 0, 7); ctx.fill();
  }
  const md = sunDirection((state.timeOfDay + 12) % 24);
  const moonPos = project(cam, basis, cam.eye[0] + md[0] * 3000, cam.eye[1] + md[1] * 3000, cam.eye[2] + md[2] * 3000);
  if (moonPos && night > 0.3 && md[1] > 0) {
    ctx.fillStyle = `rgba(238,242,255,${night})`;
    ctx.beginPath(); ctx.arc(moonPos.x, moonPos.y, 22, 0, 7); ctx.fill();
    ctx.fillStyle = css(sky.top, night * 0.9);
    ctx.beginPath(); ctx.arc(moonPos.x + 9, moonPos.y - 5, 19, 0, 7); ctx.fill();
  }
  // Drifting clouds: soft puffs that wrap around the player.
  for (let i = 0; i < 30; i++) {
    const cx = ((i * 613 + state.time * 4) % 2400) - 1200 + state.player.x;
    const cz = ((i * 977) % 2400) - 1200 + state.player.z;
    const p = project(cam, basis, cx, 230 + (i % 5) * 30, cz);
    if (!p || p.depth > 2200) continue;
    const w = 90 * p.scale * 1.15;
    ctx.fillStyle = `rgba(255,255,255,${0.2 * sky.sun + 0.03})`;
    for (let j = 0; j < 4; j++) {
      ctx.beginPath();
      ctx.ellipse(p.x + (j - 1.5) * w * 0.42, p.y + Math.sin(i + j) * w * 0.08, w * (0.5 - Math.abs(j - 1.5) * 0.09), w * 0.2, 0, 0, 7);
      ctx.fill();
    }
  }
  // Gulls over the bay.
  ctx.strokeStyle = `rgba(30,40,60,${0.55 * sky.sun})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const a = state.time * 0.14 + i * 0.9;
    const gx = state.player.x + Math.cos(a) * (140 + i * 26);
    const gz = state.player.z + Math.sin(a) * (140 + i * 26);
    const p = project(cam, basis, gx, 72 + Math.sin(state.time + i) * 6, gz);
    if (!p) continue;
    const w = Math.max(3, p.scale * 3.2), flap = Math.sin(state.time * 7 + i * 2) * w * 0.55;
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y - flap); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x + w, p.y - flap);
    ctx.stroke();
  }
}

// ---- Buildings: real prisms, so the village reads from every angle ----
export const HOUSES = [
  { x: -222, z: 96, rot: 0.4, wall: '#f3e2c2', roof: '#c4573a', w: 22, h: 13, d: 18 },
  { x: -158, z: 92, rot: -0.3, wall: '#f7ecd4', roof: '#3f7d8c', w: 20, h: 12, d: 17 },
  { x: -228, z: 150, rot: 1.2, wall: '#efe0c8', roof: '#7d9b4a', w: 19, h: 11, d: 16 },
  { x: -150, z: 152, rot: 2.6, wall: '#f3e2c2', roof: '#c4573a', w: 21, h: 13, d: 18 },
  { x: -196, z: 62, rot: 0.1, wall: '#faf0da', roof: '#8c5aa0', w: 24, h: 15, d: 19 },
  { x: -118, z: 118, rot: 1.57, wall: '#f7ecd4', roof: '#d98a3a', w: 18, h: 11, d: 15 },
  { x: 78, z: 228, rot: 0.7, wall: '#e8dcc0', roof: '#3f7d8c', w: 17, h: 10, d: 14 },
  { x: 540, z: 352, rot: -0.5, wall: '#f3e2c2', roof: '#c4573a', w: 18, h: 11, d: 15 },
  { x: -330, z: 452, rot: 0.9, wall: '#e6d8c4', roof: '#7d9b4a', w: 16, h: 10, d: 14 },
];

function rotated(x, z, rot, lx, lz) {
  return [x + lx * Math.cos(rot) - lz * Math.sin(rot), z + lx * Math.sin(rot) + lz * Math.cos(rot)];
}

function drawBox(ctx, cam, basis, cx, cy, cz, w, h, d, rot, wall, roof) {
  const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
    .map(([lx, lz]) => rotated(cx, cz, rot, lx, lz));
  const faces = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    const midDepth = toCameraSpace(cam, basis, (a[0] + b[0]) / 2, cy + h / 2, (a[1] + b[1]) / 2)[2];
    faces.push({ d: midDepth, pts: [[a[0], cy, a[1]], [b[0], cy, b[1]], [b[0], cy + h, b[1]], [a[0], cy + h, a[1]]], c: shade(wall, [0.82, 1, 0.68, 0.92][i]) });
  }
  faces.sort((p, q) => q.d - p.d);
  for (const f of faces) drawPolygon3D(ctx, cam, basis, f.pts, f.c);
  if (roof) {
    const ridgeY = cy + h + w * 0.34;
    const r1 = rotated(cx, cz, rot, 0, -d / 2 - 1.5), r2 = rotated(cx, cz, rot, 0, d / 2 + 1.5);
    const e = [[-w / 2 - 1.6, -d / 2 - 1.5], [w / 2 + 1.6, -d / 2 - 1.5], [w / 2 + 1.6, d / 2 + 1.5], [-w / 2 - 1.6, d / 2 + 1.5]]
      .map(([lx, lz]) => rotated(cx, cz, rot, lx, lz));
    drawPolygon3D(ctx, cam, basis, [[e[0][0], cy + h, e[0][1]], [e[3][0], cy + h, e[3][1]], [r2[0], ridgeY, r2[1]], [r1[0], ridgeY, r1[1]]], shade(roof, 0.78));
    drawPolygon3D(ctx, cam, basis, [[e[1][0], cy + h, e[1][1]], [e[2][0], cy + h, e[2][1]], [r2[0], ridgeY, r2[1]], [r1[0], ridgeY, r1[1]]], shade(roof, 1.05));
    drawPolygon3D(ctx, cam, basis, [[e[0][0], cy + h, e[0][1]], [e[1][0], cy + h, e[1][1]], [r1[0], ridgeY, r1[1]]], shade(wall, 0.95));
    drawPolygon3D(ctx, cam, basis, [[e[3][0], cy + h, e[3][1]], [e[2][0], cy + h, e[2][1]], [r2[0], ridgeY, r2[1]]], shade(wall, 0.85));
  }
}

function glowOrb(ctx, p, radius, color, alpha = 0.8) {
  const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
  ctx.globalAlpha = 1;
}

function drawLighthouse(ctx, state, cam, basis, lit) {
  const x = 560, z = 300, base = heightAt(x, z);
  const stripes = ['#f6f1e4', '#d84f35', '#f6f1e4', '#d84f35', '#f6f1e4'];
  for (let i = 0; i < 5; i++) {
    const y0 = base + i * 11, y1 = y0 + 11;
    const w0 = 13 - i * 1.15, w1 = 13 - (i + 1) * 1.15;
    drawPolygon3D(ctx, cam, basis,
      [[x - w0, y0, z], [x + w0, y0, z], [x + w1, y1, z], [x - w1, y1, z]], shade(stripes[i], 0.96));
    drawPolygon3D(ctx, cam, basis,
      [[x, y0, z - w0], [x, y0, z + w0], [x, y1, z + w1], [x, y1, z - w1]], shade(stripes[i], 0.74));
  }
  drawBox(ctx, cam, basis, x, base + 55, z, 13, 8, 13, 0.4, '#33415c', '#d84f35');
  const lamp = project(cam, basis, x, base + 60, z);
  if (lamp) {
    if (lit || state.timeOfDay > 18.4 || state.timeOfDay < 6) {
      glowOrb(ctx, lamp, 90 * lamp.scale * 1.6, 'rgba(255,220,140,0.9)', 0.85);
      const a = state.time * 0.45;
      const tip = project(cam, basis, x + Math.cos(a) * 260, base + 34, z + Math.sin(a) * 260);
      if (tip) {
        ctx.fillStyle = 'rgba(255,226,150,0.16)';
        ctx.beginPath(); ctx.moveTo(lamp.x, lamp.y - 6); ctx.lineTo(tip.x, tip.y); ctx.lineTo(lamp.x, lamp.y + 6); ctx.fill();
      }
    }
    ctx.fillStyle = lit ? '#ffe9a8' : '#9fb4c8';
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y, Math.max(3, 4.4 * lamp.scale), 0, 7); ctx.fill();
  }
}

function drawWindmill(ctx, state, cam, basis) {
  const x = -330, z = -40, base = heightAt(x, z);
  drawBox(ctx, cam, basis, x, base, z, 16, 34, 16, 0.5, '#e9dcc2', '#7d9b4a');
  const hub = project(cam, basis, x, base + 40, z);
  if (!hub) return;
  const R = 26 * hub.scale;
  ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = Math.max(2, 1.6 * hub.scale);
  for (let i = 0; i < 4; i++) {
    const a = state.time * 0.7 + i * Math.PI / 2;
    const ex = hub.x + Math.cos(a) * R, ey = hub.y + Math.sin(a) * R;
    ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.fillStyle = 'rgba(250,244,224,0.92)';
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex + Math.cos(a + 1.35) * R * 0.34, ey + Math.sin(a + 1.35) * R * 0.34);
    ctx.lineTo(hub.x + Math.cos(a + 0.5) * R * 0.3, hub.y + Math.sin(a + 0.5) * R * 0.3);
    ctx.fill();
  }
  ctx.fillStyle = '#6b4a2f';
  ctx.beginPath(); ctx.arc(hub.x, hub.y, Math.max(2.5, 2.4 * hub.scale), 0, 7); ctx.fill();
}

function drawShrine(ctx, state, cam, basis) {
  const x = -60, z = -330, base = heightAt(x, z);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const px = x + Math.cos(a) * 20, pz = z + Math.sin(a) * 20;
    drawBox(ctx, cam, basis, px, heightAt(px, pz), pz, 4.5, 21, 4.5, a, '#d9e6e2', null);
  }
  drawBox(ctx, cam, basis, x, base, z, 15, 3, 15, 0.4, '#b9cdc8', null);
  const orb = project(cam, basis, x, base + 17 + Math.sin(state.time * 1.6) * 1.4, z);
  if (orb) {
    glowOrb(ctx, orb, 60 * orb.scale * 1.5, 'rgba(127,212,193,0.85)', 0.8);
    ctx.fillStyle = '#c8fff2';
    ctx.beginPath(); ctx.arc(orb.x, orb.y, Math.max(3, 3.4 * orb.scale), 0, 7); ctx.fill();
  }
}

function drawRuins(ctx, cam, basis) {
  const cols = [[-370, 500, 26], [-398, 478, 17], [-342, 482, 21], [-404, 522, 13], [-336, 526, 18], [-372, 548, 10]];
  for (const [x, z, h] of cols) {
    drawBox(ctx, cam, basis, x, heightAt(x, z), z, 7, h, 7, x * 0.01, '#cbbfa8', null);
    drawBox(ctx, cam, basis, x, heightAt(x, z) + h, z, 9.5, 2.6, 9.5, x * 0.01, '#b7a888', null);
  }
  drawBox(ctx, cam, basis, -370, heightAt(-370, 500), 500, 34, 2.4, 30, 0.2, '#bfae90', null);
}

function drawGreatLantern(ctx, state, cam, basis, lit) {
  const x = -540, z = -450, base = heightAt(x, z);
  drawBox(ctx, cam, basis, x, base, z, 12, 20, 12, 0.4, '#4a3a3a', null);
  drawBox(ctx, cam, basis, x, base + 20, z, 17, 4, 17, 0.4, '#8c2f1b', '#5c2013');
  const flame = project(cam, basis, x, base + 15, z);
  if (flame) {
    const flicker = 1 + Math.sin(state.time * 9) * 0.12;
    glowOrb(ctx, flame, (lit ? 150 : 55) * flame.scale * flicker, 'rgba(255,160,60,0.95)', lit ? 0.95 : 0.5);
    ctx.fillStyle = lit ? '#ffd98a' : '#a86a4a';
    ctx.beginPath();
    ctx.ellipse(flame.x, flame.y, Math.max(3, 4.6 * flame.scale), Math.max(5, 7.5 * flame.scale) * flicker, 0, 0, 7);
    ctx.fill();
  }
  // Lava glow in the crater.
  const crater = project(cam, basis, x + 26, base - 6, z + 20);
  if (crater) glowOrb(ctx, crater, 90 * crater.scale, 'rgba(255,90,40,0.8)', 0.55);
}

function drawDockAndBoat(ctx, state, cam, basis) {
  const dx = WORLD.dock.x, dz = WORLD.dock.z;
  for (let i = 0; i < 13; i++) {
    const px = dx + i * 8.6, pz = dz + i * 3.1;
    drawPolygon3D(ctx, cam, basis,
      [[px - 4, 2.2, pz - 7], [px + 4, 2.2, pz - 7], [px + 4, 2.2, pz + 7], [px - 4, 2.2, pz + 7]],
      i % 2 ? '#8a6544' : '#9c7350');
  }
  const b = state.boat;
  const p = project(cam, basis, b.x, b.y, b.z);
  if (!p) return;
  const s = p.scale;
  const bob = Math.sin(state.time * 1.7) * 0.5;
  ctx.save();
  ctx.translate(p.x, p.y + bob * s);
  const flip = Math.sin(b.heading - cam.yaw) > 0 ? 1 : -1;
  ctx.scale(flip, 1);
  // Hull, mast, sail with the lantern emblem, stern lantern.
  ctx.fillStyle = '#6e4023';
  ctx.beginPath();
  ctx.moveTo(-14 * s, -1.2 * s);
  ctx.quadraticCurveTo(2 * s, 1.6 * s, 15.5 * s, -2.6 * s);
  ctx.quadraticCurveTo(11 * s, 3.8 * s, 4 * s, 5.2 * s);
  ctx.lineTo(-7 * s, 5.2 * s);
  ctx.quadraticCurveTo(-12.5 * s, 3.4 * s, -14 * s, -1.2 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(46,26,12,0.55)'; ctx.lineWidth = Math.max(1.2, s * 0.34);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-12.6 * s, (0.4 + i * 1.55) * s);
    ctx.quadraticCurveTo(0, (2.4 + i * 1.5) * s, 13.4 * s, (-0.6 + i * 1.5) * s);
    ctx.stroke();
  }
  ctx.fillStyle = '#a9713f';
  ctx.beginPath();
  ctx.moveTo(-14.4 * s, -2.1 * s); ctx.lineTo(15.9 * s, -3.4 * s);
  ctx.lineTo(15.2 * s, -1.7 * s); ctx.lineTo(-13.6 * s, -0.5 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#5c3a20'; ctx.lineWidth = Math.max(1.6, 0.55 * s);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -21 * s); ctx.stroke();
  const billow = 1 + Math.sin(state.time * 2.2) * 0.08;
  ctx.fillStyle = '#fdf6e0';
  ctx.beginPath();
  ctx.moveTo(0.8 * s, -20.5 * s);
  ctx.quadraticCurveTo(11 * s * billow, -12 * s, 10.5 * s, -2.4 * s);
  ctx.lineTo(0.8 * s, -2.4 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath(); ctx.arc(4.6 * s, -11 * s, 2.5 * s, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(-11.5 * s, -4.4 * s, 1.5 * s, 0, 7); ctx.fill();
  ctx.restore();
  if (state.timeOfDay > 18 || state.timeOfDay < 6.5) {
    const lp = project(cam, basis, b.x - 11, b.y + 4.4, b.z);
    if (lp) glowOrb(ctx, lp, 34 * s, 'rgba(255,190,90,0.9)', 0.7);
  }
}

function drawProp(ctx, state, cam, basis, prop, night) {
  const p = project(cam, basis, prop.x, prop.y, prop.z);
  if (!p) return;
  const s = p.scale * prop.s;
  const sway = Math.sin(state.time * 1.4 + prop.seed * 9) * s * 0.35;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (prop.kind === 'pine' || prop.kind === 'tree') {
    ctx.fillStyle = 'rgba(20,40,24,0.28)';
    ctx.beginPath(); ctx.ellipse(s * 1.6, s * 0.4, s * 4.6, s * 1.15, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#6b4a2f';
    ctx.fillRect(-s * 0.55, -s * 4.4, s * 1.1, s * 4.4);
    const greens = prop.kind === 'pine' ? ['#2c6e46', '#35855a', '#41a06a'] : ['#3f9150', '#4fae62', '#67c47a'];
    if (prop.kind === 'pine') {
      for (let i = 0; i < 3; i++) {
        const w = s * (5.6 - i * 1.35), yBase = -s * (3.4 + i * 3.1);
        ctx.fillStyle = greens[i];
        ctx.beginPath();
        ctx.moveTo(-w + sway * i * 0.4, yBase);
        ctx.lineTo(w + sway * i * 0.4, yBase);
        ctx.lineTo(sway * (i + 1) * 0.4, yBase - s * 5.2);
        ctx.closePath(); ctx.fill();
      }
    } else {
      greens.forEach((g, i) => {
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sway + (i - 1) * s * 2.5, -s * (7.6 + (i === 1 ? 1.8 : 0)), s * (4.3 - Math.abs(i - 1) * 0.7), 0, 7);
        ctx.fill();
      });
      if (prop.seed > 0.72) { // fruit dots
        ctx.fillStyle = '#ffb84d';
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(sway + Math.sin(prop.seed * 40 + i * 2.4) * s * 3.6, -s * 7.4 + Math.cos(i * 3.1) * s * 2.2, Math.max(1, s * 0.42), 0, 7);
          ctx.fill();
        }
      }
    }
  } else if (prop.kind === 'palm') {
    ctx.strokeStyle = '#8a6544'; ctx.lineWidth = Math.max(1.4, s * 0.85);
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(s * 1.6, -s * 6, s * 3.4 + sway, -s * 10.5); ctx.stroke();
    ctx.strokeStyle = '#3f9e57'; ctx.lineWidth = Math.max(1.2, s * 0.6);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + prop.seed;
      ctx.beginPath();
      ctx.moveTo(s * 3.4 + sway, -s * 10.5);
      ctx.quadraticCurveTo(s * 3.4 + sway + Math.cos(a) * s * 4.4, -s * 12.4,
        s * 3.4 + sway + Math.cos(a) * s * 6.4, -s * 9.6 + Math.abs(Math.sin(a)) * s * 1.6);
      ctx.stroke();
    }
  } else if (prop.kind === 'rock') {
    ctx.fillStyle = prop.seed > 0.5 ? '#8d8d99' : '#7a7a88';
    ctx.beginPath();
    ctx.moveTo(-s * 3.4, 0); ctx.lineTo(-s * 1.6, -s * 3.1); ctx.lineTo(s * 1.2, -s * 4.1);
    ctx.lineTo(s * 3.6, -s * 1.2); ctx.lineTo(s * 3.2, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(-s * 1.6, -s * 3.1); ctx.lineTo(s * 1.2, -s * 4.1); ctx.lineTo(s * 0.6, -s * 1.4); ctx.lineTo(-s * 1, -s * 1.2);
    ctx.closePath(); ctx.fill();
  } else if (prop.kind === 'crystal') {
    const pulse = 0.75 + 0.25 * Math.sin(state.time * 2.4 + prop.seed * 8);
    ctx.fillStyle = `rgba(150,120,255,${0.85 * pulse})`;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * s * 1.7 - s * 0.95, 0);
      ctx.lineTo(i * s * 1.7 + sway * 0.2, -s * (5.4 - Math.abs(i) * 1.7));
      ctx.lineTo(i * s * 1.7 + s * 0.95, 0);
      ctx.closePath(); ctx.fill();
    }
    if (night > 0.3) glowOrb(ctx, { x: 0, y: -s * 3 }, s * 9, 'rgba(150,120,255,0.55)', 0.5 * night);
  } else if (prop.kind === 'flower' || prop.kind === 'grass' || prop.kind === 'mushroom') {
    if (prop.kind === 'grass') {
      ctx.strokeStyle = '#57b368'; ctx.lineWidth = Math.max(1, s * 0.32);
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(i * s * 0.55, 0);
        ctx.quadraticCurveTo(i * s * 0.7 + sway, -s * 1.5, i * s * 0.95 + sway * 1.6, -s * 2.3);
        ctx.stroke();
      }
    } else if (prop.kind === 'flower') {
      const cols = ['#ff8fab', '#ffd166', '#c39bff', '#ffffff'];
      ctx.strokeStyle = '#4a9e57'; ctx.lineWidth = Math.max(1, s * 0.3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sway, -s * 2.1); ctx.stroke();
      ctx.fillStyle = cols[(prop.seed * 4) | 0];
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(sway + Math.cos(a) * s * 0.62, -s * 2.1 + Math.sin(a) * s * 0.62, Math.max(1, s * 0.52), 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#ffdf6b';
      ctx.beginPath(); ctx.arc(sway, -s * 2.1, Math.max(1, s * 0.45), 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = '#f3e2c2'; ctx.fillRect(-s * 0.5, -s * 1.7, s, s * 1.7);
      ctx.fillStyle = '#7fd4c1';
      ctx.beginPath(); ctx.arc(0, -s * 1.7, s * 1.65, Math.PI, 0); ctx.fill();
      if (night > 0.3) glowOrb(ctx, { x: 0, y: -s * 2 }, s * 7, 'rgba(127,212,193,0.6)', 0.55 * night);
    }
  }
  ctx.restore();
}

function drawPerson(ctx, state, cam, basis, who, opts = {}) {
  const p = project(cam, basis, who.x, who.y, who.z);
  if (!p) return;
  const s = p.scale * (opts.size || 1);
  const rel = who.heading - cam.yaw;
  const flip = Math.sin(rel) > 0 ? -1 : 1;
  const facing = Math.cos(rel); // 1 facing away from camera
  const walk = who.moving || opts.moving ? Math.sin(who.walkPhase || 0) : 0;
  const bob = Math.abs(Math.sin(who.walkPhase || 0)) * (opts.moving || who.moving ? s * 0.34 : 0)
    + Math.sin(state.time * 2 + (who.x || 0)) * s * 0.05;
  ctx.save();
  ctx.translate(p.x, p.y - bob);
  ctx.fillStyle = 'rgba(15,30,20,0.32)';
  ctx.beginPath(); ctx.ellipse(0, bob + s * 0.25, s * 2.5, s * 0.75, 0, 0, 7); ctx.fill();
  ctx.scale(flip, 1);
  const cloak = opts.cloak || '#2a9d8f', trim = opts.trim || '#f4e3bb';
  // Legs and boots
  ctx.strokeStyle = '#4a3626'; ctx.lineWidth = Math.max(1.6, s * 0.95); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-s * 0.75, -s * 3.1); ctx.lineTo(-s * 0.75 + walk * s * 1.25, -s * 0.25); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(s * 0.75, -s * 3.1); ctx.lineTo(s * 0.75 - walk * s * 1.25, -s * 0.25); ctx.stroke();
  // Cloak / tunic with a swinging hem
  const hem = walk * s * 0.8;
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(-s * 1.55, -s * 7.5);
  ctx.quadraticCurveTo(0, -s * 8.5, s * 1.55, -s * 7.5);
  ctx.lineTo(s * 2.15 + hem, -s * 2.7);
  ctx.quadraticCurveTo(0, -s * 3.6, -s * 2.15 + hem, -s * 2.7);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = trim;
  ctx.fillRect(-s * 1.6, -s * 5.15, s * 3.2, s * 0.62); // belt sash
  if (opts.backpack) {
    ctx.fillStyle = '#a9713f';
    ctx.beginPath(); ctx.roundRect(-s * 1.35, -s * 7.7, s * 2.7, s * 2.9, s * 0.7); ctx.fill();
    ctx.fillStyle = '#c98a4b'; ctx.fillRect(-s * 1.35, -s * 6.4, s * 2.7, s * 0.55);
  }
  // Arms; the sword arm swings in an arc when attacking.
  ctx.strokeStyle = cloak; ctx.lineWidth = Math.max(1.6, s * 1.0);
  const swing = opts.swing > 0 ? Math.sin((1 - opts.swing) * Math.PI) : 0;
  ctx.beginPath(); ctx.moveTo(-s * 1.45, -s * 7.2);
  ctx.lineTo(-s * 2.5, -s * 4.6 + walk * s * 0.9); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(s * 1.45, -s * 7.2);
  ctx.lineTo(s * (2.5 + swing * 1.6), -s * (4.6 + swing * 3.4) - walk * s * 0.9); ctx.stroke();
  if (opts.sword) {
    const hx = s * (2.5 + swing * 1.6), hy = -s * (4.6 + swing * 3.4) - walk * s * 0.9;
    const ang = -0.7 - swing * 1.9;
    ctx.strokeStyle = '#dfe7ee'; ctx.lineWidth = Math.max(1.4, s * 0.5);
    ctx.beginPath(); ctx.moveTo(hx, hy);
    ctx.lineTo(hx + Math.cos(ang) * s * 4.6, hy + Math.sin(ang) * s * 4.6); ctx.stroke();
    ctx.strokeStyle = '#8a6544'; ctx.lineWidth = Math.max(1.4, s * 0.62);
    ctx.beginPath(); ctx.moveTo(hx - Math.cos(ang) * s * 0.8, hy - Math.sin(ang) * s * 0.8);
    ctx.lineTo(hx + Math.cos(ang) * s * 0.5, hy + Math.sin(ang) * s * 0.5); ctx.stroke();
    if (swing > 0.25) { // blade trail
      ctx.strokeStyle = `rgba(200,240,255,${0.5 * swing})`;
      ctx.lineWidth = Math.max(2, s * 1.5);
      ctx.beginPath(); ctx.arc(s * 1.4, -s * 6.4, s * 6.2, -1.9 + swing * 0.6, -0.4 + swing * 0.9); ctx.stroke();
    }
  }
  if (opts.lantern) {
    const lx = -s * 2.6, ly = -s * 3.9 + walk * s * 0.9;
    ctx.strokeStyle = '#5c4a2f'; ctx.lineWidth = Math.max(1.2, s * 0.34);
    ctx.beginPath(); ctx.moveTo(-s * 2.5, -s * 4.6 + walk * s * 0.9); ctx.lineTo(lx, ly); ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.roundRect(lx - s * 0.72, ly, s * 1.44, s * 1.8, s * 0.35); ctx.fill();
    ctx.strokeStyle = '#5c4a2f'; ctx.strokeRect(lx - s * 0.72, ly, s * 1.44, s * 1.8);
  }
  // Head, hood and hair
  ctx.fillStyle = opts.skin || '#f2c49b';
  ctx.beginPath(); ctx.arc(0, -s * 9.15, s * 1.52, 0, 7); ctx.fill();
  ctx.fillStyle = opts.hood || cloak;
  ctx.beginPath(); ctx.arc(0, -s * 9.5, s * 1.78, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-s * 1.78, -s * 9.5); ctx.lineTo(s * 0.4, -s * 12.1); ctx.lineTo(s * 1.78, -s * 9.5);
  ctx.quadraticCurveTo(0, -s * 10.6, -s * 1.78, -s * 9.5); ctx.fill();
  if (facing < 0.25) { // face visible when turned toward the camera
    ctx.fillStyle = '#33241a';
    ctx.beginPath(); ctx.arc(-s * 0.52, -s * 9.05, Math.max(1, s * 0.17), 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.52, -s * 9.05, Math.max(1, s * 0.17), 0, 7); ctx.fill();
    ctx.strokeStyle = '#a05a3a'; ctx.lineWidth = Math.max(1, s * 0.2);
    ctx.beginPath(); ctx.arc(0, -s * 8.55, s * 0.48, 0.25, Math.PI - 0.25); ctx.stroke();
  }
  if (opts.gliderOpen) {
    ctx.fillStyle = 'rgba(244,162,97,0.95)';
    ctx.beginPath();
    ctx.moveTo(-s * 9.5, -s * 11.4);
    ctx.quadraticCurveTo(0, -s * 15.4, s * 9.5, -s * 11.4);
    ctx.quadraticCurveTo(0, -s * 12.6, -s * 9.5, -s * 11.4);
    ctx.fill();
    ctx.strokeStyle = '#8a6544'; ctx.lineWidth = Math.max(1.2, s * 0.3);
    ctx.beginPath(); ctx.moveTo(-s * 8.6, -s * 11.6); ctx.lineTo(-s * 1.4, -s * 7.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s * 8.6, -s * 11.6); ctx.lineTo(s * 1.4, -s * 7.4); ctx.stroke();
  }
  ctx.restore();
  if (opts.lantern && (state.timeOfDay > 17.8 || state.timeOfDay < 6.8)) {
    glowOrb(ctx, { x: p.x - flip * s * 2.6, y: p.y - s * 3.4 }, s * 9, 'rgba(255,190,90,0.85)', 0.5);
  }
  if (opts.name && p.depth < 150) {
    ctx.font = `600 ${Math.max(11, Math.min(17, s * 2.6))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const label = opts.role ? `${opts.name} · ${opts.role}` : opts.name;
    const w = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(16,26,40,0.62)';
    ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - s * 14.6 - 12, w, 21, 10); ctx.fill();
    ctx.fillStyle = '#ffeec4';
    ctx.fillText(label, p.x, p.y - s * 14.6 + 3);
  }
}

function drawEnemy(ctx, state, cam, basis, e) {
  const p = project(cam, basis, e.x, e.y, e.z);
  if (!p) return;
  const s = p.scale;
  const rel = e.heading - cam.yaw;
  const flip = Math.sin(rel) > 0 ? -1 : 1;
  const hurt = e.hurtT > 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(15,20,26,0.32)';
  ctx.beginPath(); ctx.ellipse(0, s * 0.3, s * 3.4, s * 0.85, 0, 0, 7); ctx.fill();
  ctx.scale(flip, 1);
  if (e.type === 'wolf') {
    const run = Math.sin(e.walkPhase);
    ctx.strokeStyle = hurt ? '#ff8a7a' : '#3d384c'; ctx.lineWidth = Math.max(1.8, s * 0.95); ctx.lineCap = 'round';
    [[-2.2, run], [-1.2, -run], [1.9, -run], [2.8, run]].forEach(([lx, ph]) => {
      ctx.beginPath(); ctx.moveTo(lx * s, -s * 2.7); ctx.lineTo((lx + ph * 0.85) * s, -s * 0.15); ctx.stroke();
    });
    ctx.fillStyle = hurt ? '#e86a5a' : '#4a4458';
    ctx.beginPath(); ctx.ellipse(0, -s * 3.6, s * 3.9, s * 1.95, -0.06, 0, 7); ctx.fill();
    ctx.fillStyle = hurt ? '#d85a4a' : '#5a5470';
    ctx.beginPath(); ctx.ellipse(-s * 0.5, -s * 4.6, s * 2.7, s * 1.25, -0.1, 0, 7); ctx.fill();
    // Tail, head, ears, ember eyes
    ctx.strokeStyle = '#3d384c'; ctx.lineWidth = Math.max(1.8, s * 1.0);
    ctx.beginPath(); ctx.moveTo(-s * 3.7, -s * 4.1);
    ctx.quadraticCurveTo(-s * 5.6, -s * 5.2 + run * s * 0.5, -s * 6.1, -s * 3.4); ctx.stroke();
    ctx.fillStyle = hurt ? '#e86a5a' : '#4a4458';
    ctx.beginPath(); ctx.ellipse(s * 4.15, -s * 4.7, s * 1.85, s * 1.45, 0.25, 0, 7); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(s * 3.1, -s * 5.9); ctx.lineTo(s * 3.45, -s * 7.6); ctx.lineTo(s * 4.15, -s * 6.1);
    ctx.moveTo(s * 4.5, -s * 6.15); ctx.lineTo(s * 5.15, -s * 7.7); ctx.lineTo(s * 5.6, -s * 5.9);
    ctx.fill();
    ctx.fillStyle = '#3d384c';
    ctx.beginPath(); ctx.ellipse(s * 5.75, -s * 4.05, s * 1.05, s * 0.72, 0.3, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffb03a';
    ctx.beginPath(); ctx.arc(s * 4.55, -s * 5.05, Math.max(1.4, s * 0.3), 0, 7); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(s * 5.5, -s * 3.55); ctx.lineTo(s * 5.85, -s * 2.95); ctx.lineTo(s * 6.05, -s * 3.6);
    ctx.fill();
  } else if (e.type === 'wisp') {
    const flick = 1 + Math.sin(state.time * 11 + e.walkPhase) * 0.14;
    glowOrb(ctx, { x: 0, y: -s * 3.4 }, s * 11 * flick, 'rgba(255,130,50,0.9)', 0.85);
    ctx.fillStyle = hurt ? '#ffd0a0' : '#ff8a3c';
    ctx.beginPath();
    ctx.moveTo(0, -s * 7.6 * flick);
    ctx.quadraticCurveTo(s * 2.5, -s * 4.4, s * 1.7, -s * 1.9);
    ctx.quadraticCurveTo(0, -s * 0.8, -s * 1.7, -s * 1.9);
    ctx.quadraticCurveTo(-s * 2.5, -s * 4.4, 0, -s * 7.6 * flick);
    ctx.fill();
    ctx.fillStyle = '#fff0c0';
    ctx.beginPath(); ctx.ellipse(0, -s * 3.3, s * 1.05, s * 1.65, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7a2c10';
    ctx.beginPath(); ctx.arc(-s * 0.42, -s * 3.7, Math.max(1.2, s * 0.24), 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.42, -s * 3.7, Math.max(1.2, s * 0.24), 0, 7); ctx.fill();
  } else { // Ember Warden: a horned colossus of basalt and fire
    const big = s * 1.9;
    ctx.strokeStyle = '#33262a'; ctx.lineWidth = Math.max(3, big * 1.5); ctx.lineCap = 'round';
    const run = Math.sin(e.walkPhase) * 0.7;
    ctx.beginPath(); ctx.moveTo(-big * 1.1, -big * 4.4); ctx.lineTo((-1.1 + run) * big, -big * 0.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(big * 1.1, -big * 4.4); ctx.lineTo((1.1 - run) * big, -big * 0.2); ctx.stroke();
    ctx.fillStyle = hurt ? '#b04a34' : '#4a3238';
    ctx.beginPath();
    ctx.moveTo(-big * 2.7, -big * 10.6); ctx.lineTo(big * 2.7, -big * 10.6);
    ctx.lineTo(big * 2.0, -big * 4.2); ctx.lineTo(-big * 2.0, -big * 4.2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ff7a3c'; ctx.lineWidth = Math.max(1.6, big * 0.34);
    ctx.beginPath();
    ctx.moveTo(-big * 1.6, -big * 9.6); ctx.lineTo(-big * 0.4, -big * 7.6); ctx.lineTo(-big * 1.1, -big * 5.6);
    ctx.moveTo(big * 1.5, -big * 9.8); ctx.lineTo(big * 0.5, -big * 7.9); ctx.lineTo(big * 1.3, -big * 5.4);
    ctx.stroke();
    glowOrb(ctx, { x: 0, y: -big * 8.2 }, big * 6.5, 'rgba(255,120,50,0.85)', 0.8);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(0, -big * 8.2, big * 0.95, 0, 7); ctx.fill();
    ctx.strokeStyle = '#33262a'; ctx.lineWidth = Math.max(3, big * 1.35);
    ctx.beginPath(); ctx.moveTo(-big * 2.6, -big * 10.2); ctx.lineTo(-big * 4.3, -big * 6.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(big * 2.6, -big * 10.2); ctx.lineTo(big * 4.3, -big * 6.2); ctx.stroke();
    ctx.fillStyle = hurt ? '#b04a34' : '#3d2b30';
    ctx.beginPath(); ctx.arc(0, -big * 12.3, big * 1.75, 0, 7); ctx.fill();
    ctx.strokeStyle = '#d8c9a8'; ctx.lineWidth = Math.max(2.4, big * 0.62);
    ctx.beginPath(); ctx.moveTo(-big * 1.5, -big * 13.3);
    ctx.quadraticCurveTo(-big * 3.6, -big * 14.6, -big * 4.1, -big * 12.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(big * 1.5, -big * 13.3);
    ctx.quadraticCurveTo(big * 3.6, -big * 14.6, big * 4.1, -big * 12.4); ctx.stroke();
    ctx.fillStyle = '#ffb03a';
    ctx.beginPath(); ctx.arc(-big * 0.62, -big * 12.35, Math.max(1.8, big * 0.3), 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(big * 0.62, -big * 12.35, Math.max(1.8, big * 0.3), 0, 7); ctx.fill();
  }
  ctx.restore();
  // Health bar when hurt or close
  if ((e.hp < e.maxHp || p.depth < 90) && e.hp > 0) {
    const w = e.type === 'warden' ? 92 : 46;
    const yOff = e.type === 'warden' ? s * 30 : s * 9.4;
    ctx.fillStyle = 'rgba(12,18,28,0.66)';
    ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - yOff - 13, w, 8, 4); ctx.fill();
    ctx.fillStyle = e.type === 'warden' ? '#ff7a3c' : '#e4572e';
    ctx.beginPath(); ctx.roundRect(p.x - w / 2 + 1.5, p.y - yOff - 11.5, (w - 3) * Math.max(0, e.hp / e.maxHp), 5, 2.5); ctx.fill();
    if (e.type === 'warden') {
      ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd9b0';
      ctx.fillText('EMBER WARDEN', p.x, p.y - yOff - 19);
    }
  }
}

// ---- The frame: sky, terrain mesh, water, route, world, actors, labels ----
export function renderWorld(ctx, state, cam) {
  const basis = cameraBasis(cam);
  const sky = skyAt(state.timeOfDay);
  const night = 1 - Math.min(1, sky.sun * 1.7);
  drawSky(ctx, state, cam, basis, sky);

  const drawList = [];
  const focusX = state.player.x, focusZ = state.player.z;
  const sun = sunDirection(state.timeOfDay);
  const light = 0.34 + 0.78 * sky.sun;

  // Terrain mesh, snapped to a world grid so it never swims as you move.
  const STEP = 27, EXTENT = 850;
  const gx0 = Math.floor((focusX - EXTENT) / STEP), gx1 = Math.ceil((focusX + EXTENT) / STEP);
  const gz0 = Math.floor((focusZ - EXTENT) / STEP), gz1 = Math.ceil((focusZ + EXTENT) / STEP);
  const heights = new Map();
  const H = (ix, iz) => {
    const k = ix * 100000 + iz;
    let v = heights.get(k);
    if (v === undefined) { v = heightAt(ix * STEP, iz * STEP); heights.set(k, v); }
    return v;
  };
  for (let ix = gx0; ix < gx1; ix++) {
    for (let iz = gz0; iz < gz1; iz++) {
      const x0 = ix * STEP, z0 = iz * STEP, x1 = x0 + STEP, z1 = z0 + STEP;
      const cx = x0 + STEP / 2, cz = z0 + STEP / 2;
      const distF = Math.hypot(cx - focusX, cz - focusZ);
      if (distF > EXTENT + 60) continue;
      const h00 = H(ix, iz), h10 = H(ix + 1, iz), h11 = H(ix + 1, iz + 1), h01 = H(ix, iz + 1);
      const hc = (h00 + h10 + h11 + h01) / 4;
      const depth = toCameraSpace(cam, basis, cx, hc, cz)[2];
      if (depth < -60) continue;
      const nx = (h01 + h11 - h00 - h10) / (2 * STEP);
      const nz = (h10 + h11 - h00 - h01) / (2 * STEP);
      const nDot = Math.max(0.25, Math.min(1.25, 0.82 - nx * sun[0] * 2.2 - nz * sun[2] * 2.2 + sun[1] * 0.35));
      const fog = Math.min(0.82, Math.max(0, (depth - 260) / 1050));
      const color = terrainColor(cx, cz, hc, light * nDot, fog, sky.fog);
      drawList.push({
        d: depth + 4000,
        fn: () => drawPolygon3D(ctx, cam, basis,
          [[x0, h00, z0], [x1, h10, z0], [x1, h11, z1], [x0, h01, z1]], color),
      });
      // Water sheet over drowned ground, with a moving sparkle.
      if (hc < WORLD.seaLevel + 1.5) {
        const wFog = Math.min(0.8, Math.max(0, (depth - 260) / 1050));
        const sparkle = 0.96 + 0.07 * Math.sin(state.time * 1.8 + cx * 0.05 + cz * 0.04);
        const wc = mixColor([38 * sparkle, 128 * sparkle, 168 * sparkle], sky.fog, wFog);
        const dim = 0.35 + 0.65 * sky.sun;
        drawList.push({
          d: depth + 3990,
          fn: () => drawPolygon3D(ctx, cam, basis,
            [[x0, WORLD.seaLevel, z0], [x1, WORLD.seaLevel, z0], [x1, WORLD.seaLevel, z1], [x0, WORLD.seaLevel, z1]],
            css([wc[0] * dim + 20, wc[1] * dim + 16, wc[2] * dim + 22], 0.88)),
        });
      }
    }
  }

  const addItem = (x, y, z, fn, bias = 0) => {
    const depth = toCameraSpace(cam, basis, x, y, z)[2];
    if (depth < 2) return;
    drawList.push({ d: depth + bias, fn });
  };

  // Glowing route motes from the player's feet to the quest target.
  const target = state.questTarget;
  if (target && state.mode === 'play') {
    const dx = target.x - focusX, dz = target.z - focusZ;
    const dist = Math.hypot(dx, dz);
    const steps = Math.min(46, Math.floor(dist / 17));
    for (let i = 2; i <= steps; i++) {
      const t = i / Math.max(1, dist / 17);
      const rx = focusX + dx * t, rz = focusZ + dz * t;
      const ry = Math.max(heightAt(rx, rz), WORLD.seaLevel) + 1.5 + Math.sin(state.time * 3 + i) * 0.45;
      addItem(rx, ry, rz, () => {
        const p = project(cam, basis, rx, ry, rz);
        if (!p) return;
        const pulse = 0.65 + 0.35 * Math.sin(state.time * 4 - i * 0.55);
        glowOrb(ctx, p, Math.max(6, p.scale * 4.6), 'rgba(255,205,90,0.9)', 0.42 * pulse);
        ctx.fillStyle = `rgba(255,232,160,${pulse})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.8, p.scale * 0.85), 0, 7); ctx.fill();
      });
    }
  }

  // Lantern posts line the roads; they wake at dusk.
  for (const post of state.lanternPosts) {
    if (Math.hypot(post.x - focusX, post.z - focusZ) > 620) continue;
    addItem(post.x, post.y + 7, post.z, () => {
      const p = project(cam, basis, post.x, post.y, post.z);
      if (!p) return;
      const s = p.scale;
      ctx.strokeStyle = '#4a3626'; ctx.lineWidth = Math.max(1.6, s * 0.55);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - s * 7.4); ctx.stroke();
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.roundRect(p.x - s * 0.95, p.y - s * 9.3, s * 1.9, s * 2.3, s * 0.4); ctx.fill();
      ctx.strokeStyle = '#4a3626'; ctx.lineWidth = Math.max(1, s * 0.3);
      ctx.strokeRect(p.x - s * 0.95, p.y - s * 9.3, s * 1.9, s * 2.3);
      if (night > 0.12) glowOrb(ctx, { x: p.x, y: p.y - s * 8.1 }, s * 13, 'rgba(255,190,90,0.9)', 0.75 * night + 0.2);
    });
  }

  for (const prop of state.props) {
    const d = Math.hypot(prop.x - focusX, prop.z - focusZ);
    const limit = (prop.kind === 'grass' || prop.kind === 'flower') ? 300 : 820;
    if (d > limit) continue;
    addItem(prop.x, prop.y + 6, prop.z, () => drawProp(ctx, state, cam, basis, prop, night));
  }

  for (const house of HOUSES) {
    if (Math.hypot(house.x - focusX, house.z - focusZ) > 900) continue;
    addItem(house.x, heightAt(house.x, house.z) + house.h, house.z, () => {
      const base = heightAt(house.x, house.z);
      drawBox(ctx, cam, basis, house.x, base - 1, house.z, house.w, house.h + 1, house.d, house.rot, house.wall, house.roof);
      // Warm windows and a door, facing the lane.
      const win = (lx, ly) => {
        const [wx, wz] = rotated(house.x, house.z, house.rot, lx, house.d / 2 + 0.15);
        const p = project(cam, basis, wx, base + ly, wz);
        if (!p) return;
        ctx.fillStyle = night > 0.2 ? '#ffd98a' : '#7fa8bc';
        const w = Math.max(2.5, p.scale * 2.1), h = Math.max(3.5, p.scale * 2.9);
        ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
        if (night > 0.2) glowOrb(ctx, p, p.scale * 8, 'rgba(255,200,100,0.8)', 0.5 * night);
      };
      win(-house.w * 0.27, house.h * 0.58);
      win(house.w * 0.27, house.h * 0.58);
      const [dx2, dz2] = rotated(house.x, house.z, house.rot, 0, house.d / 2 + 0.15);
      const dp = project(cam, basis, dx2, base + 3.4, dz2);
      if (dp) {
        ctx.fillStyle = '#6b4a2f';
        ctx.fillRect(dp.x - dp.scale * 1.7, dp.y - dp.scale * 3.4, dp.scale * 3.4, dp.scale * 6.8);
      }
    });
  }

  addItem(560, heightAt(560, 300) + 30, 300, () => drawLighthouse(ctx, state, cam, basis, state.litLanterns.has('lighthouse')));
  addItem(-330, heightAt(-330, -40) + 20, -40, () => drawWindmill(ctx, state, cam, basis));
  addItem(-60, heightAt(-60, -330) + 12, -330, () => drawShrine(ctx, state, cam, basis));
  addItem(-370, heightAt(-370, 500) + 12, 500, () => drawRuins(ctx, cam, basis));
  addItem(-540, heightAt(-540, -450) + 14, -450, () => drawGreatLantern(ctx, state, cam, basis, state.litLanterns.has('greatlantern')));
  addItem(state.boat.x, state.boat.y + 6, state.boat.z, () => drawDockAndBoat(ctx, state, cam, basis));

  // Crystal cave mouth and the heart tree.
  addItem(40, heightAt(40, -120) + 8, -120, () => {
    const base = heightAt(40, -120);
    drawBox(ctx, cam, basis, 40, base - 1, -120, 26, 19, 10, 0.5, '#6a6a7a', null);
    const mouth = project(cam, basis, 40, base + 6.5, -114);
    if (mouth) {
      ctx.fillStyle = '#14101f';
      ctx.beginPath();
      ctx.ellipse(mouth.x, mouth.y, mouth.scale * 5.4, mouth.scale * 6.8, 0, 0, 7);
      ctx.fill();
      glowOrb(ctx, mouth, mouth.scale * 13, 'rgba(150,120,255,0.65)', 0.55);
    }
  });
  addItem(300, heightAt(300, -430) + 16, -430, () => {
    const base = heightAt(300, -430);
    const p = project(cam, basis, 300, base, -430);
    if (!p) return;
    const s = p.scale;
    ctx.strokeStyle = '#5c4028'; ctx.lineWidth = Math.max(3, s * 3.4); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 2, p.y - s * 15, p.x - s * 1, p.y - s * 27); ctx.stroke();
    ctx.lineWidth = Math.max(2, s * 1.7);
    [[-13, -36], [11, -38], [0, -42]].forEach(([ox, oy]) => {
      ctx.beginPath(); ctx.moveTo(p.x - s, p.y - s * 25);
      ctx.quadraticCurveTo(p.x + ox * s * 0.5, p.y + oy * s * 0.82, p.x + ox * s, p.y + oy * s); ctx.stroke();
    });
    ['#2c7a4a', '#35955c', '#46b06e'].forEach((g, i) => {
      ctx.fillStyle = g;
      [[-13, -39, 11], [11, -41, 12], [0, -47, 13], [-4, -36, 9], [6, -35, 9]].forEach(([ox, oy, r]) => {
        if ((i + ox) % 3 === 0) return;
        ctx.beginPath();
        ctx.arc(p.x + ox * s + Math.sin(state.time + i) * s * 0.5, p.y + oy * s, r * s * (0.8 + i * 0.14), 0, 7);
        ctx.fill();
      });
    });
    for (let i = 0; i < 7; i++) { // hanging lanterns in the boughs
      const lx = p.x + Math.sin(i * 2.3) * s * 11, ly = p.y - s * (31 + (i % 3) * 4);
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(lx, ly, Math.max(1.8, s * 0.95), 0, 7); ctx.fill();
      if (night > 0.15) glowOrb(ctx, { x: lx, y: ly }, s * 8, 'rgba(255,200,100,0.85)', 0.6 * night);
    }
  });

  // Sky rings above the shrine.
  for (const ring of state.skyRings) {
    addItem(ring.x, ring.y, ring.z, () => {
      const p = project(cam, basis, ring.x, ring.y, ring.z);
      if (!p) return;
      const r = 9.5 * p.scale;
      ctx.strokeStyle = ring.done ? 'rgba(140,220,180,0.55)' : '#ffd166';
      ctx.lineWidth = Math.max(2.4, p.scale * 1.15);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.94, 0, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = Math.max(1.2, p.scale * 0.4);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.88, r * 0.82, 0, 0, 7); ctx.stroke();
      if (!ring.done) glowOrb(ctx, p, r * 1.7, 'rgba(255,205,90,0.55)', 0.45);
    });
  }

  // Pickups bob and sparkle so exploration pays visibly.
  for (const pk of state.pickups) {
    if (pk.taken || Math.hypot(pk.x - focusX, pk.z - focusZ) > 520) continue;
    addItem(pk.x, pk.y + 3, pk.z, () => {
      const bobY = pk.y + 2.6 + Math.sin(state.time * 2.6 + pk.bob) * 0.55;
      const p = project(cam, basis, pk.x, bobY, pk.z);
      if (!p) return;
      const s = p.scale;
      const colors = { shard: '#ff9a3c', herb: '#7fe08a', coin: '#f2d16b', potion: '#ff6b81' };
      glowOrb(ctx, p, Math.max(9, s * 8), 'rgba(255,210,120,0.75)', 0.6);
      ctx.fillStyle = colors[pk.item] || '#ffffff';
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(state.time * 1.8 + pk.bob);
      const r = Math.max(3.4, s * 1.35);
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.5); ctx.lineTo(r, 0); ctx.lineTo(0, r * 1.5); ctx.lineTo(-r, 0);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    });
  }

  for (const npc of state.npcs) {
    if (Math.hypot(npc.x - focusX, npc.z - focusZ) > 700) continue;
    addItem(npc.x, npc.y + 6, npc.z, () => drawPerson(ctx, state, cam, basis, npc, {
      cloak: npc.hue, trim: '#fdf3da', name: npc.name,
    }), -28);
  }
  for (const e of state.enemies) {
    if (e.dead || Math.hypot(e.x - focusX, e.z - focusZ) > 760) continue;
    addItem(e.x, e.y + 5, e.z, () => drawEnemy(ctx, state, cam, basis, e));
  }

  // The hero, last among equals so she is never swallowed by a hedge.
  addItem(state.player.x, state.player.y + 6, state.player.z, () => {
    drawPerson(ctx, state, cam, basis, state.player, {
      cloak: '#1f8a80', trim: '#f4c95d', hood: '#14665e', backpack: true,
      sword: state.mode === 'play' && !state.sailing, lantern: true,
      moving: state.player.moving, swing: state.player.swingT > 0 ? state.player.swingT / 0.32 : 0,
      gliderOpen: state.gliding,
    });
  }, -6);

  drawList.sort((a, b) => b.d - a.d);
  for (const item of drawList) item.fn();

  // Particles (hits, pickups, lantern sparks, rain of embers at the crater).
  for (const pt of state.particles) {
    const p = project(cam, basis, pt.x, pt.y, pt.z);
    if (!p) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, pt.size * p.scale), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const ft of state.floatTexts) {
    const p = project(cam, basis, ft.x, ft.y, ft.z);
    if (!p) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, ft.life));
    ctx.font = `800 ${Math.max(13, Math.min(26, p.scale * 5.2))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,16,10,0.75)';
    ctx.strokeText(ft.text, p.x, p.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;

  // Landmark nameplates: the horizon tells you where you can go.
  if (state.mode === 'play') {
    for (const lm of LANDMARKS) {
      const d = Math.hypot(lm.x - focusX, lm.z - focusZ);
      if (d < 95 || d > 1150) continue;
      const y = heightAt(lm.x, lm.z) + (lm.kind === 'lighthouse' ? 74 : lm.summit ? 40 : 34);
      const p = project(cam, basis, lm.x, y, lm.z);
      if (!p || p.x < 40 || p.x > VIEW_W - 40 || p.y < 60 || p.y > VIEW_H - 90) continue;
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const label = `${lm.icon} ${lm.name}`;
      const w = ctx.measureText(label).width + 18;
      ctx.globalAlpha = Math.max(0.35, Math.min(0.92, 1.25 - d / 900));
      ctx.fillStyle = 'rgba(14,24,38,0.58)';
      ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - 12, w, 23, 11); ctx.fill();
      ctx.fillStyle = '#ffeec4';
      ctx.fillText(label, p.x, p.y + 4);
      ctx.globalAlpha = 1;
    }
    // Quest marker: a bobbing diamond with the distance, always findable.
    if (target) {
      const ty = Math.max(heightAt(target.x, target.z), WORLD.seaLevel) + 17;
      const p = project(cam, basis, target.x, ty + Math.sin(state.time * 2.6) * 1.6, target.z);
      const dist = Math.round(Math.hypot(target.x - focusX, target.z - focusZ));
      if (p && dist > 14) {
        const cx = Math.max(56, Math.min(VIEW_W - 56, p.x));
        const cy = Math.max(86, Math.min(VIEW_H - 130, p.y));
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(-8, -8, 16, 16);
        ctx.strokeStyle = '#7a4a10'; ctx.lineWidth = 2; ctx.strokeRect(-8, -8, 16, 16);
        ctx.restore();
        ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,16,10,0.7)';
        ctx.strokeText(`${target.label} · ${dist}m`, cx, cy + 30);
        ctx.fillStyle = '#ffe9a8';
        ctx.fillText(`${target.label} · ${dist}m`, cx, cy + 30);
      }
    }
  }

  // Weather and grade.
  if (state.weather === 'rain') {
    ctx.strokeStyle = 'rgba(190,220,255,0.4)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 130; i++) {
      const rx = ((i * 331 + state.time * 620) % 1400) - 60;
      const ry = ((i * 197 + state.time * 980) % 780) - 30;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 17);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(40,60,90,0.16)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(8,12,24,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (state.hurtFlash > 0) {
    ctx.fillStyle = `rgba(210,50,40,${state.hurtFlash * 0.32})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}
