// Game do Active Mind: gravação do melhor resultado, validação dos números e ranking duplo
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-am-'));
process.env.SAT_DATA_DIR = tmp;
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;

const auth = require('../lib/auth');
fs.writeFileSync(path.join(tmp, 'usuarios.json'), JSON.stringify([
  { usuario: 'ana', nome: 'Ana', senha: auth.hashSenha('senha-ana-123'), papel: 'tecnico', nivel: 'tecnico', ativo: true, modulos: ['activemind'] },
  { usuario: 'beto', nome: 'Beto', senha: auth.hashSenha('senha-beto-123'), papel: 'tecnico', nivel: 'tecnico', ativo: true, modulos: ['activemind'] },
]));
const am = require('../lib/activemind');
const ana = { usuario: 'ana', nome: 'Ana', nivel: 'tecnico' }, beto = { usuario: 'beto', nome: 'Beto', nivel: 'tecnico' };
const pontuar = (u, d) => am.acao({ acao: 'pontuar', ...d }, u);

test('survival: guarda só o melhor e calcula a posição', async () => {
  let r = await pontuar(ana, { modo: 'survival', valor: 60, acertos: 4, total: 72, segundos: 40 });
  assert.equal(r.posicao, 1); assert.equal(r.novoRecorde, true);
  r = await pontuar(ana, { modo: 'survival', valor: 30, acertos: 2, total: 72, segundos: 30 });
  assert.equal(r.novoRecorde, false); assert.equal(r.melhor, 60);       // partida pior não derruba o recorde
  r = await pontuar(beto, { modo: 'survival', valor: 80, acertos: 5, total: 72, segundos: 50 });
  assert.equal(r.posicao, 1);
  const p = await am.painel(ana);
  assert.deepEqual(p.ranking.map(x => x.nome), ['Beto', 'Ana']);
  assert.equal(p.meus.survival.posicao, 2); assert.equal(p.meus.survival.melhor, 60);
});

test('avaliação: a nota é calculada no servidor e empate vence quem fez em menos tempo', async () => {
  await pontuar(ana, { modo: 'avaliacao', valor: 10, acertos: 7, total: 10, segundos: 120 });   // "valor" enviado é ignorado
  let r = await pontuar(beto, { modo: 'avaliacao', acertos: 7, total: 10, segundos: 90 });
  assert.equal(r.valor, 7); assert.equal(r.posicao, 1);
  const p = await am.painel(ana);
  assert.deepEqual(p.rankingAvaliacao.map(x => x.nome), ['Beto', 'Ana']);
  assert.equal(p.rankingAvaliacao[0].valor, 7);
});

test('avaliação: nota pela soma dos pontos (fácil 10, médio 15, difícil 20), de 0 a 10 com duas casas', async () => {
  const pn = { facil: [3, 3], medio: [4, 4], dificil: [1, 3] };      // 30 + 60 + 20 = 110 de 150
  let r = await pontuar(ana, { modo: 'avaliacao', acertos: 8, total: 10, segundos: 100, porNivel: pn });
  assert.equal(r.valor, 7.33);
  r = await pontuar(ana, { modo: 'avaliacao', acertos: 10, total: 10, segundos: 100, porNivel: { facil: [3, 3], medio: [4, 4], dificil: [3, 3] } });
  assert.equal(r.valor, 10);
  await assert.rejects(() => pontuar(ana, { modo: 'avaliacao', acertos: 9, total: 10, segundos: 100, porNivel: pn }), /inválido/);   // níveis não batem com os acertos
});

test('rejeita resultados impossíveis', async () => {
  const falha = d => assert.rejects(() => pontuar(ana, d), /inválido|incompat|curta|desconhecido/);
  await falha({ modo: 'xpto', acertos: 1, total: 10, segundos: 10 });
  await falha({ modo: 'survival', valor: 9999, acertos: 2, total: 72, segundos: 30 });     // pontos demais para 2 acertos
  await falha({ modo: 'survival', valor: 5, acertos: 2, total: 72, segundos: 30 });        // pontos de menos
  await falha({ modo: 'survival', valor: 10, acertos: 5, total: 3, segundos: 30 });        // mais acertos que questões
  await falha({ modo: 'survival', valor: 250, acertos: 10, total: 72, segundos: 3 });      // 10 acertos em 3 s
  await falha({ modo: 'avaliacao', acertos: 3, total: 3, segundos: 30 });                  // prova curta demais
  await falha({ modo: 'avaliacao', acertos: -1, total: 10, segundos: 30 });
});

test('cliente joga mas não entra no ranking', async () => {
  const antes = (await am.painel(ana)).ranking.length;
  const r = await pontuar({ usuario: 'cli', nome: 'Cliente', nivel: 'cliente' }, { modo: 'survival', valor: 100, acertos: 5, total: 72, segundos: 60 });
  assert.equal(r.ok, true);
  assert.equal((await am.painel(ana)).ranking.length, antes);
});

test('survival: aceita partida com o banco inteiro (mais de 500 perguntas)', async () => {
  const r = await pontuar(ana, { modo: 'survival', valor: 300, acertos: 20, total: 993, segundos: 120 });
  assert.equal(r.ok, true);
});

test('lançamento manual: grava uma vez, não derruba recorde maior e fica atrás no empate', async () => {
  await am.aplicarLancamentos(); await am.aplicarLancamentos();
  const d = await am.loja.ler();
  assert.equal(d.survival.lucas_f.melhor, 71); assert.equal(d.survival.lucas_f.manual, true); assert.equal(d.survival.lucas_f.partidas, 1);
});
