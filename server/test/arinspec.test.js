// CTA ARInspec: permissões no servidor, cadastros por planilha e visitas
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-ari-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const ari = require('../lib/arinspec');

const adm = { usuario: 'sup', nome: 'Sup', nivel: 'supervisor', papel: 'tecnico' };
const tec = { usuario: 'tec', nome: 'Téc', nivel: 'tecnico', papel: 'tecnico' };
const tec2 = { usuario: 'tec2', nome: 'Téc 2', nivel: 'tecnico', papel: 'tecnico' };
const cli = { usuario: 'cli', nome: 'Cliente', nivel: 'cliente', papel: 'tecnico' };

test('modos: supervisor edita, técnico preenche, cliente só consulta', () => {
  assert.equal(ari.modoDe(adm), 'edicao'); assert.equal(ari.modoDe(tec), 'tecnico'); assert.equal(ari.modoDe(cli), 'leitura');
});

test('contrato de exemplo vem pronto e só o modo edição salva cadastros', async () => {
  const d = await ari.carregar(tec);
  assert.equal(d.contratos.length, 1); assert.equal(d.ativos.length, 8); assert.ok(d.planos.length > 20);
  await assert.rejects(() => ari.salvarCadastros(tec, { contratos: [], ativos: [], planos: [] }), e => e.status === 403);
});

test('cadastro por planilha: ativo amarra ao contrato, "técnicos" limita a visão e inativo some para o técnico', async () => {
  const r = await ari.salvarCadastros(adm, {
    contratos: [{ id: 'n1', cliente: 'Prédio A', contrato: 'CT-1', tecnicos: 'tec' }, { id: 'n2', cliente: 'Prédio B', contrato: 'CT-2', tecnicos: 'outro' }, { id: 'n3', cliente: 'Prédio C', contrato: 'CT-3', ativo: false }],
    ativos: [{ contrato: 'n1', tag: 'AC-1', plano: 'P', ambiente: 'Hall' }, { contrato: 'n1', tag: 'AC-2', plano: 'Inexistente' }, { contrato: 'zzz', tag: 'SOLTO' }],
    planos: [{ plano: 'P', cod: 'I1', nome: 'Filtros', freq: 'T', tipo: 'cn' }, { plano: 'P', cod: 'Corr.', nome: 'Corrente', tipo: 'Medição', un: 'A' }],
  });
  assert.equal(r.contratos, 3); assert.equal(r.ativos, 2); assert.equal(r.avisos.length, 1);
  assert.deepEqual((await ari.carregar(tec)).contratos.map(c => c.id), ['n1']);
  assert.deepEqual((await ari.carregar(tec2)).contratos.map(c => c.id), []);
  assert.equal((await ari.carregar(adm)).contratos.length, 3);
  const pl = (await ari.carregar(adm)).planos;
  assert.equal(pl.find(i => i.cod === 'Corr.').tipo, 'num'); assert.equal(pl.find(i => i.cod === 'I1').freq, 'T');
});

test('visita: numera o lote, só o dono altera e finalizada trava para técnico', async () => {
  const { visita } = await ari.salvarVisita(tec, { contrato: 'n1', visita: { mes: 12, ano: 2026, data: '2026-12-20', resp: { a: { I1: 'NC' } }, nc: [{ ativo: 'a', cod: 'I1', desc: 'x', acao: 'y', prio: 'ALTA' }] } });
  assert.match(visita.lote, /^#2026-0001-M$/); assert.equal(visita.nc[0].prio, 'ALTA');
  await assert.rejects(() => ari.salvarVisita({ ...tec, usuario: 'tec2' }, { contrato: 'n1', visita: { id: visita.id } }), e => e.status === 403);
  await assert.rejects(() => ari.salvarVisita(cli, { contrato: 'n1', visita: {} }), e => e.status === 403);
  await ari.salvarVisita(tec, { contrato: 'n1', visita: { id: visita.id, mes: 12, ano: 2026, status: 'finalizada' } });
  await assert.rejects(() => ari.salvarVisita(tec, { contrato: 'n1', visita: { id: visita.id, status: 'andamento' } }), e => e.status === 403);
  assert.equal((await ari.salvarVisita(adm, { contrato: 'n1', visita: { id: visita.id, status: 'andamento' } })).visita.status, 'andamento');
  await assert.rejects(() => ari.apagarVisita(tec, 'n1', visita.id), e => e.status === 403);
  await ari.apagarVisita(adm, 'n1', visita.id);
  assert.equal((await ari.carregar(adm)).visitas.length, 0);
});

test('o cliente só vê visitas finalizadas', async () => {
  const { visita } = await ari.salvarVisita(tec, { contrato: 'n1', visita: { mes: 1, ano: 2027 } });
  await assert.rejects(() => ari.obterVisita(cli, 'n1', visita.id), e => e.status === 403);
});
