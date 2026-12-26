// Save games live in localStorage: position, quest stage, inventory,
// discovered landmarks and lit lanterns survive a closed tab.

const KEY = 'emberfall-archipelago-save-v1';

export function saveGame(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      x: state.player.x, z: state.player.z, hp: state.player.hp,
      level: state.player.level, xp: state.player.xp, gold: state.player.gold,
      quest: state.questIndex, progress: state.questProgress,
      inventory: state.inventory, discovered: [...state.discovered],
      lit: [...state.litLanterns], glider: state.hasGlider,
      timeOfDay: state.timeOfDay, playSeconds: state.playSeconds,
    }));
    return true;
  } catch { return false; }
}

export function loadGame() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function clearSave() { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }
export function hasSave() { return loadGame() !== null; }
