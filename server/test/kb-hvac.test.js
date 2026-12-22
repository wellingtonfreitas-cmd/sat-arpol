// Base HVAC (kb_*): busca, citação de fonte, norma revogada, ficha de modelo, "não encontrei" e "teste base"
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-kb-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const kb = require('../lib/kbHvac');

const fontes = [{ id: 1, titulo: 'RE ANVISA nº 9/2003', referencia: 'RE 9/2003', status: 'revogada' }, { id: 2, titulo: 'ABNT NBR 17037:2023 - Qualidade do ar interior', referencia: 'NBR 17037', status: 'vigente' },
  { id: 3, titulo: 'Guia prático: diagnóstico de falhas em split', referencia: 'guia-diagnostico', status: 'interno' }];
for (let i = 4; i <= 12; i++) fontes.push({ id: i, titulo: 'Fonte de apoio ' + i, referencia: 'ref-' + i, status: 'vigente' });
const trechos = [{ id: 1, fonte_id: 3, secao: 'Equipamento não refrigera', texto: 'Se o equipamento não refrigera: verificar filtro sujo, ventilador do evaporador, carga de fluido e capacitor do compressor.' },
  { id: 2, fonte_id: 2, secao: 'Renovação de ar', texto: 'A NBR 17037 trata de qualidade do ar interior e taxa de renovação.' }];
for (let i = 3; i <= 21; i++) trechos.push({ id: i, fonte_id: 4, secao: 'Seção ' + i, texto: 'Texto genérico de apoio número ' + i + ' sobre manutenção.' });
const modelos = [{ marca: 'LG', modelo: 'ARNU28GBGA2', tipo: 'Cassete', quantidade: 14, prioridade_manual: 'alta' }];
for (let i = 2; i <= 88; i++) modelos.push({ marca: 'Marca' + i, modelo: 'MOD' + (1000 + i), tipo: 'Split', quantidade: i % 5 + 1, prioridade_manual: 'media' });
const procedimentos = Array.from({ length: 6 }, (_, i) => ({ tipo_equipamento: ['Fan coil', 'Split', 'Chiller', 'VRF', 'Cassete', 'Bomba'][i], titulo: 'Checklist ' + ['Fan coil', 'Split', 'Chiller', 'VRF', 'Cassete', 'Bomba'][i], itens: ['Limpar filtros', 'Verificar dreno'] }));
test.before(() => kb._injetar({ ativo: true, fontes, trechos, modelos, procedimentos, experiencias: [] }));

test('"equipamento não refrigera" traz o trecho de diagnóstico com fonte e seção', async () => {
  const r = await kb.consultar('equipamento não refrigera');
  assert.equal(r.tecnica, true); assert.ok(r.hits >= 1);
  assert.match(r.contexto, /Fonte: Guia prático: diagnóstico de falhas em split — Equipamento não refrigera/);
  assert.match(r.contexto, /somente|única fonte/i);
});

test('"ARNU28GBGA2" devolve o modelo LG com a quantidade de ativos', async () => {
  const r = await kb.consultar('ARNU28GBGA2');
  assert.match(r.direta, /LG ARNU28GBGA2/); assert.match(r.direta, /14 ativo/);
});

test('"RE 9/2003" responde que foi revogada e indica a NBR 17037:2023', async () => {
  for (const p of ['RE 9/2003', 'a RE 9/2003 ainda vale para PMOC?', 'resolução RE nº 9 de 2003']) {
    const r = await kb.consultar(p);
    assert.match(r.direta, /revogada em 2024/); assert.match(r.direta, /NBR 17037:2023/); assert.ok(!/vigente\b(?! )/.test(r.direta.replace('não deve ser citada como vigente', '')));
  }
});

test('pergunta técnica fora da base não traz contexto (o servidor responde "não encontrei")', async () => {
  const r = await kb.consultar('qual o código de erro XQ-77 do modelo Zork 9000 da marca Inexistente?');
  assert.equal(r.tecnica, true); assert.equal(r.hits, 0); assert.equal(r.direta, null); assert.equal(r.contexto, '');
  assert.equal((await kb.consultar('qual a capital da França?')).tecnica, false);
});

test('"teste base" mostra 12 fontes, 21 trechos, 88 modelos e 6 procedimentos', async () => {
  const t = await kb.testeBase();
  assert.match(t, /kb_fontes: 12/); assert.match(t, /kb_trechos: 21/); assert.match(t, /kb_modelos_equipamentos: 88/); assert.match(t, /kb_procedimentos: 6/);
  assert.match(t, /Exemplo de busca/);
});

test('registro de consultas: resume, tira dado sensível e conta respondeu/não encontrou', async () => {
  await kb.registrar('Fulano', 'meu e-mail é a@b.com e fone 11 98888-7777, equipamento não refrigera', ['Fonte X'], true);
  await kb.registrar('Fulano', 'pergunta sem resposta', [], false);
  const c = await kb.consultas();
  assert.ok(c.total.respondeu >= 1 && c.total.nao_encontrou >= 1);
  assert.ok(c.ultimas.every(x => !/a@b\.com|98888/.test(x.pergunta)));
  assert.equal(c.naoEncontradas[0].pergunta, 'pergunta sem resposta');
});
