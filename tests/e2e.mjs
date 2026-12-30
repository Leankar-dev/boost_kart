import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { serve } from '../tools/serve.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const server = await serve(0), base = `http://127.0.0.1:${server.address().port}/?debug`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

async function open(opts) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text()) && errors.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  page.setDefaultTimeout(8000);
  await page.goto(base);
  const at = (s) => page.waitForFunction((n) => window.game?.screens.current === n, s, { timeout: 60000 });
  await at('menu');
  const snap = async (n) => { if (dir) { await page.waitForTimeout(350); await page.screenshot({ path: `${dir}/${n}.png` }); } };
  return { ctx, page, errors, at, snap };
}
const autopilot = (page, seconds) => page.evaluate((sec) => {
  const s = game.session, bot = s.race.drivers.get(s.player);
  s.input = { readControls: () => bot.think(1 / 60, s.race) };
  for (let i = 0; i < sec * 60 && !s.player.finished; i++) s.update(1 / 60);
}, seconds);

const desktop = async () => {
  const { page, errors, at, snap, ctx } = await open({ viewport: { width: 1366, height: 768 } });
  await snap('01-menu');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Placar');
  await page.click('text=Correr'); await at('pilots');
  await page.click('[data-kart=fusca]'); await page.fill('#player-name', '<b>Léo'); await page.waitForTimeout(600); await snap('02-pilotos');
  await page.click('text=Escolher pista'); await at('tracks');
  await page.click('[data-track=costa]'); await snap('03-pistas');
  await page.keyboard.press('Escape'); await at('pilots'); await page.keyboard.press('Escape'); await at('menu');
  await page.click('text=Configurações'); await at('settings');
  await page.click('[data-tab=video]'); await page.click('[data-toggle=showFps]'); await snap('04-config-video');
  await page.click('[data-tab=keys]'); await page.click('[data-key=drift]'); await page.keyboard.press('KeyQ');
  assert.deepEqual(await page.evaluate(() => game.settings.get('keys').drift), ['KeyQ']);
  await snap('05-config-teclas');
  await page.click('.screen:not([hidden]) [data-back]'); await page.click('text=Como jogar'); await snap('06-como-jogar');
  await page.click('.screen:not([hidden]) [data-back]');
  await page.click('text=Correr'); await page.click('text=Escolher pista'); await page.click('[data-act=race]');
  await page.waitForFunction(() => game.mode === 'race'); await page.waitForTimeout(1500); await snap('07-contagem');
  await page.keyboard.press('Escape'); await at('pause'); await snap('08-pausa');
  const before = await page.evaluate(() => game.session.race.countdown); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => game.session.race.countdown), before);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => game.session.race.phase === 'racing');
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500);
  assert.ok(await page.evaluate(() => game.session.player.speed) > 15, 'teclado deve acelerar o kart');
  await page.keyboard.up('ArrowUp');
  await autopilot(page, 12); await page.waitForTimeout(500); await snap('09-corrida');
  const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 > 2000 ? r(Math.round(n / 2)) : requestAnimationFrame(f); }; f(); }));
  await autopilot(page, 200); await page.waitForTimeout(900); await snap('10-chegada');
  await at('results'); await snap('11-resultado');
  await page.click('#screen-results [data-act=quit]'); await at('menu'); await page.click('text=Placar'); await at('scores'); await snap('12-placar');
  assert.equal(await page.locator('#score-body tbody tr').count(), 1);
  assert.ok((await page.locator('#score-body').textContent()).includes('<b>Léo'), 'nome deve ser escapado');
  await page.reload(); await at('menu');
  assert.equal(await page.evaluate(() => game.scoreboard.summary('costa').played), 1, 'placar deve persistir');
  assert.deepEqual(errors, []); await ctx.close();
  return `desktop ok (${fps} FPS)`;
};
const tracks = async () => {
  const { page, errors, snap, ctx } = await open({ viewport: { width: 1280, height: 720 } });
  for (const [id, sec] of [['vale', 9], ['canion', 6], ['fazenda', 8], ['pico', 17], ['neon', 14]]) {
    await page.evaluate((t) => { game.settings.set('trackId', t); game.action('race'); }, id);
    await page.waitForFunction((t) => game.mode === 'race' && game.session.track.id === t, id, { timeout: 30000 });
    await autopilot(page, sec); await page.waitForTimeout(700);
    if (id === 'fazenda') {
      const left = await page.evaluate(() => { const r = game.session.race; for (const p of [...r.fence.panels.values()].filter((q) => !q.broken).slice(0, 3)) { p.broken = true; r.on('fence', r.player, { panel: p, force: 1 }); } return game.view.fence.pieces.length; });
      assert.ok(left >= 18, 'cerca quebrada deve soltar pedaços'); await page.waitForTimeout(400);
    } await snap(`20-${id}`);
  }
  const mem = await page.evaluate(() => ({ ...game.stage.renderer.info.memory }));
  assert.deepEqual(errors, []); await ctx.close();
  return `pistas ok ${JSON.stringify(mem)}`;
};
const mobile = async () => {
  const { page, errors, snap, at, ctx } = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await snap('30-cel-menu');
  await page.tap('text=Correr'); await at('pilots'); await page.waitForTimeout(400); await snap('31-cel-pilotos');
  await page.tap('text=Escolher pista'); await at('tracks'); await snap('32-cel-pistas');
  await page.evaluate(() => game.action('race'));
  await page.waitForFunction(() => game.mode === 'race' && game.session.race.phase === 'racing', null, { timeout: 30000 });
  await page.dispatchEvent('[data-action=accelerate]', 'pointerdown', { pointerId: 1 }).catch(() => {});
  await page.waitForTimeout(1200); await snap('33-cel-corrida');
  assert.ok(await page.evaluate(() => game.session.player.speed) > 5, 'toque deve acelerar');
  await page.setViewportSize({ width: 390, height: 844 }); await snap('34-cel-retrato');
  await page.evaluate(() => game.menu()); await at('menu'); await snap('35-cel-menu-retrato');
  await page.tap('text=Correr'); await page.waitForTimeout(400); await snap('36-cel-pilotos-retrato');
  assert.deepEqual(errors.filter((e) => !/setPointerCapture/.test(e)), []); await ctx.close();
  return 'celular ok';
};
const results = await Promise.allSettled([desktop(), tracks(), mobile()]);
for (const r of results) console.log(r.status === 'fulfilled' ? r.value : `FALHOU: ${r.reason.stack.slice(0, 900)}`);
await browser.close(); server.close();
process.exit(results.every((r) => r.status === 'fulfilled') ? 0 : 1);
