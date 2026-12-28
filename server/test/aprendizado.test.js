const test = require('node:test');
const assert = require('node:assert');
const ap = require('../lib/aprendizado');

function deps({ extrair, validar, recentes = [] }) {
  const gravado = { casos: [], aprovados: [] };
  return { gravado, d: {
    db: { ativo: true, selecionar: async () => recentes, inserir: async (t, l) => { gravado.casos.push(l[0]); return [{ id: 1, ...l[0] }]; } },
    baseDados: { aprovarCaso: async (c, m) => gravado.aprovados.push([c, m]) },
    ia: { usar: () => true, gerarTexto: async o => ({ texto: JSON.stringify(/validador/.test(o.sistema) ? validar : extrair) }) },
  } };
}
const MSG = 'Resolvi: a split Springer não gelava, era o capacitor de partida do compressor com 40% de perda, troquei e voltou a gelar';
const EXT = { conhecimento: true, marca: 'Springer', modelo: '', equipamento: 'split', problema: 'split não gelava, compressor sem partir direito', causa: 'capacitor de partida com perda de 40%', solucao: 'troquei o capacitor de partida e o equipamento voltou a gelar' };

test('caso coerente e validado entra na base sozinho', async () => {
  const { gravado, d } = deps({ extrair: EXT, validar: { veredito: 'aprovar', motivo: 'ok' } });
  const r = await ap.aprender({ usuario: 't1', mensagem: MSG }, d);
  assert.equal(r.acao, 'gravado');
  assert.equal(gravado.aprovados[0][1], ap.MARCADOR);
});
test('dúvida do validador manda para o moderador', async () => {
  const { gravado, d } = deps({ extrair: EXT, validar: { veredito: 'revisar', motivo: 'contradiz a base' } });
  const r = await ap.aprender({ usuario: 't2', mensagem: MSG }, d);
  assert.equal(r.acao, 'fila'); assert.equal(gravado.aprovados.length, 0); assert.equal(gravado.casos.length, 1);
});
test('solução com bypass nunca entra sozinha', async () => {
  const { gravado, d } = deps({ extrair: { ...EXT, solucao: 'fiz bypass do pressostato e voltou a funcionar' }, validar: { veredito: 'aprovar', motivo: 'ok' } });
  const r = await ap.aprender({ usuario: 't3', mensagem: 'Resolvi: fiz bypass do pressostato e voltou a funcionar, era o split da loja' }, d);
  assert.equal(r.acao, 'fila'); assert.equal(gravado.aprovados.length, 0);
});
test('dado pessoal é removido e o caso vai para revisão', async () => {
  const { gravado, d } = deps({ extrair: { ...EXT, problema: 'cliente 123.456.789-09 reclamou que o split não gelava' }, validar: { veredito: 'aprovar', motivo: 'ok' } });
  const r = await ap.aprender({ usuario: 't4', mensagem: MSG + ' cliente 123.456.789-09' }, d);
  assert.equal(r.acao, 'fila'); assert.ok(!/123\.456/.test(gravado.casos[0].problema));
});
test('sem sinal de resolução, repetido, rejeitado e inventado são descartados', async () => {
  let x = deps({ extrair: EXT, validar: { veredito: 'aprovar' } });
  assert.equal((await ap.aprender({ usuario: 't5', mensagem: 'qual a pressão do R-410A na sucção?' }, x.d)).acao, 'descartado');
  x = deps({ extrair: EXT, validar: { veredito: 'aprovar' }, recentes: [{ problema: EXT.problema, solucao: EXT.solucao }] });
  assert.equal((await ap.aprender({ usuario: 't6', mensagem: MSG }, x.d)).motivo, 'já existe caso parecido');
  x = deps({ extrair: EXT, validar: { veredito: 'rejeitar', motivo: 'genérico' } });
  assert.equal((await ap.aprender({ usuario: 't7', mensagem: MSG }, x.d)).acao, 'descartado');
  x = deps({ extrair: { ...EXT, problema: 'caldeira industrial vazando vapor pela válvula', solucao: 'substituí a gaxeta da válvula de segurança' }, validar: { veredito: 'aprovar' } });
  assert.equal((await ap.aprender({ usuario: 't8', mensagem: MSG }, x.d)).motivo, 'não confere com o que o técnico disse');
});
test('limite diário por usuário', async () => {
  const x = deps({ extrair: { conhecimento: false }, validar: {} });
  let ultimo; for (let i = 0; i < 17; i++) ultimo = await ap.aprender({ usuario: 'abusador', mensagem: MSG }, x.d);
  assert.equal(ultimo.motivo, 'limite diário');
});
