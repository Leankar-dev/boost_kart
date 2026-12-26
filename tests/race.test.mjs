import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../js/domain/catalog/tracks.js';
import { KARTS } from '../js/domain/catalog/karts.js';
import { TrackPath } from '../js/domain/race/TrackPath.js';
import { Race, STEP } from '../js/domain/race/Race.js';
import { KartSim } from '../js/domain/race/KartSim.js';
import { makeRng } from '../js/domain/shared/math.js';

const bots = () => KARTS.map((def) => ({ def, name: def.name }));

for (const cfg of TRACKS) {
  test(`${cfg.id}: 6 bots completam a corrida`, (t) => {
    const ev = {};
    const race = new Race({ path: new TrackPath(cfg), entries: bots(), random: makeRng(7), on: (e) => { ev[e] = (ev[e] ?? 0) + 1; } });
    for (let i = 0; i < 300 / STEP && !race.finished; i++) {
      race.step();
      for (const k of race.karts) assert.ok(Number.isFinite(k.x + k.y + k.z + k.speed) && Math.abs(k.lat) <= race.path.wall + 3.2);
    }
    assert.ok(race.finished, 'corrida não terminou em 300 s');
    const s = race.standings;
    t.diagnostic(`1º ${(s[0].finishTime / 1000).toFixed(1)}s, 6º ${(s[5].finishTime / 1000).toFixed(1)}s ${JSON.stringify(ev)}`);
    assert.deepEqual(s.map((k) => k.rank), [1, 2, 3, 4, 5, 6]);
    assert.ok(s.every((k) => k.lapTimes.length === cfg.laps));
    assert.ok(!ev.respawn || ev.respawn < 6, `bots presos demais: ${ev.respawn}`);
  });
}

const solo = () => {
  const race = new Race({ path: new TrackPath(TRACKS[0]), entries: [{ def: KARTS[0], name: 'P', isPlayer: true }], random: makeRng(1) });
  while (race.phase === 'countdown') race.step();
  return race;
};
const GAS = { throttle: 1, steer: 0, drift: false, useItem: false };

test('ninguém anda nem conta tempo na contagem regressiva', () => {
  const race = new Race({ path: new TrackPath(TRACKS[0]), entries: bots() });
  for (let i = 0; i < 100; i++) race.step();
  assert.equal(race.time, 0);
  assert.equal(race.karts[0].speed, 0);
  assert.deepEqual(race.karts.map((k) => k.rank), [1, 2, 3, 4, 5, 6]);
});

test('largada turbo exige acelerar no fim da contagem', () => {
  for (const [hold, expected] of [[0.4, true], [2, false]]) {
    const race = new Race({ path: new TrackPath(TRACKS[0]), entries: [{ def: KARTS[0], name: 'P', isPlayer: true }] });
    while (race.phase === 'countdown') race.step(race.countdown < hold ? GAS : undefined);
    assert.equal(race.player.boostTime > 0, expected);
  }
});

test('ir e voltar na linha de chegada não conta volta', () => {
  const race = solo(), k = race.player;
  for (let i = 0; i < 150; i++) race.step(GAS);
  assert.ok(k.progress > 0);
  for (let i = 0; i < 900; i++) race.step({ ...GAS, throttle: -1 });
  for (let i = 0; i < 300; i++) race.step(GAS);
  assert.equal(k.lap, 1);
});

test('derrapagem carregada gera turbo ao soltar', () => {
  const race = solo(), k = race.player;
  k.place(race.path, 0, 10);
  for (let i = 0; i < 120; i++) race.step(GAS);
  for (let i = 0; i < 38; i++) race.step({ ...GAS, steer: 1, drift: true });
  assert.ok(k.driftLevel >= 1 || k.boostTime > 0, `nível ${k.driftLevel}`);
  race.step(GAS);
  assert.ok(k.boostTime > 0);
});

test('escudo bloqueia golpe e imunidade evita sequência', () => {
  const k = new KartSim({ def: KARTS[0], name: 'x' });
  k.shield = 1; assert.equal(k.hit(), false);
  k.shield = 0; assert.equal(k.hit(), true); assert.equal(k.hit(), false);
});

test('rampa tira o kart do chão', () => {
  const path = new TrackPath(TRACKS[2]);
  const race = new Race({ path, entries: [{ def: KARTS[0], name: 'P', isPlayer: true }] });
  while (race.phase === 'countdown') race.step();
  const k = race.player;
  k.place(path, path.ramps[0].s0 - 20, 0); k.speed = 44;
  let air = 0;
  for (let i = 0; i < 90; i++) { race.step(GAS); air = Math.max(air, k.airTime); }
  assert.ok(air > 0.4 && air < 1.5, `tempo no ar ${air}`);
  assert.ok(k.grounded);
});
