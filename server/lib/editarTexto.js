// Edita um arquivo de texto com a OpenAI: recebe o conteúdo e o pedido e devolve o texto completo já editado.
// O arquivo em si é aberto e substituído no aparelho do usuário (o servidor só vê o texto, não guarda nada).
const LIMITE = 200000; // caracteres
const MODELOS = [process.env.OPENAI_MODELO_TEXTO, 'gpt-5-mini', 'gpt-4.1-mini', 'gpt-4o-mini'].filter(Boolean);

const SISTEMA = `Você edita arquivos de texto a pedido do usuário (técnicos de climatização da Arpol, em português do Brasil).
Aplique EXATAMENTE o pedido ao arquivo e devolva SOMENTE o conteúdo completo do arquivo editado:
- sem comentários, explicações, títulos extras ou cercas de código (\`\`\`);
- preserve tudo o que o pedido não manda mudar: estrutura, ordem, quebras de linha, separadores, formatação e codificação de listas/tabelas;
- se o arquivo for CSV, JSON, HTML, XML ou código, mantenha o formato válido;
- se o pedido não fizer sentido para este arquivo, devolva o arquivo sem mudanças.`;

async function editarTexto({ nome = '', texto = '', pedido = '' }) {
  const chave = process.env.OPENAI_API_KEY;
  if (!chave && !require('./google').usar()) throw new Error('a edição de arquivos precisa da GOOGLE_API_KEY (ou OPENAI_API_KEY) no servidor.');
const { antesDaApi } = require('./pausa');
  texto = String(texto); pedido = String(pedido || '').trim();
  if (!pedido) throw new Error('Diga o que fazer no arquivo (ex.: "corrija a ortografia").');
  if (!texto.trim()) throw new Error('O arquivo está vazio.');
  if (texto.length > LIMITE) throw new Error(`Arquivo grande demais (${Math.round(texto.length / 1000)} mil caracteres). O limite é ${LIMITE / 1000} mil.`);
  const mensagens = [
    { role: 'system', content: SISTEMA },
    { role: 'user', content: `PEDIDO: ${pedido.slice(0, 4000)}\n\nARQUIVO: ${String(nome).slice(0, 200)}\n<<<INICIO_DO_ARQUIVO>>>\n${texto}\n<<<FIM_DO_ARQUIVO>>>` },
  ];
  if (require('./google').usar()) {
    let { texto: saida, modelo } = await require('./google').gerarTexto({ sistema: SISTEMA, usuario: mensagens[1].content });
    saida = saida.replace(/^\s*<<<INICIO_DO_ARQUIVO>>>\n?/, '').replace(/\n?<<<FIM_DO_ARQUIVO>>>\s*$/, '');
    const cerca = /^\s*```[\w-]*\n([\s\S]*?)\n```\s*$/.exec(saida);
    if (cerca && !/^\s*```/.test(texto)) saida = cerca[1];
    if (!saida.trim()) throw new Error('o Google devolveu um texto vazio.');
    return { texto: saida, modelo };
  }
  let ultimoErro;
  for (const model of MODELOS) {
    await antesDaApi('openai');   // pausa antes da chamada da API
    const r = await fetch((process.env.OPENAI_BASE_URL || 'https://api.openai.com') + '/v1/chat/completions', {
      method: 'POST', headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages: mensagens }),
    });
    const corpo = await r.text();
    if (!r.ok) {
      if (r.status === 401) throw new Error('a chave da OpenAI no servidor é inválida (OPENAI_API_KEY no Render).');
      if (/insufficient_quota|billing|credits/i.test(corpo)) throw new Error('a conta da OpenAI está sem créditos (platform.openai.com → Billing).');
      // modelo indisponível nesta conta: tenta o próximo
      if (r.status === 404 || /model/i.test(corpo) && r.status === 400) { ultimoErro = new Error(`modelo ${model} indisponível`); continue; }
      throw new Error(`a OpenAI recusou o pedido (${r.status}).`);
    }
    const j = JSON.parse(corpo), c = (j.choices || [])[0] || {};
    if (c.finish_reason === 'length') throw new Error('o arquivo editado ficou grande demais para uma resposta. Divida o arquivo em partes menores.');
    let saida = String((c.message || {}).content || '');
    saida = saida.replace(/^\s*<<<INICIO_DO_ARQUIVO>>>\n?/, '').replace(/\n?<<<FIM_DO_ARQUIVO>>>\s*$/, '');
    const cerca = /^\s*```[\w-]*\n([\s\S]*?)\n```\s*$/.exec(saida);
    if (cerca && !/^\s*```/.test(texto)) saida = cerca[1];
    if (!saida.trim()) throw new Error('a OpenAI devolveu um texto vazio.');
    return { texto: saida, modelo: model };
  }
  throw ultimoErro || new Error('nenhum modelo da OpenAI disponível.');
}

// pedido à OpenAI que devolve JSON (edição de campos do CTA: projetos, avisos, crachá)
async function iaJson(sistema, usuario) {
  if (require('./google').usar()) {
    const { texto } = await require('./google').gerarTexto({ sistema, usuario, json: true });
    try { return JSON.parse(texto.replace(/^\s*```(json)?\s*|\s*```\s*$/g, '')); } catch { throw new Error('a IA devolveu uma resposta fora do formato.'); }
  }
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new Error('a edição com IA precisa da GOOGLE_API_KEY (ou OPENAI_API_KEY) no servidor.');
  let ultimoErro;
  for (const model of MODELOS) {
    await antesDaApi('openai');   // pausa antes da chamada da API
    const r = await fetch((process.env.OPENAI_BASE_URL || 'https://api.openai.com') + '/v1/chat/completions', {
      method: 'POST', headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }] }),
    });
    const corpo = await r.text();
    if (!r.ok) {
      if (r.status === 401) throw new Error('a chave da OpenAI no servidor é inválida.');
      if (/insufficient_quota|billing|credits/i.test(corpo)) throw new Error('a conta da OpenAI está sem créditos.');
      if (r.status === 404 || /model/i.test(corpo) && r.status === 400) { ultimoErro = new Error(`modelo ${model} indisponível`); continue; }
      throw new Error(`a OpenAI recusou o pedido (${r.status}).`);
    }
    const c = (JSON.parse(corpo).choices || [])[0] || {};
    if (c.finish_reason === 'length') throw new Error('a resposta da IA ficou grande demais; peça uma alteração menor.');
    try { return JSON.parse(String((c.message || {}).content || '{}')); } catch { throw new Error('a IA devolveu uma resposta fora do formato.'); }
  }
  throw ultimoErro || new Error('nenhum modelo da OpenAI disponível.');
}

module.exports = { editarTexto, iaJson, LIMITE };
