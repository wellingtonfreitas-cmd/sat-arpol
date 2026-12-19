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

test('depois de aprovado a pessoa não refaz a avaliação, mas continua vendo o curso e salvando as atividades', async () => {
  const antes = await tst.consultar({ curso: 'nr6' }, ana);
  assert.equal(antes.resumo.estado, 'concluido');
  const r = await tst.acao({ acao: 'prova-iniciar', curso: 'nr6' }, ana);
  assert.equal(r.concluido, true);
  await assert.rejects(() => tst.acao({ acao: 'responder', curso: 'nr6', q: 0, i: 0 }, ana), /Inicie a avaliação/);
  await tst.acao({ acao: 'salvar', curso: 'nr6', modulo: 2, aba: '2a', feitos: [1, 2], tempo: 5, quando: Date.now() }, ana);
  const depois = await tst.consultar({ curso: 'nr6' }, ana);
  assert.equal(depois.resumo.estado, 'concluido'); assert.equal(depois.resumo.tentativas, antes.resumo.tentativas); assert.equal(depois.resumo.aproveitamento, antes.resumo.aproveitamento);
  assert.equal(depois.resumo.codigo, antes.resumo.codigo);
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
  assert.match(src, /soAdmin = m => .*startsWith\('tst-'\)/);   // todas as marcas "tst-..." só o administrador concede
});

test('permissões por área: cadastro antigo vê treinamentos e certificados; marcas específicas limitam', async () => {
  assert.deepEqual(tst.permissoes(ana), { treinamentos: true, certificados: true, dashboard: false, relatorios: false, liberar: false, moderador: false });
  const so = tst.permissoes(U('x', 'X', ['tst', 'tst-dashboard']));
  assert.equal(so.dashboard, true); assert.equal(so.treinamentos, false); assert.equal(so.certificados, false);
  assert.equal(tst.permissoes(carla).liberar, true);
  const semTrein = U('y', 'Y', ['tst', 'tst-certificados']);
  await assert.rejects(() => tst.consultar({ curso: 'nr6' }, semTrein), /permissão/);
  await assert.rejects(() => tst.consultar({ visao: 'moderador', curso: 'nr6' }, ana), /permissão/);
  const d = await tst.consultar({}, semTrein); assert.equal(d.cursos.length, 0);   // sem certificado concluído, não há o que listar
});

test('liberar curso: só quem tem a permissão; marcados ganham o módulo e quem não foi marcado perde o curso', async () => {
  await assert.rejects(() => tst.acao({ acao: 'liberar', curso: 'nr6', restrito: true, usuarios: ['dora'] }, ana), /permissão/);
  const r = await tst.acao({ acao: 'liberar', curso: 'nr6', restrito: true, usuarios: ['dora', 'fantasma'] }, carla);
  assert.equal(r.liberados, 1); assert.equal(r.novos, 1);
  assert.ok(r.mantidos >= 1);   // Ana e Beto já tinham começado: não perdem o acesso no meio
  const dora = (await auth.listarPublico()).find(u => u.usuario === 'dora');
  assert.ok(dora.modulos.includes('tst'), 'Dora ganha o módulo TST automaticamente');
  const doraU = U('dora', 'Dora', dora.modulos);
  assert.equal((await tst.consultar({}, doraU)).cursos.length, 1);
  const lib = await tst.consultar({ visao: 'liberacao', curso: 'nr6' }, carla);
  assert.equal(lib.restrito, true); assert.equal(lib.pessoas.find(p => p.login === 'dora').liberado, true);
  const dash = await tst.consultar({ visao: 'moderador', curso: 'nr6' }, carla);
  assert.ok(dash.linhas.some(l => l.login === 'dora'));
  const novo = U('erik', 'Erik', ['tst']);
  assert.equal((await tst.consultar({}, novo)).cursos.length, 0);
  await assert.rejects(() => tst.consultar({ curso: 'nr6' }, novo), /liberado/);
  await assert.rejects(() => tst.acao({ acao: 'salvar', curso: 'nr6', modulo: 1, feitos: [1] }, novo), /liberado/);
  await tst.acao({ acao: 'liberar', curso: 'nr6', restrito: false, usuarios: [] }, carla);
  assert.equal((await tst.consultar({}, novo)).cursos.length, 1);
});

test('avisos: quem recebe o curso é avisado; ao concluir o aviso vai só ao moderador', async () => {
  const avisos = require('../lib/avisos');
  const pend = async u => (await avisos.pendentes(u)).itens.filter(a => a.tipo === 'tst');
  // Dora foi liberada no teste anterior: tem o alerta do curso e ele aponta o módulo tst
  const dora = (await auth.listarPublico()).find(u => u.usuario === 'dora');
  const a = await pend(U('dora', 'Dora', dora.modulos));
  assert.equal(a.length, 1); assert.equal(a[0].modulo, 'tst'); assert.match(a[0].titulo, /liberado/i);
  assert.equal((await pend(ana)).length, 0, 'quem não foi marcado não recebe aviso');
  // Dora conclui: o aviso de conclusão vai só para Carla (moderadora)
  const doraU = U('dora', 'Dora', dora.modulos);
  await salvar(doraU, { modulo: 5, aba: 'aula', feitos: [1, 2, 3, 4, 5], tempo: 600, quando: Date.now() });
  await tst.acao({ acao: 'prova-iniciar', curso: 'nr6' }, doraU);
  for (let q = 0; q < nr6.prova.length; q++) await tst.acao({ acao: 'responder', curso: 'nr6', q, i: nr6.prova[q].c }, doraU);
  await new Promise(r => setTimeout(r, 50));
  const m = await pend(carla); assert.ok(m.some(x => /concluiu/.test(x.titulo) && /Dora/.test(x.titulo)));
  assert.equal((await pend(ana)).some(x => /concluiu/.test(x.titulo)), false);
});
