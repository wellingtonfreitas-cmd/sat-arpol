// Carga de contratos (grava): planilha sintética, usuários e PMOC em arquivo temporário
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-carga2-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const auth = require('../lib/auth'); const pmoc = require('../lib/pmoc'); const perfis = require('../lib/perfis'); const team = require('../lib/team');
const g = require('../lib/contratosGestao');
const { ORIGEM } = require('./fixtures/contratos-sinteticos');
const adm = { usuario: 'Admin_T', nivel: 'admin', papel: 'admin' };
const ctx = { auth, pmoc, perfis, quem: adm, origem: ORIGEM, decisoes: { fundir: ['River One'], vincular: [{ nome: 'Carlos Teste Alfa', usuario: 'Carlos_X' }] } };
let antes;

test('prepara: usuário existente, PMOC com ativos e contrato duplicado no Team', async () => {
  auth.salvarUsuarios([...auth.lerUsuarios(), { usuario: 'Carlos_X', nome: 'Carlos Existente', senha: auth.hashSenha('teste-123456'), papel: 'tecnico', ativo: true }]);
  antes = JSON.stringify(auth.lerUsuarios().find(u => u.usuario === 'Carlos_X'));
  for (const nome of ['River One', 'Icon Alphaville']) await pmoc.salvarCliente(adm, { nome, ativos: [{ tag: 'A-1', tipo: 'Split' }, { tag: 'A-2', tipo: 'Split' }] });
  await perfis.team.alterar(d => { d.contratos = [{ id: 'c-velho', nome: 'River One', supervisor: 'Alguem', tecnicos: [], obs: 'histórico antigo' }]; });
});
test('grava: usuários, contratos, vínculos, fusão, ferramentas e tempos; ativos e usuário existente intactos', async () => {
  const r = await g.carga(ctx);
  assert.deepStrictEqual(r.res.falhas, []);
  assert.strictEqual(r.res.criados.contratos, 5);   // Atlas, Unidade Dupla, Obra x2, Volante Dois (PMOC e pendentes ficam fora)
  assert.ok(r.res.criados.usuarios.length > 0);
  const us = auth.lerUsuarios(); assert.strictEqual(JSON.stringify(us.find(u => u.usuario === 'Carlos_X')), antes);
  assert.ok(us.find(u => u.usuario === 'Chefe_A') && us.find(u => u.usuario === 'Alfa_U'));
  assert.strictEqual((await perfis.perfil('Alfa_U')).superior, 'Chefe_A');
  const cls = await pmoc.listarClientes(), rio = cls.find(c => c.nome === 'River One');
  assert.strictEqual(rio.ativos.length, 2);                              // ativos intactos
  assert.strictEqual(rio.gestao.fundidoDeTeam[0].obs, 'histórico antigo'); // histórico do Team preservado
  assert.ok(rio.gestao.pessoas.length > 0);
  assert.strictEqual(cls.find(c => c.nome === 'Icon Alphaville').gestao.supervisor, 'Alfa_D');
  const t = (await perfis.team.ler()).contratos;
  assert.ok(!t.some(c => c.id === 'c-velho'));
  assert.ok(!t.some(c => /Passareli|Sulamérica/.test(c.nome)));          // pendentes não entram
  const dupla = t.find(c => c.nome === 'Unidade Dupla'); assert.deepStrictEqual([dupla.supervisor, ...dupla.supervisores].sort(), ['Beto_U', 'Caio_D']);
  const atlas = t.find(c => c.nome === 'Atlas Teste'); assert.ok(atlas.tecnicos.includes('Carlos_X'));
  const ge = await g.lojaGestao(perfis).ler(); assert.strictEqual(ge.kits.length, 7); assert.strictEqual(ge.tempos.length, 2); assert.ok(ge.pendentes.length >= 2); assert.ok(ge.backupTeam.contratos.length === 1);
  assert.ok(r.md.includes('Diferenças em relação à prévia'));
});
test('rodar de novo não duplica contratos nem usuários', async () => {
  const n1 = (await perfis.team.ler()).contratos.length, u1 = auth.lerUsuarios().length;
  const r = await g.carga(ctx);
  assert.strictEqual((await perfis.team.ler()).contratos.length, n1);
  assert.strictEqual(auth.lerUsuarios().length, u1);
  assert.strictEqual(r.res.criados.contratos, 0); assert.strictEqual(r.res.criados.usuarios.length, 0);
});
test('permissões: coordenador vê só o que é dele; contrato dividido aparece para os dois supervisores', async () => {
  const coord = { usuario: 'Chefe_B', nivel: 'coordenador', papel: 'tecnico' }, sup2 = { usuario: 'Caio_D', nivel: 'supervisor', papel: 'tecnico' };
  const vc = (await team.visao(coord)).contratos.map(c => c.nome).sort();
  assert.ok(vc.includes('Unidade Dupla') && !vc.includes('Atlas Teste'));
  assert.ok((await team.visao(sup2)).contratos.some(c => c.nome === 'Unidade Dupla'));
  const hub = await team.contratosHub(adm); assert.strictEqual(hub.contratos.filter(c => c.nome === 'Unidade Dupla').length, 2);
});
test('editar um contrato pelo Team não apaga os dados da planilha', async () => {
  const alvo = (await perfis.team.ler()).contratos.find(c => c.nome === 'Atlas Teste');
  await team.contrato({ contrato: { id: alvo.id, nome: 'Atlas Teste', supervisor: alvo.supervisor, tecnicos: alvo.tecnicos, obs: 'nota' } }, adm);
  const depois = (await perfis.team.ler()).contratos.find(c => c.id === alvo.id);
  assert.strictEqual(depois.obs, 'nota'); assert.ok(depois.gestao && depois.pessoas.length);
});
