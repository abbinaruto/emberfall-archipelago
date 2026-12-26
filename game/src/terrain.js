// Terrain: one height function drives the 3D mesh, the minimap, the full map
// and every footstep, so the map always matches the world it promises.
import { ROADS, WORLD } from './world-data.js';

const ISLANDS = [
  { x: -120, z: 0, r: 560, amp: 24 },     // home island: village, shrine, cave
  { x: 320, z: -440, r: 320, amp: 20 },   // Whisperwood isle
  { x: 560, z: 330, r: 300, amp: 19 },    // Sunspire isle
  { x: -370, z: 510, r: 280, amp: 15 },   // ruins isle
  { x: 60, z: 330, r: 260, amp: 10 },     // Tideglass shallows
];

function ridgeNoise(x, z) {
  return Math.sin(x * 0.011 + z * 0.006) * 2.4
       + Math.sin(x * 0.004 - z * 0.009 + 1.7) * 3.4
       + Math.cos((x + z) * 0.017) * 1.1;
}

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  const ex = ax + dx * t - px, ez = az + dz * t - pz;
  return Math.hypot(ex, ez);
}

export function roadDistance(x, z) {
  let best = 1e9;
  for (const road of ROADS)
    for (let i = 0; i < road.length - 1; i++)
      best = Math.min(best, distToSegment(x, z, road[i][0], road[i][1], road[i + 1][0], road[i + 1][1]));
  return best;
}

export function heightAt(x, z) {
  let h = -7;
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z) / isl.r;
    if (d < 1.35) h = Math.max(h, -7 + isl.amp * Math.pow(Math.max(0, 1 - d * d), 1.35));
  }
  // Ember Volcano: a true cone with a crater lip, climbable by the road spiral.
  const vd = Math.hypot(x + 540, z + 450);
  const cone = 64 * Math.max(0, 1 - vd / 330);
  h = Math.max(h, -6 + cone - (vd < 46 ? (46 - vd) * 0.22 : 0));
  // Sky Shrine plateau and Windmill Hill read as landmarks from far away.
  h += 15 * Math.exp(-((x + 60) ** 2 + (z + 330) ** 2) / (2 * 120 ** 2));
  h += 9 * Math.exp(-((x + 330) ** 2 + (z + 40) ** 2) / (2 * 110 ** 2));
  h += 11 * Math.exp(-((x - 560) ** 2 + (z - 300) ** 2) / (2 * 95 ** 2));
  if (h > 1.2) h += ridgeNoise(x, z) * Math.min(1, (h - 1.2) / 9);
  // Village green is level ground; roads are gently graded into the hills.
  const vg = Math.hypot(x + 190, z - 120);
  if (vg < 130) h = h * (vg / 130) + 5.2 * (1 - vg / 130);
  const rd = roadDistance(x, z);
  if (rd < 26 && h > 0.8 && vd > 85) h = h * (0.8 + 0.2 * rd / 26) + 0.4;
  return h;
}

export function slopeAt(x, z) {
  const e = 6;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

export function biomeAt(x, z, h) {
  if (h < WORLD.seaLevel + 0.7) return 'sand';
  const vd = Math.hypot(x + 540, z + 450);
  if (vd < 200 && h > 16) return h > 42 ? 'lava-rock' : 'ash';
  if (h > 34) return 'snow';
  if (h > 22) return 'rock';
  const forest = Math.hypot(x - 300, z + 430);
  if (forest < 250) return 'forest-floor';
  const ruins = Math.hypot(x + 370, z - 500);
  if (ruins < 170) return 'moss-stone';
  return 'meadow';
}

const BIOME_COLORS = {
  sand: [232, 205, 150], meadow: [96, 176, 92], 'forest-floor': [58, 132, 74],
  rock: [128, 124, 132], snow: [240, 244, 248], ash: [86, 72, 72],
  'lava-rock': [64, 48, 52], 'moss-stone': [104, 148, 108], road: [196, 160, 108],
  seabed: [64, 140, 160],
};

export function terrainColor(x, z, h, shade, fog, fogColor) {
  let key = biomeAt(x, z, h);
  if (h < WORLD.seaLevel - 0.4) key = 'seabed';
  else if (roadDistance(x, z) < 11 && h > 1) key = 'road';
  const c = BIOME_COLORS[key];
  const hash = Math.abs(Math.sin(Math.floor(x / 27) * 127.1 + Math.floor(z / 27) * 311.7) * 43758.5453) % 1;
  const vary = 0.88 + 0.2 * hash;
  const r = c[0] * shade * vary, g = c[1] * shade * vary, b = c[2] * shade * vary;
  return `rgb(${Math.round(r + (fogColor[0] - r) * fog)},${Math.round(g + (fogColor[1] - g) * fog)},${Math.round(b + (fogColor[2] - b) * fog)})`;
}

// Deterministic scatter so trees and rocks stand in the same place every visit.
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
