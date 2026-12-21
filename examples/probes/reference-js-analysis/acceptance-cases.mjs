/**
 * Acceptance cases for the authorized reference-js probe.
 * Run: node examples/probes/reference-js-analysis/acceptance-cases.mjs
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { UPGRADES, createRun, resolveStrike, chooseUpgrade, spawnFloor } = require('../reference-js/src/rules.js')
const { simulate } = require('../reference-js/src/main.js')

let passed = 0
function caseRun(id, fn) {
  fn()
  passed += 1
  console.log(`PASS ${id}`)
}

caseRun('AC-01', () => {
  const s = createRun(7)
  assert.equal(s.floor, 1)
  assert.equal(s.maxFloor, 5)
  assert.equal(s.hp, 20)
  assert.equal(s.maxHp, 20)
  assert.equal(s.attack, 3)
  assert.equal(s.healOnKill, 0)
  assert.equal(s.score, 0)
  assert.equal(s.status, 'playing')
  assert.deepEqual(s.offered, [])
  assert.equal(s.enemies.length, 2)
  assert.ok(s.enemies.every(e => e.kind === 'slime' && e.hp === 2 && e.attack === 1))
  for (const bad of [0, -1, 1.5, '7']) assert.throws(() => createRun(bad), RangeError)
})

caseRun('AC-02', () => {
  const f1 = spawnFloor(1)
  assert.deepEqual(f1.map(e => [e.kind, e.hp, e.attack]), [['slime', 2, 1], ['slime', 2, 1]])
  const f2 = spawnFloor(2)
  assert.deepEqual(f2.map(e => [e.kind, e.hp, e.attack]), [['slime', 4, 1], ['slime', 4, 1], ['brute', 6, 2]])
  const f4 = spawnFloor(4)
  assert.deepEqual(f4.map(e => [e.kind, e.hp, e.attack]), [['slime', 5, 2], ['slime', 5, 2], ['brute', 7, 3], ['brute', 7, 3]])
  const f5 = spawnFloor(5)
  assert.deepEqual(f5.map(e => [e.kind, e.hp, e.attack]), [['slime', 5, 2], ['slime', 5, 2], ['brute', 7, 3], ['brute', 7, 3]])
})

caseRun('AC-03', () => {
  const s = createRun(7)
  s.enemies[0].hp = 5
  assert.equal(resolveStrike(s), true)
  assert.equal(s.enemies[0].hp, 2)
  assert.equal(s.hp, 19)
  assert.equal(s.enemies.length, 2)
  assert.equal(s.status, 'playing')
})

caseRun('AC-04', () => {
  const s = createRun(7)
  s.enemies[0].hp = 1
  s.hp = 10
  s.healOnKill = 2
  resolveStrike(s)
  assert.equal(s.enemies.length, 1)
  assert.equal(s.score, 1)
  assert.equal(s.hp, 12)

  const capped = createRun(7)
  capped.enemies[0].hp = 1
  capped.hp = 20
  capped.healOnKill = 2
  resolveStrike(capped)
  assert.equal(capped.hp, 20)
})

caseRun('AC-05', () => {
  const s = createRun(2)
  s.enemies[0].hp = 1
  s.enemies[1].hp = 1
  resolveStrike(s)
  assert.equal(s.offered.length, 0)
  resolveStrike(s)
  assert.equal(s.floor, 1)
  assert.equal(s.status, 'playing')
  assert.equal(new Set(s.offered.map(u => u.id)).size, 3)
  assert.deepEqual(s.offered.map(u => u.id), ['sharp-edge', 'iron-skin', 'devour'])
})

caseRun('AC-06', () => {
  const s = createRun(2)
  s.enemies[0].hp = 1
  s.enemies[1].hp = 1
  resolveStrike(s)
  resolveStrike(s)
  const chosen = chooseUpgrade(s, 1)
  assert.equal(chosen.id, 'iron-skin')
  assert.equal(s.maxHp, 24)
  assert.equal(s.hp, 23)
  assert.equal(s.attack, 3)
  assert.equal(s.floor, 2)
  assert.deepEqual(s.offered, [])
  assert.deepEqual(s.enemies.map(e => e.kind), ['slime', 'slime', 'brute'])
})

caseRun('AC-07', () => {
  const s = createRun(7)
  assert.equal(chooseUpgrade(s, 0), null)
  s.enemies.forEach(e => { e.hp = 1 })
  resolveStrike(s)
  resolveStrike(s)
  for (const bad of [-1, 3, 1.5]) assert.throws(() => chooseUpgrade(s, bad), RangeError)
  assert.equal(s.offered.length, 3)
})

caseRun('AC-08', () => {
  const s = createRun(7)
  s.floor = 5
  s.enemies = spawnFloor(5)
  s.enemies.forEach(e => { e.hp = 1 })
  let kills = 0
  while (s.enemies.length > 0 && kills < 10) { resolveStrike(s); kills += 1 }
  assert.equal(s.offered.length, 3)
  chooseUpgrade(s, 0)
  assert.equal(s.status, 'won')
  assert.equal(s.floor, 5)
  assert.deepEqual(s.offered, [])
  assert.equal(resolveStrike(s), false)
})

caseRun('AC-09', () => {
  const s = createRun(7)
  s.hp = 1
  s.attack = 0
  assert.equal(resolveStrike(s), true)
  assert.equal(s.hp, 0)
  assert.equal(s.status, 'lost')
  assert.equal(resolveStrike(s), false)
})

caseRun('AC-10', () => {
  const s = createRun(7)
  s.enemies = []
  assert.equal(resolveStrike(s), false)
  assert.equal(s.score, 0)
  s.status = 'won'
  s.enemies = [{ kind: 'slime', name: '史莱姆', hp: 1, attack: 1 }]
  assert.equal(resolveStrike(s), false)
})

caseRun('AC-11', () => {
  const a = simulate(2)
  const b = simulate(2)
  const c = simulate(7)
  assert.deepEqual(
    { floor: a.floor, hp: a.hp, attack: a.attack, score: a.score, status: a.status },
    { floor: 5, hp: 22, attack: 5, score: 16, status: 'won' },
  )
  assert.deepEqual(
    { floor: c.floor, hp: c.hp, attack: c.attack, score: c.score, status: c.status },
    { floor: 5, hp: 24, attack: 5, score: 16, status: 'won' },
  )
  assert.deepEqual(
    { floor: b.floor, hp: b.hp, attack: b.attack, score: b.score, status: b.status },
    { floor: a.floor, hp: a.hp, attack: a.attack, score: a.score, status: a.status },
  )
  assert.equal(UPGRADES.length, 3)
})

console.log(`acceptance-cases passed: ${passed}/11`)