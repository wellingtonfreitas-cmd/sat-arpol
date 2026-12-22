// Teste de ponta a ponta do Cyber Bot com a IA de verdade (precisa de ANTHROPIC_API_KEY ou GOOGLE_API_KEY no ambiente).
// Uso: node tools/testar-bot.js        (roda as perguntas de test/bot-perguntas.json e confere os valores esperados na resposta)
// Mostra o que passou, o que falhou e o selo de confiança de cada resposta. Não grava nada no banco.
const fs = require('fs'), path = require('path');
const { responder } = require('../lib/ia'), base = require('../lib/conhecimento'), { normalizar } = require('../lib/busca');
(async () => {
  await base.carregar();
  const perguntas = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'test', 'bot-perguntas.json'), 'utf8'));
  let ok = 0; const falhas = [];
  for (const q of perguntas) {
    try {
      const trechos = base.buscarTrechos(q.p, 6);
      const r = await responder({ historico: [], pergunta: q.p, trechos, videos: [], nome: 'Teste', dadosCta: null });
      const txt = normalizar(r.texto), faltam = q.k.filter(k => !txt.includes(normalizar(k)));
      console.log(`${faltam.length ? '✗' : '✓'} [${r.confianca}] ${q.p}${faltam.length ? '  (faltou: ' + faltam.join(', ') + ')' : ''}`);
      faltam.length ? falhas.push(q.p) : ok++;
    } catch (e) { console.log('✗ ERRO', q.p, e.message); falhas.push(q.p); }
    await new Promise(r => setTimeout(r, 1500));
  }
  console.log(`\n${ok}/${perguntas.length} corretas`);
  process.exit(falhas.length ? 1 : 0);
})();
