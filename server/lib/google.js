// Google Gemini: texto, JSON, vetores da busca, transcrição, fala e a chave temporária da conversa por voz (Live).
// Liga sozinho quando existe GOOGLE_API_KEY no servidor (Render → Environment). Aceita a chave do Google AI Studio
// (Gemini API) e a do Vertex AI em modo express ("AQ."). Os nomes dos modelos são escolhidos pela lista que a
// própria conta oferece; dá para fixar com GOOGLE_MODELO_TEXTO, GOOGLE_MODELO_VOZ, GOOGLE_MODELO_FALA.
const { pausa, antesDaApi } = require('./pausa');
const GL = process.env.GOOGLE_GL_BASE || 'https://generativelanguage.googleapis.com/v1beta';
const VX = 'https://aiplatform.googleapis.com/v1/publishers/google/models';

const chave = () => (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || '').trim();
const ativo = () => !!chave();

// ---------- qual API a chave abre (Gemini API ou Vertex express) e quais modelos existem ----------
let CACHE = null;
async function conta() {
  if (CACHE && Date.now() - CACHE.em < 3600e3) return CACHE;
  if (!ativo()) throw new Error('falta a GOOGLE_API_KEY no servidor.');
  let modelos = [], tipo = 'gl', erro = '';
  try {
    let url = `${GL}/models?pageSize=1000`, todos = [];
    for (let i = 0; i < 5 && url; i++) {
      const r = await fetch(url, { headers: { 'x-goog-api-key': chave() } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { erro = `${r.status} ${(j.error && (j.error.status || j.error.message)) || ''}`.trim(); break; }
      todos.push(...(j.models || []));
      url = j.nextPageToken ? `${GL}/models?pageSize=1000&pageToken=${j.nextPageToken}` : '';
    }
    modelos = todos.map(m => ({ nome: String(m.name || '').replace(/^models\//, ''), metodos: m.supportedGenerationMethods || [] }));
  } catch (e) { erro = e.message; }
  if (!modelos.length) tipo = 'vertex';   // chave "AQ." do Vertex express: a lista da Gemini API recusa
  CACHE = { em: Date.now(), tipo, modelos, erroGl: erro };
  return CACHE;
}

// prioridade de cada uso; o primeiro que a conta tiver é o escolhido
const PREFERE = {
  // estável primeiro: modelos novos (3.x, preview) podem ficar pendurados sem responder; eles entram como reserva
  texto: [/^gemini-2\.5-flash$/, /^gemini-flash-latest$/, /^gemini-2\.0-flash$/, /^gemini-2\.5-flash/, /^gemini-3[.\d]*-flash$/, /^gemini-3[.\d]*-flash/, /^gemini-.*flash/],
  voz: [/^gemini-3[.\d]*-flash-live/, /live/, /native-audio/],
  fala: [/flash.*tts/, /tts/],
  vetor: [/^gemini-embedding-001$/, /embedding/],
  rapido: [/^gemini-[\d.]+-flash-lite$/, /flash-lite/],
};
const PADRAO = { rapido: 'gemini-2.5-flash-lite', texto: 'gemini-2.5-flash', voz: 'gemini-live-2.5-flash-native-audio', fala: 'gemini-2.5-flash-preview-tts', vetor: 'gemini-embedding-001' };
const FIXO = { rapido: 'GOOGLE_MODELO_RAPIDO', texto: 'GOOGLE_MODELO_TEXTO', voz: 'GOOGLE_MODELO_VOZ', fala: 'GOOGLE_MODELO_FALA', vetor: 'GOOGLE_MODELO_VETOR' };
async function modelo(uso) {
  if (process.env[FIXO[uso]]) return process.env[FIXO[uso]];
  if (uso === 'texto' && process.env.GEMINI_MODEL) return process.env.GEMINI_MODEL.trim();
  const c = await conta();
  const nomes = c.modelos.map(m => m.nome).filter(n => uso === 'rapido' ? !/(tts|live|image|audio|embedding)/.test(n) : uso === 'texto' ? !/(lite|tts|live|image|audio|embedding|vision|thinking-exp)/.test(n) : true);
  for (const rx of PREFERE[uso]) { const n = nomes.filter(x => rx.test(x)).sort().reverse()[0]; if (n) return n; }
  return PADRAO[uso];
}

const espera = pausa;   // setTimeout dentro de uma Promise (lib/pausa.js)
const ESGOTADO = new Map(), LOG429 = {};
// modelos de texto em ordem: o último que funcionou, o escolhido e os demais Flash que a conta enxerga (cada um tem cota própria).
// Só entram modelos da lista da conta que aceitam generateContent; modelo que deu 404 ou ficou pendurado fica de lado por um tempo.
const BOM = { texto: '' };
async function modelosTexto() {
  const pref = await modelo('texto');
  let c = null; try { c = await conta(); } catch {}
  const validos = c && c.modelos.length ? c.modelos.filter(m => /^gemini-/.test(m.nome) && (m.metodos || []).includes('generateContent') && !/(tts|live|image|audio|embedding|vision|thinking-exp|robotics|computer-use)/.test(m.nome)) : [];
  let lista;
  if (validos.length) {
    const nomes = validos.map(m => m.nome), ordem = [];
    for (const rx of PREFERE.texto) for (const n of nomes.filter(x => rx.test(x) && !/lite/.test(x)).sort().reverse()) ordem.push(n);
    for (const n of nomes.filter(x => /flash-lite/.test(x)).sort((a, b) => (/latest/.test(b) - /latest/.test(a)) || b.localeCompare(a))) ordem.push(n);   // reservas leves: o apelido -latest primeiro
    ordem.push(...nomes.filter(x => !ordem.includes(x)).sort().reverse());   // último recurso: qualquer Gemini de texto que a chave tenha
    lista = [...new Set([BOM.texto, process.env[FIXO.texto] || process.env.GEMINI_MODEL ? pref : '', ...ordem].filter(m => m && nomes.includes(m)))];
  } else if (c && c.modelos.length) lista = [];   // a lista da chave existe e não tem modelo de texto utilizável
  else lista = [...new Set([pref, PADRAO.texto, 'gemini-2.0-flash', 'gemini-flash-latest'])];   // chave sem lista (Vertex express): usa os nomes conhecidos
  const livres = lista.filter(m => !(ESGOTADO.get(m) > Date.now()));
  return (livres.length ? livres : lista).slice(0, 6);
}
// de vários erros (um por modelo), devolve o que explica de verdade: limite de cota (429) vem antes de "modelo não encontrado"
function erroPrincipal(erros) {
  const lim = erros.filter(e => e.limite && e.status === 429);
  if (lim.length) return Object.assign(lim[0], { diaria: lim.every(e => e.diaria) });
  return erros.find(e => e.status === 503) || erros[erros.length - 1] || new Error('nenhum modelo de texto válido na lista desta chave do Google.');
}
const LIMITE = { ate: 0 };   // depois de um 429, as escutas de "bot ativar" esperam 30 s antes de chamar de novo
async function chamar(model, metodo, corpo, tentativas = 1, tempo = 0) {
  for (let i = 1; ; i++) {
    try { return await chamarUma(model, metodo, corpo, tempo); }
    catch (e) { if (!e.limite || i >= tentativas) throw e; await espera(Math.min(60000, 8000 * 2 ** (i - 1))); }   // 8 s, 16 s, 32 s, 60 s…
  }
}
async function chamarUma(model, metodo, corpo, tempo = 0) {
  const c = await conta();
  const url = c.tipo === 'gl' ? `${GL}/models/${model}:${metodo}` : `${VX}/${model}:${metodo}?key=${encodeURIComponent(chave())}`;
  await antesDaApi('google');   // pausa antes da chamada, para respeitar o limite por minuto
  let r, txt;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(c.tipo === 'gl' ? { 'x-goog-api-key': chave() } : {}) }, body: JSON.stringify(corpo), ...(tempo ? { signal: AbortSignal.timeout(tempo) } : {}) });
    txt = await r.text();
  } catch (e) {
    if (!tempo || !/abort|timeout/i.test(`${e.name} ${e.message}`)) throw e;
    ESGOTADO.set(model, Date.now() + 30 * 60000);   // modelo pendurado: as próximas perguntas vão direto para o seguinte
    console.warn(`[CTA] Google ${model} não respondeu em ${Math.round(tempo / 1000)} s: deixando de lado por 30 min`);
    throw Object.assign(new Error(`Google (${model}) não respondeu em ${Math.round(tempo / 1000)} s`), { status: 504, limite: true, semResposta: true });
  }
  if (!r.ok) {
    let m = '', det = ''; try { const e = JSON.parse(txt).error; m = e.status || e.message; det = String(e.message || ''); } catch {}
    if (r.status === 404) ESGOTADO.set(model, Date.now() + 60 * 60000);   // modelo que a chave não alcança: não tenta de novo por 1 h
    if (r.status === 401 || r.status === 403) throw new Error(`a chave do Google foi recusada (${r.status} ${m}). Confira a GOOGLE_API_KEY e se a API Gemini/Vertex está ativada no projeto.`);
    if (r.status === 429) {
      LIMITE.ate = Date.now() + 30000;
      // cota do modelo esgotada: deixa esse modelo de lado por um tempo e usa outro (cada modelo tem a sua cota)
      const diaria = /per.?day|PerDay|daily/i.test(det);
      ESGOTADO.set(model, Date.now() + (diaria ? 60 : 2) * 60000);
      if (!LOG429[model] || Date.now() - LOG429[model] > 60000) { LOG429[model] = Date.now(); console.warn(`[CTA] Google 429 em ${model}: ${det.replace(/\s+/g, ' ').slice(0, 300)}`); }
      throw Object.assign(new Error(`o Google limitou o uso do modelo ${model} agora (cota${diaria ? ' diária' : ' por minuto'}).`), { limite: true, status: 429, diaria });
    }
    if (r.status >= 500) { ESGOTADO.set(model, Date.now() + 10 * 60000); console.warn(`[CTA] Google ${r.status} em ${model}: deixando de lado por 10 min`); }   // modelo instável: as próximas perguntas vão direto para o estável
    throw Object.assign(new Error(`Google (${model}) respondeu ${r.status}${m ? ': ' + String(m).slice(0, 160) : ''}`), { status: r.status, limite: r.status === 503 || r.status === 500 || r.status === 502 || r.status === 504 });
  }
  return JSON.parse(txt);
}
const textoDe = j => ((((j.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('');

// ---------- texto e JSON ----------
async function gerarTexto(opc) {
  // modelo mais novo ocupado (503) ou indisponível: tenta de novo e depois cai para um modelo estável
  const lista = await modelosTexto(), erros = [];
  for (const [i, m] of lista.entries()) {
    try { return await gerarTextoCom(m, opc, i === lista.length - 1 ? 2 : 1); }
    catch (e) { erros.push(e); if (!e.status || ![404, 400, 429, 500, 502, 503, 504].includes(e.status)) throw e; }
  }
  throw erroPrincipal(erros);
}
async function gerarTextoCom(model, { sistema = '', usuario = '', json = false, maxTokens, tempo = 0 }, tent = 1) {
  const j = await chamar(model, 'generateContent', {
    ...(sistema ? { systemInstruction: { parts: [{ text: sistema }] } } : {}),
    contents: [{ role: 'user', parts: [{ text: usuario }] }],
    generationConfig: { ...(json ? { responseMimeType: 'application/json' } : {}), ...(maxTokens ? { maxOutputTokens: maxTokens } : {}) },
  }, tent, tempo);
  const c = (j.candidates || [])[0] || {};
  if (c.finishReason === 'MAX_TOKENS') throw new Error('a resposta da IA ficou grande demais; peça algo menor ou divida o arquivo.');
  BOM.texto = model;
  return { texto: textoDe(j), modelo: model };
}

// ---------- conversa no formato da Anthropic (texto, fotos e PDFs) → Gemini ----------
// mensagens: [{ role: 'user'|'assistant', content: 'texto' | [{type:'text'|'image'|'document', ...}] }]
function partesDe(content) {
  if (typeof content === 'string') return [{ text: content }];
  return (Array.isArray(content) ? content : []).map(b => {
    if (!b || typeof b !== 'object') return null;
    if (b.type === 'text') return { text: String(b.text || '') };
    if ((b.type === 'image' || b.type === 'document') && b.source && b.source.type === 'base64')
      return { inlineData: { mimeType: b.source.media_type || (b.type === 'document' ? 'application/pdf' : 'image/jpeg'), data: b.source.data } };
    return null;
  }).filter(Boolean);
}
async function conversar({ sistema = '', mensagens = [], maxTokens, json = false, buscaWeb = false }) {
  const contents = mensagens.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: partesDe(m.content) })).filter(c => c.parts.length);
  const corpo = model => ({
    ...(sistema ? { systemInstruction: { parts: [{ text: sistema }] } } : {}),
    contents,
    ...(buscaWeb ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: { ...(json && !buscaWeb ? { responseMimeType: 'application/json' } : {}), ...(maxTokens ? { maxOutputTokens: maxTokens } : {}) },
  });
  const lista = await modelosTexto();
  let j, model; const erros = [], inicio = Date.now();
  for (const [i, m] of lista.entries()) {
    if (i && Date.now() - inicio > 60000) break;   // não passa de ~1 min trocando de modelo
    model = m;
    try { j = await chamar(m, 'generateContent', corpo(m), i === lista.length - 1 ? 2 : 1, Number(process.env.GOOGLE_TEMPO_MS) || (buscaWeb ? 30000 : 20000)); BOM.texto = m; break; }
    catch (e) {
      // sem a busca na internet (não liberada): tenta de novo sem ela
      if (buscaWeb && e.status === 400) return conversar({ sistema, mensagens, maxTokens, json });
      erros.push(e); if (!e.status || ![404, 400, 429, 500, 502, 503, 504].includes(e.status)) throw e;
    }
  }
  // a pesquisa na internet tem cota própria: se ela esgotou, responde sem a pesquisa (com a base do CTA) em vez de falhar
  if (!j && buscaWeb && erros.some(e => e.status === 429)) { console.warn('[CTA] sem pesquisa na internet (cota); respondendo só com a base'); return conversar({ sistema, mensagens, maxTokens, json }); }
  if (!j) throw erroPrincipal(erros);
  const c = (j.candidates || [])[0] || {};
  if (c.finishReason === 'MAX_TOKENS' && !textoDe(j)) throw new Error('a resposta da IA ficou grande demais; envie menos coisa por vez.');
  const web = ((c.groundingMetadata || {}).groundingChunks || []).map(g => g.web).filter(w => w && w.uri)
    .map(w => ({ arquivo: w.title || 'página da internet', tipo: 'web', link: w.uri }));
  return { texto: textoDe(j), web, modelo: model };
}

// ---------- vetores da busca (1536 números, o mesmo tamanho da coluna do banco) ----------
async function vetores(textos, tarefa = 'RETRIEVAL_DOCUMENT') {
  // lotes pequenos e novas tentativas: a cota gratuita do Google limita pedidos por minuto
  const model = await modelo('vetor'), c = await conta(), saida = [], tam = c.tipo === 'gl' ? 20 : 5, tent = textos.length > 1 ? 6 : 2;
  for (let i = 0; i < textos.length; i += tam) {
    const lote = textos.slice(i, i + tam).map(t => String(t).slice(0, 8000));
    if (i) await espera(1500);
    if (c.tipo === 'gl') {
      const j = await chamar(model, 'batchEmbedContents', { requests: lote.map(t => ({ model: `models/${model}`, content: { parts: [{ text: t }] }, taskType: tarefa, outputDimensionality: 1536 })) }, tent);
      for (const e of j.embeddings || []) saida.push(e.values);
    } else {
      const j = await chamar(model, 'predict', { instances: lote.map(t => ({ content: t, task_type: tarefa })), parameters: { outputDimensionality: 1536 } }, tent);
      for (const p of j.predictions || []) saida.push((p.embeddings || {}).values);
    }
  }
  return saida;
}

// ---------- transcrição (áudio → texto) ----------
async function transcrever(audio, tipo = 'audio/webm', dica = '', rapido = false) {
  if (rapido && Date.now() < LIMITE.ate) return '';
  const mime = String(tipo).split(';')[0].replace('audio/x-wav', 'audio/wav') || 'audio/webm';
  const corpo = { contents: [{ role: 'user', parts: [
    { inlineData: { mimeType: mime, data: Buffer.from(audio).toString('base64') } },
    { text: `Transcreva exatamente o que foi falado neste áudio, em português do Brasil. Responda só com o texto falado, sem comentários. Se não houver fala, responda vazio.${dica ? ' Palavras que podem aparecer: ' + dica : ''}` },
  ] }] };
  // escuta de ativação: um modelo só (rápido). Ditado/registro: tenta os modelos em ordem (cada um tem a sua cota)
  if (rapido) return textoDe(await chamar(await modelo('rapido'), 'generateContent', corpo)).trim().replace(/^["“]|["”]$/g, '');
  const lista = await modelosTexto(), erros = []; let j;
  for (const [i, model] of lista.entries()) {
    try { j = await chamar(model, 'generateContent', corpo, i === lista.length - 1 ? 2 : 1); break; }
    catch (e) { erros.push(e); if (!e.status || ![404, 400, 429, 500, 502, 503, 504].includes(e.status)) throw e; }
  }
  if (!j) {
    const e = erroPrincipal(erros);
    console.error('[CTA] transcrição falhou em todos os modelos:', erros.map(x => `${x.status || ''} ${String(x.message).slice(0, 80)}`).join(' | '));
    throw new Error(e.status === 429 ? (e.diaria ? 'a cota diária gratuita da IA do Google acabou (volta amanhã)' : 'limite por minuto da IA do Google; aguarde uns segundos')
      : e.status === 400 ? 'o Google não aceitou este áudio (formato)' : 'o serviço de transcrição está instável agora');
  }
  return textoDe(j).trim().replace(/^["“]|["”]$/g, '');
}
// transcrição de vídeo/áudio longo com o segundo de início de cada trecho
async function transcreverComTempo(audio, tipo = 'audio/mpeg', dica = '') {
  // tenta os modelos de texto em ordem (cada um tem a sua cota gratuita)
  const lista = await modelosTexto(), erros = []; let j;
  for (const [i, model] of lista.entries()) {
    try { j = await chamar(model, 'generateContent', corpoTranscricao(audio, tipo, dica), i === lista.length - 1 ? 2 : 1); break; }
    catch (e) { erros.push(e); if (!e.status || ![404, 400, 429, 500, 502, 503, 504].includes(e.status)) throw e; }
  }
  if (!j) throw erroPrincipal(erros);
  try { const d = JSON.parse(textoDe(j)); return { duration: d.duracao || 0, segments: d.segmentos || [], text: (d.segmentos || []).map(s => s.text).join(' ') }; }
  catch { const t = textoDe(j); return { duration: 0, segments: [{ start: 0, end: 0, text: t }], text: t }; }
}
function corpoTranscricao(audio, tipo, dica) {
  return {
    contents: [{ role: 'user', parts: [
      { inlineData: { mimeType: tipo, data: Buffer.from(audio).toString('base64') } },
      { text: `Transcreva o áudio em português do Brasil, em trechos de até ~1 minuto. Responda só JSON: {"duracao":segundos,"segmentos":[{"start":segundo_inicial,"end":segundo_final,"text":"fala"}]}.${dica ? ' Vocabulário: ' + dica : ''}` },
    ] }],
    generationConfig: { responseMimeType: 'application/json' },
  };
}

// ---------- fala (texto → voz) ----------
const wav = (pcm, taxa = 24000) => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(taxa, 24); h.writeUInt32LE(taxa * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};
async function falar(texto, feminina = false) {
  const model = await modelo('fala');
  const j = await chamar(model, 'generateContent', {
    contents: [{ role: 'user', parts: [{ text: `Fale em português do Brasil, tom formal, cortês e profissional, claro e confiante, sem gírias: ${String(texto).slice(0, 4000)}` }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: feminina ? (process.env.GOOGLE_VOZ_F || 'Kore') : (process.env.GOOGLE_VOZ_M || 'Charon') } } } },
  });
  const p = ((((j.candidates || [])[0] || {}).content || {}).parts || []).find(x => x.inlineData);
  if (!p) throw new Error('o Google não devolveu o áudio da fala.');
  const taxa = Number((/rate=(\d+)/.exec(p.inlineData.mimeType || '') || [])[1]) || 24000;
  return { audio: wav(Buffer.from(p.inlineData.data, 'base64'), taxa), tipo: 'audio/wav' };
}

// ---------- conversa por voz em tempo real (Gemini Live): chave temporária para o app ----------
async function tokenLive() {
  const c = await conta();
  if (c.tipo !== 'gl') throw new Error('a conversa por voz do Google precisa de uma chave da Gemini API (Google AI Studio). A chave atual é do Vertex AI.');
  const agora = Date.now();
  await antesDaApi('google');
  const r = await fetch(`${GL}/auth_tokens`, {
    method: 'POST', headers: { 'x-goog-api-key': chave(), 'content-type': 'application/json' },
    body: JSON.stringify({ uses: 1, expireTime: new Date(agora + 30 * 60e3).toISOString(), newSessionExpireTime: new Date(agora + 2 * 60e3).toISOString() }),
  });
  const txt = await r.text();
  if (!r.ok) {
    if (r.status === 429) throw new Error('o Google limitou a voz agora (429). Aguarde um pouco e tente de novo.');
    throw new Error(`o Google recusou a chave temporária da voz (${r.status}): ${txt.slice(0, 160)}`);
  }
  const j = JSON.parse(txt);
  return { token: j.name, modelo: await modelo('voz') };
}

// ferramentas do formato OpenAI → declarações do Gemini
const paraGemini = ferramentas => [{ functionDeclarations: ferramentas.map(f => ({ name: f.name, description: f.description, parameters: f.parameters })) }];

// diagnóstico (Configurações / teste da chave)
async function diagnostico() {
  CACHE = null;
  const c = await conta();
  const res = { tipo: c.tipo === 'gl' ? 'Gemini API (AI Studio)' : 'Vertex AI (modo express)', erroLista: c.erroGl || '', modelos: {} };
  for (const u of ['texto', 'voz', 'fala', 'vetor']) res.modelos[u] = await modelo(u);
  ESGOTADO.clear();
  const lista = await modelosTexto(); res.candidatos = [];
  if (!lista.length) res.erroTeste = 'nenhum modelo de texto válido na lista desta chave';
  await Promise.all(lista.map(async m => {
    const t0 = Date.now();
    try { const r = await gerarTextoCom(m, { usuario: 'Responda só: ok', tempo: 20000 }); res.candidatos.push({ modelo: m, ok: true, ms: Date.now() - t0, texto: r.texto.trim().slice(0, 12) }); }
    catch (e) { res.candidatos.push({ modelo: m, ok: false, ms: Date.now() - t0, erro: String(e.message).slice(0, 160) }); }
  }));
  res.candidatos.sort((a, b) => lista.indexOf(a.modelo) - lista.indexOf(b.modelo));
  const bom = res.candidatos.find(x => x.ok); if (bom) { res.teste = bom.texto; BOM.texto = bom.modelo; } else if (!res.erroTeste) res.erroTeste = 'nenhum dos modelos respondeu (veja a lista abaixo)';
  return res;
}

// Google em uso: existe a chave e o administrador não forçou IA_PROVEDOR=openai
const usar = () => ativo() && String(process.env.IA_PROVEDOR || '').toLowerCase() !== 'openai';

module.exports = { usar, ativo, conta, modelo, gerarTexto, conversar, vetores, transcrever, transcreverComTempo, falar, tokenLive, paraGemini, diagnostico };
