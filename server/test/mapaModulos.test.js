// Toda seção citada no mapa de módulos precisa existir (uma vez) no código: se alguém renomear um título, o teste avisa.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { MAPA, secao, resolverModulo } = require('../lib/mapaModulos');
const raiz = path.join(__dirname, '..', '..');

test('arquivos e seções do mapa existem', () => {
  for (const [k, m] of Object.entries(MAPA)) for (const a of m.arquivos) {
    const f = path.join(raiz, a.caminho);
    assert.ok(fs.existsSync(f), `${k}: falta ${a.caminho}`);
    const txt = fs.readFileSync(f, 'utf8');
    for (const s of a.secoes || []) { const r = secao(txt, s); assert.ok(r && r.texto.length > 20, `${k}: seção "${s}" não achada em ${a.caminho}`); }
  }
});

test('nome falado vira o módulo certo', () => {
  assert.strictEqual(resolverModulo('altera o módulo do Team').chave, 'team');
  assert.strictEqual(resolverModulo('muda o crachá avulso').chave, 'crachas');
  assert.strictEqual(resolverModulo('no CTA Supply as ferramentas').chave, 'supply');
  assert.strictEqual(resolverModulo('tela de login').chave, 'login');
  assert.strictEqual(resolverModulo('painel de cadastros').chave, 'cadastros');
});
