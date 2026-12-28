// Escolha de modelo do Gemini: só modelos da lista da chave, 404 e modelo pendurado caem para o próximo, e o diagnóstico mostra cada modelo
const test = require('node:test');
const assert = require('node:assert');
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
process.env.GOOGLE_API_KEY = 'AIzaCHAVE-DE-TESTE'; process.env.API_INTERVALO_GOOGLE_MS = '1'; process.env.GOOGLE_TEMPO_MS = '150';
delete process.env.GEMINI_MODEL; delete process.env.GOOGLE_MODELO_TEXTO; delete process.env.IA_PROVEDOR;
const google = require('../lib/google');
const fetchOriginal = global.fetch;
const chamados = [], vivo = setInterval(() => {}, 50);   // AbortSignal.timeout não segura o processo vivo
let modelos = [], comportamento = {};
global.fetch = async (url, op = {}) => {
  url = String(url);
  if (/\/models\?/.test(url)) return { ok: true, status: 200, json: async () => ({ models: modelos }) };
  const m = /models\/([^:]+):generateContent/.exec(url)[1]; chamados.push(m);
  const how = comportamento[m] || 'ok';
  if (how === 'pendurado') return new Promise((_, rej) => op.signal.addEventListener('abort', () => rej(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }))));
  if (how === '404') return { ok: false, status: 404, text: async () => JSON.stringify({ error: { status: 'NOT_FOUND', message: 'models/' + m + ' is not found' } }) };
  return { ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok de ' + m }] } }] }) };
};
test.after(() => { global.fetch = fetchOriginal; clearInterval(vivo); });
const M = (nome, metodos = ['generateContent']) => ({ name: 'models/' + nome, supportedGenerationMethods: metodos });
const conv = () => google.conversar({ sistema: 's', mensagens: [{ role: 'user', content: 'oi' }] });

test('404 e modelo pendurado caem para um modelo válido; modelo fora da lista nunca é chamado', async () => {
  modelos = [M('gemini-3.8-flash'), M('gemini-2.5-flash'), M('gemini-2.0-flash'), M('gemini-2.5-flash-lite', ['embedContent']), M('gemini-embedding-001', ['embedContent'])];
  comportamento = { 'gemini-2.5-flash': '404', 'gemini-3.8-flash': 'pendurado' };
  const r = await conv();
  assert.equal(r.modelo, 'gemini-2.0-flash'); assert.match(r.texto, /ok de gemini-2.0-flash/);
  assert.deepEqual(chamados, ['gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-2.0-flash']);
  assert.ok(!chamados.includes('gemini-2.5-flash-lite') && !chamados.includes('gemini-embedding-001'));
});
test('depois disso as próximas perguntas vão direto ao modelo que funciona', async () => {
  chamados.length = 0; const r = await conv();
  assert.equal(r.modelo, 'gemini-2.0-flash'); assert.deepEqual(chamados, ['gemini-2.0-flash']);
});
test('diagnóstico testa cada modelo e mostra o que respondeu', async () => {
  const d = await google.diagnostico();
  assert.ok(d.teste); assert.ok(d.candidatos.length >= 3);
  assert.equal(d.candidatos.find(x => x.modelo === 'gemini-2.5-flash').ok, false);
  assert.equal(d.candidatos.find(x => x.modelo === 'gemini-2.0-flash').ok, true);
});
test('chave sem nenhum modelo de texto utilizável: erro claro', async () => {
  modelos = [M('gemini-embedding-001', ['embedContent'])]; comportamento = {};
  await google.diagnostico();   // renova a lista da conta
  const d = await google.diagnostico();
  assert.match(d.erroTeste, /nenhum modelo de texto válido/);
  await assert.rejects(() => conv(), /nenhum modelo de texto válido/);
});
