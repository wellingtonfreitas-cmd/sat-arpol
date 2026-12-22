// CTA ARInspec: ocorrências, ações individuais e em lote (permissões e regras no servidor)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-ari-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const ari = require('../lib/arinspec');

const coord = { usuario: 'coord', nome: 'Coord', nivel: 'coordenador', papel: 'tecnico' };
const sup = { usuario: 'sup', nome: 'Sup', nivel: 'supervisor', papel: 'tecnico' };
const tec = { usuario: 'tec', nome: 'Téc', nivel: 'tecnico', papel: 'tecnico' };
const tec2 = { usuario: 'tec2', nome: 'Téc 2', nivel: 'tecnico', papel: 'tecnico' };
const cli = { usuario: 'cli', nome: 'Cliente', nivel: 'cliente', papel: 'tecnico' };

const nova = (u, t) => ari.criar(u, { titulo: t, local: 'Sala 1', ativo: 'FC-01' });
const achar = async (u, id) => (await ari.listar(u, { tam: 100 })).itens.find(i => i.id === id);

test('criar: exige título e cliente não cria', async () => {
  await assert.rejects(() => ari.criar(tec, { titulo: '  ' }), /título/);
  await assert.rejects(() => ari.criar(cli, { titulo: 'x' }), /leitura/);
  const o = await nova(tec, 'Vazamento no fan coil');
  assert.equal(o.status, 'aberta'); assert.equal(o.prioridade, 'media'); assert.equal(o.criado_por, 'tec');
});

test('lote: editar campo comum em várias; campo vazio não altera', async () => {
  const a = await nova(sup, 'A'), b = await nova(sup, 'B');
  const r = await ari.executar(sup, 'editar', [a.id, b.id], { responsavel: 'João', prioridade: '', previsao: '' }, { lote: true });
  assert.equal(r.alterados, 2); assert.equal(r.falhas.length, 0);
  const x = await achar(sup, a.id); assert.equal(x.responsavel, 'João'); assert.equal(x.prioridade, 'media');
  await assert.rejects(() => ari.executar(sup, 'editar', [a.id], {}, { lote: true }), /ao menos um campo/);
  await assert.rejects(() => ari.executar(sup, 'editar', [a.id], { prioridade: 'urgentissima' }, { lote: true }), /Prioridade/);
  await assert.rejects(() => ari.executar(sup, 'editar', [a.id], { previsao: '31/02/2026' }, { lote: true }), /Previsão/);
});

test('lote: solucionar e inativar com falha parcial e estado inválido', async () => {
  const a = await nova(sup, 'S1'), b = await nova(sup, 'S2'), c = await nova(sup, 'S3');
  await ari.executar(sup, 'inativar', [c.id], {}, { lote: true });
  const r = await ari.executar(sup, 'solucionar', [a.id, b.id, c.id, 'oc-9999'], {}, { lote: true });
  assert.equal(r.alterados, 2); assert.equal(r.falhas.length, 2);
  assert.ok(r.falhas.some(f => f.id === c.id && /inativa/.test(f.motivo)));
  assert.ok(r.falhas.some(f => f.id === 'oc-9999' && /não encontrada/.test(f.motivo)));
  const r2 = await ari.executar(sup, 'solucionar', [a.id], {}, { lote: true }); // idempotente: repetir não duplica nem quebra
  assert.equal(r2.alterados, 0); assert.match(r2.falhas[0].motivo, /Já está solucionada/);
  const hist = (await ari.historico(sup, a.id)).historico.filter(h => h.acao === 'solucionar');
  assert.equal(hist.length, 1);
  const r3 = await ari.executar(sup, 'inativar', [a.id, b.id], {}, { lote: true });
  assert.equal(r3.alterados, 2);
});

test('permissões: técnico só age nas próprias; supervisor em todas; ninguém abaixo de coordenador exclui; cliente não age', async () => {
  const dele = await nova(tec, 'Do técnico'), outro = await nova(tec2, 'Do outro');
  const r = await ari.executar(tec, 'solucionar', [dele.id, outro.id], {}, { lote: true });
  assert.equal(r.alterados, 1); assert.match(r.falhas[0].motivo, /permissão/);
  const ex = await ari.executar(tec, 'excluir', [outro.id], {}, { lote: true });
  assert.equal(ex.alterados, 0); assert.match(ex.falhas[0].motivo, /excluir/);
  const exSup = await ari.executar(sup, 'excluir', [outro.id], {}, { lote: true });
  assert.equal(exSup.alterados, 0);
  await assert.rejects(() => ari.executar(cli, 'solucionar', [outro.id], {}, { lote: true }), /leitura/);
  const exCoord = await ari.executar(coord, 'excluir', [outro.id], {}, { lote: true });
  assert.equal(exCoord.alterados, 1);
  assert.equal(await achar(coord, outro.id), undefined);
});

test('limite do lote, ids vazios e duplicados', async () => {
  const ids = Array.from({ length: ari.LIMITE_LOTE + 1 }, (_, i) => 'oc-x' + i);
  await assert.rejects(() => ari.executar(sup, 'solucionar', ids, {}, { lote: true }), /Máximo/);
  await assert.rejects(() => ari.executar(sup, 'solucionar', [], {}, { lote: true }), /Selecione/);
  const a = await nova(sup, 'Dup');
  const r = await ari.executar(sup, 'solucionar', [a.id, a.id], {}, { lote: true });
  assert.equal(r.alterados, 1);
});

test('lista: filtro por status/busca e paginação no servidor', async () => {
  for (let i = 0; i < 30; i++) await nova(sup, 'Paginação ' + i);
  const p1 = await ari.listar(sup, { status: 'aberta', q: 'paginacao', tam: 10 });
  assert.equal(p1.itens.length, 10); assert.ok(p1.total >= 30); assert.ok(p1.paginas >= 3);
  const p9 = await ari.listar(sup, { status: 'aberta', q: 'paginacao', tam: 10, pagina: 99 });
  assert.equal(p9.pagina, p9.paginas);
  const ab = await ari.listar(sup, { status: 'inativa' });
  assert.ok(ab.itens.every(i => i.status === 'inativa'));
});

test('limpeza do módulo anterior roda uma vez só', async () => {
  assert.equal(await ari.limparLegado(), true);
  assert.equal(await ari.limparLegado(), false);
});
