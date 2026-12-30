import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const SOURCE = 'https://upload.wikimedia.org/wikipedia/commons/6/60/WWS_VolkswagenBeetle8211engine.ogg';
const SR = 44100;
const CACHE = new URL('./.cache/', import.meta.url), OUT = new URL('../assets/audio/', import.meta.url);
const LOOPS = [
  { name: 'fusca_idle', from: 45.4, to: 51.4, f0: 39, pitch: 39 },
  { name: 'fusca_mid', from: 9.3, to: 12.4, f0: 70, pitch: 75 },
  { name: 'fusca_high', from: 34.1, to: 36.7, f0: 102, pitch: 118 },
];

await mkdir(CACHE, { recursive: true });
const file = new URL('beetle.ogg', CACHE);
let ogg;
try { ogg = await readFile(file); } catch {
  const res = await fetch(SOURCE, { headers: { 'User-Agent': 'asset-fetch/1.0' } });
  if (!res.ok) throw new Error(`download ${res.status}`);
  ogg = Buffer.from(await res.arrayBuffer());
  await writeFile(file, ogg);
}
const browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage();
const pcm = Buffer.from(await page.evaluate(async (b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const a = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.buffer), mono = new Float32Array(a.length);
  for (let c = 0; c < a.numberOfChannels; c++) a.getChannelData(c).forEach((v, i) => { mono[i] += v / a.numberOfChannels; });
  const u = new Uint8Array(mono.buffer);
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}, ogg.toString('base64')), 'base64');
await browser.close();
const raw = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length));

const hp = 1 - Math.exp((-2 * Math.PI * 28) / SR);
let low = 0;
const x = raw.map((v) => { low += hp * (v - low); return v - low; });

function period(at, guess, size = 3600) {
  let best = 0, lag = SR / guess;
  for (let l = Math.floor((SR / guess) * 0.86); l <= (SR / guess) * 1.16; l++) {
    let c = 0, e = 0, f = 0;
    for (let i = 0; i < size; i += 3) { const a = x[at + i], b = x[at + i + l]; c += a * b; e += a * a; f += b * b; }
    const r = c / Math.sqrt(e * f + 1e-9);
    if (r > best) { best = r; lag = l; }
  }
  return SR / lag;
}

function loop({ name, from, to, f0, pitch }) {
  const start = Math.floor(from * SR), end = Math.floor(to * SR), hop = 512, track = [];
  let f = f0;
  for (let at = start; at < end; at += hop) { f = f * 0.55 + period(at, f) * 0.45; track.push(f); }
  const warped = [];
  for (let t = start; t < end - 2;) {
    const k = (t - start) / hop, i = Math.min(track.length - 1, Math.floor(k)), j = Math.min(track.length - 1, i + 1);
    const now = track[i] + (track[j] - track[i]) * (k - i), n = Math.floor(t);
    warped.push(x[n] + (x[n + 1] - x[n]) * (t - n));
    t += pitch / now;
  }
  const win = Math.floor(SR * 0.12);
  let sum = 0;
  const level = warped.map((v, i) => { sum += v * v - (i >= win ? warped[i - win] ** 2 : 0); return Math.sqrt(sum / Math.min(win, i + 1)); });
  const flat = warped.map((v, i) => v / (level[Math.min(warped.length - 1, i + (win >> 1))] + 0.004));
  const fade = Math.floor(SR * 0.18), cycle = (SR / pitch) * 4;
  const length = Math.round(Math.floor((flat.length - fade - win) / cycle) * cycle), base = win;
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = flat[base + i];
  for (let i = 0; i < fade; i++) { const k = i / fade; out[i] = flat[base + i] * Math.sqrt(k) + flat[base + length + i] * Math.sqrt(1 - k); }
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0), wav = Buffer.alloc(44 + length * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + length * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(length * 2, 40);
  out.forEach((v, i) => wav.writeInt16LE(Math.round(Math.tanh((v / peak) * 1.6) * 29000), 44 + i * 2));
  console.log('ok', name, `${(length / SR).toFixed(2)}s`, `${Math.min(...track).toFixed(0)}-${Math.max(...track).toFixed(0)} Hz -> ${pitch} Hz`);
  return writeFile(new URL(`${name}.wav`, OUT), wav);
}
for (const l of LOOPS) await loop(l);
