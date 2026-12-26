// Entities: the living, collectable and fightable population of Emberfall —
// villagers on their rounds, ash-wolves in the ruins, wisps over the crater,
// and the shards, herbs and coins that reward leaving the road.
import { NPCS, ENEMY_TYPES } from './world-data.js';
import { heightAt, roadDistance, seededRandom } from './terrain.js';

export function scatterProps() {
  const rnd = seededRandom(20261227);
  const props = [];
  const scatter = (kind, count, area, minH, maxH) => {
    let placed = 0, guard = 0;
    while (placed < count && guard++ < count * 40) {
      const x = area.x + (rnd() * 2 - 1) * area.r;
      const z = area.z + (rnd() * 2 - 1) * area.r;
      const h = heightAt(x, z);
      if (h < minH || h > maxH) continue;
      if (roadDistance(x, z) < 15) continue;
      if (Math.hypot(x + 190, z - 120) < 78 && kind === 'tree') continue;
      props.push({ kind, x, z, y: h, s: 0.8 + rnd() * 0.7, rot: rnd() * Math.PI * 2, seed: rnd() });
      placed++;
    }
  };
  scatter('pine', 340, { x: 300, z: -430, r: 250 }, 2, 26);      // Whisperwood
  scatter('tree', 300, { x: -120, z: 0, r: 520 }, 2, 24);        // home island
  scatter('tree', 110, { x: 560, z: 330, r: 230 }, 2, 24);       // Sunspire
  scatter('tree', 90, { x: -370, z: 510, r: 220 }, 2, 20);       // ruins isle
  scatter('palm', 90, { x: 60, z: 330, r: 300 }, 0.8, 7);        // Tideglass shore
  scatter('palm', 60, { x: 560, z: 330, r: 250 }, 0.8, 7);
  scatter('rock', 220, { x: -200, z: -100, r: 700 }, 1, 46);
  scatter('crystal', 46, { x: 40, z: -120, r: 150 }, 2, 30);     // Crystal Cave field
  scatter('flower', 260, { x: -140, z: 60, r: 480 }, 1.5, 22);
  scatter('grass', 420, { x: -100, z: 0, r: 560 }, 1.2, 26);
  scatter('mushroom', 70, { x: 300, z: -430, r: 220 }, 2, 24);
  return props;
}

export function makePickups() {
  const rnd = seededRandom(777);
  const pickups = [];
  const add = (item, x, z) => pickups.push({ item, x, z, y: heightAt(x, z), taken: false, bob: rnd() * 6 });
  // Quest shards: five in the Whisperwood, spares at the ruins and cave.
  [[250, -380], [330, -470], [390, -400], [280, -500], [210, -450], [350, -350],
   [-350, 480], [-400, 530], [30, -100], [70, -150]].forEach(([x, z]) => add('shard', x, z));
  for (let i = 0; i < 26; i++) {
    const x = -420 + rnd() * 900, z = -520 + rnd() * 1000;
    if (heightAt(x, z) > 1.6) add('herb', x, z);
  }
  for (let i = 0; i < 30; i++) {
    const x = -600 + rnd() * 1250, z = -600 + rnd() * 1200;
    if (heightAt(x, z) > 1.2) add('coin', x, z);
  }
  return pickups;
}

export function makeNpcs() {
  return NPCS.map((n, i) => ({
    ...n, y: heightAt(n.x, n.z), homeX: n.x, homeZ: n.z,
    heading: i * 1.3, walkPhase: i * 2, wanderT: 2 + i, lineIndex: 0, moving: false,
  }));
}

export function makeEnemies() {
  const enemies = [];
  const add = (type, x, z) => enemies.push({
    type, x, z, y: heightAt(x, z), homeX: x, homeZ: z,
    hp: ENEMY_TYPES[type].hp, maxHp: ENEMY_TYPES[type].hp,
    heading: Math.random() * 6, state: 'idle', attackT: 0, hurtT: 0,
    walkPhase: Math.random() * 6, dead: false, respawnT: 0,
  });
  // Ash-wolves den in the ruins (quest 3) and prowl the forest edge.
  [[-360, 490], [-395, 520], [-340, 535], [-385, 465], [180, -360], [420, -470]]
    .forEach(([x, z]) => add('wolf', x, z));
  // Ember wisps drift over the volcano slopes and the crystal field.
  [[-480, -380], [-600, -520], [-450, -500], [40, -90], [90, -170]]
    .forEach(([x, z]) => add('wisp', x, z));
  add('warden', -512, -428); // guards the Great Lantern approach
  return enemies;
}

export function updateNpcs(npcs, dt, time) {
  for (const n of npcs) {
    n.wanderT -= dt;
    if (n.wanderT <= 0) {
      n.wanderT = 3 + Math.random() * 5;
      n.heading = Math.random() * Math.PI * 2;
      n.moving = Math.random() < 0.65;
    }
    const dHome = Math.hypot(n.x - n.homeX, n.z - n.homeZ);
    if (dHome > 42) { n.heading = Math.atan2(n.homeX - n.x, n.homeZ - n.z); n.moving = true; }
    if (n.moving) {
      n.x += Math.sin(n.heading) * 4.2 * dt;
      n.z += Math.cos(n.heading) * 4.2 * dt;
      n.walkPhase += dt * 7;
    }
    n.y = heightAt(n.x, n.z);
    n.bob = Math.sin(time * 2 + n.walkPhase) * 0.05;
  }
}

export function updateEnemies(enemies, player, dt, onPlayerHit) {
  for (const e of enemies) {
    if (e.dead) {
      e.respawnT -= dt;
      if (e.respawnT <= 0 && e.type !== 'warden') {
        e.dead = false; e.hp = e.maxHp; e.x = e.homeX; e.z = e.homeZ;
      }
      continue;
    }
    const spec = ENEMY_TYPES[e.type];
    const dx = player.x - e.x, dz = player.z - e.z;
    const dist = Math.hypot(dx, dz);
    const aggro = e.type === 'warden' ? 95 : 62;
    e.hurtT = Math.max(0, e.hurtT - dt);
    e.attackT = Math.max(0, e.attackT - dt);
    if (dist < aggro && player.hp > 0) {
      e.state = 'chase';
      e.heading = Math.atan2(dx, dz);
      const reach = e.type === 'warden' ? 7.5 : 5;
      if (dist > reach) {
        e.x += Math.sin(e.heading) * spec.speed * dt;
        e.z += Math.cos(e.heading) * spec.speed * dt;
        e.walkPhase += dt * 9;
      } else if (e.attackT <= 0) {
        e.attackT = e.type === 'warden' ? 1.5 : 1.05;
        onPlayerHit(spec.dmg, e);
      }
    } else {
      e.state = 'idle';
      if (Math.random() < dt * 0.25) e.heading = Math.random() * Math.PI * 2;
      const dHome = Math.hypot(e.x - e.homeX, e.z - e.homeZ);
      if (dHome > 30) e.heading = Math.atan2(e.homeX - e.x, e.homeZ - e.z);
      e.x += Math.sin(e.heading) * 2.2 * dt;
      e.z += Math.cos(e.heading) * 2.2 * dt;
      e.walkPhase += dt * 4;
    }
    e.y = heightAt(e.x, e.z) + (e.type === 'wisp' ? 3.2 + Math.sin(e.walkPhase * 0.7) * 0.7 : 0);
  }
}
