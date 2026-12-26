import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const ROOT = resolve('js');
// Camada -> camadas que ela pode importar. main.js é o composition root e pode tudo.
const ALLOWED = {
  domain: ['domain'],
  application: ['domain', 'application'],
  infrastructure: ['domain', 'application', 'infrastructure'],
  presentation: ['domain', 'application', 'presentation'],
};
const GLOBALS = /\b(document|window|localStorage|navigator|AudioContext|requestAnimationFrame)\b\s*[.(]/;

const files = readdirSync(ROOT, { recursive: true }).filter((f) => f.endsWith('.js') && f.includes(sep));
for (const f of files) {
  test(`dependências: ${f}`, () => {
    const layer = f.split(sep)[0], src = readFileSync(join(ROOT, f), 'utf8');
    for (const [, spec] of src.matchAll(/(?:from|import)\s+'([^']+)'/g)) {
      if (spec.startsWith('.')) {
        const target = relative(ROOT, resolve(dirname(join(ROOT, f)), spec)).split(sep)[0];
        assert.ok(ALLOWED[layer].includes(target), `${layer} não pode importar ${target}`);
      } else {
        assert.ok(['infrastructure', 'presentation'].includes(layer), `${layer} não pode importar "${spec}"`);
      }
    }
    if (layer === 'domain' || layer === 'application') assert.doesNotMatch(src, GLOBALS, 'camada interna usa API do navegador');
  });
}
