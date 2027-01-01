// Padrão de login nome.sobrenome para usuários novos; quem já existe não é renomeado. Dados 100% fictícios.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-login-'));
process.env.SAT_DATA_DIR = DIR; process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const auth = require('../lib/auth');
const ADM = { usuario: 'Admin_T', nivel: 'admin' };

test('gera nome.sobrenome: acento, partícula, nome composto e nome único', () => {
  assert.strictEqual(auth.gerarLogin('Maria Clara de Souza'), 'maria.souza');
  assert.strictEqual(auth.gerarLogin('João Pedro Almeida Santos'), 'joao.santos');
  assert.strictEqual(auth.gerarLogin('  Ângela  DOS Anjos  '), 'angela.anjos');
  assert.strictEqual(auth.gerarLogin('Ana Lima e Silva'), 'ana.silva');
  assert.strictEqual(auth.gerarLogin('Ana-Maria D\'Ávila'), 'ana.davila');
  assert.strictEqual(auth.gerarLogin('Cher'), 'cher');
  assert.strictEqual(auth.gerarLogin('   '), '');
});
test('colisão sem diferenciar maiúsculas: sufixo 2, 3…, sem sobrescrever', () => {
  assert.strictEqual(auth.gerarLogin('Maria Souza', ['MARIA.SOUZA']), 'maria.souza2');
  assert.strictEqual(auth.gerarLogin('Maria Souza', ['maria.souza', 'Maria.Souza2']), 'maria.souza3');
});
test('login manual: só minúsculas, números e ponto; sem espaço, acento, ponto nas pontas ou dois pontos', () => {
  for (const ok of ['maria.souza', 'joao.santos2', 'ana', 'a1.b2.c3']) assert.strictEqual(auth.erroLoginNovo(ok), '', ok);
  for (const ruim of ['Maria.Souza', 'maria souza', 'maría.souza', '.maria', 'maria.', 'maria..souza', 'maria_souza', 'maria-souza', 'ma', '', 'maria@x.com']) assert.notStrictEqual(auth.erroLoginNovo(ruim), '', ruim);
});

test('cadastro novo: login gerado, ID fixo, senha inicial com troca obrigatória e histórico sem senha', async () => {
  auth.salvarUsuarios([{ usuario: 'Carlos_A', nome: 'Carlos Alves', senha: auth.hashSenha('senha-antiga'), papel: 'tecnico', ativo: true, trocar_senha: false, modulos: [] }]);
  await auth.gerenciar({ acao: 'adicionar', nome: 'Maria Clara de Souza', nivel: 'tecnico' }, ADM);
  await auth.gerenciar({ acao: 'adicionar', nome: 'Maria Cecília Souza', nivel: 'tecnico' }, ADM);          // mesma sugestão: vira maria.souza2
  const lista = await auth.listarPublico(), m1 = lista.find(u => u.usuario === 'maria.souza'), m2 = lista.find(u => u.usuario === 'maria.souza2');
  assert.ok(m1 && m2); assert.strictEqual(m1.nome, 'Maria Clara de Souza'); assert.ok(m1.id && m2.id && m1.id !== m2.id);
  const bruto = (await auth.lerUsuarios()).find(u => u.usuario === 'maria.souza'); assert.strictEqual(bruto.trocar_senha, true);
  const h = await auth.historicoCriacao(); assert.strictEqual(h.length, 2);
  assert.ok(h.every(x => x.quando && x.por === 'Admin_T' && x.nome && x.login && x.nivel) && h[0].loginGerado === true);
  assert.ok(!/senha|hash|\$/i.test(JSON.stringify(h)));
});
test('login manual inválido é recusado; válido é aceito; repetido não sobrescreve', async () => {
  for (const ruim of ['Joao.Santos', 'joao santos', 'joão.santos', '.joao', 'joao..santos']) await assert.rejects(auth.gerenciar({ acao: 'adicionar', usuario: ruim, nome: 'João Santos' }, ADM), /login|ponto|espaço|acento|minúsculas/i, ruim);
  await auth.gerenciar({ acao: 'adicionar', usuario: 'joao.s', nome: 'João Santos', nivel: 'tecnico' }, ADM);
  await assert.rejects(auth.gerenciar({ acao: 'adicionar', usuario: 'joao.s', nome: 'Outro João', nivel: 'tecnico' }, ADM), /já existe/);
  await assert.rejects(auth.gerenciar({ acao: 'adicionar', usuario: 'JOAO.S', nome: 'Outro João', nivel: 'tecnico' }, ADM), /minúsculas/);   // maiúscula é recusada (a unicidade sem caixa vale na geração)
  assert.strictEqual((await auth.listarPublico()).find(u => u.usuario === 'joao.s').nome, 'João Santos');
});
test('login de usuário desativado nunca é reaproveitado sozinho', async () => {
  await auth.gerenciar({ acao: 'adicionar', nome: 'Pedro Lima', nivel: 'tecnico' }, ADM);
  await auth.gerenciar({ acao: 'desativar', usuario: 'pedro.lima', justificativa: 'Teste fictício de desativação' }, ADM);
  await assert.rejects(auth.gerenciar({ acao: 'adicionar', usuario: 'pedro.lima', nome: 'Pedro Lima', nivel: 'tecnico' }, ADM), /desativado/);
  await auth.gerenciar({ acao: 'adicionar', nome: 'Pedro Lima', nivel: 'tecnico' }, ADM);                      // o gerado pula para pedro.lima2
  assert.ok((await auth.listarPublico()).some(u => u.usuario === 'pedro.lima2'));
});
test('usuário antigo continua entrando (com qualquer caixa) e ninguém foi renomeado; busca acha por nome e login', async () => {
  const r = await auth.login('Carlos_A', 'senha-antiga'); assert.strictEqual(r.usuario, 'Carlos_A');
  await auth.login('carlos_a', 'senha-antiga');
  const logins = (await auth.listarPublico()).map(u => u.usuario); assert.ok(logins.includes('Carlos_A') && !logins.includes('carlos.alves'));
  const nova = await auth.login('maria.souza', '123456').catch(() => null);                                    // senha inicial é a padrão, não esta
  assert.strictEqual(nova, null);
  const app = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'app.js'), 'utf8');
  assert.ok(app.includes("semAcentoMod(`${u.nome} ${u.usuario} ${nomeNivel(u.nivel)}`)"));                       // lista de cadastros: nome + login
  assert.ok(app.includes("semAcento(p.nome + ' ' + p.usuario)") && app.includes("ch.dataset.busca || ch.textContent"));   // seletores de equipe e supervisores: nome + login
});
test('carga antiga (chamada interna) ainda cria no padrão Nome_L; pelo cadastro comum o padrão antigo é recusado', async () => {
  await auth.gerenciar({ acao: 'adicionar', usuario: 'Rita_B', nome: 'Rita Barros', nivel: 'tecnico' }, 'carga', { loginLegado: true });
  await assert.rejects(auth.gerenciar({ acao: 'adicionar', usuario: 'Rita_C', nome: 'Rita Castro', nivel: 'tecnico' }, ADM), /login/i);
  await assert.rejects(auth.gerenciar({ acao: 'adicionar', loginLegado: true, usuario: 'Rita_D', nome: 'Rita Dias', nivel: 'tecnico' }, ADM), /login/i);   // o sinal no corpo do pedido (tela) não vale
});
test('garantirIds dá um ID fixo a quem não tem e não muda o login nem o ID depois', async () => {
  const antes = (await auth.listarPublico()).find(u => u.usuario === 'Carlos_A'); assert.strictEqual(antes.id, '');
  assert.ok(await auth.garantirIds() >= 1);
  const a = (await auth.listarPublico()).find(u => u.usuario === 'Carlos_A'); assert.ok(a.id); assert.strictEqual(await auth.garantirIds(), 0);
  assert.strictEqual((await auth.listarPublico()).find(u => u.usuario === 'Carlos_A').id, a.id);
});
