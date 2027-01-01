// PC ligada ao contrato oficial (base única), CTA Supply, prévia da carga e fusão de contratos repetidos. Dados 100% fictícios.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-pcs-'));
process.env.SAT_DATA_DIR = DIR; process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const auth = require('../lib/auth'), pmoc = require('../lib/pmoc'), perfisLib = require('../lib/perfis'), thermal = require('../lib/thermalTwin'), fotosLib = require('../lib/fotos'), team = require('../lib/team');
const pcs = require('../lib/pcs'), est = require('../lib/estoque'), carga = require('../lib/pcsCarga'), bug = require('../lib/baseUnicaGravar');
const deps = { auth, pmoc, perfis: perfisLib, tt: thermal, fotos: fotosLib, team };
const U = (usuario, nivel) => ({ usuario, nivel, nome: usuario, modulos: ['supply'] });
const SA = U('sA', 'supervisor'), SB = U('sB', 'supervisor'), CO1 = U('co1', 'coordenador'), ADM = U('adm', 'admin'), T1 = U('t1', 'tecnico'), T9 = U('t9', 'tecnico');
const O = (id, nome, sups, coord, equipe = []) => ({ id, nome, apelidos: [], membros: [], supervisores: sups, coordenador: coord, equipe });
const lerTudo = async () => Object.fromEntries(await Promise.all(['team', 'pmoc-clientes', 'tt-chamados', 'base-unica', 'pcs-contratos', 'estoque-hvac'].map(async k => { const d = JSON.parse(JSON.stringify(await bug.lojaDe(k).lerFresco())); if (k === 'base-unica') { delete d.copias; delete d.restauracoes; } return [k, JSON.stringify(d)]; })));

test('preparo: contratos oficiais fictícios na base única', async () => {
  auth.salvarUsuarios([['co1', 'Coordenadora Aurora'], ['sA', 'Supervisor Alfa'], ['sB', 'Supervisora Beta'], ['t1', 'Tecnico Um'], ['t2', 'Tecnico Dois'], ['t3', 'Tecnico Tres'], ['t9', 'Tecnico Nove'], ['adm', 'Administrador']]
    .map(([usuario, nome]) => ({ usuario, nome, senha: 'x', papel: usuario === 'adm' ? 'admin' : 'tecnico', ativo: true, modulos: [] })));
  for (const [u, nivel, sup] of [['co1', 'coordenador', ''], ['sA', 'supervisor', 'co1'], ['sB', 'supervisor', 'co1'], ['t1', 'tecnico', 'sA'], ['t2', 'tecnico', 'sA'], ['t3', 'tecnico', 'sA'], ['t9', 'tecnico', 'sB']]) await perfisLib.mudarPerfil(u, p => { p.nivel = nivel; if (sup) p.superior = sup; });
  await perfisLib.team.alterar(d => { d.contratos = [
    { id: 'c1', nome: 'Contrato Alfa', supervisor: 'sA', supervisores: [], coordenador: 'co1', tecnicos: ['t1'], pessoas: [] },
    { id: 'c2', nome: 'Contrato Beta', supervisor: 'sB', supervisores: [], coordenador: 'co1', tecnicos: ['t9'], pessoas: [] },
    { id: 'c3', nome: 'Predio Dividido Norte', supervisor: 'sA', supervisores: [], coordenador: 'co1', tecnicos: [], pessoas: [] },
    { id: 'c4', nome: 'Predio Dividido Sul', supervisor: 'sA', supervisores: [], coordenador: 'co1', tecnicos: [], pessoas: [] },
    { id: 'm1', nome: 'Fabrica Zeta', supervisor: 'sA', supervisores: [], coordenador: 'co1', tecnicos: ['t1'], pessoas: [{ nome: 'Ajudante Sem Login', papel: 'apoio', usuario: '' }] },
    { id: 'm2', nome: 'Fabrica Zeta Norte', supervisor: 'sA', supervisores: ['sB'], coordenador: 'co1', tecnicos: ['t2'], pessoas: [] },
    { id: 'm3', nome: 'Fabrica Zeta Sul', supervisor: 'sA', supervisores: [], coordenador: 'co1', tecnicos: ['t3', 't1'], pessoas: [{ nome: 'Cobertura Sem Login', papel: 'cobertura', usuario: '' }] }]; });
  await bug.lojaBase().alterar(d => { d.contratos = [O('t:c1', 'Contrato Alfa', ['sA'], 'co1', [{ usuario: 't1', nome: 't1', papel: 'tecnico' }]), O('t:c2', 'Contrato Beta', ['sB'], 'co1', [{ usuario: 't9', nome: 't9', papel: 'tecnico' }]),
    O('t:c3', 'Predio Dividido Norte', ['sA'], 'co1'), O('t:c4', 'Predio Dividido Sul', ['sA'], 'co1'),
    O('t:m1', 'Fabrica Zeta', ['sA'], 'co1', [{ usuario: 't1', nome: 't1', papel: 'tecnico' }]), O('t:m2', 'Fabrica Zeta Norte', ['sA', 'sB'], 'co1', [{ usuario: 't2', nome: 't2', papel: 'tecnico' }]), O('t:m3', 'Fabrica Zeta Sul', ['sA'], 'co1', [{ usuario: 't3', nome: 't3', papel: 'tecnico' }, { usuario: 't1', nome: 't1', papel: 'tecnico' }])]; });
  await bug.lojaDe('tt-chamados').alterar(d => { d.itens = [{ id: 'tc-1', contrato: 't:m2' }, { id: 'tc-2', contrato: 't:m3' }]; });
  await bug.lojaDe('pmoc-docs').alterar(d => { d.docs = []; });
});

test('contrato com duas PCs; PC repetida em outro contrato é conflito (nada é ligado, o administrador vê)', async () => {
  await pcs.criar({ numero: 'PC 900111/25', contratos: ['t:c1'] }, SA); await pcs.criar({ numero: '900112/25', contratos: ['t:c1'], descricao: 'Troca de filtros' }, SA);
  const l = await pcs.listar(SA); assert.strictEqual(l.pcs.filter(p => p.contratos.some(c => c.id === 't:c1')).length, 2);
  assert.ok(l.pcs.find(p => p.numero === '900111/25'), 'prefixo "PC" é removido');
  await assert.rejects(pcs.criar({ numero: '0900111/25', contratos: ['t:c2'] }, SB), /já pertence a outro contrato/);      // zero à esquerda é a mesma PC
  await assert.rejects(pcs.vincular('900111/25', 't:c2', SB), /já pertence a outro contrato/);
  const depois = await pcs.listar(ADM); assert.deepStrictEqual(depois.pcs.find(p => p.numero === '900111/25').contratos.map(c => c.id), ['t:c1']); assert.strictEqual(depois.conflitos.length, 2);
  assert.strictEqual((await pcs.listar(SA)).conflitos, undefined);
});

test('permissões: outro supervisor não liga, não muda situação nem remove; coordenador e administrador podem', async () => {
  await assert.rejects(pcs.criar({ numero: '900120/25', contratos: ['t:c1'] }, SB), /não é supervisor nem coordenador/);
  await assert.rejects(pcs.editar('900111/25', { status: 'Concluída' }, SB), /Só o supervisor/);
  await assert.rejects(pcs.desvincular('900111/25', 't:c1', SB), /Só o supervisor/);
  await assert.rejects(pcs.editar('900111/25', { status: 'Concluída' }, T1), /Só o supervisor/);
  await pcs.editar('900111/25', { status: 'Em execução' }, CO1); await pcs.editar('900111/25', { descricao: 'Compressor' }, SA);
  const p = (await pcs.listar(ADM)).pcs.find(x => x.numero === '900111/25'); assert.strictEqual(p.status, 'Em execução'); assert.strictEqual(p.descricao, 'Compressor');
  await assert.rejects(pcs.editar('900111/25', { status: 'Inventada' }, SA), /inválida/);
});

test('número da PC: só o administrador altera, com motivo, e o histórico guarda antes/depois', async () => {
  await assert.rejects(pcs.alterarNumero('900112/25', '900999/25', 'erro de digitação', SA), /só o CTA Administrador/);
  await assert.rejects(pcs.alterarNumero('900112/25', '900999/25', '', ADM), /motivo/);
  await assert.rejects(pcs.alterarNumero('900112/25', '900111/25', 'teste de duplicidade', ADM), /Já existe/);
  await pcs.alterarNumero('900112/25', '900113/25', 'erro de digitação no cadastro', ADM);
  const h = (await pcs.loja.lerFresco()).historico.filter(x => x.acao === 'numero'); assert.strictEqual(h.length, 1); assert.deepStrictEqual([h[0].antes, h[0].depois, h[0].por], ['900112/25', '900113/25', 'adm']); assert.ok(h[0].motivo);
  await pcs.alterarNumero('900113/25', '900112/25', 'volta ao número original', ADM);
});

test('PC em dois contratos: só o administrador confirma (com motivo); Supply pede a escolha do contrato', async () => {
  await pcs.criar({ numero: '900500/24' }, SA);                                            // sem contrato: pendência
  await assert.rejects(pcs.confirmarDupla('900500/24', ['t:c3', 't:c4'], 'prédio dividido em dois contratos', SA), /CTA Administrador/);
  await assert.rejects(pcs.confirmarDupla('900500/24', ['t:c3'], 'motivo válido', ADM), /dois contratos/);
  await pcs.confirmarDupla('900500/24', ['t:c3', 't:c4'], 'prédio dividido em dois contratos', ADM);
  const d = (await pcs.listar(SA)).pcs.find(p => p.numero === '900500/24'); assert.ok(d.dupla); assert.strictEqual(d.contratos.length, 2);
  await est.gravar({ col: 'itens', objs: [{ id: 'i1', descricao: 'Filtro G4', unidade: 'un' }] }, SA); await est.gravar({ col: 'locais', objs: [{ id: 'l1', nome: 'Almoxarifado' }] }, SA);
  const mov = extra => ({ id: 'mv' + Math.random(), lote: 'x', tipo: 'entrada', item_id: 'i1', quantidade: 2, origem: null, destino: 'P:' + d.id, ...extra });
  await assert.rejects(est.gravar({ col: 'movimentos', objs: [mov()] }, SA), /vale para dois contratos: escolha/);
  await assert.rejects(est.gravar({ col: 'movimentos', objs: [mov({ contrato_id: 't:c1' })] }, SA), /escolha o contrato/);
  await est.gravar({ col: 'movimentos', objs: [mov({ id: 'mvOK', contrato_id: 't:c4' })] }, SA);
  const lido = await est.ler(undefined, SA); assert.strictEqual(lido.movimentos.mvOK.contrato_id, 't:c4'); assert.strictEqual(lido.contratos['t:c4'].nome, 'Predio Dividido Sul');
});

test('Supply lança pela PC e o contrato vem do cadastro; PC com um contrato preenche sozinha; desconhecida vira pendência visível', async () => {
  const p1 = (await pcs.listar(SA)).pcs.find(p => p.numero === '900111/25');
  await est.gravar({ col: 'movimentos', objs: [{ id: 'mv1', lote: 'y', tipo: 'entrada', item_id: 'i1', quantidade: 5, destino: 'P:' + p1.id }] }, T1);
  const lido = await est.ler(undefined, T1); assert.strictEqual(lido.movimentos.mv1.contrato_id, 't:c1');
  await assert.rejects(est.gravar({ col: 'movimentos', objs: [{ id: 'mv2', lote: 'y', tipo: 'entrada', item_id: 'i1', quantidade: 1, destino: 'P:' + p1.id, contrato_id: 't:c2' }] }, T1), /outro contrato/);
  // PC desconhecida cadastrada no Supply por quem não é supervisor de nenhum contrato: fica sem contrato (pendência), o lançamento vale
  await est.gravar({ col: 'pcs', objs: [{ id: 'sp-novo', numero: 'PC 900777/26', status: 'Aberta', local: 'Obra X' }] }, T9);
  let v = await est.ler(undefined, SB); const novo = v.pcs['sp-novo']; assert.ok(novo.pendente); assert.deepStrictEqual(novo.contratos, []); assert.strictEqual(novo.numero, '900777/26'); assert.strictEqual(novo.local, 'Obra X');
  await est.gravar({ col: 'movimentos', objs: [{ id: 'mv3', lote: 'z', tipo: 'entrada', item_id: 'i1', quantidade: 1, destino: 'P:sp-novo' }] }, T9);
  assert.strictEqual((await est.ler(undefined, SB)).movimentos.mv3.contrato_id, undefined);
  assert.ok((await pcs.pendencias(SB)).some(p => p.numero === '900777/26'));
  // quem cadastrou (sem contrato) não liga a um contrato que não é dele; o supervisor do contrato liga
  await assert.rejects(est.gravar({ col: 'pcs', objs: [{ id: 'sp-novo', numero: '900777/26', contratoIds: ['t:c1'] }] }, T9), /ligam uma PC/);
  await est.gravar({ col: 'pcs', objs: [{ id: 'sp-novo', numero: '900777/26', contratoIds: ['t:c2'] }] }, SB);
  v = await est.ler(undefined, SB); assert.deepStrictEqual(v.pcs['sp-novo'].contratos.map(c => c.id), ['t:c2']);
});

test('Supply não copia dados da PC: número, situação e contrato ficam só no cadastro de PCs; o número não muda pelo Supply', async () => {
  const bruto = await est.lerBruto(); const guardada = bruto.pcs['sp-novo']; assert.ok(guardada); for (const c of ['numero', 'status', 'descricao', 'contratos', 'cliente']) assert.strictEqual(guardada[c], undefined, c);
  await assert.rejects(est.gravar({ col: 'pcs', objs: [{ id: 'sp-novo', numero: '999999/26' }] }, SB), /controle interno/);
  await assert.rejects(est.gravar({ col: 'pcs', objs: [{ id: 'sp-novo', numero: '900777/26', status: 'Concluída' }] }, SA), /Só o supervisor/);
  await est.gravar({ col: 'pcs', objs: [{ id: 'sp-novo', numero: '900777/26', status: 'Em execução' }] }, SB);
  assert.strictEqual((await est.ler(undefined, SB)).pcs['sp-novo'].status, 'Em execução');
  await assert.rejects(est.apagar({ col: 'pcs', id: 'sp-novo' }, SB), /ligada a um contrato/);
});

test('busca por PC: o CyberBot só mostra PC de contrato que a pessoa supervisiona, coordena ou integra', async () => {
  const ach = async (u, t) => (await pcs.consultar(t, u)).map(x => x.pc);
  assert.deepStrictEqual(await ach(SA, '900111/25'), ['900111/25']); assert.deepStrictEqual(await ach(CO1, '900111'), ['900111/25']); assert.deepStrictEqual(await ach(ADM, '900111/25'), ['900111/25']);
  assert.deepStrictEqual(await ach(SB, '900111/25'), []); assert.deepStrictEqual(await ach(T9, '900111/25'), []);
  assert.deepStrictEqual(await ach(T1, '900111/25'), ['900111/25']);                  // técnico alocado no contrato enxerga
  const r = (await pcs.consultar('900111/25', SA))[0]; assert.strictEqual(r.contratos[0].nome, 'Contrato Alfa'); assert.deepStrictEqual(r.contratos[0].supervisores, ['sA']); assert.strictEqual(r.contratos[0].coordenador, 'co1');
  const consulta = await require('../lib/consultaCta').consultar('qual o contrato da PC 900111/25?', { ...SA, modulos: ['supply'] });
  const bloco = consulta.resultado.resultados.find(x => /PCs ligadas/.test(x.fonte)); assert.ok(bloco); assert.strictEqual(bloco.itens[0].contratos[0].contrato, 'Contrato Alfa'); assert.ok(bloco.itens[0].materiais_lancados.some(m => m.item === 'Filtro G4' && m.saldo_na_pc === 5));
  const negado = await require('../lib/consultaCta').consultar('qual o contrato da PC 900111/25?', { ...SB, modulos: ['supply'] }); assert.ok(!(negado.resultado.resultados || []).some(x => /PCs ligadas/.test(x.fonte)));
});

test('cartão do contrato (Team e Hub) traz as PCs do cadastro e quem pode mexer', async () => {
  const v = await team.visao(SA), c1 = v.contratos.find(c => c.id === 'c1'); assert.deepStrictEqual(c1.pcs.map(p => p.numero).sort(), ['900111/25', '900112/25']); assert.ok(c1.podePcs);
  const h = (await team.contratosHub(ADM)).contratos.find(c => c.id === 'c1'); assert.strictEqual(h.pcs.length, 2);
  const vt = await team.visao(T1); assert.strictEqual(vt.contratos.find(c => c.id === 'c1').podePcs, false);
});

const PLANILHA = ['PC\tNome na imagem\tContrato no CTA\tStatus\tObservação', '900111/25\tX\tContrato Alfa\t\t', '901001/25\tX\tContrato Beta\t\t', '901002/25\tX\tPredio Dividido Norte + Predio Dividido Sul\t\tvale para os dois',
  '901003/25\tX\tNome Que Nao Existe\t\t', '901004/25\tX\tFabrica Zeta\t\tfundir', '901005/25\tX\tContrato Alfa\t\t', '901001/25\tX\tContrato Beta\t\t', '900777/26\tX\tContrato Alfa\t\t', '901006/25\tX\t-\t\t'].join('\n');

test('prévia da carga: só leitura, classifica cada PC, não cria contrato, não vincula no chute e lista contratos sem PC por supervisor', async () => {
  const antes = await lerTudo();
  const p = await carga.preparar(deps, { planilha: PLANILHA, totalEsperado: 0, fusao: { termo: 'fabrica zeta' } });
  const por = Object.fromEntries(p.linhas.map(l => [l.pc + '|' + l.estado, l]));
  assert.ok(por['900111/25|ja']); assert.ok(por['901001/25|ok']); assert.ok(por['901002/25|dupla']); assert.deepStrictEqual(por['901002/25|dupla'].contratos.sort(), ['t:c3', 't:c4']);
  assert.ok(por['901003/25|pendencia'].motivo.includes('Não casa')); assert.ok(por['901001/25|repetida']); assert.ok(por['900777/26|conflito']); assert.ok(por['901006/25|pendencia']);
  assert.ok(por['901004/25|ok'], 'com a fusão simulada, "Fabrica Zeta" casa com um contrato só');
  assert.strictEqual(p.plano.candidatos.length, 3); assert.strictEqual(p.plano.antes.length, 3); assert.ok(p.plano.antes.every(a => a.equipe >= 1));
  assert.strictEqual(p.ok, false, 'conflito e repetida bloqueiam a gravação');
  const md = carga.relatorio(p); if (process.env.PREVIA_MD) fs.writeFileSync(process.env.PREVIA_MD, md); assert.ok(/→ \*\*5\*\*/.test(md), 'antes/depois do total'); assert.ok(/Pendências de conferência/.test(md) && /Fusão de contratos/.test(md) && /Contratos oficiais sem PC/.test(md));
  assert.strictEqual(p.semPc.length, 0, 'com a planilha e a fusão simulada todos os contratos têm PC');
  const vazio = await carga.preparar(deps, { planilha: '900111/25\tX\tContrato Alfa' }); const nomesSem = vazio.semPc.flatMap(x => x.contratos); assert.ok(nomesSem.includes('Fabrica Zeta Norte') && !nomesSem.includes('Contrato Alfa'));
  assert.ok(vazio.semPc.some(x => x.supervisor === 'Supervisora Beta'));
  assert.ok(!(p.of0.length < 7), 'não criou contrato'); assert.deepStrictEqual(await lerTudo(), antes, 'a prévia não gravou nada');
  const sem = await carga.preparar(deps, { planilha: PLANILHA });    // sem a fusão, "Fabrica Zeta" casa só por nome exato (1 contrato) e o resto segue pendência
  assert.ok(sem.linhas.find(l => l.pc === '901004/25').estado === 'ok');
});

test('equivalência aprovada pelo dono resolve o nome da planilha; sem ela continua pendência', async () => {
  const sem = await carga.preparar(deps, { planilha: '901003/25\tX\tNome Que Nao Existe' }); assert.strictEqual(sem.linhas[0].estado, 'pendencia');
  const com = await carga.preparar(deps, { planilha: '901003/25\tX\tNome Que Nao Existe', equivalencias: 'Nome Que Nao Existe = Contrato Beta' }); assert.strictEqual(com.linhas[0].estado, 'ok'); assert.deepStrictEqual(com.linhas[0].contratos, ['t:c2']);
});

test('gravação exige conferência, frase de confirmação e a lista de ids da fusão', async () => {
  const ent = { planilha: '901001/25\tX\tContrato Beta\n901002/25\tX\tPredio Dividido Norte + Predio Dividido Sul', fusao: { termo: 'fabrica zeta' } };
  await assert.rejects(carga.executar(deps, ent, { gravar: true, confirmacao: '', por: 'adm' }), /Confirmação ausente/);
  await assert.rejects(carga.executar(deps, ent, { gravar: true, confirmacao: carga.CONFIRMA, por: 'adm' }), /confirme os contratos/);
  const ruim = { planilha: PLANILHA }; await assert.rejects(carga.executar(deps, ruim, { gravar: true, confirmacao: carga.CONFIRMA, por: 'adm' }), /conferência não passou/);
});

test('fusão de 3 cadastros em 1: equipe, alocações e vínculos preservados; nada é apagado; histórico e cópia; restauração desfaz', async () => {
  const prev = await carga.preparar(deps, { planilha: '901004/25\tX\tFabrica Zeta', fusao: { termo: 'fabrica zeta' } });
  const ids = prev.plano.antes.map(a => a.id).sort(); assert.deepStrictEqual(ids, ['t:m1', 't:m2', 't:m3']);
  const ent = { planilha: '901004/25\tX\tFabrica Zeta\n901010/25\tX\tContrato Beta', fusao: { termo: 'fabrica zeta', ids, destino: '' } };
  const foto = await lerTudo();
  const r = await carga.executar(deps, ent, { gravar: true, confirmacao: carga.CONFIRMA, por: 'adm' });
  assert.ok(r.gravado && r.fundiu && r.copia); assert.strictEqual(r.ligadas, 2);
  const dest = r.plano.depois.id, of = await pcs.oficiais(); assert.strictEqual(of.filter(o => /Fabrica Zeta/.test(o.nome)).length, 1); assert.ok(of.some(o => o.id === dest));
  const t = (await perfisLib.team.lerFresco()).contratos, porId = Object.fromEntries(t.map(c => [c.id, c]));
  const destino = porId[dest.slice(2)]; assert.deepStrictEqual([...destino.tecnicos].sort(), ['t1', 't2', 't3']);
  assert.ok(destino.pessoas.some(x => x.nome === 'Ajudante Sem Login') && destino.pessoas.some(x => x.nome === 'Cobertura Sem Login'), 'pessoas sem login preservadas');
  assert.deepStrictEqual([destino.supervisor, ...(destino.supervisores || [])].sort(), ['sA', 'sB']); assert.strictEqual(destino.coordenador, 'co1');
  for (const i of ['m1', 'm2', 'm3'].filter(x => 't:' + x !== dest)) assert.strictEqual(porId[i].absorvidoPor, dest, 'o absorvido fica guardado, marcado');
  assert.strictEqual(t.length, 7, 'nenhum contrato foi apagado');
  const ch = (await bug.lojaDe('tt-chamados').lerFresco()).itens; assert.ok(ch.every(x => x.contrato === dest), 'chamados seguem o contrato que permanece');
  const reg = await pcs.loja.lerFresco(); const z = Object.values(reg.pcs).find(p => p.numero === '901004/25'); assert.deepStrictEqual(z.contratos, [dest]);
  assert.ok(reg.historico.some(h => h.acao === 'carga' && h.execucao === r.execucao) && (await bug.lojaBase().lerFresco()).historico.some(h => h.campo === 'fusão de contratos' && h.por === 'adm'));
  assert.ok((await bug.listarCopias()).some(c => c.id === r.copia));
  const fu = (await bug.lojaBase().lerFresco()).fusoesDeContratos; assert.deepStrictEqual([fu.length, fu[0].totalAntes, fu[0].totalDepois, fu[0].absorvidos.length], [1, 7, 5, 2]);
  const chk = bug.conferir({ m: { oficiais: new Array(5), pendencias: [], aud: { status: [] }, absorvido: new Map(), planilhaCarregada: true }, dec: { totalOficial: 7, contagemEsperada: [], superiores: [], coordenadorDoContrato: [], criarContratos: [] }, col: { gente: [], contratos: [] }, ajusteTotal: 2 });
  assert.ok(chk.itens.find(i => i.nome === 'Total de contratos oficiais').ok, 'decisão antiga (7) − 2 de fusão = 5');
  // de novo: nada muda
  const de2 = await carga.executar(deps, { ...ent, fusao: { termo: 'fabrica zeta', ids, destino: dest } }, { gravar: true, confirmacao: carga.CONFIRMA, por: 'adm' }); assert.ok(de2.jaAplicada && !de2.gravado);
  // restaurar a cópia devolve tudo
  await bug.restaurar(r.copia, 'adm'); assert.deepStrictEqual(await lerTudo(), foto);
  assert.strictEqual((await pcs.oficiais()).filter(o => /Fabrica Zeta/.test(o.nome)).length, 3);
});

test('falha no meio da gravação desfaz tudo automaticamente', async () => {
  const foto = await lerTudo(), ids = ['t:m1', 't:m2', 't:m3'], ent = { planilha: '901004/25\tX\tFabrica Zeta', fusao: { termo: 'fabrica zeta', ids, destino: 't:m1' } };
  const original = pcs.loja.alterar; let quebrou = false;
  pcs.loja.alterar = async fn => { if (!quebrou) { quebrou = true; throw new Error('falha simulada'); } return original.call(pcs.loja, fn); };
  try { await assert.rejects(carga.executar(deps, ent, { gravar: true, confirmacao: carga.CONFIRMA, por: 'adm' }), /falha simulada.*voltaram como estavam/); } finally { pcs.loja.alterar = original; }
  assert.deepStrictEqual(await lerTudo(), foto);
});
