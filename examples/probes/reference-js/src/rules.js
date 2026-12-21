'use strict';

const UPGRADES = Object.freeze([
  Object.freeze({ id: 'sharp-edge', name: '锋刃', attack: 1, maxHp: 0, healOnKill: 0 }),
  Object.freeze({ id: 'iron-skin', name: '铁皮', attack: 0, maxHp: 4, healOnKill: 0 }),
  Object.freeze({ id: 'devour', name: '吞噬', attack: 0, maxHp: 0, healOnKill: 2 }),
]);

const ENEMY_ARCHETYPES = Object.freeze({
  slime: Object.freeze({ name: '史莱姆', baseHp: 2, attack: 1 }),
  brute: Object.freeze({ name: '重甲兽', baseHp: 4, attack: 2 }),
});

function createRun(seed = 1) {
  if (!Number.isInteger(seed) || seed <= 0) throw new RangeError('seed must be a positive integer');
  return {
    seed,
    floor: 1,
    maxFloor: 5,
    hp: 20,
    maxHp: 20,
    attack: 3,
    healOnKill: 0,
    score: 0,
    status: 'playing',
    offered: [],
    enemies: [
      makeEnemy('slime', 1),
      makeEnemy('slime', 1),
    ],
  };
}

function makeEnemy(kind, floor) {
  const archetype = ENEMY_ARCHETYPES[kind];
  if (!archetype) throw new Error(`unknown enemy kind: ${kind}`);
  const hp = archetype.baseHp + Math.floor(floor / 2) + (floor >= 2 ? 1 : 0);
  return { kind, name: archetype.name, hp, attack: archetype.attack + (floor >= 4 ? 1 : 0) };
}

function resolveStrike(state) {
  if (state.status !== 'playing' || state.enemies.length === 0) return false;
  const target = state.enemies[0];
  target.hp -= state.attack;
  if (target.hp > 0) {
    state.hp = Math.max(0, state.hp - target.attack);
    if (state.hp === 0) state.status = 'lost';
    return true;
  }
  state.enemies.shift();
  state.score += 1;
  state.hp = Math.min(state.maxHp, state.hp + state.healOnKill);
  if (state.enemies.length === 0) state.offered = pickThreeUpgrades(state.seed + state.floor);
  return true;
}

function pickThreeUpgrades(seed) {
  const indices = [0, 1, 2];
  const start = seed % UPGRADES.length;
  return [0, 1, 2].map(offset => UPGRADES[(start + offset) % UPGRADES.length]);
}

function chooseUpgrade(state, index) {
  if (state.status !== 'playing' || state.offered.length === 0) return null;
  if (!Number.isInteger(index) || index < 0 || index >= state.offered.length) {
    throw new RangeError('upgrade index out of range');
  }
  const upgrade = state.offered[index];
  state.attack += upgrade.attack;
  state.maxHp += upgrade.maxHp;
  state.healOnKill += upgrade.healOnKill;
  state.offered = [];
  if (state.floor >= state.maxFloor) {
    state.status = 'won';
  } else {
    state.floor += 1;
    state.hp = Math.min(state.maxHp, state.hp + 3);
    state.enemies = spawnFloor(state.floor);
  }
  return upgrade;
}

function spawnFloor(floor) {
  const enemies = [];
  const slimes = floor === 5 ? 2 : 2;
  for (let i = 0; i < slimes; i += 1) enemies.push(makeEnemy('slime', floor));
  if (floor >= 2) enemies.push(makeEnemy('brute', floor));
  if (floor >= 4) enemies.push(makeEnemy('brute', floor));
  return enemies;
}

module.exports = {
  UPGRADES,
  ENEMY_ARCHETYPES,
  createRun,
  resolveStrike,
  chooseUpgrade,
  spawnFloor,
};