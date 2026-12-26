// Composition root: único lugar que conhece todas as camadas e liga portas a implementações.
import { SettingsService } from './application/SettingsService.js';
import { ScoreboardService } from './application/ScoreboardService.js';
import { LocalStore } from './infrastructure/LocalStore.js';
import { InputDevice } from './infrastructure/InputDevice.js';
import { WebAudio } from './infrastructure/WebAudio.js';
import { AssetLibrary } from './presentation/three/AssetLibrary.js';
import { Stage } from './presentation/three/Stage.js';
import { GameController } from './presentation/GameController.js';

const store = new LocalStore();
const mobile = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const settings = new SettingsService(store, { quality: mobile ? 'low' : 'medium', shake: !calm });

try {
  const game = new GameController({
    settings,
    scoreboard: new ScoreboardService(store),
    audio: new WebAudio(settings),
    input: new InputDevice(settings),
    stage: new Stage(document.getElementById('game-canvas'), settings),
    assets: new AssetLibrary(),
  });
  if (new URLSearchParams(location.search).has('debug')) window.game = game; // usado por tools/
  await game.boot();
} catch (err) {
  console.error(err);
  document.getElementById('loading-text').textContent = 'Não foi possível iniciar. Verifique se a aceleração gráfica (WebGL) está ativa e recarregue a página.';
}
