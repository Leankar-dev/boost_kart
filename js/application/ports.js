/**
 * Portas: contratos que a camada de aplicação espera. As implementações ficam em
 * `infrastructure/` e `presentation/` e são injetadas em `main.js`.
 *
 * @typedef {object} KeyValueStore
 * @property {(key: string) => any} load   Valor salvo ou `null`.
 * @property {(key: string, value: any) => void} save
 *
 * @typedef {object} Controls
 * @property {number} throttle  -1 (freio/ré) a 1
 * @property {number} steer     -1 (direita) a 1 (esquerda)
 * @property {boolean} drift
 * @property {boolean} useItem  verdadeiro uma única vez por toque
 *
 * @typedef {object} InputPort
 * @property {() => Controls} readControls
 *
 * @typedef {object} AudioPort
 * @property {(name: string, opts?: object) => void} play
 * @property {(name: string | null) => void} music
 *
 * @typedef {object} RaceListener  Recebe os eventos da corrida (HUD, áudio, partículas...).
 * @property {(type: string, kart: object | null, data: object) => void} onRaceEvent
 */
export {};
