'use strict';

const { createRun, resolveStrike, chooseUpgrade } = require('./rules');

function simulate(seed) {
  const state = createRun(seed);
  let guard = 0;
  while (state.status === 'playing' && guard < 200) {
    guard += 1;
    if (state.offered.length > 0) {
      chooseUpgrade(state, 0);
    } else {
      resolveStrike(state);
    }
  }
  return state;
}

if (require.main === module) {
  const seed = Number(process.argv[2] || 7);
  const result = simulate(seed);
  console.log(JSON.stringify({ seed, floor: result.floor, hp: result.hp, attack: result.attack, score: result.score, status: result.status }));
}

module.exports = { simulate };