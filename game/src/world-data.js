// Emberfall Archipelago: the named world — regions, landmarks, people, quests.
// Every place the map shows is a place the player can walk, sail or glide to.

export const WORLD = {
  name: 'Emberfall Archipelago',
  subtitle: 'The Five Lanterns',
  bounds: 980,
  seaLevel: 0.4,
  start: { x: -196, z: 168, heading: 2.55 },
  dock: { x: 96, z: 268 },
};

export const REGIONS = [
  { id: 'village', name: 'Lantern Village', x: -190, z: 120, r: 150, color: '#e8b04b' },
  { id: 'forest', name: 'Whisperwood', x: 300, z: -430, r: 230, color: '#4fae62' },
  { id: 'volcano', name: 'Ember Volcano', x: -540, z: -450, r: 240, color: '#e4572e' },
  { id: 'bay', name: 'Tideglass Bay', x: 150, z: 300, r: 190, color: '#3fa7c4' },
  { id: 'spire', name: 'Sunspire Isle', x: 560, z: 330, r: 210, color: '#f2d16b' },
  { id: 'ruins', name: 'Sunken Ruins', x: -370, z: 500, r: 200, color: '#9b8bd4' },
  { id: 'shrine', name: 'Sky Shrine', x: -60, z: -330, r: 170, color: '#7fd4c1' },
];

export const LANDMARKS = [
  { id: 'village', name: 'Lantern Village', icon: '⌂', x: -190, z: 120, kind: 'village' },
  { id: 'windmill', name: 'Windmill Hill', icon: '✦', x: -330, z: -40, kind: 'windmill' },
  { id: 'dock', name: 'Tideglass Dock', icon: '⚓', x: 96, z: 268, kind: 'dock' },
  { id: 'lighthouse', name: 'Sunspire Lighthouse', icon: '☀', x: 560, z: 300, kind: 'lighthouse' },
  { id: 'volcano', name: 'Ember Volcano', icon: '▲', x: -540, z: -450, kind: 'volcano' },
  { id: 'greatlantern', name: 'The Great Lantern', icon: '◆', x: -540, z: -450, kind: 'lantern', summit: true },
  { id: 'shrine', name: 'Sky Shrine', icon: '✧', x: -60, z: -330, kind: 'shrine' },
  { id: 'forest', name: 'Whisperwood Heart', icon: '♣', x: 300, z: -430, kind: 'hearttree' },
  { id: 'ruins', name: 'Sunken Ruins', icon: '♜', x: -370, z: 500, kind: 'ruins' },
  { id: 'cave', name: 'Crystal Cave', icon: '◇', x: 40, z: -120, kind: 'cave' },
];

// The road the route line follows: village -> dock, village -> shrine -> forest.
export const ROADS = [
  [[-190, 120], [-120, 170], [-40, 205], [40, 240], [96, 268]],
  [[-190, 120], [-170, 20], [-120, -90], [-80, -210], [-60, -330]],
  [[-60, -330], [60, -360], [180, -400], [300, -430]],
  [[-190, 120], [-260, 40], [-330, -40], [-420, -220], [-500, -380], [-540, -450]],
  [[-190, 120], [-250, 260], [-320, 400], [-370, 500]],
  [[560, 420], [560, 360], [560, 300]],
];

export const NPCS = [
  { id: 'mira', name: 'Elder Mira', role: 'Keeper of Lanterns', x: -186, z: 104, hue: '#e8b04b', lines: [
    'The five lanterns have gone dark, traveller, and the ash-wolves grow bold.',
    'Gather ember shards in the Whisperwood, then light the Sunspire across the bay.',
    'When the Great Lantern burns again, Emberfall will remember your name.'] },
  { id: 'tomas', name: 'Tomas the Ferryman', role: 'Boatwright', x: 84, z: 252, hue: '#3fa7c4', lines: [
    'My skiff is yours — press F at the dock. Mind the shallows near the ruins.',
    'Sail east for the Sunspire. The current pushes you south, so aim high.'] },
  { id: 'wren', name: 'Wren', role: 'Herbalist', x: -214, z: 142, hue: '#4fae62', lines: [
    'Moon-herbs glow after dusk. Two herbs brew a tonic — press C to craft.',
    'Ash-wolves hate lantern light. Fight near a lit post if you can.'] },
  { id: 'bram', name: 'Bram', role: 'Blacksmith', x: -164, z: 140, hue: '#c46a3f', lines: [
    'Your blade is honest steel. Click to swing, and keep your feet moving.',
    'The Ember Warden guards the summit. Bring tonics, bring courage.'] },
  { id: 'sela', name: 'Sela', role: 'Sky-watcher', x: -64, z: -318, hue: '#7fd4c1', lines: [
    'The shrine rings sing when you glide through them. Space, mid-air!',
    'From the Sky Shrine you can glide clear to the Whisperwood.'] },
  { id: 'pip', name: 'Pip', role: 'Village kid', x: -176, z: 158, hue: '#e4572e', lines: [
    'I counted forty gulls today! The lighthouse keeper owes me a sweet.',
    'If you light all five lanterns, I will draw you on the village wall!'] },
  { id: 'odda', name: 'Odda', role: 'Ruins diver', x: -352, z: 472, hue: '#9b8bd4', lines: [
    'The ruins sank with a king who loved riddles and hated stairs.',
    'Wolves den among the columns. Clear them and the shards are yours.'] },
  { id: 'fenn', name: 'Fenn', role: 'Lighthouse keeper', x: 548, z: 330, hue: '#f2d16b', lines: [
    'You sailed all this way? Then light her up — the bay is yours tonight.',
    'Ships steer by this flame. So, once, did I.'] },
];

export const QUESTS = [
  { id: 'q1', title: 'The Darkening', giver: 'Elder Mira',
    text: 'Speak with Elder Mira in Lantern Village', target: { x: -186, z: 104, label: 'Elder Mira' },
    kind: 'talk', npc: 'mira', reward: { gold: 20 } },
  { id: 'q2', title: 'Shards of the Whisperwood', giver: 'Elder Mira',
    text: 'Collect 5 ember shards', target: { x: 300, z: -430, label: 'Whisperwood' },
    kind: 'collect', item: 'shard', need: 5, reward: { gold: 40, item: 'potion' } },
  { id: 'q3', title: 'Wolves of the Ruins', giver: 'Odda',
    text: 'Defeat 3 ash-wolves at the Sunken Ruins', target: { x: -370, z: 500, label: 'Sunken Ruins' },
    kind: 'slay', enemy: 'wolf', need: 3, reward: { gold: 60, unlock: 'glider' } },
  { id: 'q4', title: 'Light the Sunspire', giver: 'Fenn',
    text: 'Sail east and light the Sunspire Lighthouse', target: { x: 560, z: 300, label: 'Sunspire Lighthouse' },
    kind: 'interact', landmark: 'lighthouse', reward: { gold: 80 } },
  { id: 'q5', title: 'Rings of the Sky Shrine', giver: 'Sela',
    text: 'Glide through 3 sky rings at the Sky Shrine', target: { x: -60, z: -330, label: 'Sky Shrine' },
    kind: 'rings', need: 3, reward: { gold: 100, item: 'potion' } },
  { id: 'q6', title: 'The Great Lantern', giver: 'Elder Mira',
    text: 'Climb Ember Volcano, defeat the Ember Warden, light the Great Lantern',
    target: { x: -540, z: -450, label: 'Ember Volcano summit' },
    kind: 'boss', reward: { gold: 250 } },
];

export const ITEMS = {
  shard: { name: 'Ember Shard', icon: '◆', color: '#ff9a3c' },
  herb: { name: 'Moon-herb', icon: '❀', color: '#7fe08a' },
  potion: { name: 'Lantern Tonic', icon: '⚗', color: '#ff6b81' },
  coin: { name: 'Old Coin', icon: '●', color: '#f2d16b' },
  glider: { name: 'Sky Glider', icon: '🪂', color: '#7fd4c1' },
};

export const ENEMY_TYPES = {
  wolf: { name: 'Ash-wolf', hp: 34, speed: 13.5, dmg: 9, xp: 18, color: '#4a4458' },
  wisp: { name: 'Ember Wisp', hp: 22, speed: 8, dmg: 7, xp: 24, color: '#ff7a3c' },
  warden: { name: 'Ember Warden', hp: 240, speed: 10, dmg: 20, xp: 300, color: '#8c2f1b' },
};
