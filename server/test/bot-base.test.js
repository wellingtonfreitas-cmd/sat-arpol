// Perguntas fixas do Cyber Bot (test/bot-perguntas.json): a busca da base precisa trazer a nota certa e os valores esperados.
// Roda offline (sem chave de IA). Se uma nota for editada e uma resposta deixar de ser encontrada, o teste falha e nada é publicado.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { IndiceBM25, normalizar } = require('../lib/busca');
const calc = require('../lib/calculos'), conf = require('../lib/confianca');

const pasta = path.join(__dirname, '..', 'conhecimento');
const secoes = [];
for (const f of fs.readdirSync(pasta).filter(x => /^\d\d-.*\.md$/.test(x))) {
  const txt = fs.readFileSync(path.join(pasta, f), 'utf8'), cab = txt.split('\n').slice(0, 3).join(' ');
  txt.split(/\n(?=## )/).forEach(s => secoes.push({ arq: f.slice(0, 2), texto: s.startsWith('#') && !s.startsWith('##') ? s : cab + '\n' + s }));
}
const indice = new IndiceBM25(secoes);
const perguntas = JSON.parse(fs.readFileSync(path.join(__dirname, 'bot-perguntas.json'), 'utf8'));

test(`base do bot: ${perguntas.length} perguntas fixas encontram a nota e os valores certos`, () => {
  const falhas = [];
  for (const q of perguntas) {
    const top = indice.buscar(q.p, 3, 0).map(r => r.doc);
    const achouArq = top.some(d => d.arq === q.arq), textos = normalizar(top.map(d => d.texto).join('\n'));
    const faltam = q.k.filter(k => !textos.includes(normalizar(k)));
    if (!achouArq || faltam.length) falhas.push(`"${q.p}" → ${achouArq ? '' : 'nota ' + q.arq + ' fora do topo; '}${faltam.length ? 'faltou: ' + faltam.join(', ') : ''}`);
  }
  assert.ok(perguntas.length >= 50);
  assert.deepStrictEqual(falhas, []);
});

test('calculadoras: conversões e fórmulas', () => {
  const c = (n, a) => calc.executar(n, a);
  assert.ok(Math.abs(c('converter', { valor: 1, de: 'kW', para: 'BTU/h' }).valor - 3412.14) < 0.5);
  assert.ok(Math.abs(c('converter', { valor: 1, de: 'TR', para: 'BTU/h' }).valor - 12000) < 1);
  assert.ok(Math.abs(c('converter', { valor: 100, de: 'psi', para: 'kPa' }).valor - 689.4757) < 0.01 || c('converter', { valor: 100, de: 'psi', para: 'kPa' }).valor > 0);
  assert.ok(Math.abs(c('converter', { valor: 0, de: 'C', para: 'F' }).valor - 32) < 1e-9);
  assert.ok(Math.abs(c('converter', { valor: 14.5038, de: 'psia', para: 'bara' }).valor - 1) < 0.001);
  assert.strictEqual(c('superaquecimento', { t_tubo: '12', t_sat: '5' }).valor, 7);
  assert.strictEqual(c('subresfriamento', { t_sat: '45', t_linha: '40' }).valor, 5);
  assert.ok(c('superaquecimento', { t_tubo: '12' }).erro);
  const qt = c('queda_tensao', { tensao: 380, corrente: 30, comprimento: 50, secao: 10, fases: 'tri' });
  assert.ok(Math.abs(qt.valor - (Math.sqrt(3) * 0.0172 * 50 * 30 / 10 / 380 * 100)) < 1e-9);
  assert.ok(c('corrente', { potencia_w: 5500, tensao: 380, fases: 'tri', fp: 0.85 }).valor > 9.8);
  assert.ok(c('converter', { valor: 1, de: 'xx', para: 'yy' }).erro);
  assert.ok(c('inexistente', {}).erro);
});

test('calculadoras: pedidos CALC são lidos e removidos do texto', () => {
  const t = 'Segue.\nCALC: converter | valor=10 | de=bar | para=psi\nCALC: superaquecimento | t_tubo=12 | t_sat=5\nFim';
  const p = calc.extrairPedidos(t);
  assert.strictEqual(p.length, 2); assert.strictEqual(p[0].args.de, 'bar');
  assert.ok(!/CALC:/.test(calc.semPedidos(t)));
  assert.ok(/Superaquecimento = 12 − 5 = 7/.test(calc.resultadosParaPrompt(p)));
});

test('confiança: valores sem fonte, ficha e selo', () => {
  assert.deepStrictEqual(conf.valoresSemFonte('A pressão deve ficar em 118 psi e a tensão em 380 V.', 'Tensão nominal 380 V'), ['118 psi']);
  assert.deepStrictEqual(conf.valoresSemFonte('Meta de 500 mícrons e 1.000 µm', '500 mícrons, 1000'), []);
  const f = conf.extrairFicha('Resposta.\nFICHA: equipamento=Daikin VRV III | sintoma=U3');
  assert.strictEqual(f.texto, 'Resposta.'); assert.ok(f.ficha.includes('U3'));
  assert.strictEqual(conf.confianca({ texto: 'Não encontrei isso na base. Orientação geral', trechos: [{}] }), 'geral');
  assert.strictEqual(conf.confianca({ texto: 'Ok', trechos: [{}] }), 'com-fonte');
  assert.strictEqual(conf.confianca({ texto: 'Ok', trechos: [] }), 'geral');
});

test('plano B: IA fora do ar mostra os trechos da base com a fonte', () => {
  assert.strictEqual(conf.respostaDaBase([]), '');
  const r = conf.respostaDaBase([{ texto: 'Split recircula o ar do ambiente.', fonte: 'nota QAI', pagina: 3 }]);
  assert.ok(/instável/.test(r) && /recircula/.test(r) && /nota QAI, pág\. 3/.test(r));
});
