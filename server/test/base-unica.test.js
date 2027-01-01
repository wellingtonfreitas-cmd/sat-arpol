// Prévia da base única (Etapa 2): só leitura. Dados 100% fictícios.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-bu-'));
process.env.SAT_DATA_DIR = DIR; process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const au = require('../lib/auditoriaContratos'), bu = require('../lib/baseUnica');

const P = (u, nome, nivel, superior = '', ativo = true) => ({ usuario: u, nome, nivel, superior, ativo });
const GENTE = [P('co1', 'Coordenadora Aurora', 'coordenador'), P('co2', 'Coordenador Borealis', 'coordenador'), P('co2b', 'Coordenador Borealis Dup', 'coordenador'),
  P('sA', 'Supervisor Alfa', 'supervisor', 'co1'), P('sB', 'Supervisora Beta', 'supervisor', 'co1'), P('sC', 'Supervisor Gama', 'supervisor', 'co1'),
  P('t1', 'Tecnico Um', 'tecnico'), P('t2', 'Tecnico Dois', 'tecnico'), P('t3', 'Tecnico Tres', 'tecnico', 'sB'), P('t4', 'Tecnico Quatro', 'tecnico'), P('off', 'Tecnico Desligado', 'tecnico', 'sA', false)];
const C = (id, nome, o = {}) => ({ id, idInterno: id, modulo: id.startsWith('p:') ? 'PMOC (cadastro com ativos)' : 'CTA Team', nome, cliente: '', local: '', supervisores: [], supervisoresAdicionais: [], coordenador: '', coordenadorGravado: '', coordenadorPelaHierarquia: '',
  equipe: [], alocacoes: [], qtdAtivos: 0, unidades: 0, documentos: 0, etiquetas: 0, foto: false, inativo: false, chamadosTermicos: 0, alertasTermicos: 0, emailsTermicos: 0, configTermica: false, previsaoTermica: false, ...o });
const T = (u, p = 'tecnico') => ({ usuario: u, papel: p });
const col = contratos => { const porLogin = new Map(GENTE.map(p => [p.usuario.toLowerCase(), p])); return { gente: GENTE, ativos: GENTE.filter(p => p.ativo), porLogin, nomeDe: l => (porLogin.get(String(l).toLowerCase()) || { nome: l || '' }).nome, contratos, pendentesGestao: [], totais: {} }; };
const montar = (cs, txt, planilha = []) => { const c = col(cs); const dec = au.lerDecisoes(txt); return { c, dec, m: bu.montar(c, dec, {}, planilha) }; };

test('supervisor por decisão, coordenador sempre pela hierarquia, cobertura não muda o superior', () => {
  const { m } = montar([
    C('t:1', 'Casa Um', { supervisores: ['sA'], alocacoes: [T('t1'), T('t2')], equipe: ['t1', 't2'], coordenadorGravado: 'co2' }),
    C('t:2', 'Casa Dois', { supervisores: ['sB'], alocacoes: [T('t2')], equipe: ['t2'] }),
    C('p:1', 'Casa Tres', { supervisores: [] }), C('p:2', 'Casa Quatro', { supervisores: [] })],
  'supervisor-do-contrato: Casa Tres | Casa Quatro = Supervisor Gama\nsuperior-vazio: Supervisor Alfa');
  const c3 = m.oficiais.find(c => c.id === 'p:1'); assert.deepStrictEqual(c3.supervisores, ['sC']); assert.strictEqual(c3.origemSup, 'decisão do dono');
  const c1 = m.oficiais.find(c => c.id === 't:1'); assert.strictEqual(c1.coordenador, 'co1');                 // hierarquia, não o campo solto
  assert.ok(m.pendencias.some(p => /coordenador gravado/.test(p.tipo) && p.c.id === 't:1'));
  assert.strictEqual(m.pessoas.get('t1').superiorNovo, 'sA');                                                  // só dos contratos do Alfa
  assert.strictEqual(m.pessoas.get('t2').superiorNovo, '');                                                    // também em contrato da Beta: cobertura, não troca o chefe
  assert.ok(m.propostasSup.some(x => x.pessoa.usuario === 't2' && /cobertura/.test(x.nota)));
});
test('superior corrigido por decisão muda o coordenador dos contratos; login duplicado é redirecionado', () => {
  const { m } = montar([C('t:1', 'Casa Um', { supervisores: ['sA'], coordenadorGravado: 'co2b', alocacoes: [T('t3')], equipe: ['t3'] })], 'superior: Supervisor Alfa = Coordenador Borealis\npessoa-destino: co2b -> co2');
  assert.strictEqual(m.destino.get('co2b'), 'co2'); assert.ok(!m.pessoas.has('co2b'));
  const c = m.oficiais[0]; assert.strictEqual(c.coordenador, 'co2'); assert.deepStrictEqual(c.coordenadorGravado, ['co2']);
  assert.strictEqual(c.divergenciaCoordenador, undefined);                                                      // o login antigo já foi redirecionado
  assert.strictEqual(m.filhos('co2').length, 1); assert.strictEqual(m.pessoas.get('sa').superiorNovo, 'co2');
});
test('contrato com dois supervisores continua aceito e conta para os dois', () => {
  const { m } = montar([C('t:1', 'Unidade Dupla', { supervisores: ['sA'], supervisoresAdicionais: ['sB'] })], '');
  assert.deepStrictEqual(m.oficiais[0].supervisores.sort(), ['sA', 'sB']);
  assert.strictEqual(m.porSup.get('sa').contratos.length, 1); assert.strictEqual(m.porSup.get('sb').contratos.length, 1);
});
test('fusão só pela decisão, PMOC permanece; homônimos separados nunca fundem', () => {
  const { m } = montar([
    C('t:1', 'Ed Capital Modelo', { supervisores: ['sA'], alocacoes: [T('t1')], equipe: ['t1'] }), C('p:1', 'Capital Modelo', { supervisores: ['sA'], qtdAtivos: 40 }),
    C('t:2', 'Fabrica Omega', { supervisores: ['sA'], local: 'X' }), C('t:3', 'Fabrica Omega', { supervisores: ['sA'], local: 'X' }), C('t:4', 'Fabrica Omega', { supervisores: ['sA'], local: 'X' }),
    C('t:5', 'Parque Sol', { supervisores: ['sB'] }), C('t:6', 'Parque Solar Norte', { supervisores: ['sB'] })],
  'igual: Capital Modelo\nseparado-todos: Fabrica Omega');
  assert.strictEqual(m.oficiais.filter(c => /Capital/.test(c.nome)).length, 1); assert.strictEqual(m.oficiais.find(c => /Capital/.test(c.nome)).id, 'p:1');
  assert.deepStrictEqual(m.oficiais.find(c => c.id === 'p:1').apelidos, ['Ed Capital Modelo']);
  assert.ok(m.oficiais.find(c => c.id === 'p:1').aloc.some(a => a.usuario === 't1'));                           // equipe do cadastro absorvido não se perde
  assert.strictEqual(m.oficiais.filter(c => c.nome === 'Fabrica Omega').length, 3);                              // homônimos: 3 contratos oficiais
  assert.strictEqual(m.oficiais.filter(c => /Parque Sol/.test(c.nome)).length, 2);                               // parecidos sem decisão: não funde
});
test('equipe da planilha só entra onde não há alocação e nunca inventa', () => {
  const plan = [{ contrato: 'Casa Um', supervisao: 'Supervisor Alfa', colaboradores: ['Tecnico Um', 'Pessoa Inexistente'], cobertura: ['Tecnico Dois'], apoio: [] }];
  const { m } = montar([C('t:1', 'Casa Um', { supervisores: ['sA'] }), C('t:2', 'Casa Sem Planilha', { supervisores: ['sA'] }), C('t:3', 'Casa Com Equipe', { supervisores: ['sA'], alocacoes: [T('t4')], equipe: ['t4'] })], '', plan);
  const c1 = m.oficiais.find(c => c.id === 't:1');
  assert.ok(c1.aloc.some(a => a.usuario === 't1' && a.papel === 'tecnico')); assert.ok(c1.aloc.some(a => a.usuario === 't2' && a.papel === 'cobertura'));
  assert.ok(m.pendencias.some(p => p.c.id === 't:1' && /sem login único/.test(p.tipo)));
  assert.ok(m.pendencias.some(p => p.c.id === 't:2' && /sem equipe/.test(p.tipo)));
  assert.strictEqual(m.oficiais.find(c => c.id === 't:3').aloc.filter(a => a.papel === 'tecnico').length, 1);
});
test('integridade: contrato sem supervisor, alocação para desativado, pessoa sem superior', () => {
  const { m } = montar([C('t:1', 'Sem Dono'), C('t:2', 'Com Desligado', { supervisores: ['sA'], alocacoes: [T('off')], equipe: ['off'] })], '');
  const tipos = m.pendencias.map(p => p.tipo).join('|'); assert.ok(/sem supervisor/.test(tipos) && /desativada/.test(tipos));
  assert.ok(m.semSuperior.some(p => p.usuario === 't1'));
});
test('gerar() é só leitura e o relatório traz contadores e antes/depois', async () => {
  const auth = require('../lib/auth'), perfis = require('../lib/perfis'), pmoc = require('../lib/pmoc'), tt = require('../lib/thermalTwin'), fotos = require('../lib/fotos'), team = require('../lib/team');
  const mk = (u, n) => ({ usuario: u, nome: n, senha: auth.hashSenha('teste-local-1'), papel: u === 'adm' ? 'admin' : 'tecnico', ativo: true, criado: new Date().toISOString() });
  auth.salvarUsuarios([mk('adm', 'Admin Teste'), mk('s1', 'Supervisora Alfa'), mk('c1', 'Coordenadora Gama'), mk('t1', 'Tecnico Epsilon')]);
  await perfis.mudarPerfil('c1', p => { p.nivel = 'coordenador'; }); await perfis.mudarPerfil('s1', p => { p.nivel = 'supervisor'; p.superior = 'c1'; }); await perfis.mudarPerfil('t1', p => { p.nivel = 'tecnico'; });
  await perfis.team.alterar(d => { d.contratos = [{ id: 'k1', nome: 'Casa Teste', supervisor: 's1', tecnicos: ['t1'] }]; });
  const snap = () => fs.readdirSync(DIR).sort().map(f => f + ':' + fs.readFileSync(path.join(DIR, f), 'utf8').length).join('|');
  const antes = snap();
  const r = await bu.gerar({ auth, pmoc, perfis, tt, fotos, team }, 'superior-vazio: Supervisora Alfa\nconferir-pessoa: Supervisora Alfa\nconferir-pessoa: Tecnico Epsilon');
  assert.strictEqual(snap(), antes, 'nada pode ser gravado');
  assert.ok(r.md.includes('SOMENTE LEITURA') && r.md.includes('Antes e depois') && r.md.includes('Contadores por supervisor') && r.md.includes('Técnicos alocados com superior vazio'));
  assert.ok(r.md.includes('superior → Supervisora Alfa'));
});

test('"Hub hoje" reproduz a tela: contrato do PMOC sem supervisor gravado entra pela lista fixa e isso aparece separado', () => {
  const c = col([]);
  const hub = { team: [{ nome: 'Casa Um', supervisor: 'sA', coordenadorNome: 'Coordenadora Aurora' }, { nome: 'Casa Dois', supervisor: 'sA' }, { nome: 'Capital Modelo', supervisor: 'sA' }],
    pmoc: [{ nome: 'Capital Modelo', supervisor: 'sA', supervisores: ['sA'], gestao: { supervisor: 'sA' } }, { nome: 'Evolution Modelo', supervisor: 'sA', supervisores: ['sA'], gestao: null }, { nome: 'Jatoba Modelo', supervisor: 'sA', supervisores: ['sA'], gestao: {} }] };
  const h = bu.contarHoje(c, hub);
  assert.strictEqual(h.hubPorSup.get('sa'), 5);                                   // Team: 3 menos o homônimo do PMOC = 2; PMOC: 1 com gestão + 2 pela lista fixa
  assert.deepStrictEqual(h.origem.get('sa'), { team: 2, pmocGestao: 1, pmocListaFixa: 2 });
});
test('pessoa-destino funciona com login que só existe gravado no contrato (coordenador do UACE-like)', () => {
  const { m, c } = montar([C('t:1', 'Unidade Modelo Dupla', { supervisores: ['sA'], supervisoresAdicionais: ['sB'], coordenadorGravado: 'joel_x', alocacoes: [T('t3'), T('joel_x')], equipe: ['t3', 'joel_x'] })],
    'pessoa-destino: joel_x -> co2\ncoordenador-do-contrato: Unidade Modelo Dupla = Coordenador Borealis');
  assert.strictEqual(m.avisos.filter(a => /joel_x/.test(a)).length, 0);
  const r = m.redirecionados.find(x => x.de === 'joel_x'); assert.ok(r && !r.cadastrado && r.vezes === 2);
  const o = m.oficiais[0]; assert.strictEqual(o.coordenador, 'co2'); assert.strictEqual(o.coordenadorOrigem, 'exceção aprovada'); assert.deepStrictEqual(o.coordenadorGravado, ['co2']);
  assert.ok(o.aloc.some(a => a.usuario === 'co2'));                                  // o vínculo antigo foi redirecionado
  const txt = bu.relatorio(c, m, { hubPorSup: new Map(), teamFilhos: new Map() }, au.lerDecisoes(''), { planilha: { carregada: true, linhas: 5 } });
  assert.ok(txt.includes('só gravado no contrato') && txt.includes('5 linhas de contrato lidas'));
});
test('planilha fora do servidor vira aviso claro, não "sem linha na planilha"', () => {
  const { m, c } = montar([C('t:1', 'Casa Um', { supervisores: ['sA'] })], '', null);
  assert.strictEqual(m.planilhaCarregada, false);
  assert.ok(m.pendencias.some(p => /NÃO está no servidor/.test(p.tipo))); assert.ok(!m.pendencias.some(p => /sem linha na planilha/.test(p.tipo)));
  const txt = bu.relatorio(c, m, { hubPorSup: new Map(), teamFilhos: new Map() }, au.lerDecisoes(''), { planilha: { carregada: false, linhas: 0, erro: 'origem ausente' } });
  assert.ok(txt.includes('AVISO: a planilha Gestão de Contratos não está no servidor'));
});
test('contagem esperada confere; Mahle e pares separados aparecem na conferência das decisões', () => {
  const cs = [1, 2, 3].map(i => C('t:' + i, 'Mahle', { supervisores: ['sA'] })).concat([C('t:4', 'Casa X', { supervisores: ['sA'] }), C('t:5', 'Casa Y', { supervisores: ['sA'] })]);
  const { m, c, dec } = montar(cs, 'separado-todos: Mahle\nseparado: Casa X | Casa Y\ncontagem-esperada: Supervisor Alfa = 5\ncontagem-esperada: Supervisora Beta = 2');
  assert.strictEqual(m.aud.A.length + m.aud.B.length, 0); assert.strictEqual(m.oficiais.length, 5);
  const txt = bu.relatorio(c, m, { hubPorSup: new Map(), teamFilhos: new Map() }, dec, {});
  assert.ok(txt.includes('✔ confere') && txt.includes('✖ DIFERENTE') && txt.includes('separado-todos') && txt.includes('3 cadastro(s)') === false && txt.includes('Conferência das suas decisões'));
});

const linha = (txt, inicio) => (txt.split('\n').find(l => l.startsWith('| ' + inicio)) || '').split('|').map(x => x.trim()).filter((x, i) => i > 0);
const rel = (c, m, dec, info = { planilha: { carregada: true, linhas: 3 } }) => bu.relatorio(c, m, { hubPorSup: new Map(), teamFilhos: new Map(), origem: new Map() }, dec, info);

test('contadores: "Team hoje" e "Base única" não podem ficar invertidos (caso de inversão)', () => {
  const { m, c, dec } = montar([C('t:1', 'Casa A', { supervisores: ['sA'], alocacoes: [T('t1'), T('t2')], equipe: ['t1', 't2'] })], 'superior-vazio: Supervisor Alfa');
  const hoje = { hubPorSup: new Map([['sa', 1]]), teamFilhos: new Map(), origem: new Map() };          // hoje: ninguém tem o Alfa como superior
  const txt = bu.relatorio(c, m, hoje, dec, { planilha: { carregada: true, linhas: 0 } });
  const cab = txt.split('\n').find(l => l.includes('Team hoje: pessoas abaixo')).split('|').map(x => x.trim()).filter(Boolean);
  const ln = linha(txt, 'Supervisor Alfa (sA)');
  assert.strictEqual(ln[cab.indexOf('Team hoje: pessoas abaixo')], '0');
  assert.strictEqual(ln[cab.indexOf('Base única: pessoas abaixo (superior)')], '2');
  assert.strictEqual(ln[cab.indexOf('Hub hoje: contratos')], '1'); assert.strictEqual(ln[cab.indexOf('Base única: contratos')], '1');
});
test('antes/depois mostra pessoas alocadas sem login e limpa horário do nome para vincular ao usuário', () => {
  const { m, c, dec } = montar([C('t:1', 'Casa A', { supervisores: ['sA'], alocacoes: [{ usuario: '', nome: 'Tecnico Quatro 07:00 às 16:00', papel: 'cobertura' }, { usuario: '', nome: 'Pessoa Sem Cadastro', papel: 'colaborador' }] }), C('t:2', 'Casa B', { supervisores: ['sA'] })], 'conferir-pessoa: Supervisor Alfa');
  const o = m.oficiais.find(x => x.id === 't:1');
  assert.ok(o.aloc.some(a => a.usuario === 't4' && a.papel === 'cobertura')); assert.strictEqual(m.vinculosPorNome.length, 1);
  const sem = o.aloc.find(a => a.nome === 'Pessoa Sem Cadastro'); assert.ok(sem && sem.usuario === '');        // preservada com nome, papel e contrato
  const txt = rel(c, m, dec); assert.ok(txt.includes('Pessoa Sem Cadastro (sem login)')); assert.ok(!/\(sem equipe: pendência\).*Casa A/.test(txt));
  assert.ok(txt.includes('Pessoas alocadas sem login (preservadas na base única)'));
});
test('técnico sem superior: proposta só com um supervisor; dúvida com vários; nada é aplicado', () => {
  const { m } = montar([C('t:1', 'Casa A', { supervisores: ['sA'], alocacoes: [T('t1'), T('t2')], equipe: ['t1', 't2'] }), C('t:2', 'Casa B', { supervisores: ['sB'], alocacoes: [T('t2')], equipe: ['t2'] })], '');
  const p1 = m.propostasGerais.find(x => x.pessoa.usuario === 't1'), p2 = m.propostasGerais.find(x => x.pessoa.usuario === 't2');
  assert.strictEqual(p1.proposta, 'sa'); assert.strictEqual(p2.proposta, ''); assert.strictEqual(m.pessoas.get('t1').superiorNovo, '');
});
test('pendências agrupadas por supervisor com classe: bloqueia × pode ficar visível', () => {
  const { m, c, dec } = montar([C('t:1', 'Sem Dono'), C('t:2', 'Sem Equipe', { supervisores: ['sA'] })], '', [{ contrato: 'Sem Equipe', supervisao: 'Supervisor Alfa', colaboradores: [], cobertura: [], apoio: [] }]);
  assert.ok(m.pendencias.some(p => p.tipo === 'contrato sem supervisor' && p.classe === 'bloqueia a gravação'));
  assert.ok(m.pendencias.some(p => /sem equipe/.test(p.tipo) && p.classe === 'pode ficar como pendência visível'));
  const txt = rel(c, m, dec); assert.ok(txt.includes('#### (sem supervisor)') && txt.includes('#### Supervisor Alfa') && txt.includes('Bloqueiam a gravação'));
});
test('conciliação com a planilha explica a diferença (contrato pendente na carga, nunca criado)', () => {
  const plan = [1, 2, 3].map(i => ({ contrato: 'Predio ' + ['Alto', 'Baixo', 'Lateral'][i - 1], supervisao: 'Supervisora Beta', colaboradores: [], cobertura: [], apoio: [] }));
  const cc = col([C('t:1', 'Predio Alto', { supervisores: ['sB'] }), C('t:2', 'Predio Baixo', { supervisores: ['sB'] })]); cc.pendentesGestao = ['Predio Lateral'];
  const m = bu.montar(cc, au.lerDecisoes(''), {}, plan);
  const falta = m.conciliacao.filter(x => !x.oficial); assert.strictEqual(falta.length, 1); assert.ok(/pendente de conferência na carga/.test(falta[0].motivo));
  const txt = rel(cc, m, au.lerDecisoes('conferir-pessoa: Supervisora Beta')); assert.ok(txt.includes('| Supervisora Beta (sB) | ') || txt.includes('Supervisora Beta')); assert.ok(/\| Supervisora Beta \| 3 \| 2 \| 1 \|/.test(txt));
});
test('cadastro composto "A / B" é reconhecido pelas duas partes e o outro contrato continua separado', () => {
  const r = au.analisar(col([C('t:1', 'Jorge Modelo / Berrini Modelo', { supervisores: ['sA'] }), C('t:2', 'Torre Sul Modelo', { supervisores: ['sA'] })]), au.lerDecisoes('separado: Jorge Modelo | Torre Sul Modelo\nseparado: Berrini Modelo | Torre Sul Modelo'));
  assert.strictEqual(r.decisoesNaoEncontradas.length, 0); assert.ok(r.status.every(x => x.ids.length === 2)); assert.strictEqual(r.A.length + r.B.length, 0); assert.strictEqual(r.C.contratos.length, 1);
});
test('alias que não existe como cadastro é informativo, não erro', () => {
  const { m, c, dec } = montar([C('p:1', 'Evo Modelo', { supervisores: [] })], 'igual: Evo Modelo = Ed Evo Corporate Modelo\nsupervisor-do-contrato: Evo Modelo | Ed Evo Corporate Modelo = Supervisor Alfa');
  assert.strictEqual(m.aud.decisoesNaoEncontradas.length, 0); assert.strictEqual(m.avisos.length, 0); assert.deepStrictEqual(m.aliasesOpcionais, ['Ed Evo Corporate Modelo']);
  const txt = rel(c, m, dec); assert.ok(txt.includes('alias opcional') && !txt.includes('Ed Evo Corporate Modelo: NÃO ACHEI'));
});
