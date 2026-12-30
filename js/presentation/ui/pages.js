import { KARTS, getKart } from '../../domain/catalog/karts.js';
import { SPONSORS } from '../../domain/catalog/sponsors.js';
import { ITEMS } from '../../domain/catalog/items.js';
import { TRACKS, getTrack } from '../../domain/catalog/tracks.js';
import { TrackPath } from '../../domain/race/TrackPath.js';
import { escapeHtml as esc, formatTime } from '../../domain/shared/math.js';

const $ = (id) => document.getElementById(id);
export const css = (hex) => '#' + hex.toString(16).padStart(6, '0');

const outlines = new Map();
export function trackOutline(cfg) {
  if (!outlines.has(cfg.id)) {
    const p = new TrackPath(cfg), pts = p.samples.filter((_, i) => i % 6 === 0).map((s) => [-s.x, -s.z]);
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), x0 = Math.min(...xs) - 24, y0 = Math.min(...ys) - 24;
    const w = Math.max(...xs) - x0 + 24, h = Math.max(...ys) - y0 + 24, d = `M${pts.map((q) => q.map(Math.round).join(' ')).join('L')}Z`;
    outlines.set(cfg.id, { length: Math.round(p.length), svg: `<svg class="outline" viewBox="${x0} ${y0} ${w} ${h}" aria-hidden="true"><path d="${d}"/><circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="12"/></svg>` });
  }
  return outlines.get(cfg.id);
}
const level = (n) => `<span class="level" role="img" aria-label="Dificuldade ${n} de 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;

export function pilotsPage({ settings, onPreview }) {
  const grid = $('pilot-grid'), info = $('pilot-info'), name = $('player-name');
  const render = () => {
    const k = getKart(settings.get('kartId'));
    grid.innerHTML = KARTS.map((q) => `<button role="radio" aria-checked="${q === k}" data-kart="${q.id}" style="--c:${css(q.color)};--a:${css(q.accent)}"><i></i>${q.name}</button>`).join('');
    const bar = (label, v) => `<dt>${label}</dt><dd aria-label="${v} de 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</dd>`;
    const ad = SPONSORS[k.sponsor];
    info.innerHTML = `<p>${k.tag}${ad ? `. Patrocínio <a href="${ad.url}" target="_blank" rel="noopener">${ad.name}</a>` : ''}</p><dl>${bar('Velocidade', k.stats.speed)}${bar('Aceleração', k.stats.accel)}${bar('Controle', k.stats.handling)}</dl>`;
    onPreview(k);
  };
  grid.addEventListener('click', (e) => {
    const id = e.target.closest('[data-kart]')?.dataset.kart;
    if (!id) return;
    settings.set('kartId', id); render();
    grid.querySelector('[aria-checked=true]').focus();
  });
  name.addEventListener('change', () => { settings.set('playerName', name.value); name.value = settings.get('playerName'); });
  return () => { name.value = settings.get('playerName'); render(); };
}

export function tracksPage({ settings, scoreboard }) {
  const list = $('track-list'), detail = $('track-detail');
  const render = () => {
    const cur = getTrack(settings.get('trackId')), sum = scoreboard.summary(cur.id), o = trackOutline(cur);
    list.innerHTML = TRACKS.map((t) => `<button role="radio" aria-checked="${t === cur}" data-track="${t.id}"><img src="assets/ui/tracks/${t.id}.jpg" alt="" width="160" height="90"><span><b>${t.name}</b><small>${t.difficultyLabel}</small></span>${level(t.difficulty)}</button>`).join('');
    detail.innerHTML = `
      <figure><img src="assets/ui/tracks/${cur.id}.jpg" alt="Vista da pista ${cur.name}" width="960" height="540">${o.svg}</figure>
      <div class="track-copy"><h3>${cur.name}</h3><p>${cur.description}</p>
      <dl><div><dt>Extensão</dt><dd>${o.length} m</dd></div><div><dt>Voltas</dt><dd>${cur.laps}</dd></div><div><dt>Seu recorde</dt><dd>${formatTime(sum.races[0]?.time)}</dd></div><div><dt>Melhor volta</dt><dd>${formatTime(sum.bestLap?.time)}</dd></div></dl>
      <button class="btn btn--go" data-act="race">Correr</button></div>`;
  };
  list.addEventListener('click', (e) => {
    const id = e.target.closest('[data-track]')?.dataset.track;
    if (!id) return;
    settings.set('trackId', id); render();
    list.querySelector('[aria-checked=true]').focus();
  });
  return render;
}

const tabs = (root, items, cur) => { root.innerHTML = items.map(([id, label]) => `<button role="tab" data-tab="${id}" aria-selected="${id === cur}" class="${id === cur ? 'is-on' : ''}">${label}</button>`).join(''); };
export function scoresPage({ settings, scoreboard }) {
  let cur;
  const head = $('score-tabs'), body = $('score-body');
  const render = () => {
    tabs(head, TRACKS.map((t) => [t.id, t.name]), cur);
    const s = scoreboard.summary(cur);
    body.innerHTML = s.races.length
      ? `<dl class="score-sum"><div><dt>Melhor volta</dt><dd>${formatTime(s.bestLap?.time)}</dd></div><div><dt>Vitórias</dt><dd>${s.wins}</dd></div><div><dt>Corridas</dt><dd>${s.played}</dd></div></dl>
        <div class="table-wrap"><table><thead><tr><th>#</th><th>Piloto</th><th>Kart</th><th>Tempo</th><th>Melhor volta</th><th>Chegada</th><th>Data</th></tr></thead><tbody>
        ${s.races.map((r, i) => { const k = getKart(r.kartId); return `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td><i class="dot" style="--c:${css(k.color)}"></i>${k.name}</td><td class="num">${formatTime(r.time)}</td><td class="num">${formatTime(r.bestLap)}</td><td>${r.position}º</td><td>${new Date(r.date).toLocaleDateString('pt-BR')}</td></tr>`; }).join('')}
        </tbody></table></div>`
      : `<div class="empty"><p>Nenhum tempo em ${getTrack(cur).name} ainda.</p><button class="btn btn--go" data-act="race-track" data-track="${cur}">Correr nesta pista</button></div>`;
  };
  head.addEventListener('click', (e) => { const id = e.target.closest('[data-tab]')?.dataset.tab; if (id) { cur = id; render(); head.querySelector('.is-on').focus(); } });
  return () => { cur = settings.get('trackId'); render(); };
}

const SECTIONS = {
  game: ['Jogo', [
    ['aiLevel', 'Ritmo dos rivais', 'choice', { relaxed: 'Relaxado', normal: 'Normal', competitive: 'Competitivo' }],
    ['camera', 'Distância da câmera', 'choice', { near: 'Perto', normal: 'Normal', far: 'Longe' }],
    ['autoAccelerate', 'Aceleração automática', 'toggle', 'O kart acelera sozinho; você só vira e freia.'],
    ['shake', 'Tremor de câmera', 'toggle', 'Desligue se sentir desconforto com movimento.'],
  ]],
  video: ['Vídeo', [
    ['quality', 'Qualidade', 'choice', { low: 'Baixa', medium: 'Média', high: 'Alta' }],
    ['shadows', 'Sombras', 'toggle'], ['bloom', 'Brilho das luzes', 'toggle', 'Aparece na pista noturna, com qualidade média ou alta.'], ['showFps', 'Mostrar FPS', 'toggle'],
  ]],
  audio: ['Áudio', [['master', 'Volume geral', 'range'], ['music', 'Música', 'range'], ['sfx', 'Efeitos', 'range']]],
  keys: ['Controles', []],
};
const ACTIONS = { accelerate: 'Acelerar', brake: 'Frear / ré', left: 'Esquerda', right: 'Direita', drift: 'Derrapar', item: 'Usar item', reset: 'Voltar à pista' };
const KEY_NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Espaço', ShiftLeft: 'Shift esq.', ShiftRight: 'Shift dir.', ControlLeft: 'Ctrl esq.', ControlRight: 'Ctrl dir.', Enter: 'Enter' };
export const keyName = (c) => KEY_NAMES[c] ?? c.replace(/^(Key|Digit)/, '').replace('Numpad', 'Num ');
const keyList = (codes) => codes.map((c) => `<kbd>${esc(keyName(c))}</kbd>`).join(' ') || '<em>sem tecla</em>';

export function settingsPage({ settings, scoreboard, input }) {
  let cur = 'game';
  const head = $('settings-tabs'), body = $('settings-body');
  const row = ([key, label, type, extra]) => {
    const v = settings.get(key), hint = typeof extra === 'string' ? `<small>${extra}</small>` : '';
    if (type === 'range') return `<label class="set"><span>${label}</span><input type="range" min="0" max="100" value="${Math.round(v * 100)}" data-range="${key}"><output>${Math.round(v * 100)}</output></label>`;
    if (type === 'toggle') return `<div class="set"><span>${label}${hint}</span><button role="switch" aria-checked="${v}" aria-label="${label}" class="switch" data-toggle="${key}"></button></div>`;
    return `<div class="set"><span>${label}</span><div class="segment" role="radiogroup" aria-label="${label}">${Object.entries(extra).map(([id, t]) => `<button role="radio" aria-checked="${id === v}" data-choice="${key}" data-value="${id}">${t}</button>`).join('')}</div></div>`;
  };
  const render = () => {
    tabs(head, Object.entries(SECTIONS).map(([id, s]) => [id, s[0]]), cur);
    body.innerHTML = cur === 'keys'
      ? Object.entries(ACTIONS).map(([a, label]) => `<div class="set"><span>${label}</span><button class="keybtn" data-key="${a}">${keyList(settings.get('keys')[a])}</button></div>`).join('') + '<p class="note">Selecione uma ação e pressione a nova tecla. Esc cancela. Gamepads funcionam sem configurar.</p>'
      : SECTIONS[cur][1].map(row).join('');
    body.insertAdjacentHTML('beforeend', `<div class="row row--end"><button class="btn" data-reset="settings">Restaurar padrões</button>${cur === 'game' ? '<button class="btn" data-reset="scores">Apagar placar</button>' : ''}</div>`);
  };
  const refocus = (sel) => { render(); body.querySelector(sel)?.focus(); };
  head.addEventListener('click', (e) => { const id = e.target.closest('[data-tab]')?.dataset.tab; if (id) { cur = id; render(); head.querySelector('.is-on').focus(); } });
  body.addEventListener('input', (e) => {
    const k = e.target.dataset.range;
    if (k) { settings.set(k, e.target.value / 100); e.target.nextElementSibling.value = e.target.value; }
  });
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!d) return;
    if (d.toggle) { settings.set(d.toggle, !settings.get(d.toggle)); refocus(`[data-toggle=${d.toggle}]`); }
    else if (d.choice) { settings.set(d.choice, d.value); refocus(`[data-choice=${d.choice}][data-value=${d.value}]`); }
    else if (d.key) { b.textContent = 'Pressione uma tecla'; b.classList.add('is-waiting'); input.captureKey((code) => { if (code) settings.bindKey(d.key, code); refocus(`[data-key=${d.key}]`); }); }
    else if (d.reset) {
      if (!b.classList.contains('is-sure')) { b.classList.add('is-sure'); b.textContent = d.reset === 'scores' ? 'Apagar todos os tempos?' : 'Confirmar restauração?'; return; }
      d.reset === 'scores' ? scoreboard.clear() : settings.reset();
      render(); body.querySelector(`[data-reset=${d.reset}]`).textContent = d.reset === 'scores' ? 'Placar apagado' : 'Padrões restaurados';
    }
  });
  return () => { input.captureKey(null); render(); };
}

const ITEM_HELP = { nitro: 'Turbo forte na hora. Guarde para retas.', oil: 'Deixa uma poça atrás de você.', disc: 'Dispara reto e quica nas muretas.', seeker: 'Persegue o kart logo à frente.', shield: 'Seis segundos sem sofrer golpes.' };
export function howtoPage({ settings }) {
  return () => {
    const k = settings.get('keys');
    $('howto-body').innerHTML = `
      <section><h3>Comandos</h3><dl class="keys">${Object.entries(ACTIONS).map(([a, l]) => `<div><dt>${l}</dt><dd>${keyList(k[a])}</dd></div>`).join('')}<div><dt>Pausar</dt><dd><kbd>Esc</kbd></dd></div></dl></section>
      <section><h3>Ganhe velocidade</h3><ul>
        <li><b>Derrape.</b> Segure a tecla durante a curva. As faíscas passam de azul para laranja e rosa; solte para receber o turbo.</li>
        <li><b>Largue bem.</b> Comece a acelerar logo depois do 1 para sair com turbo.</li>
        <li><b>Use as setas laranja.</b> Elas ignoram a perda de velocidade fora do asfalto.</li>
        <li><b>Leia o gelo.</b> Nas placas azuis o kart demora a mudar de direção: vire antes.</li>
        <li><b>Conte com a poeira.</b> Na terra o carro escorrega mais. As cercas de madeira quebram com a batida, mas custam velocidade.</li></ul></section>
      <section><h3>Itens</h3><ul class="items">${Object.entries(ITEMS).map(([id, it]) => `<li><img src="${it.icon}" alt="" width="48" height="48"><div><b>${it.name}</b>${ITEM_HELP[id]}</div></li>`).join('')}</ul></section>
      <section><h3>Créditos</h3><ul>
        <li><b>Motor do Fusca.</b> Gravação real de <a href="https://commons.wikimedia.org/wiki/File:WWS_VolkswagenBeetle8211engine.ogg" target="_blank" rel="noopener">Work With Sounds / Technical Museum of Slovenia</a>, licença <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, adaptada em loops.</li>
        <li><b>Texturas da Estrada da Roça.</b> <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a>, domínio público (CC0).</li></ul></section>`;
  };
}

export function renderResults(r, track) {
  const title = ['Vitória!', 'Segundo lugar', 'Terceiro lugar'][r.position - 1] ?? `${r.position}º lugar`;
  const badges = [r.isRecord && 'Novo recorde da pista', r.isBestLap && 'Melhor volta da pista', !r.isRecord && r.place && `${r.place}º melhor tempo no placar`].filter(Boolean);
  $('results-head').innerHTML = `<h2>${title}</h2><p>${track.name} em <b class="num">${formatTime(r.time)}</b></p>${badges.length ? `<p class="badges">${badges.map((b) => `<span>${b}</span>`).join('')}</p>` : ''}`;
  $('results-list').innerHTML = r.standings.map((k, i) => `<li class="${k.isPlayer ? 'me' : ''}"><b>${i + 1}º</b><i class="dot" style="--c:${css(k.color)}"></i><span>${esc(k.name)}</span><small class="num">${isFinite(k.bestLap) ? formatTime(k.bestLap) : ''}</small><em class="num">${formatTime(k.time)}</em></li>`).join('');
}
