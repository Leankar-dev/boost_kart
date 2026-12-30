import test from 'node:test';
import assert from 'node:assert/strict';
import { SettingsService, DEFAULTS } from '../js/application/SettingsService.js';
import { ScoreboardService } from '../js/application/ScoreboardService.js';
import { RaceSession } from '../js/application/RaceSession.js';
import { KARTS } from '../js/domain/catalog/karts.js';
import { TRACKS } from '../js/domain/catalog/tracks.js';

const memory = (init = {}) => ({ data: init, load(k) { return this.data[k] ?? null; }, save(k, v) { this.data[k] = JSON.parse(JSON.stringify(v)); } });

test('configurações inválidas salvas voltam ao padrão', () => {
  const s = new SettingsService(memory({ settings: { quality: 'ultra', master: 9, music: 'x', trackId: 'zzz', playerName: '   ', keys: { left: 3 } } }));
  assert.equal(s.get('quality'), DEFAULTS.quality); assert.equal(s.get('master'), 1); assert.equal(s.get('music'), DEFAULTS.music);
  assert.equal(s.get('trackId'), 'vale'); assert.equal(s.get('playerName'), 'Piloto'); assert.deepEqual(s.get('keys').left, DEFAULTS.keys.left);
});
test('remapear tecla remove o conflito e persiste', () => {
  const m = memory(), s = new SettingsService(m);
  s.bindKey('item', 'KeyW');
  assert.deepEqual(s.get('keys').item, ['KeyW']); assert.deepEqual(s.get('keys').accelerate, ['ArrowUp']);
  assert.deepEqual(new SettingsService(m).get('keys').item, ['KeyW']);
  s.reset(); assert.deepEqual(s.get('keys'), DEFAULTS.keys);
});
test('placar ordena, limita a 10 e separa melhor volta', () => {
  const m = memory(), b = new ScoreboardService(m, () => 0), add = (time, bestLap, position = 2) => b.record('vale', { name: 'A', kartId: 'brasa', time, bestLap, position });
  assert.deepEqual(add(90, 30, 1), { place: 1, isRecord: true, isBestLap: true });
  assert.deepEqual(add(95, 28), { place: 2, isRecord: false, isBestLap: true });
  for (let i = 0; i < 9; i++) add(80 + i, 31);
  assert.equal(add(999, 40).place, 0);
  const s = new ScoreboardService(m).summary('vale');
  assert.equal(s.races.length, 10); assert.equal(s.races[0].time, 80); assert.equal(s.bestLap.time, 28); assert.equal(s.wins, 1); assert.equal(s.played, 12);
  assert.equal(b.summary('neon').races.length, 0);
});
test('sessão: pausa congela a corrida e o resultado vai ao placar', () => {
  const settings = new SettingsService(memory()).values;
  const s = new RaceSession({ track: TRACKS[0], settings, input: { readControls: () => ({ throttle: 1, steer: 0, drift: false, useItem: false }) } });
  s.paused = true; s.update(0.1); assert.equal(s.race.elapsed, 0);
  s.paused = false;
  const p = s.player, bot = s.race.drivers.get(p);
  s.input = { readControls: () => bot.think(1 / 60, s.race) };
  for (let i = 0; i < 60 * 200 && !p.finished; i++) s.update(1 / 60);
  assert.ok(p.finished);
  const board = new ScoreboardService(memory()), r = s.finish(board);
  assert.equal(r.standings.length, KARTS.length); assert.ok(r.standings.every((k) => k.time > 0));
  assert.equal(board.summary('vale').races[0].time, r.time);
});
