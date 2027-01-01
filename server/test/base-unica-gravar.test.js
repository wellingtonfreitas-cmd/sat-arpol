// Gravação da base única (Etapa 2): conferência, cópia de segurança, gravação tudo-ou-nada, idempotência e restauração. Dados 100% fictícios.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-bug-'));
process.env.SAT_DATA_DIR = DIR; process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
// O banco de produção (jsonb) devolve as chaves dos objetos em outra ordem (mais curtas primeiro, depois alfabética). Aqui os arquivos locais imitam isso,
// porque foi exatamente essa diferença de ordem que fez a verificação final ver "mudanças" onde o conteúdo era igual.
const ordemJsonb = v => Array.isArray(v) ? v.map(ordemJsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)).map(k => [k, ordemJsonb(v[k])])) : v;
const escreve = fs.writeFileSync;
fs.writeFileSync = (arq, dados, ...r) => { if (String(arq).startsWith(DIR) && String(arq).endsWith('.json')) { try { dados = JSON.stringify(ordemJsonb(JSON.parse(dados)), null, 1); } catch {} } return escreve(arq, dados, ...r); };
const auth = require('../lib/auth'), pmoc = require('../lib/pmoc'), perfisLib = require('../lib/perfis'), thermal = require('../lib/thermalTwin'), fotosLib = require('../lib/fotos'), team = require('../lib/team');
const cg = require('../lib/contratosGestao'), bug = require('../lib/baseUnicaGravar');
const deps = { auth, pmoc, perfis: perfisLib, tt: thermal, fotos: fotosLib, team };

const DEC = `igual: Casa Um Dup = Casa Um Centro
separado: Loja Gemea | Loja Gemea Anexo
supervisor-do-contrato: Casa Sem Dono = Supervisora Beta
criar-contrato-planilha: Casa Planilha = Supervisor Alfa
superior: Supervisor Xis = Coordenadora Aurora
superior: Tecnico Solto = Supervisor Alfa
contagem-esperada: Supervisor Alfa = 4
contagem-esperada: Supervisora Beta = 2
total-contratos-oficiais: 6
`;
const FOTO = 'data:image/png;base64,iVBORw0KGgo=';
const PLANILHA = [{ contrato: 'Casa Planilha', supervisao: 'Supervisor Alfa', colaboradores: ['Tecnico Dois', '-'], cobertura: ['Pessoa Sem Login 07:00 às 16:00'], apoio: [] }];
const lerLoja = (c, v) => perfisLib.criarLoja(c, () => v).lerFresco();
const lerTudo = async () => { const o = {}; for (const c of ['perfis', 'team', 'pmoc-clientes', 'tt-chamados', 'tt-config', 'pmoc-docs', 'etiquetas', 'base-unica']) o[c] = await lerLoja(c, {}); o['fotos-indice'] = await fotosLib.indiceBruto(); return JSON.parse(JSON.stringify(o)); };

test('preparo: usuários, Team, PMOC e Thermal fictícios', async () => {
  auth.salvarUsuarios([['co1', 'Coordenadora Aurora'], ['sA', 'Supervisor Alfa'], ['sB', 'Supervisora Beta'], ['sx', 'Supervisor Xis'], ['t1', 'Tecnico Um'], ['t2', 'Tecnico Dois'], ['tsolto', 'Tecnico Solto']]
    .map(([usuario, nome]) => ({ usuario, nome, senha: 'x', papel: 'tecnico', ativo: true, modulos: [] })));
  for (const [u, nivel, sup] of [['co1', 'coordenador', ''], ['sA', 'supervisor', 'co1'], ['sB', 'supervisor', 'co1'], ['sx', 'supervisor', ''], ['t1', 'tecnico', 'sA'], ['t2', 'tecnico', 'sB'], ['tsolto', 'tecnico', '']])
    await perfisLib.mudarPerfil(u, p => { p.nivel = nivel; if (sup) p.superior = sup; });
  await perfisLib.team.alterar(d => { d.contratos = [
    { id: 'c1', nome: 'Casa Um Dup', supervisor: 'sA', tecnicos: ['t1'], pessoas: [] }, { id: 'c2', nome: 'Casa Sem Dono', supervisor: '', tecnicos: ['t2'], pessoas: [] },
    { id: 'c3', nome: 'Loja Gemea', supervisor: 'sA', tecnicos: [], pessoas: [{ nome: 'Fulano Sem Login', papel: 'cobertura', usuario: '' }, { nome: 'Nome Desatualizado Um', papel: 'colaborador', usuario: 't1' }] }, { id: 'c4', nome: 'Loja Gemea Anexo', supervisor: 'sA', tecnicos: [], pessoas: [] }]; });
  await pmoc.alterarClientes(l => { l.push({ id: 'k2', nome: 'Predio Dois', ativos: [], unidades: [], gestao: { supervisor: 'sB', pessoas: [{ nome: 'Nome Antigo Um', papel: 'colaborador', usuario: 't1' }, { nome: 'Pessoa Avulsa', papel: 'apoio', usuario: '' }] } }); l.push({ id: 'k1', nome: 'Casa Um Centro', ativos: [{ tag: 'A1' }], unidades: [], gestao: { supervisor: 'sA', pessoas: [{ nome: 'Nome Antigo Dois', papel: 'cobertura', usuario: 't2' }] } }); });
  await perfisLib.criarLoja('tt-chamados', () => ({ itens: [], seq: 0 })).alterar(d => { d.itens.push({ id: 'tc-1', contrato: 't:c1', tipo: 'calor' }); d.seq = 1; });
  await perfisLib.criarLoja('pmoc-docs', () => ({ docs: [], seq: 0 })).alterar(d => { d.docs.push({ id: 'd1', clienteId: 'k1' }); });
  await fotosLib.definir('ct-c1', FOTO);   // foto do contrato que será absorvido
  cg.lojaOrigem = () => ({ ler: async () => ({ divisao: 1 }) }); cg.carregar = () => ({ contratos: PLANILHA });
});

test('conferência não grava nada e exige a linha do total', async () => {
  const antes = await lerTudo();
  const sem = await bug.executar(deps, DEC.replace(/total-contratos-oficiais.*\n/, ''), { por: 'admin' });
  assert.strictEqual(sem.ok, false); assert.ok(sem.checks.some(c => /total-contratos-oficiais/.test(c.nome) && !c.ok));
  const r = await bug.executar(deps, DEC, { por: 'admin' });
  assert.strictEqual(r.ok, true, JSON.stringify(r.checks.filter(c => !c.ok))); assert.strictEqual(r.gravado, false); assert.ok(r.mudancas > 0); assert.ok(r.md.includes('TUDO CONFERE'));
  assert.deepStrictEqual(await lerTudo(), antes);
});

test('gravar exige a frase de confirmação e a conferência correta', async () => {
  await assert.rejects(bug.executar(deps, DEC, { gravar: true, confirmacao: 'sim', por: 'admin' }), /Confirmação ausente/);
  await assert.rejects(bug.executar(deps, DEC.replace('total-contratos-oficiais: 6', 'total-contratos-oficiais: 9'), { gravar: true, confirmacao: bug.CONFIRMA_GRAVAR, por: 'admin' }), /conferência não passou/);
});

let ANTES, PRIMEIRA;
test('gravação: base oficial, hierarquia, alocações, redirecionamento, histórico e cópia de segurança', async () => {
  ANTES = await lerTudo();
  PRIMEIRA = await bug.executar(deps, DEC, { gravar: true, confirmacao: bug.CONFIRMA_GRAVAR, por: 'admin' });
  assert.strictEqual(PRIMEIRA.gravado, true); assert.ok(PRIMEIRA.copia);
  const t = await lerLoja('team', { contratos: [] }), pm = await lerLoja('pmoc-clientes', { clientes: [] }), pf = await lerLoja('perfis', { u: {} }), base = await lerLoja('base-unica', {});
  const c1 = t.contratos.find(c => c.id === 'c1'), c2 = t.contratos.find(c => c.id === 'c2'), nova = t.contratos.find(c => c.nome === 'Casa Planilha');
  assert.strictEqual(c1.absorvidoPor, 'p:k1'); assert.strictEqual(c1.inativo, true);                         // absorvido, nunca apagado
  const k1 = pm.clientes.find(c => c.id === 'k1'), k2 = pm.clientes.find(c => c.id === 'k2');
  assert.strictEqual(k1.gestao.supervisor, 'sA'); assert.ok(k1.gestao.pessoas.some(p => p.usuario === 't1')); assert.ok(k2.gestao.pessoas.some(p => p.nome === 'Pessoa Avulsa' && p.usuario === ''));
  assert.strictEqual(c2.supervisor, 'sB'); assert.strictEqual(c2.coordenador, 'co1');
  assert.ok(nova && nova.supervisor === 'sA'); assert.deepStrictEqual(nova.tecnicos, ['t2']);
  assert.ok(nova.pessoas.some(p => p.nome === 'Pessoa Sem Login' && p.usuario === '' && p.papel === 'cobertura'));   // sem login: preservada; horário removido
  assert.ok(!JSON.stringify(nova).includes('"-"'));                                                           // "-" não é pessoa
  assert.ok(t.contratos.find(c => c.id === 'c3').pessoas.some(p => p.nome === 'Fulano Sem Login'));
  assert.strictEqual(pf.u.sx.superior, 'co1'); assert.strictEqual(pf.u.tsolto.superior, 'sA');
  assert.strictEqual((await lerLoja('tt-chamados', {})).itens[0].contrato, 'p:k1'); assert.strictEqual((await lerLoja('tt-chamados', {})).itens[0].contratoAnterior, 't:c1');
  assert.strictEqual(base.redirecionamentos['t:c1'], 'p:k1'); assert.strictEqual(base.contratos.length, 6); assert.strictEqual(base.versao, 1);
  assert.ok(base.historico.length > 5 && base.historico.every(h => h.quando && h.por === 'admin' && h.campo && 'antes' in h && 'depois' in h));
  assert.ok(base.copias.some(c => c.id === PRIMEIRA.copia));
  // caso do dado real: nome antigo digitado no contrato × nome do cadastro de usuários; a base guarda sempre o do cadastro, então a simulação depois de gravar volta zerada
  assert.ok(!JSON.stringify(base.contratos).includes('Desatualizado') && !JSON.stringify(base.contratos).includes('Nome Antigo'));
  assert.ok(base.contratos.find(c => c.id === 't:c3').equipe.some(e => e.usuario === 't1' && e.nome === 'Tecnico Um'));
  const depois = await require('../lib/baseUnica').preparar(deps, DEC); assert.deepStrictEqual(await bug.simular(depois, 'admin'), []);
  // foto do contrato absorvido: o oficial passa a mostrá-la, a imagem original continua no lugar e o histórico registra
  assert.strictEqual(await fotosLib.obter('ct-k1'), FOTO); assert.strictEqual(await fotosLib.obter('ct-c1'), FOTO);
  const idx = await fotosLib.indice(); assert.ok(idx['ct-k1'] && idx['ct-k1'] === idx['ct-c1']); assert.ok(!('__alias' in idx));
  assert.ok(base.historico.some(h => h.entidade === 'foto' && h.id === 'p:k1' && h.depois === 'ct-c1'));
});

test('idempotente: rodar de novo não duplica contrato, alocação nem histórico', async () => {
  const antes = await lerTudo();
  const r = await bug.executar(deps, DEC, { gravar: true, confirmacao: bug.CONFIRMA_GRAVAR, por: 'admin' });
  assert.strictEqual(r.gravado, false); assert.strictEqual(r.jaAplicada, true);
  assert.deepStrictEqual(await lerTudo(), antes);
});

test('restauração devolve tudo como estava antes da gravação', async () => {
  const lista = await bug.listarCopias(); assert.ok(lista.some(c => c.id === PRIMEIRA.copia));
  await assert.rejects(bug.restaurar('inexistente', 'admin'), /não encontrada/);
  await bug.restaurar(PRIMEIRA.copia, 'admin');
  const depois = await lerTudo(); delete depois['base-unica'].restauracoes; delete ANTES['base-unica'].restauracoes;
  const limpa = o => { const x = JSON.parse(JSON.stringify(o)); if (x['base-unica']) delete x['base-unica'].copias; return x; };
  for (const c of ['perfis', 'team', 'pmoc-clientes', 'tt-chamados', 'pmoc-docs', 'fotos-indice']) assert.deepStrictEqual(depois[c], ANTES[c], c);
  assert.strictEqual(await fotosLib.obter('ct-k1'), null); assert.strictEqual(await fotosLib.obter('ct-c1'), FOTO);   // alias desfeito; a foto original nunca foi apagada
  assert.strictEqual((await lerLoja('base-unica', {})).restauracoes.length, 1);
  void limpa;
});

test('falha no meio da gravação: tudo é desfeito automaticamente', async () => {
  const antes = await lerTudo(), original = perfisLib.criarLoja;
  let falhou = false;   // só a primeira escrita falha; a restauração automática precisa conseguir gravar
  perfisLib.criarLoja = (c, v) => { const l = original(c, v); return c === 'tt-chamados' ? { ...l, alterar: async f => { if (!falhou) { falhou = true; throw new Error('falha simulada'); } return l.alterar(f); } } : l; };
  try { await assert.rejects(bug.executar(deps, DEC, { gravar: true, confirmacao: bug.CONFIRMA_GRAVAR, por: 'admin' }), /não foi concluída: falha simulada.*desfeito/); }
  finally { perfisLib.criarLoja = original; }
  const depois = await lerTudo();
  for (const c of ['perfis', 'team', 'pmoc-clientes', 'tt-chamados', 'pmoc-docs', 'fotos-indice']) assert.deepStrictEqual(depois[c], antes[c], c);
});

test('depois de restaurar, gravar de novo funciona e fecha igual à primeira vez', async () => {
  const r = await bug.executar(deps, DEC, { gravar: true, confirmacao: bug.CONFIRMA_GRAVAR, por: 'admin' });
  assert.strictEqual(r.gravado, true); const t = await lerLoja('team', { contratos: [] });
  assert.strictEqual(t.contratos.filter(c => c.nome === 'Casa Planilha').length, 1);
});

test('permissão no servidor: a rota de gravação só responde ao CTA Administrador', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  for (const rota of ['base-unica-gravar', 'base-unica-copias', 'base-unica-restaurar']) { const i = src.indexOf(`'/api/admin/${rota}'`); assert.ok(i > 0, rota); assert.ok(/usuario\.nivel !== 'admin'/.test(src.slice(i, i + 200)), rota); }
});
test('o código não traz arquivo de decisões: elas chegam só em tempo de execução', () => {
  const txt = fs.readFileSync(path.join(__dirname, '..', 'lib', 'baseUnicaGravar.js'), 'utf8');
  assert.ok(!/^\s*(igual|separado|superior|supervisor-do-contrato|criar-contrato-planilha)\s*:/m.test(txt));
});

test('foto: se o contrato oficial já tem foto própria, as duas ficam guardadas e o conflito vai para o histórico (sem sobrescrever)', () => {
  const prep = { m: { absorvido: new Map([['t:x', 't:y']]), pessoas: new Map(), oficiais: [] }, col: { nomeDe: l => l } }, h = [];
  const d = { 'ct-x': 111, 'ct-y': 222 };
  bug.montarMudancas(prep, 'agora', 'admin', 'e1').porLoja['fotos-indice'](d, h);
  assert.strictEqual(d['ct-x'], 111); assert.strictEqual(d['ct-y'], 222); assert.deepStrictEqual(d.__conflitos, { 'ct-y': 'ct-x' }); assert.ok(!d.__alias);
  assert.strictEqual(h.length, 1); assert.ok(/conflito/.test(h[0].campo));
  const h2 = []; bug.montarMudancas(prep, 'agora', 'admin', 'e2').porLoja['fotos-indice'](d, h2); assert.strictEqual(h2.length, 0);      // repetir não duplica
});

test('erro da verificação final lista a mudança pendente (entidade, ID, campo, antes → depois)', () => {
  const txt = bug.descreverPendentes([{ entidade: 'base-unica', id: 't:x', campo: 'equipe', antes: 'a:tecnico', depois: 'b:tecnico' }, ...Array.from({ length: 6 }, (_, i) => ({ entidade: 'contrato', id: 't:' + i, campo: 'supervisor', antes: '', depois: 'sA' }))]);
  assert.ok(txt.includes('base-unica t:x [equipe]: "a:tecnico" → "b:tecnico"')); assert.ok(txt.includes('+2'));
});

test('verificação mostra a diferença real: ordem dos logins, campo nome ou papel (sem despejar nomes)', () => {
  const o = (equipe) => ({ id: 't:z', nome: 'Z', apelidos: [], membros: ['t:z'], supervisores: ['sA'], coordenador: 'co1', aloc: equipe.map(([usuario, nome, papel]) => ({ usuario, nome, papel })).concat([{ usuario: 'sA', nome: 'Supervisor Alfa', papel: 'supervisor' }]) });
  const prep = eq => ({ m: { absorvido: new Map(), pessoas: new Map(), oficiais: [o(eq)] }, col: { nomeDe: l => ({ a: 'Nome Certo A', b: 'Nome Certo B' })[l] || l } });
  const roda = (guardada, eq) => { const h = []; bug.montarMudancas(prep(eq), 'agora', 'admin', 'e').porLoja['base-unica']({ contratos: [{ id: 't:z', nome: 'Z', apelidos: [], membros: ['t:z'], supervisores: ['sA'], coordenador: 'co1', equipe: guardada }], redirecionamentos: {} }, h); return h; };
  const G = [{ papel: 'tecnico', nome: 'Nome Certo A', usuario: 'a' }, { papel: 'tecnico', nome: 'Nome Certo B', usuario: 'b' }];   // chaves em outra ordem (jsonb): NÃO é diferença
  assert.deepStrictEqual(roda(G, [['a', 'x', 'tecnico'], ['b', 'x', 'tecnico']]), []);
  const nome = roda([{ ...G[0], nome: 'Nome Velho' }, G[1]], [['a', 'x', 'tecnico'], ['b', 'x', 'tecnico']]); assert.ok(/campo nome difere em 1 de 2/.test(nome[0].depois) && !nome[0].depois.includes('Nome Velho'));
  const papel = roda([{ ...G[0], papel: 'apoio' }, G[1]], [['a', 'x', 'tecnico'], ['b', 'x', 'tecnico']]); assert.ok(/campo papel difere/.test(papel[0].depois));
  const pessoas = roda([G[0]], [['a', 'x', 'tecnico'], ['b', 'x', 'tecnico']]); assert.ok(/pessoas: a,b/.test(pessoas[0].depois));
  const ordem = roda([G[1], G[0]], [['a', 'x', 'tecnico'], ['b', 'x', 'tecnico']]); assert.ok(/ordem dos logins: b,a/.test(ordem[0].antes) && /ordem dos logins: a,b/.test(ordem[0].depois));
});
