# Boost Kart

Corrida arcade 3D no navegador: 6 pistas, 7 pilotos, itens, derrapagem com turbo e placar local.

```
npm start        # abre em http://localhost:5173 (só precisa do Node)
npm install      # necessário apenas para testes e geração de assets
npm test         # regras, física, serviços e fronteiras entre camadas
npm run test:e2e # joga de ponta a ponta no Chrome instalado
npm run assets   # regenera tudo em assets/ (Python com numpy e pillow + Node)
```

O jogo usa módulos ES, então abrir o `index.html` direto do disco não funciona.

## Pistas

| Pista | Dificuldade | Largura | Particularidade |
|---|---|---|---|
| Vale Verde | Iniciante | 24 m | curvas abertas, sem obstáculos |
| Costa Coral | Fácil | 21 m | caranguejos na pista |
| Cânion Rachado | Médio | 18 m | rampas, pedras e um cotovelo |
| Estrada da Roça | Médio | 17 m | terra solta, lavouras, mata e cercas de madeira que quebram |
| Pico Gelado | Difícil | 16 m | placas de gelo e desnível |
| Neon Central | Extremo | 14 m | esquinas em sequência e drones |

A dificuldade combina largura, raio das curvas, número de obstáculos e ritmo dos rivais.

## Arquitetura (Clean Architecture)

As dependências apontam sempre para dentro; `tests/architecture.test.mjs` falha se alguém inverter.

```
js/
  domain/          regras puras: física, corrida, IA, traçado, catálogos (sem DOM, sem three.js)
  application/     casos de uso: RaceSession, SettingsService, ScoreboardService
  infrastructure/  implementações das portas: localStorage, Web Audio, teclado/gamepad/toque
  presentation/    three/ (cenas 3D), ui/ (telas e HUD), GameController (fluxo)
  main.js          composition root: único lugar que conhece todas as camadas
```

- **A corrida roda em passo fixo de 1/60 s** e a renderização interpola: a física é igual em 30 ou 144 Hz e pode ser testada sem navegador.
- **O domínio só emite eventos** (`lap`, `hit`, `boost`...). HUD, áudio e partículas escutam, e nenhum deles altera a corrida.
- **Projéteis, itens e IA usam coordenadas de pista** (`s` = metros percorridos, `lat` = lateral), o que dispensa colisão com a malha 3D.

O patrocínio (LEANKAR.DEV) fica em `domain/catalog/sponsors.js`; a arte dos adesivos e outdoors sai de `node tools/gen-ui.mjs ads`. A imagem de compartilhamento (`assets/ui/share.jpg`) sai de `node tools/gen-ui.mjs share`.

Contratos que a aplicação espera das camadas externas, injetados em `main.js`:

| Porta | Métodos | Implementação |
|---|---|---|
| Armazenamento | `load(key)`, `save(key, value)` | `LocalStore` |
| Entrada | `readControls()` → `{ throttle, steer, drift, useItem }` | `InputDevice` |
| Áudio | `play(name, opts)`, `music(name)`, `vehicle(kart)` | `WebAudio` |
| Ouvinte da corrida | `onRaceEvent(type, kart, data)` | `Hud`, `RaceView`, `GameController` |

Para criar uma pista: adicione uma entrada em `domain/catalog/tracks.js`, a receita em `presentation/three/scenery.js` e as texturas em `tools/gen_textures.py`. Pistas de terra (`env.rustic`) usam `FarmTrackView` e aceitam `fence` (cerca quebrável), `zones` (fazenda ou mata) e `grip` (aderência). Os testes validam raio mínimo, separação entre trechos e pouso das rampas.

## Assets e licenças

Modelos, sons e músicas são gerados pelos scripts de `tools/` com ferramentas livres. As exceções, de terceiros, estão na tabela abaixo.

| Pasta | Gerador | Ferramentas |
|---|---|---|
| `assets/models` (GLB) | `gen-models.mjs` | three.js, GLTFExporter |
| `assets/textures` | `gen_textures.py` | NumPy, Pillow |
| `kart_fusca.glb` | `gen-fusca.mjs` | three.js, GLTFExporter |
| modelos da roça (GLB) | `gen-farm-models.mjs` | three.js, GLTFExporter |
| texturas da roça (`farm_*`, `leaf_*`, `grass_*`, `corn`, `sky_fazenda`) | `gen_farm_textures.py` | fotos da [Poly Haven](https://polyhaven.com), CC0 |
| `assets/audio` (WAV) | `gen_audio.py` | NumPy |
| `fusca_*.wav` | `gen-fusca-audio.mjs` | [gravação real de um Fusca](https://commons.wikimedia.org/wiki/File:WWS_VolkswagenBeetle8211engine.ogg), Work With Sounds / Technical Museum of Slovenia, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), recortada e adaptada em loops |
| `assets/ui` | `gen-ui.mjs` (ícones em SVG feitos à mão) | Playwright |
| `assets/fonts` | Barlow, via Fontsource | SIL OFL |
| `assets/ui/brand` | `gen_brand.py`, a partir do logo oficial | marca Leankar.dev, uso do autor |

three.js r160 em `vendor/` está sob licença MIT.

## Direitos autorais

© 2026 Leankar.dev. Todos os direitos reservados. O código está disponível apenas para consulta.

Os componentes de terceiros (three.js, fontes, texturas da Poly Haven e gravação do motor do Fusca) seguem as próprias licenças.
