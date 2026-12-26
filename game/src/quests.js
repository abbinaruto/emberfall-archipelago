// Quests, inventory and crafting: the five-lantern story chain, its rewards,
// and the small economy (shards, herbs, tonics, coins) that ties regions together.
import { QUESTS, ITEMS } from './world-data.js';

export function currentQuest(state) {
  return state.questIndex < QUESTS.length ? QUESTS[state.questIndex] : null;
}

export function questObjectiveText(state) {
  const q = currentQuest(state);
  if (!q) return 'Free roam — Emberfall is lit. Every road is yours.';
  if (q.need) return `${q.text}  (${Math.min(state.questProgress, q.need)}/${q.need})`;
  return q.text;
}

export function addItem(state, item, count = 1) {
  state.inventory[item] = (state.inventory[item] || 0) + count;
}

export function craftTonic(state) {
  if ((state.inventory.herb || 0) >= 2) {
    state.inventory.herb -= 2;
    addItem(state, 'potion');
    return 'Brewed a Lantern Tonic from 2 moon-herbs.';
  }
  return 'You need 2 moon-herbs to brew a tonic.';
}

export function drinkTonic(state) {
  if ((state.inventory.potion || 0) > 0 && state.player.hp < state.player.maxHp) {
    state.inventory.potion -= 1;
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + 45);
    return 'The tonic tastes of honey and lantern-light. +45 health.';
  }
  return null;
}

export function gainXp(state, amount, announce) {
  const p = state.player;
  p.xp += amount;
  const need = p.level * 100;
  if (p.xp >= need) {
    p.xp -= need; p.level += 1;
    p.maxHp += 12; p.hp = p.maxHp; p.sword += 3;
    announce(`Level ${p.level}! Health restored, blade keener.`, 'level');
  }
}

// Returns a completion message when the current quest finishes, else null.
export function completeQuest(state, announce) {
  const q = currentQuest(state);
  if (!q) return null;
  const r = q.reward || {};
  if (r.gold) state.player.gold += r.gold;
  if (r.item) addItem(state, r.item);
  if (r.unlock === 'glider') { state.hasGlider = true; addItem(state, 'glider'); }
  state.questIndex += 1;
  state.questProgress = 0;
  const next = currentQuest(state);
  const bonus = r.unlock === 'glider' ? ' You received the Sky Glider — jump, then press Space mid-air!' : '';
  announce(`Quest complete: ${q.title}  (+${r.gold || 0} gold)${bonus}`, 'quest');
  if (next) announce(`New quest: ${next.title} — ${next.text}`, 'talk');
  else announce('All five lanterns burn. Emberfall is saved — free roam unlocked!', 'quest');
  return q;
}

export function onTalkToNpc(state, npcId, announce) {
  const q = currentQuest(state);
  if (q && q.kind === 'talk' && q.npc === npcId) completeQuest(state, announce);
}

export function onPickup(state, item, announce) {
  addItem(state, item);
  const q = currentQuest(state);
  if (q && q.kind === 'collect' && q.item === item) {
    state.questProgress = Math.min(q.need, state.inventory[item]);
    if (state.questProgress >= q.need) completeQuest(state, announce);
  }
}

export function onSlay(state, enemyType, announce) {
  const q = currentQuest(state);
  if (!q) return;
  if (q.kind === 'slay' && q.enemy === enemyType) {
    state.questProgress += 1;
    if (state.questProgress >= q.need) completeQuest(state, announce);
    else announce(`${q.text} (${state.questProgress}/${q.need})`, 'talk');
  }
  if (q.kind === 'boss' && enemyType === 'warden') {
    state.wardenDefeated = true;
    announce('The Ember Warden crumbles! Light the Great Lantern at the summit (F).', 'quest');
  }
}

export function onRing(state, announce) {
  const q = currentQuest(state);
  if (q && q.kind === 'rings') {
    state.questProgress += 1;
    if (state.questProgress >= q.need) completeQuest(state, announce);
    else announce(`Sky ring ${state.questProgress}/${q.need} — the shrine sings!`, 'ring');
  }
}

export function inventoryLines(state) {
  return Object.keys(ITEMS)
    .filter((k) => (state.inventory[k] || 0) > 0)
    .map((k) => ({ key: k, ...ITEMS[k], count: state.inventory[k] }));
}
