import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { TRACKS } from '../js/domain/catalog/tracks.js';
import { serve } from './serve.mjs';

const only = process.argv[2], out = (p) => fileURLToPath(new URL(`../assets/${p}`, import.meta.url));
const server = await serve(0), base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const FONT = `<base href="${base}/"><style>@font-face{font-family:D;font-weight:900;font-style:italic;src:url(assets/fonts/barlow-condensed-latin-900-italic.woff2)}*{margin:0;box-sizing:border-box}body{font:italic 900 100px/0.8 D}</style>`;

async function shot(name, w, h, html, transparent = true, jpeg = null) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.goto(`${base}/tools/blank.html`);
  await page.setContent(FONT + html);
  await page.evaluate(() => Promise.all([document.fonts.load('italic 900 40px D'), document.fonts.load('700 40px G'), ...[...document.images].map((i) => i.decode())]).then(() => document.fonts.ready));
  await page.screenshot({ path: out(name), ...(jpeg ? { type: 'jpeg', quality: jpeg } : { omitBackground: transparent }) });
  await page.close(); console.log('ok', name);
}
const chev = (c, w = 60) => `<svg viewBox="0 0 60 100" width="${w}" style="display:block"><path d="M0 0h26l34 50-34 50H0l34-50z" fill="${c}"/></svg>`;

const jobs = [];
if (!only || only === 'logo') {
  const word = (t, x, y, s, fill) => `<text x="${x}" y="${y}" font-family="D" font-style="italic" font-weight="900" font-size="${s}" letter-spacing="-4" fill="${fill}" stroke="#10182b" stroke-width="34" stroke-linejoin="round" paint-order="stroke">${t}</text>`;
  await shot('ui/logo.png', 1200, 440, `<svg width="1200" height="440" viewBox="0 0 1200 440">
    <g stroke="#10182b" stroke-width="17" stroke-linejoin="round"><path d="M690 40h62l52 78-78 78h-62l70-78z" fill="#ffc21a"/><path d="M800 40h62l52 78-78 78h-62l70-78z" fill="#ff8a1f"/><path d="M910 40h62l52 78-78 78h-62l70-78z" fill="#ff5a1f"/></g>
    ${word('BOOST', 42, 206, 250, '#fff8ea')}${word('KART', 150, 400, 250, '#ffc21a')}</svg>`);
  await shot('textures/banner.png', 2048, 176, `<div style="width:2048px;height:176px;background:#ff5a1f;display:flex;align-items:center;justify-content:center;gap:44px;color:#fff8ea;font-size:170px;letter-spacing:4px">${chev('#ffc21a', 84).repeat(4)}<span style="padding:0 26px 8px">BOOST KART</span>${chev('#ffc21a', 84).repeat(4)}</div>`, false);
  await shot('ui/icon.png', 192, 192, `<div style="width:192px;height:192px;border-radius:44px;background:#ff5a1f;display:flex;align-items:center;justify-content:center;gap:2px">${chev('#fff8ea', 62)}${chev('#ffc21a', 62)}</div>`);
}
if (!only || only === 'ads') {
  const css = `<style>@font-face{font-family:G;font-weight:700;src:url(node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2)}
    body{font:700 20px/1.05 G;background:#020111;color:#fff}</style>`;
  const brand = 'assets/ui/brand', edge = 'border-bottom:12px solid;border-image:linear-gradient(90deg,#00d2ff,#2b3bff,#f0f) 1';
  await shot('textures/decal_leankar.png', 1024, 192, `${css}<div style="height:192px;display:flex;align-items:center;justify-content:center;gap:6px;${edge}"><img src="${brand}/symbol.png" height="176"><img src="${brand}/wordmark_light.png" width="816"></div>`, false);
  await shot('textures/ad_leankar.png', 1024, 512, `${css}<div style="height:512px;padding:14px 32px 30px;display:flex;flex-direction:column;justify-content:space-between">
    <div style="display:flex;align-items:center;gap:4px"><img src="${brand}/symbol.png" height="272"><img src="${brand}/wordmark_light.png" width="684"></div>
    <div style="font-size:98px;letter-spacing:-4px;white-space:nowrap;text-align:center;background:linear-gradient(90deg,#0078d8,#5a1cf0 55%,#c010d8);border-radius:28px;padding:34px 0 48px">https://leankar.dev</div></div>`, false);
}
async function scene({ id, at, lead: first = 'brasa', width = 960, height = 540, ahead = 15, up = 5.2, side = 0.55, fov = 62, shift = 0 }) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.error(id, e.message));
  await page.goto(`${base}/?debug`);
  await page.waitForFunction(() => window.game?.mode === 'menu' && game.screens.current === 'menu', null, { timeout: 60000 });
  await page.evaluate(async ({ id, at, first, ahead, up, side, fov, shift }) => {
    game.settings.set('trackId', id); await game.menu();
    document.getElementById('screens').style.visibility = 'hidden';
    const s = game.session, p = s.path;
    [...s.race.karts].sort((a, b) => (b.def.id === first) - (a.def.id === first)).forEach((k, i) => { const pr = at * p.length - i * 5.5; k.place(p, pr, (i % 3 - 1) * p.half * 0.5); k.progress = pr; k.speed = 34; });
    for (let i = 0; i < 25; i++) s.update(1 / 60);
    for (let i = 0; i < 20; i++) game.view.update(1 / 60);
    s.paused = true;
    const c = game.view.camera, lead = s.race.standings[first === 'brasa' ? 1 : 0], w = p.toWorld(lead.s + ahead, p.half * side);
    c.position.set(w.x, w.y + up, w.z); c.lookAt(lead.x, lead.y + 1.8, lead.z); c.fov = fov;
    if (shift) c.setViewOffset(innerWidth, innerHeight, -shift * innerWidth, 0, innerWidth, innerHeight);
    c.updateProjectionMatrix();
  }, { id, at, first, ahead, up, side, fov, shift });
  await page.waitForTimeout(700);
  return page;
}
const AT = { vale: 0.29, costa: 0.17, canion: 0.55, fazenda: 0.115, pico: 0.42, neon: 0.36 };
if (!only || only === 'share') {
  const page = await scene({ id: 'vale', at: AT.vale, width: 1200, height: 630, ahead: 12.5, up: 3.4, fov: 62, shift: 0.145 });
  const photo = (await page.screenshot({ type: 'png' })).toString('base64');
  await page.close();
  await shot('ui/share.jpg', 1200, 630, `<style>body{width:1200px;height:630px;position:relative;overflow:hidden;color:#10182b}.f{position:absolute;inset:0}</style>
    <img class="f" src="data:image/png;base64,${photo}">
    <div class="f" style="background:#10182b;clip-path:polygon(0 0,628px 0,528px 100%,0 100%)"></div>
    <div class="f" style="background:#ffc21a;clip-path:polygon(0 0,612px 0,512px 100%,0 100%)"></div>
    <div class="f" style="background:#ff5a1f;clip-path:polygon(0 0,592px 0,492px 100%,0 100%)"></div>
    <img src="assets/ui/logo.png" style="position:absolute;left:44px;top:92px;width:480px">
    <div style="position:absolute;left:58px;top:314px;font-size:68px;line-height:.98">Corrida de kart 3D<br>no navegador</div>
    <div style="position:absolute;left:56px;top:484px;background:#10182b;color:#fff8ea;font-size:46px;line-height:1;padding:14px 24px 18px;border-radius:12px">Jogue grátis</div>`, false, 84);
}
if (!only || only === 'tracks') {
  const photo = async (t) => {
    const page = await scene({ id: t.id, at: AT[t.id], ...(t.id === 'fazenda' && { lead: 'fusca', ahead: 8.5, up: 2.9, side: 0.05 }) });
    await page.screenshot({ path: out(`ui/tracks/${t.id}.jpg`), type: 'jpeg', quality: 86 });
    await page.close(); console.log('ok', t.id);
  };
  const list = TRACKS.filter((t) => !process.argv[3] || t.id === process.argv[3]);
  for (let i = 0; i < list.length; i += 2) jobs.push(await Promise.all(list.slice(i, i + 2).map(photo)));
}
await browser.close(); server.close();
