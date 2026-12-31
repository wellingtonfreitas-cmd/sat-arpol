// Auditoria de duplicidades: só leitura. Dados 100% fictícios.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-aud-'));
process.env.SAT_DATA_DIR = DIR; process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const au = require('../lib/auditoriaContratos');

const C = (id, nome, o = {}) => ({ id, idInterno: id, modulo: id.startsWith('p:') ? 'PMOC (cadastro com ativos)' : 'CTA Team', nome, cliente: '', local: '', supervisores: [], coordenador: '', coordenadorGravado: '', coordenadorPelaHierarquia: '',
  equipe: [], qtdAtivos: 0, unidades: 0, documentos: 0, etiquetas: 0, foto: false, inativo: false, chamadosTermicos: 0, alertasTermicos: 0, emailsTermicos: 0, configTermica: false, previsaoTermica: false, ...o });
const GENTE = [
  { usuario: 'sup1', nome: 'Supervisora Alfa', nivel: 'supervisor', superior: 'coo1', ativo: true }, { usuario: 'sup2', nome: 'Supervisor Beta', nivel: 'supervisor', superior: 'coo1', ativo: true },
  { usuario: 'coo1', nome: 'Coordenadora Gama', nivel: 'coordenador', superior: '', ativo: true }, { usuario: 'coo2', nome: 'Coordenador Delta', nivel: 'coordenador', superior: '', ativo: true },
  { usuario: 'tec1', nome: 'Tecnico Epsilon', nivel: 'tecnico', superior: 'sup1', ativo: true }, { usuario: 'tec2', nome: 'Tecnico Zeta', nivel: 'tecnico', superior: 'sup2', ativo: true },
  { usuario: 'tec_z', nome: 'Tecnico Zeta Silva', nivel: 'tecnico', superior: 'sup2', ativo: true }, { usuario: 'ana_b', nome: 'Ana Barros', nivel: 'tecnico', superior: 'sup1', ativo: true },
  { usuario: 'ana.barros', nome: 'Ana Barros', nivel: 'tecnico', superior: 'sup1', ativo: true }, { usuario: 'solto', nome: 'Pessoa Solta', nivel: 'tecnico', superior: '', ativo: true }];
const col = contratos => { const porLogin = new Map(GENTE.map(p => [p.usuario, p])); return { gente: GENTE, ativos: GENTE, porLogin, nomeDe: l => (porLogin.get(String(l).toLowerCase()) || { nome: l }).nome, contratos, pendentesGestao: [], totais: { usuarios: GENTE.length, usuariosAtivos: GENTE.length, contratosTeam: 0, clientesPmoc: 0, chamadosTermicos: 0 } }; };

test('nome igual + evidência independente = A; só o nome = B', () => {
  const r = au.analisar(col([
    C('t:1', 'Edificio Aurora Modelo', { cliente: 'Cliente X', local: 'Cidade 1', supervisores: ['sup1'] }), C('p:1', 'ED. Aurora Modelo', { cliente: 'Cliente X', local: 'Cidade 1', supervisores: ['sup1'], qtdAtivos: 30 }),
    C('t:2', 'Torre Boreal', { supervisores: ['sup1'] }), C('p:2', 'Edifício Boreal', { cliente: 'Outro', local: 'Outra', supervisores: ['sup2'] })]));
  assert.strictEqual(r.A.length, 1); assert.deepStrictEqual(r.A[0].ids.sort(), ['p:1', 't:1']);
  assert.strictEqual(r.A[0].proposta.permanece, 'p:1');          // o que tem ativos permanece
  assert.ok(r.A[0].proposta.apelidos.includes('Edificio Aurora Modelo'));
  assert.strictEqual(r.B.length, 1); assert.ok(r.B[0].pares[0].falta.length);
});
test('numeração diferente nunca vira duplicidade (JK-style, Atrium-style)', () => {
  const r = au.analisar(col([C('t:1', 'Predio Lume 140', { supervisores: ['sup1'] }), C('t:2', 'Predio Lume 180', { supervisores: ['sup1'] }), C('t:3', 'Atrium Modelo II', { supervisores: ['sup1'] }), C('t:4', 'Atrium Modelo III', { supervisores: ['sup1'] })]));
  assert.strictEqual(r.A.length, 0); assert.strictEqual(r.B.length, 0); assert.strictEqual(r.C.contratos.length, 2);
});
test('decisão do dono: igual funde no relatório, separado ganha de tudo, conferir fica em B', () => {
  const dec = au.lerDecisoes('igual: Mercado Modelo Centro = Centro\nseparado: Alfa 1 | Alfa 2\nconferir: Sul Modelo | Sul Modelo Call\n# comentário\nlixo sem tipo');
  assert.strictEqual(dec.ignoradas.length, 1);
  const r = au.analisar(col([C('t:1', 'Mercado Modelo Centro'), C('p:1', 'Centro'), C('t:2', 'Alfa 1', { supervisores: ['sup1'], local: 'X' }), C('t:3', 'Alfa 2', { supervisores: ['sup1'], local: 'X' }),
    C('t:4', 'Sul Modelo'), C('t:5', 'Sul Modelo Call')]), dec);
  assert.strictEqual(r.A.length, 1); assert.ok(r.A[0].pares[0].decisao.includes('dono'));
  assert.strictEqual(r.B.length, 1);
  assert.ok(r.C.contratos.some(p => p.decisao.includes('separados')));
});
test('conflito campo a campo é mostrado e campo vazio não vira conflito', () => {
  const r = au.analisar(col([C('t:1', 'Torre Lira', { cliente: 'Cliente A', local: '', supervisores: ['sup1'], equipe: ['tec1'] }), C('p:1', 'Edificio Lira', { cliente: 'Cliente A', local: 'Cidade Z', supervisores: ['sup2'], equipe: ['tec2'], qtdAtivos: 5 })]));
  const campos = (r.A[0] || r.B[0]).proposta.conflitos.map(c => c.campo);
  assert.ok(campos.includes('supervisores') && campos.includes('equipe')); assert.ok(!campos.includes('local') && !campos.includes('cliente'));
});
test('divergências, listas e pessoas', () => {
  const r = au.analisar(col([C('t:1', 'Casa Um', { supervisores: ['sup1'], coordenadorGravado: 'coo2', coordenador: 'coo2', coordenadorPelaHierarquia: 'coo1', equipe: ['tec1', 'fantasma'] }), C('t:2', 'Casa Dois')]),
    au.lerDecisoes('esperado: Casa Um | Supervisor Beta | Coordenadora Gama'));
  const tipos = r.D.map(d => d.tipo).join('|');
  assert.ok(tipos.includes('coordenador gravado') && tipos.includes('não existe') && tipos.includes('diferente do que o dono informou'));
  assert.strictEqual(r.listas.contratosSemSupervisor.length, 1); assert.strictEqual(r.listas.contratosSemEquipe.length, 1);
  assert.ok(r.listas.pessoasSemContrato.some(p => p.usuario === 'solto'));
  assert.ok(r.pessoas.A.some(p => p.evidencias.join().includes('mesmo nome completo')));
  assert.ok(r.pessoas.B.some(p => /Zeta/.test(p.a + p.b)));
  const rel = au.relatorio(col([C('t:1', 'Casa Um')]), au.analisar(col([C('t:1', 'Casa Um')])));
  assert.ok(rel.includes('SOMENTE LEITURA') && rel.includes('não colocar no GitHub'));
});
test('contrato inativo não entra nos grupos', () => {
  const r = au.analisar(col([C('t:1', 'Torre Mira', { supervisores: ['sup1'] }), C('p:1', 'Torre Mira', { supervisores: ['sup1'], inativo: true })]));
  assert.strictEqual(r.A.length + r.B.length, 0);
});

test('gerar() lê os cadastros reais do sistema e NÃO grava nada', async () => {
  const auth = require('../lib/auth'), perfis = require('../lib/perfis'), pmoc = require('../lib/pmoc'), tt = require('../lib/thermalTwin'), fotos = require('../lib/fotos'), team = require('../lib/team');
  const mk = (u, n) => ({ usuario: u, nome: n, senha: auth.hashSenha('teste-local-1'), papel: u === 'adm' ? 'admin' : 'tecnico', ativo: true, criado: new Date().toISOString() });
  auth.salvarUsuarios([mk('adm', 'Admin Teste'), mk('s1', 'Supervisora Alfa'), mk('c1', 'Coordenadora Gama'), mk('t1', 'Tecnico Epsilon')]);
  await perfis.mudarPerfil('c1', p => { p.nivel = 'coordenador'; }); await perfis.mudarPerfil('s1', p => { p.nivel = 'supervisor'; p.superior = 'c1'; }); await perfis.mudarPerfil('t1', p => { p.nivel = 'tecnico'; p.superior = 's1'; });
  await perfis.team.alterar(d => { d.contratos = [{ id: 'k1', nome: 'Edificio Aurora Modelo', cliente: 'Cliente X', local: 'Cidade 1', supervisor: 's1', tecnicos: ['t1'] }]; });
  await pmoc.salvarCliente({ nivel: 'admin', usuario: 'adm', papel: 'admin' }, { nome: 'Aurora Modelo', local: 'Cidade 1', ativos: [{ tag: 'AC-1', tipo: 'Split' }], unidades: [] });
  const foto = () => fs.readdirSync(DIR).sort().map(f => f + ':' + fs.statSync(path.join(DIR, f)).size + ':' + fs.readFileSync(path.join(DIR, f), 'utf8').length).join('|');
  const antes = foto();
  const r = await au.gerar({ auth, pmoc, perfis, tt, fotos, team }, 'igual: Edificio Aurora Modelo = Aurora Modelo');
  assert.strictEqual(foto(), antes, 'nenhum arquivo de dados pode mudar');
  assert.strictEqual(r.resumo.contratos, 2); assert.strictEqual(r.resumo.A, 1);
  assert.ok(r.md.includes('Aurora Modelo') && r.md.includes('permanece [p:'.slice(0, 9)) || r.md.includes('permanece'));
});

test('decisão com grafia diferente acha o contrato; apelidos entram na proposta', () => {
  const r = au.analisar(col([C('p:1', 'Edificio Passarelo Modelo', { qtdAtivos: 9, local: 'L' }), C('t:1', 'Passarelo Modelo', { local: 'L' })]), au.lerDecisoes('igual: Edifício Pasarelo Modelo = ED. Passarelo Modelo'));
  assert.strictEqual(r.A.length, 1); assert.strictEqual(r.decisoesNaoEncontradas.length, 0);
});

test('três contratos de mesmo nome e mesmo supervisor marcados como separados caem em C, nunca em A ou B', () => {
  const tres = () => [C('t:1', 'Fabrica Omega', { supervisores: ['sup1'], local: 'X', cliente: 'Y' }), C('t:2', 'Fabrica Omega', { supervisores: ['sup1'], local: 'X', cliente: 'Y' }), C('p:1', 'Fabrica Omega', { supervisores: ['sup1'], local: 'X', qtdAtivos: 4 })];
  // sem decisão: nome igual + mesmo supervisor/local seria duplicidade
  assert.ok(au.analisar(col(tres())).A.length === 1);
  // por nome (todos os cadastros com esse nome)
  for (const linha of ['separado-todos: Fabrica Omega', 'separado-id: t:1 | t:2 | p:1']) {
    const r = au.analisar(col(tres()), au.lerDecisoes(linha));
    assert.strictEqual(r.A.length, 0, linha); assert.strictEqual(r.B.length, 0, linha); assert.strictEqual(r.C.contratos.length, 3, linha);
    assert.ok(r.C.contratos.every(p => p.decisao.includes('separados')));
  }
  // separado ganha de igual quando as duas decisões existem
  const r = au.analisar(col(tres()), au.lerDecisoes('igual: Fabrica Omega\nseparado-todos: Fabrica Omega'));
  assert.strictEqual(r.A.length, 0); assert.strictEqual(r.C.contratos.length, 3);
});
test('igual com um nome só junta Team e PMOC; o cadastro do PMOC permanece e a situação é conferida', () => {
  const dec = au.lerDecisoes('igual: Capital Modelo');
  const r = au.analisar(col([C('t:1', 'Capital Modelo', { supervisores: ['sup2'] }), C('p:1', 'Capital Modelo', { supervisores: ['sup1'], qtdAtivos: 50 }), C('t:9', 'Outro')]), dec);
  assert.strictEqual(r.A.length, 1); assert.strictEqual(r.A[0].proposta.permanece, 'p:1');
  assert.ok(r.A[0].proposta.conflitos.some(c => c.campo === 'supervisores'));
  assert.strictEqual(r.status[0].ids.length, 2);
  const rel = au.relatorio(col([C('t:1', 'Capital Modelo'), C('p:1', 'Capital Modelo')]), au.analisar(col([C('t:1', 'Capital Modelo'), C('p:1', 'Capital Modelo')]), dec));
  assert.ok(rel.includes('fusão pendente') && rel.includes('Conferência das suas decisões'));
  // depois da fusão (só 1 cadastro ativo): sem duplicidade
  const r2 = au.analisar(col([C('p:1', 'Capital Modelo', { qtdAtivos: 50 }), C('t:1', 'Capital Modelo', { inativo: true })]), dec);
  assert.strictEqual(r2.A.length, 0); assert.strictEqual(r2.status[0].ids.length, 1);
});
test('esperado: nome com hífen e acento acha o cadastro, e supervisor/coordenador conferem', () => {
  const dec = au.lerDecisoes('esperado: Unidade Modelo - Einstein Pinheiros | Supervisora Alfa, Supervisor Beta | Coordenadora Gama');
  const ok = au.analisar(col([C('t:1', 'UNIDADE Modelo – Einstein Pinheiros', { supervisores: ['sup1', 'sup2'], coordenador: 'coo1' })]), dec);
  assert.strictEqual(ok.D.filter(d => d.tipo.includes('dono')).length, 0); assert.strictEqual(ok.decisoesNaoEncontradas.length, 0);
  const ruim = au.analisar(col([C('t:1', 'Unidade Modelo Einstein Pinheiros', { supervisores: ['sup1'], coordenador: 'coo2' })]), dec);
  assert.strictEqual(ruim.D.filter(d => d.tipo.includes('dono')).length, 1);
  const inex = au.analisar(col([C('t:1', 'Outro Nome')]), dec); assert.strictEqual(inex.decisoesNaoEncontradas.length, 1);
});
