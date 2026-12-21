'use strict';

const assert = require('node:assert/strict');
const { createRun, resolveStrike, chooseUpgrade, UPGRADES } = require('../src/rules');
const { simulate } = require('../src/main');

const fresh = createRun(7);
assert.equal(fresh.hp, 20);
assert.equal(fresh.attack, 3);
assert.equal(fresh.enemies.length, 2);

const afterStrike = createRun(7);
assert.equal(resolveStrike(afterStrike), true);
assert.equal(afterStrike.enemies.length, 1);

const cleared = createRun(7);
cleared.enemies[0].hp = 1;
cleared.enemies[1].hp = 1;
resolveStrike(cleared);
resolveStrike(cleared);
assert.equal(cleared.enemies.length, 0);
assert.equal(cleared.offered.length, 3);
assert.equal(new Set(cleared.offered.map(u => u.id)).size, 3);
assert.ok(UPGRADES.length >= 3);

const withDevour = createRun(7);
withDevour.enemies[0].hp = 1;
withDevour.hp = 10;
withDevour.healOnKill = 2;
resolveStrike(withDevour);
assert.equal(withDevour.hp, 12);

const overflow = createRun(7);
overflow.enemies[0].hp = 1;
overflow.hp = 20;
overflow.healOnKill = 2;
resolveStrike(overflow);
assert.equal(overflow.hp, 20);

const finished = simulate(7);
assert.equal(finished.status, 'won');
assert.equal(finished.floor, 5);
console.log('reference-js tests passed:', JSON.stringify({ score: finished.score, hp: finished.hp, attack: finished.attack }));