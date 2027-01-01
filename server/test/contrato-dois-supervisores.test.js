// Contrato com dois supervisores ao mesmo tempo (caso do contrato dividido): cards, edição, permissões, contadores, PMOC e base única. Dados 100% fictícios.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-2sup-'));
process.env.SAT_DATA_DIR = DIR; process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const auth = require('../lib/auth'), pmoc = require('../lib/pmoc'), perfisLib = require('../lib/perfis'), thermal = require('../lib/thermalTwin'), fotosLib = require('../lib/fotos'), team = require('../lib/team');
const cg = require('../lib/contratosGestao'), bug = require('../lib/baseUnicaGravar');
const deps = { auth, pmoc, perfis: perfisLib, tt: thermal, fotos: fotosLib, team };
const U = (usuario, nivel) => ({ usuario, nivel, nome: usuario });
const SA = U('sA', 'supervisor'), SB = U('sB', 'supervisor'), SC = U('sC', 'supervisor'), CO1 = U('co1', 'coordenador'), CO2 = U('co2', 'coordenador'), ADM = U('adm', 'admin');
const ids = l => l.map(c => c.id);

test('preparo', async () => {
  auth.salvarUsuarios([['co1', 'Coordenadora Aurora'], ['co2', 'Coordenador Borealis'], ['sA', 'Supervisor Alfa'], ['sB', 'Supervisora Beta'], ['sC', 'Supervisor Gama'], ['t1', 'Tecnico Um']]
    .map(([usuario, nome]) => ({ usuario, nome, senha: 'x', papel: 'tecnico', ativo: true, modulos: [] })));
  for (const [u, nivel, sup] of [['co1', 'coordenador', ''], ['co2', 'coordenador', ''], ['sA', 'supervisor', 'co1'], ['sB', 'supervisor', 'co1'], ['sC', 'supervisor', 'co1'], ['t1', 'tecnico', 'sA']]) await perfisLib.mudarPerfil(u, p => { p.nivel = nivel; if (sup) p.superior = sup; });
  await perfisLib.team.alterar(d => { d.contratos = [
    { id: 'c1', nome: 'Contrato Dividido', supervisor: 'sA', supervisores: ['sB'], coordenador: 'co2', tecnicos: ['t1'], pessoas: [] },
    { id: 'c2', nome: 'Contrato Simples', supervisor: 'sA', supervisores: [], tecnicos: [], pessoas: [] }]; });
  await pmoc.alterarClientes(l => { l.push({ id: 'k1', nome: 'Predio Dividido', ativos: [{ tag: 'A1' }], unidades: [], gestao: { supervisor: 'sA', supervisores: ['sB'], coordenador: 'co2' } }); });
});

test('os dois supervisores enxergam o contrato; o coordenador gravado também; quem não é dono não', async () => {
  for (const u of [SA, SB, CO2, ADM]) assert.ok(ids((await team.visao(u)).contratos).includes('c1'), u.usuario);
  assert.ok(!ids((await team.visao(SC)).contratos).includes('c1'));
});

test('Hub: uma linha por supervisor (contador 1 para cada), mas 1 contrato só no total; os dois nomes no detalhe', async () => {
  const h = await team.contratosHub(ADM), linhas = h.contratos.filter(c => c.id === 'c1');
  assert.deepStrictEqual(linhas.map(c => c.supervisor).sort(), ['sA', 'sB']); assert.strictEqual(new Set(h.contratos.map(c => c.id)).size, 2);
  assert.strictEqual(h.supervisores.find(s => s.usuario === 'sA').qtd, 2); assert.strictEqual(h.supervisores.find(s => s.usuario === 'sB').qtd, 1);
  assert.deepStrictEqual(linhas[0].supervisoresNomes.length, 2); assert.strictEqual(linhas[0].coordenador, 'co2');               // coordenador gravado vale antes da hierarquia
  const simples = h.contratos.find(c => c.id === 'c2'); assert.strictEqual(simples.supervisoresNomes.length, 1);
  assert.ok((await team.contratosHub(SB)).contratos.find(c => c.id === 'c1').podeEditar);
});

test('PMOC: os dois supervisores e o coordenador gravado enxergam; o nome do coordenador vem do contrato', async () => {
  for (const u of [SA, SB, CO2]) assert.ok((await pmoc.contratosHub(u)).contratos.some(c => c.id === 'k1'), u.usuario);
  assert.ok(!(await pmoc.contratosHub(SC)).contratos.some(c => c.id === 'k1'));
  const c = (await pmoc.contratosHub(ADM)).contratos.find(x => x.id === 'k1'); assert.deepStrictEqual(c.supervisores, ['sA', 'sB']); assert.strictEqual(c.coordenadorNome, 'Coordenador Borealis');
});

test('edição preserva os dois: o segundo supervisor edita, o primeiro edita sem lista (cliente antigo) e ninguém some', async () => {
  await team.contrato({ acao: 'salvar', contrato: { id: 'c1', nome: 'Contrato Dividido', supervisores: ['sA', 'sB'], tecnicos: ['t1'], obs: 'editado por B' } }, SB);
  let c = (await perfisLib.team.ler()).contratos.find(x => x.id === 'c1'); assert.strictEqual(c.supervisor, 'sA'); assert.deepStrictEqual(c.supervisores, ['sB']); assert.strictEqual(c.obs, 'editado por B'); assert.strictEqual(c.coordenador, 'co2');
  await team.contrato({ acao: 'salvar', contrato: { id: 'c1', nome: 'Contrato Dividido', supervisor: 'sA', tecnicos: ['t1'] } }, SA);     // formato antigo: só o principal
  c = (await perfisLib.team.ler()).contratos.find(x => x.id === 'c1'); assert.deepStrictEqual(c.supervisores, ['sB']);
  await team.contrato({ acao: 'salvar', contrato: { id: 'c1', nome: 'Contrato Dividido', supervisores: ['sB', 'sA', 'sa'], tecnicos: [] } }, ADM);   // sem repetir a mesma pessoa
  c = (await perfisLib.team.ler()).contratos.find(x => x.id === 'c1'); assert.strictEqual(c.supervisor, 'sB'); assert.deepStrictEqual(c.supervisores, ['sA']);
  await team.contrato({ acao: 'salvar', contrato: { id: 'c1', nome: 'Contrato Dividido', supervisores: ['sA', 'sB'], tecnicos: ['t1'] } }, ADM);
});

test('permissões: quem não é supervisor do contrato não edita; supervisor não atribui a quem não é da sua equipe', async () => {
  await assert.rejects(team.contrato({ acao: 'salvar', contrato: { id: 'c1', nome: 'X', supervisores: ['sC'] } }, SC), /outra equipe/);
  await assert.rejects(team.contrato({ acao: 'salvar', contrato: { id: 'c2', nome: 'Contrato Simples', supervisores: ['sA', 'sC'] } }, SA), /própria equipe/);
  await assert.rejects(team.contrato({ acao: 'salvar', contrato: { id: 'c2', nome: 'Contrato Simples', supervisores: [] } }, SA), /supervisor/i);
});

test('contrato com um supervisor continua igual', async () => {
  await team.contrato({ acao: 'salvar', contrato: { id: 'c2', nome: 'Contrato Simples', supervisor: 'sA', tecnicos: [] } }, SA);
  const c = (await perfisLib.team.ler()).contratos.find(x => x.id === 'c2'); assert.strictEqual(c.supervisor, 'sA'); assert.deepStrictEqual(c.supervisores, []);
  await team.contrato({ acao: 'salvar', contrato: { nome: 'Contrato Novo', supervisor: 'sB', tecnicos: [] } }, ADM);
  const n = (await perfisLib.team.ler()).contratos.find(x => x.nome === 'Contrato Novo'); assert.strictEqual(n.supervisor, 'sB'); assert.deepStrictEqual(n.supervisores, []);
});

test('base única: o supervisor que falta na decisão "esperado" entra no MESMO contrato; repetir não muda nada; total não duplica', async () => {
  await perfisLib.team.alterar(d => { d.contratos.find(c => c.id === 'c1').supervisores = []; });        // dado gravado só com o primeiro
  cg.lojaOrigem = () => ({ ler: async () => ({ divisao: 1 }) }); cg.carregar = () => ({ contratos: [] });
  const DEC = `esperado: Contrato Dividido | Supervisor Alfa, Supervisora Beta | Coordenador Borealis
coordenador-do-contrato: Contrato Dividido = Coordenador Borealis
supervisor-do-contrato: Contrato Novo = Supervisora Beta
total-contratos-oficiais: 4
`;
  const conf = await bug.executar(deps, DEC, { por: 'admin' }); assert.strictEqual(conf.ok, true, JSON.stringify(conf.checks.filter(c => !c.ok))); assert.strictEqual(conf.contratosOficiais, 4);
  const r = await bug.executar(deps, DEC, { gravar: true, confirmacao: bug.CONFIRMA_GRAVAR, por: 'admin' }); assert.strictEqual(r.gravado, true);
  const t = (await perfisLib.team.ler()).contratos; assert.strictEqual(t.filter(c => c.nome === 'Contrato Dividido').length, 1);
  const c1 = t.find(c => c.id === 'c1'); assert.deepStrictEqual([c1.supervisor, ...c1.supervisores].sort(), ['sA', 'sB']); assert.strictEqual(c1.coordenador, 'co2'); assert.deepStrictEqual(c1.tecnicos, ['t1']);   // sem inventar equipe
  const h = await team.contratosHub(ADM); assert.deepStrictEqual(h.contratos.filter(c => c.id === 'c1').map(c => c.supervisor).sort(), ['sA', 'sB']);
  const depois = await bug.executar(deps, DEC, { gravar: true, confirmacao: bug.CONFIRMA_GRAVAR, por: 'admin' }); assert.strictEqual(depois.jaAplicada, true);
});

test('telas: card do Team lista todos os supervisores, filtro e seletor com busca e vários', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'app.js'), 'utf8');
  assert.ok(app.includes("Supervisor${tmDonos(c).length > 1 ? 'es' : ''}:")); assert.ok(app.includes('tmDonos(c).some(x => tmK(x) === tmK(eu))'));
  assert.ok(app.includes('id="tc-sup-busca"') && app.includes("supervisores: [...$('#dlg-extra').querySelectorAll('.tm-sups-lista input:checked')]"));
  assert.ok(!app.includes('<select id="tc-sup"'));
});
