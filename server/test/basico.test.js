// Testes rápidos que rodam no GitHub antes de gerar a versão (node --test)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// ambiente isolado: sem banco, dados numa pasta temporária
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-teste-'));
process.env.SAT_DATA_DIR = tmp;
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;

const auth = require('../lib/auth');
const mesclar = require('../lib/mesclar');

fs.writeFileSync(path.join(tmp, 'usuarios.json'), JSON.stringify([
  { usuario: 'admin', nome: 'Admin', senha: auth.hashSenha('senha-admin'), papel: 'admin', ativo: true },
  { usuario: 'joao', nome: 'João', senha: auth.hashSenha('senha-joao'), papel: 'tecnico', ativo: true, modulos: ['cyberbot'] },
]));

test('token: assinatura, tipo e token corrompido', () => {
  const t = auth.criarToken({ u: 'joao', t: 'login' }, 60);
  assert.equal(auth.lerToken(t).u, 'joao');
  assert.equal(auth.lerToken(t.slice(0, -2) + 'xx'), null);
  assert.equal(auth.lerToken('lixo.semsentido'), null);
  assert.equal(auth.lerToken(''), null);
});

test('login certo, errado e bloqueio após 10 tentativas', async () => {
  const ok = await auth.login('joao', 'senha-joao');
  assert.ok(ok.token);
  for (let i = 1; i <= 9; i++) await assert.rejects(auth.login('joao', 'errada'), e => e.status === 401);
  await assert.rejects(auth.login('joao', 'errada'), e => e.bloqueado === true);
  await assert.rejects(auth.login('joao', 'senha-joao'), e => e.bloqueado === true); // mesmo com a senha certa
  const lista = await auth.gerenciar({ acao: 'desbloquear', usuario: 'joao' }, { usuario: 'admin', nivel: 'admin' });
  assert.equal(lista.find(u => u.usuario === 'joao').bloqueado, false);
  assert.ok((await auth.login('joao', 'senha-joao')).token);
});

test('restaurar senha padrão encerra a sessão antiga e pede troca', async () => {
  const antigo = (await auth.login('joao', 'senha-joao')).token;
  await auth.gerenciar({ acao: 'restaurar', usuario: 'joao' }, { usuario: 'admin', nivel: 'admin' });
  assert.equal(await auth.usuarioDaRequisicao({ headers: { authorization: 'Bearer ' + antigo } }), null);
  const novo = await auth.login('joao', auth.SENHA_PADRAO);
  assert.equal(novo.trocarSenha, true);
});

test('gerente cadastra, mas não cria administrador nem mexe no administrador', async () => {
  await auth.gerenciar({ acao: 'adicionar', usuario: 'Gerente_A', nome: 'Gerente', senha: '123456', nivel: 'gerente' }, { usuario: 'admin', nivel: 'admin' });
  const g = { usuario: 'Gerente_A', nivel: 'gerente' };
  await auth.gerenciar({ acao: 'adicionar', usuario: 'Supervisor_B', nome: 'Supervisor', senha: '123456', nivel: 'supervisor', superior: 'Gerente_A' }, g);
  await assert.rejects(auth.gerenciar({ acao: 'adicionar', usuario: 'Admin_C', senha: '123456', nivel: 'admin' }, g));
  await assert.rejects(auth.gerenciar({ acao: 'restaurar', usuario: 'admin' }, g));
  const lista = await auth.gerenciar({ acao: 'excluir', usuario: 'Supervisor_B' }, g);
  assert.ok(!lista.some(u => u.usuario === 'sup1'));
  await assert.rejects(auth.gerenciar({ acao: 'adicionar', usuario: 'Xavier_D', senha: '123456' }, { usuario: 'joao', nivel: 'tecnico' }));
});

test('acesso ao Hub por sub-aba e por projeto', () => {
  const u = m => ({ modulos: m });
  assert.equal(auth.podeHub(u(['cyberbot'])), false);
  assert.equal(auth.podeAbaHub(u(['hub', 'hub-visao']), 'impl'), false);
  assert.equal(auth.podeProjetoImpl(u(['hub', 'hub-impl', 'impl-melicidade']), 'melicidade'), true);
  assert.equal(auth.podeProjetoImpl(u(['hub', 'hub-impl', 'impl-melicidade']), 'uace'), false);
  assert.equal(auth.podeProjetoImpl(u(['hub', 'hub-impl', 'impl-todos']), 'novo'), true);
  assert.equal(auth.podeProjetoImpl(u(['implantacao']), 'qualquer'), true); // acesso antigo continua valendo
  assert.equal(auth.podeProjetoImpl(u(['*']), 'x'), true);
});

test('mescla: alterações de duas pessoas não se apagam', () => {
  const base = { rows: [{ id: 1, st: 'A Iniciar', ob: '' }, { id: 2, st: 'A Iniciar', ob: '' }], emp: { nome: 'X' } };
  mesclar.garantirChaves(base);
  const a = JSON.parse(JSON.stringify(base)); a.rows[0].st = 'Concluído';
  const b = JSON.parse(JSON.stringify(base)); b.rows[1].ob = 'falta peça';
  const servidor = JSON.parse(JSON.stringify(base));
  mesclar.aplicar(servidor, mesclar.diff(base, a));
  mesclar.aplicar(servidor, mesclar.diff(base, b));
  assert.equal(servidor.rows[0].st, 'Concluído');
  assert.equal(servidor.rows[1].ob, 'falta peça');
});
