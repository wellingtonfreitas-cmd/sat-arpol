// TST: andamento com retomada, avaliação corrigida no servidor, certificado e permissões do moderador
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-tst-'));
process.env.SAT_DATA_DIR = tmp;
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;

const auth = require('../lib/auth');
fs.writeFileSync(path.join(tmp, 'usuarios.json'), JSON.stringify([
  { usuario: 'ana', nome: 'Ana Souza', senha: auth.hashSenha('senha-ana-123'), papel: 'tecnico', ativo: true, modulos: ['tst'] },
  { usuario: 'beto', nome: 'Beto Lima', senha: auth.hashSenha('senha-beto-123'), papel: 'tecnico', ativo: true, modulos: ['tst'] },
  { usuario: 'carla', nome: 'Carla Dias', senha: auth.hashSenha('senha-carla-123'), papel: 'tecnico', ativo: true, modulos: ['tst', 'tst-moderador'] },
  { usuario: 'dora', nome: 'Dora', senha: auth.hashSenha('senha-dora-1234'), papel: 'tecnico', ativo: true, modulos: ['activemind'] },
]));
const tst = require('../lib/tst');
const nr6 = require('../tst/nr6');
const U = (usuario, nome, modulos) => ({ usuario, nome, papel: 'tecnico', nivel: 'tecnico', modulos });
const ana = U('ana', 'Ana Souza', ['tst']), beto = U('beto', 'Beto Lima', ['tst']), carla = U('carla', 'Carla Dias', ['tst', 'tst-moderador']);
const salvar = (u, d) => tst.acao({ acao: 'salvar', curso: 'nr6', ...d }, u);
const todosModulos = u => salvar(u, { modulo: 5, aba: 'aula', feitos: [1, 2, 3, 4, 5], tempo: 600, quando: Date.now() });

test('retoma de onde parou e nunca desfaz módulo concluído', async () => {
  await salvar(ana, { modulo: 2, aba: '2a', feitos: [1], tempo: 90, quando: 1000 });
  let d = await tst.consultar({ curso: 'nr6' }, ana);
  assert.equal(d.andamento.modulo, 2); assert.equal(d.andamento.aba, '2a'); assert.deepEqual(d.andamento.feitos, [1]);
  await salvar(ana, { modulo: 1, aba: 'aula', feitos: [], tempo: 10, quando: 500 });   // envio atrasado (offline) não volta a posição
  d = await tst.consultar({ curso: 'nr6' }, ana);
  assert.equal(d.andamento.modulo, 2); assert.deepEqual(d.andamento.feitos, [1]); assert.equal(d.andamento.tempo, 90);
  assert.equal(d.resumo.estado, 'andamento');
  assert.equal((await tst.consultar({ curso: 'nr6' }, beto)).resumo.estado, 'nao-iniciado');
});

test('a avaliação só abre com os 5 módulos e o gabarito não vai para o navegador', async () => {
  await assert.rejects(() => tst.acao({ acao: 'prova-iniciar', curso: 'nr6' }, ana), /5 módulos/);
  await todosModulos(ana);
  const r = await tst.acao({ acao: 'prova-iniciar', curso: 'nr6' }, ana);
  assert.equal(r.perguntas.length, 10);
  assert.ok(!JSON.stringify(r).includes('"c":') && !JSON.stringify(r).includes('Mesmo com uso correto'));   // sem resposta certa nem explicação antes de responder
});

test('reprovado não ganha certificado e pode refazer; aprovado conclui com código', async () => {
  // Ana erra tudo
  for (let q = 0; q < 10; q++) {
    const certa = nr6.prova[q].c, errada = (certa + 1) % nr6.prova[q].o.length;
    const r = await tst.acao({ acao: 'responder', curso: 'nr6', q, i: errada }, ana);
    assert.equal(r.ok, false); assert.equal(r.certa, certa);
    if (q === 9) { assert.equal(r.resultado.pct, 0); assert.equal(r.resultado.aprovado, false); }
  }
  let d = await tst.consultar({ curso: 'nr6' }, ana);
  assert.equal(d.resumo.estado, 'reprovado');
  await assert.rejects(() => tst.consultar({ visao: 'certificado', curso: 'nr6' }, ana), /ainda não concluiu/);
  // refaz: reinicia a prova, acerta 7 de 10 (70% = nota mínima)
  const nova = await tst.acao({ acao: 'prova-iniciar', curso: 'nr6' }, ana);
  assert.equal(nova.prova.respondidas.length, 0);
  let fim;
  for (let q = 0; q < 10; q++) fim = await tst.acao({ acao: 'responder', curso: 'nr6', q, i: q < 7 ? nr6.prova[q].c : (nr6.prova[q].c + 1) % 3 }, ana);
  assert.equal(fim.resultado.pct, 70); assert.equal(fim.resultado.aprovado, true); assert.match(fim.resultado.codigo, /^TST-NR6-[0-9A-F]{8}$/);
  d = await tst.consultar({ curso: 'nr6' }, ana);
  assert.equal(d.resumo.estado, 'concluido'); assert.equal(d.resumo.tentativas, 2); assert.equal(d.resumo.aproveitamento, 70);
  const c = await tst.consultar({ visao: 'certificado', curso: 'nr6' }, ana);
  assert.equal(c.nome, 'Ana Souza'); assert.equal(c.pct, 70); assert.equal(c.codigo, fim.resultado.codigo);
});

test('responder duas vezes a mesma questão não muda o resultado (reenvio após queda de internet)', async () => {
  await todosModulos(beto);
  await tst.acao({ acao: 'prova-iniciar', curso: 'nr6' }, beto);
  const certa = nr6.prova[0].c, errada = (certa + 1) % 3;
  const a = await tst.acao({ acao: 'responder', curso: 'nr6', q: 0, i: errada }, beto);
  const b = await tst.acao({ acao: 'responder', curso: 'nr6', q: 0, i: certa }, beto);   // tentativa de "corrigir" depois de ver o gabarito
  assert.equal(a.ok, false); assert.equal(b.ok, false);
  await assert.rejects(() => tst.acao({ acao: 'responder', curso: 'nr6', q: 3, i: 0 }, beto), /ordem/);
  // retomar: a prova volta com a questão 1 respondida
  const r = await tst.acao({ acao: 'prova-iniciar', curso: 'nr6' }, beto);
  assert.equal(r.prova.respondidas.length, 1);
});

test('só o moderador vê o dashboard, os relatórios e os certificados dos outros', async () => {
  await assert.rejects(() => tst.consultar({ visao: 'moderador', curso: 'nr6' }, ana), e => e.status === 403);
  await assert.rejects(() => tst.consultar({ visao: 'usuario', curso: 'nr6', login: 'beto' }, ana), e => e.status === 403);
  await assert.rejects(() => tst.consultar({ visao: 'certificado', curso: 'nr6', login: 'ana' }, beto), e => e.status === 403);
  const dash = await tst.consultar({ visao: 'moderador', curso: 'nr6' }, carla);
  const por = Object.fromEntries(dash.linhas.map(l => [l.login, l]));
  assert.equal(por.ana.estado, 'concluido'); assert.equal(por.ana.aproveitamento, 70); assert.equal(por.beto.estado, 'andamento'); assert.equal(por.carla.estado, 'nao-iniciado');
  assert.ok(!por.dora);   // sem acesso ao TST não entra na lista
  assert.equal(dash.kpi.pessoas, 3); assert.equal(dash.kpi.concluidos, 1); assert.equal(dash.kpi.media, 70);
  const rel = await tst.consultar({ visao: 'usuario', curso: 'nr6', login: 'ana' }, carla);
  assert.equal(rel.tentativas.length, 2); assert.equal(rel.modulos.filter(m => m.feito).length, 5);
  const cert = await tst.consultar({ visao: 'certificado', curso: 'nr6', login: 'ana' }, carla);
  assert.equal(cert.nome, 'Ana Souza');
  assert.equal((await tst.consultar({}, ana)).moderador, false); assert.equal((await tst.consultar({}, carla)).moderador, true);
  assert.equal(tst.ehModerador({ papel: 'admin', modulos: ['*'] }), true);
});

test('só o CTA Administrador concede a permissão de moderador do TST', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'auth.js'), 'utf8');
  assert.match(src, /soAdmin = m => .*tst-moderador/);
});
