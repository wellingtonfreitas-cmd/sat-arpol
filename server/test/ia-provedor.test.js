// Provedor de IA do CyberBot em texto: Gemini principal, Anthropic reserva, ordem por variável, falha total devolve erro (o servidor mostra a base)
const test = require('node:test');
const assert = require('node:assert');
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
process.env.API_INTERVALO_ANTHROPIC_MS = '1';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
process.env.GOOGLE_API_KEY = 'chave-de-teste'; process.env.ANTHROPIC_API_KEY = 'chave-de-teste';
const google = require('../lib/google');
const ia = require('../lib/ia');
const P = { historico: [], pergunta: 'nível de CO2 nos ambientes?', trechos: [{ texto: 'x', arquivo: 'a.pdf' }], videos: [], voz: false, nome: '' };
const orig = { conversar: google.conversar, fetch: global.fetch, diagnostico: google.diagnostico };
const chamadas = [];
function simular({ gemini, anthropic }) {
  chamadas.length = 0;
  google.conversar = async () => { chamadas.push('gemini'); if (gemini instanceof Error) throw gemini; return { texto: gemini, web: [] }; };
  global.fetch = async () => { chamadas.push('anthropic'); if (anthropic instanceof Error) throw anthropic; return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: anthropic }] }), text: async () => '' }; };
}
test.afterEach(() => { google.diagnostico = orig.diagnostico; google.conversar = orig.conversar; global.fetch = orig.fetch; delete process.env.IA_PROVEDOR_PRINCIPAL; });

test('Gemini responde primeiro e a Anthropic nem é chamada', async () => {
  simular({ gemini: 'Resposta do Gemini (Fonte: a.pdf)', anthropic: 'Resposta Anthropic' });
  const r = await ia.responder(P);
  assert.match(r.texto, /Gemini/); assert.deepEqual(chamadas, ['gemini']);
});
test('Gemini falha (chave inválida/cota): cai para a Anthropic sem erro para o usuário', async () => {
  simular({ gemini: Object.assign(new Error('API key not valid'), { status: 400 }), anthropic: 'Resposta Anthropic' });
  const r = await ia.responder(P);
  assert.match(r.texto, /Anthropic/); assert.ok(chamadas.includes('gemini') && chamadas.includes('anthropic'));
});
test('IA_PROVEDOR_PRINCIPAL=anthropic inverte a ordem', async () => {
  process.env.IA_PROVEDOR_PRINCIPAL = 'anthropic';
  simular({ gemini: 'Resposta do Gemini', anthropic: 'Resposta Anthropic' });
  const r = await ia.responder(P);
  assert.match(r.texto, /Anthropic/); assert.deepEqual(chamadas, ['anthropic']);
});
test('os dois falham: devolve o erro do principal (o servidor responde com os trechos da base)', async () => {
  simular({ gemini: Object.assign(new Error('quota'), { status: 429, limite: true, diaria: true }), anthropic: new Error('sem créditos') });
  await assert.rejects(() => ia.responder(P), /cota diária gratuita/);
  assert.ok(ia.USO_IA.falhas >= 2);
});
test('demora demais: passa para a reserva', async () => {
  process.env.IA_TEMPO_MAX_MS = '50';
  simular({ gemini: 'x', anthropic: 'Resposta Anthropic' });
  google.conversar = () => new Promise(() => {});
  const r = await ia.responder(P); delete process.env.IA_TEMPO_MAX_MS;
  assert.match(r.texto, /Anthropic/);
});

test('"teste ia": mostra configuração e o erro real do Gemini, sem expor a chave', async () => {
  process.env.GOOGLE_API_KEY = 'AIzaSEGREDO-DE-TESTE-123';
  google.diagnostico = async () => ({ tipo: 'Gemini API (AI Studio)', erroLista: '', modelos: { texto: 'gemini-3-flash-preview', vetor: 'gemini-embedding-001' }, erroTeste: 'Google (gemini-3-flash-preview) respondeu 404: NOT_FOUND' });
  google.conversar = async ({ buscaWeb }) => { if (buscaWeb) throw Object.assign(new Error('o Google limitou o uso (cota diária).'), { status: 429 }); return { texto: 'ok', modelo: 'gemini-2.5-flash' }; };
  const t = await ia.testeIA();
  assert.match(t, /AI Studio "AIza…"/); assert.match(t, /respondeu 404/); assert.match(t, /COM pesquisa na internet: FALHOU.*429/); assert.match(t, /SEM pesquisa na internet: OK/);
  assert.ok(!t.includes('SEGREDO-DE-TESTE'));
});
