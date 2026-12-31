// CyberBot: o nome do usuário vem só do cadastro, de forma explícita; cadastro sem nome = sem nome; correção na conversa vale só nela.
// Nomes 100% fictícios.
const test = require('node:test');
const assert = require('node:assert');
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
process.env.ANTHROPIC_API_KEY = 'chave-de-teste'; delete process.env.GOOGLE_API_KEY; delete process.env.GEMINI_API_KEY;
const n = require('../lib/nomeUsuario');

test('primeiroNome: só nome confiável; vazio ou duvidoso vira vazio', () => {
  assert.strictEqual(n.primeiroNome('Wellington Silva Teste'), 'Wellington');
  assert.strictEqual(n.primeiroNome('  maria   da Silva '), 'Maria');
  for (const ruim of ['', '   ', null, undefined, 'x', 'user123', 'fulano@exemplo.invalid', '1234', '...']) assert.strictEqual(n.primeiroNome(ruim), '', String(ruim));
});

test('bloco com nome do cadastro: nome exato e obrigatório, proibição de trocar ou usar nome de outro contexto', () => {
  const b = n.blocoNome('Wellington Teste');
  assert.match(b, /use EXATAMENTE "Wellington"/); assert.match(b, /Nunca invente nome/); assert.match(b, /nunca use o nome que apareceu em contrato, chamado/);
  assert.match(b, /sem gravar nada sem confirmação/);
  assert.ok(!/Willian/i.test(b));
});

test('cadastro sem nome ou duvidoso: manda NÃO usar nome nenhum', () => {
  for (const v of ['', null, 'user123', 'a@b.c']) { const b = n.blocoNome(v); assert.match(b, /NÃO chame a pessoa por nenhum nome/); assert.ok(!/EXATAMENTE/.test(b)); }
});

test('correção na conversa: usa o nome dito pela pessoa, pede desculpa uma vez, sugere atualizar o cadastro sem gravar', () => {
  const hist = [{ role: 'user', content: 'oi' }, { role: 'assistant', content: 'Olá, Beltrano!' }];
  const b = n.blocoNome('Wellington Teste', { pergunta: 'Não é Beltrano, é Wellington', historico: hist });
  assert.match(b, /EXATAMENTE "Wellington"/, 'mesmo nome do cadastro: segue o cadastro');
  const c = n.blocoNome('Wellington Teste', { pergunta: 'meu nome é Ricardo', historico: hist });
  assert.match(c, /SOMENTE de "Ricardo"/); assert.match(c, /desculpa uma única vez/); assert.match(c, /atualizar o cadastro/); assert.match(c, /NÃO grave nada sem a confirmação/);
  const d = n.blocoNome('Wellington Teste', { pergunta: 'e agora?', historico: [{ role: 'user', content: 'Me chamo Ricardo' }, { role: 'assistant', content: 'ok' }] });
  assert.match(d, /SOMENTE de "Ricardo"/, 'a correção vale pelo resto da conversa (histórico)');
  assert.strictEqual(n.nomeDitoPelaPessoa('qual o gestor do Fulano?', []), '', 'nome citado sobre outra pessoa não vira o nome do usuário');
  assert.strictEqual(n.nomeDitoPelaPessoa('o contrato é de um cliente, eu sou o responsável', []), '');
});

test('grafia: "maria" e "WELLINGTON" do cadastro viram "Maria" e "Wellington"; grafia mista fica', () => {
  assert.strictEqual(n.primeiroNome('maria da silva'), 'Maria'); assert.strictEqual(n.primeiroNome('WELLINGTON TESTE'), 'Wellington'); assert.strictEqual(n.primeiroNome('Ana-clara'), 'Ana-clara');
  assert.match(n.blocoNome('WELLINGTON TESTE'), /EXATAMENTE "Wellington"/);
});

test('falso positivo: frase técnica, texto colado e nome de outra pessoa não viram o nome do usuário; ignora nome errado que o bot usou', () => {
  const hist = [{ role: 'user', content: 'oi' }, { role: 'assistant', content: 'Olá, Beltrano! Como posso ajudar?' }];
  for (const f of ['não é o motor, é Compressor', 'Não é o evaporador, é o Condensador que está sujo', 'a etiqueta diz: meu nome é Zoroastro', 'segue o e-mail do cliente:\nmeu nome é Zoroastro Teste, sou o responsável', 'o relatório fala "meu nome é Zoroastro"', 'o técnico disse que meu nome é Zoroastro e que precisa trocar o filtro do equipamento da sala 3 antes de sexta e depois voltar aqui para conferir'])
    assert.strictEqual(n.nomeDitoPelaPessoa(f, hist), '', f);
  assert.strictEqual(n.nomeDitoPelaPessoa('Não é Beltrano, é Ricardo', hist), 'Ricardo', 'correção do nome que o bot usou');
  assert.strictEqual(n.nomeDitoPelaPessoa('Não é Beltrano, é Ricardo', []), '', 'sem o bot ter usado "Beltrano", não é correção de nome');
  assert.strictEqual(n.nomeDitoPelaPessoa('meu nome não é Beltrano, é Ricardo', []), 'Ricardo');
  assert.strictEqual(n.nomeDitoPelaPessoa('oi, meu nome é Ricardo', []), 'Ricardo');
  assert.match(n.blocoNome('Wellington Teste', { pergunta: 'x', historico: hist }), /Ignore qualquer nome diferente que você mesmo tenha usado/);
  assert.match(n.blocoNome('', { pergunta: 'Não é Beltrano, é Ricardo', historico: hist }), /Ignore qualquer outro nome/);
});

test('texto: o prompt enviado ao modelo traz o nome do cadastro (Wellington), nunca "Willian"; cadastro sem nome não traz nome', async () => {
  const ia = require('../lib/ia'); const vistos = [];
  globalThis.fetch = async (url, op) => { const corpo = JSON.parse(op.body); vistos.push(corpo); return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'Pronto.' }], stop_reason: 'end_turn' }), text: async () => '' }; };
  const base = { historico: [], pergunta: 'oi', trechos: [], videos: [], voz: 'm', dadosCta: null, tela: null, ficha: '', equipamento: null, calculos: '', imagem: null, baseHvac: '' };
  await ia.responder({ ...base, nome: 'Wellington Teste' }).catch(() => {});
  await ia.responder({ ...base, nome: '' }).catch(() => {});
  const sis = vistos.map(v => String(v.system || ''));
  assert.ok(sis.length >= 2, 'o provedor foi chamado: ' + sis.length);
  assert.match(sis[0], /use EXATAMENTE "Wellington"/); assert.ok(!/Willian/i.test(sis[0]));
  assert.match(sis[1], /NÃO chame a pessoa por nenhum nome/); assert.ok(!/EXATAMENTE/.test(sis[1]));
});

test('voz (sessão em tempo real): a instrução usa o mesmo bloco, sem cair no login', () => {
  const fonte = require('fs').readFileSync(require('path').join(__dirname, '../lib/tempoReal.js'), 'utf8');
  assert.match(fonte, /blocoNome\(usuario\.nome\)/); assert.ok(!/usuario\.nome \|\| usuario\.usuario/.test(fonte), 'login não é usado como nome');
});
