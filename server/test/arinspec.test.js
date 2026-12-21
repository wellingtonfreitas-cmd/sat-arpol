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

const adm = { usuario: 'coord', nome: 'Coord', nivel: 'coordenador', papel: 'tecnico' };
const supA = { usuario: 'supa', nome: 'Sup A', nivel: 'supervisor', papel: 'tecnico' };
const supB = { usuario: 'supb', nome: 'Sup B', nivel: 'supervisor', papel: 'tecnico' };
const tec = { usuario: 'tec', nome: 'Téc', nivel: 'tecnico', papel: 'tecnico' };
const tec2 = { usuario: 'tec2', nome: 'Téc 2', nivel: 'tecnico', papel: 'tecnico' };
const cli = { usuario: 'cli', nome: 'Cliente', nivel: 'cliente', papel: 'tecnico' };

test('modos: supervisor edita, técnico preenche, cliente só consulta', () => {
  assert.equal(ari.modoDe(adm), 'edicao'); assert.equal(ari.modoDe(tec), 'tecnico'); assert.equal(ari.modoDe(cli), 'leitura');
});

test('contrato de exemplo vem pronto e só o modo edição salva cadastros', async () => {
  const d = await ari.carregar(adm);
  assert.equal(d.contratos.length, 1); assert.equal(d.ativos.length, 8); assert.ok(d.planos.length > 20);
  assert.ok(d.planos.some(i => i.cod === 'V.R-S' && i.ref === '380,00' && i.un === 'V'));
  assert.equal((await ari.carregar(tec)).contratos.length, 0); // sem supervisor nem lista: só quem está acima vê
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

test('supervisor e equipe: cada supervisor vê e edita só os seus contratos; planos só coordenador', async () => {
  const perfis = require('../lib/perfis');
  await perfis.mudarPerfil('tecx', p => { p.superior = 'supa'; });
  await perfis.mudarPerfil('supa', p => { p.superior = 'coord'; });
  const tx = { usuario: 'tecx', nome: 'Téc X', nivel: 'tecnico', papel: 'tecnico' };
  const antes = (await ari.carregar(adm)).contratos.length;
  await ari.salvarCadastros(supA, { contratos: [{ id: 'sa1', cliente: 'Prédio SA', contrato: 'SA-1' }], ativos: [{ contrato: 'sa1', tag: 'X-1', plano: 'Chiller' }], planos: [{ plano: 'Z', cod: 'z', nome: 'z' }] });
  await ari.salvarCadastros(supB, { contratos: [{ id: 'sb1', cliente: 'Prédio SB', contrato: 'SB-1' }], ativos: [{ contrato: 'sb1', tag: 'Y-1' }] });
  assert.deepEqual((await ari.carregar(supA)).contratos.map(c => c.id), ['sa1']);
  assert.deepEqual((await ari.carregar(supB)).contratos.map(c => c.id), ['sb1']);
  assert.deepEqual((await ari.carregar(tx)).contratos.map(c => c.id), ['sa1']); // equipe do supervisor A
  assert.equal((await ari.carregar(adm)).contratos.length, antes + 2);
  assert.equal((await ari.carregar(adm)).planos.some(i => i.plano === 'Z'), false);
  // B tenta mexer no contrato de A: ignorado, e o que ele não vê continua intacto
  await ari.salvarCadastros(supB, { contratos: [{ id: 'sa1', cliente: 'SEQUESTRADO' }, { id: 'sb1', cliente: 'Prédio SB', contrato: 'SB-1' }], ativos: [] });
  const a = (await ari.carregar(adm)).contratos.find(c => c.id === 'sa1');
  assert.equal(a.cliente, 'Prédio SA'); assert.equal((await ari.carregar(adm)).ativos.filter(x => x.contrato === 'sa1').length, 1);
  await assert.rejects(() => ari.salvarVisita(supB, { contrato: 'sa1', visita: { mes: 1, ano: 2026 } }), e => e.status === 403);
});

test('importar projeto do CTA HUB: cria contrato do supervisor, mapeia plano e não duplica', async () => {
  const proj = { id: 'uace', nome: 'UACE', dados: { at: [
    { t: 'MCHIL-1', d: 'CHILLER N1', p: 'COBERTURA', l: 'Chillers', te: 'Chiller', s: '123' }, { t: 'VE-1', d: 'Ventilador', p: '1º', l: 'Sala', te: 'Ventilador' },
    { t: '', d: 'K7 4 VIAS', p: '12º', l: 'Salão', te: 'K7' }, { t: 'MF-1', d: 'MONOBLOCO (NÃO INSTALADO)', te: 'Monobloco Frigorífico' }] } };
  await assert.rejects(() => ari.importarProjeto(tec, proj), e => e.status === 403);
  const r = await ari.importarProjeto(supA, proj);
  assert.equal(r.novos, 4); assert.equal(r.semTag, 1); assert.equal(r.semPlano, 1); assert.equal(r.inativos, 1);
  assert.equal((await ari.importarProjeto(supA, proj)).novos, 0);
  const d = await ari.carregar(supA);
  assert.ok(d.contratos.find(c => c.id === 'impl-uace' && c.supervisor === 'supa'));
  assert.equal(d.ativos.find(x => x.tag === 'MCHIL-1').plano, 'Chiller');
  assert.equal((await ari.carregar(supB)).contratos.some(c => c.id === 'impl-uace'), false);
  await assert.rejects(() => ari.importarProjeto(supB, proj), e => e.status === 403);
});

test('módulo oculto (ARInspec) só abre e aparece para o moderador Wellington, não para outro CTA Administrador', async () => {
  const projetos = require('../lib/projetos');
  const wel = { usuario: 'wellington', nome: 'Wellington Freitas', nivel: 'admin', papel: 'admin', modulos: ['*'] };
  const outroAdm = { usuario: 'outro', nome: 'Outro Admin', nivel: 'admin', papel: 'admin', modulos: ['*'] };
  assert.equal(await projetos.podeAbrirOculto(wel, 'arinspec'), true);
  assert.equal(await projetos.podeAbrirOculto({ ...wel, usuario: 'Administrador', nome: 'Administrador' }, 'arinspec'), true); // login do moderador
  assert.equal(await projetos.podeAbrirOculto(outroAdm, 'arinspec'), false);
  assert.equal(await projetos.podeAbrirOculto(tec, 'arinspec'), false);
  assert.ok((await projetos.listar(wel)).some(p => p.chave === 'arinspec'));
  assert.ok(!(await projetos.listar(outroAdm)).some(p => p.chave === 'arinspec'));
});
