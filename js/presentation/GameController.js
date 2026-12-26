import { TRACKS, getTrack } from '../domain/catalog/tracks.js';
import { KARTS } from '../domain/catalog/karts.js';
import { RaceSession } from '../application/RaceSession.js';
import { RaceView } from './three/RaceView.js';
import { GarageView } from './three/GarageView.js';
import { trackAssets } from './three/scenery.js';
import { Screens } from './ui/Screens.js';
import { Hud } from './ui/Hud.js';
import { howtoPage, pilotsPage, renderResults, scoresPage, settingsPage, tracksPage } from './ui/pages.js';

const PAGES_OPAQUE = ['tracks', 'scores', 'settings', 'howto', 'loading']; // cobrem a cena: não vale renderizar
const VIDEO_KEYS = ['quality', 'shadows', 'bloom', '*'];
const $ = (id) => document.getElementById(id);

/** Orquestra telas, sessão e cenas. Todas as dependências chegam por injeção. */
export class GameController {
  constructor({ settings, scoreboard, audio, input, stage, assets }) {
    Object.assign(this, { settings, scoreboard, audio, input, stage, assets });
    this.session = null; this.view = null; this.garage = null; this.mode = 'boot'; this.last = 0; this.frames = 0; this.fpsAt = 0;
    this.hud = new Hud();
    this.screens = new Screens({ onAction: (a, b) => this.action(a, b), onChange: (n) => this._screenChanged(n), sound: (n) => audio.play(n, { volume: 0.6 }) });
    const deps = { settings, scoreboard, input };
    this.pages = {
      pilots: pilotsPage({ ...deps, onPreview: (k) => { this._openGarage(); this.garage.show(k); } }),
      tracks: tracksPage(deps), scores: scoresPage(deps), settings: settingsPage(deps), howto: howtoPage(deps),
    };
    input.handlers.pause = () => this.togglePause();
    input.handlers.reset = () => { if (this.mode === 'race' && !this.session.paused) this.session.resetPlayer(); };
    input.handlers.nav = (c) => this.screens.nav(c);
    input.bindTouch($('touch'));
    this.touch = matchMedia('(pointer: coarse)').matches;
    settings.subscribe((_, key) => { if (VIDEO_KEYS.includes(key)) stage.apply(); });
    // Trocar de aba no meio da corrida pausa em vez de continuar sem o jogador.
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'race' && !this.session.paused && !this.session.player.finished) this.togglePause(); });
  }

  async boot() {
    requestAnimationFrame((t) => this._tick(t));
    await this._load(getTrack(this.settings.get('trackId')), KARTS.map((k) => `kart_${k.id}`));
    await this.menu();
  }
  async _load(track, extraModels = []) {
    const need = trackAssets(track), bar = $('loading-bar'), text = $('loading-text');
    need.models.push(...extraModels); need.textures.push('sky_vale.jpg');
    bar.style.transform = 'scaleX(0)'; text.textContent = `Preparando ${track.name}`;
    this.screens.set('loading');
    await this.assets.load(need, (p) => { bar.style.transform = `scaleX(${p})`; });
    // Deixa a tela pintar antes de montar a cena, que ocupa a thread principal.
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
  }

  // --------------------------------------------------------------- cenas
  _useSession(session) {
    this.view?.dispose();
    this.session = session;
    this.view = new RaceView(session, this.assets, this.stage, this.settings);
    this.stage.show(this.view);
  }
  _openGarage() {
    this.garage ??= new GarageView(this.assets, this.stage);
    this.stage.show(this.garage);
  }
  async menu() {
    const track = getTrack(this.settings.get('trackId'));
    this.mode = 'menu'; this.hud.show(false); $('touch').hidden = true;
    this.input.setActive(false); this.audio.vehicle(null);
    await this._load(track);
    this._useSession(new RaceSession({ track, settings: this.settings.values, demo: true }));
    this.audio.music('menu');
    this.screens.set('menu');
  }
  async race(track) {
    this.settings.set('trackId', track.id);
    this.mode = 'loading'; this.audio.vehicle(null); this.hud.show(false);
    await this._load(track);
    const session = new RaceSession({ track, settings: this.settings.values, input: this.input });
    this._useSession(session);
    this.hud.bind(session); session.addListener(this);
    this.audio.music(track.id);
    this.mode = 'race'; this.input.setActive(true); this.resultsIn = null;
    this.hud.show(true); $('touch').hidden = !this.touch;
    this.screens.set(null);
  }

  // --------------------------------------------------------------- ações
  action(name, button) {
    if (name === 'race') this.race(getTrack(this.settings.get('trackId')));
    if (name === 'race-track') this.race(getTrack(button.dataset.track));
    if (name === 'restart') this.race(this.session.track);
    if (name === 'next') this.race(TRACKS[(TRACKS.indexOf(this.session.track) + 1) % TRACKS.length]);
    if (name === 'resume') this.togglePause();
    if (name === 'quit') this.menu();
  }
  togglePause() {
    if (this.mode !== 'race') { this.screens.back(); return; }
    if (this.session.player.finished) return;
    if (this.session.paused) {
      if (this.screens.stack.length > 1) { this.screens.back(); return; } // Esc em Configurações volta à pausa
      this.session.paused = false; this.input.setActive(true); this.screens.set(null);
    } else {
      this.session.paused = true; this.input.setActive(false); this.audio.vehicle(null); this.screens.set('pause');
    }
    $('touch').hidden = !this.touch || this.session.paused;
  }
  _screenChanged(name) {
    document.body.dataset.screen = name ?? 'race';
    if (name === 'menu' && this.view) this.stage.show(this.view);
    this.pages[name]?.();
  }
  _finish() {
    const result = this.session.finish(this.scoreboard);
    this.mode = 'results'; this.input.setActive(false); this.audio.vehicle(null); this.hud.show(false); $('touch').hidden = true;
    renderResults(result, this.session.track);
    this.screens.set('results');
  }

  /** Eventos da corrida -> sons. Os dos rivais tocam mais baixo conforme a distância. */
  onRaceEvent(type, k, d) {
    const p = this.session.player, a = this.audio;
    const volume = !k || k === p ? 1 : Math.max(0, 0.5 - Math.hypot(k.x - p.x, k.z - p.z) / 90);
    if (volume <= 0.02) return;
    if (type === 'use') { const s = { oil: 'drop', disc: 'shot', seeker: 'shot', shield: 'shield', nitro: 'boost' }[d.type]; a.play(s, { volume }); }
    else if (type === 'driftLevel') { if (k === p) a.play('charge', { rate: 0.8 + d.level * 0.2 }); }
    else if (type === 'finish') { if (k === p) { a.play('go'); a.play('lap'); this.resultsIn = 3.2; } }
    else if (type === 'lap') { if (k === p) a.play('lap'); }
    else if (type === 'bump') a.play('bump', { volume: volume * 0.5, gap: 0.3 });
    else if (['count', 'go', 'boost', 'pickup', 'hit', 'wall', 'land'].includes(type)) a.play(type, { volume: volume * 0.8 });
  }

  // ---------------------------------------------------------------- laço
  _tick(now) {
    requestAnimationFrame((t) => this._tick(t));
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    this.input.poll();
    const screen = this.screens.current;
    if (PAGES_OPAQUE.includes(screen) || !this.stage.view) return;

    if (this.stage.view === this.garage) this.garage.update(dt);
    else {
      this.session.update(dt);
      this.view.update(dt);
      if (this.mode === 'race' && !this.session.paused) {
        this.hud.update(dt);
        this.audio.vehicle(this.session.player.finished ? null : this.session.player);
        if (this.resultsIn !== null && (this.resultsIn -= dt) <= 0) { this.resultsIn = null; this._finish(); }
      }
    }
    this.stage.adapt(dt);
    this.stage.render();

    this.frames++;
    if (now - this.fpsAt > 500) { this.hud.fps(this.settings.get('showFps') ? Math.round((this.frames * 1000) / (now - this.fpsAt)) : 0); this.frames = 0; this.fpsAt = now; }
  }
}
