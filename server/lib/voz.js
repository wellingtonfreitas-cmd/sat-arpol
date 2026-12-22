// Transcrição de voz (fala → texto) para o app de Windows.
// No Android a transcrição é feita no próprio celular e não passa por aqui.
// Usa a API de transcrição da OpenAI (Whisper). Basta definir OPENAI_API_KEY.
const { antesDaApi } = require('./pausa');

async function transcrever(audio, tipo = 'audio/webm', opc = {}) {
  // escuta de "bot ativar" (várias por minuto): continua na OpenAI quando houver chave, para não gastar a cota do Google
  if (require('./google').usar() && !(opc.rapido && process.env.OPENAI_API_KEY)) {
    const dica = opc.rapido ? '' : (process.env.STT_VOCABULARIO || 'VRV, VRF, EEV, PMOC, R-410A, R-32') + (opc.nomes && opc.nomes.length ? ', ' + opc.nomes.slice(0, 40).join(', ') : '');
    return limparTranscricao(await require('./google').transcrever(audio, tipo, dica, !!opc.rapido));
  }
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new Error('a voz no computador ainda não está ativada no servidor (OPENAI_API_KEY).');
  const form = new FormData();
  const ext = /mp4|m4a|aac/.test(tipo) ? 'm4a' : /ogg/.test(tipo) ? 'ogg' : /wav/.test(tipo) ? 'wav' : 'webm';
  form.append('file', new Blob([audio], { type: tipo }), `fala.${ext}`);
  // comando de ativação ("bot ativar"): modelo mais rápido; ditado e conversa: o mais preciso
  form.append('model', opc.rapido ? (process.env.STT_MODEL_RAPIDO || 'gpt-4o-mini-transcribe') : (process.env.STT_MODEL || 'gpt-4o-transcribe'));
  form.append('language', 'pt');
  // Vocabulário curto (só siglas difíceis, sem frases e sem marcas): com a lista longa, áudio de ruído
  // ou silêncio voltava como frases inventadas ("manutenção no sistema VRF da Daikin").
  // Na ativação, o vocabulário traz as frases de chamada para o modelo reconhecer "bot ativar" mesmo com ruído
  // Na escuta de ativação NÃO vai dica com as frases de chamada: com ruído ou silêncio o modelo devolvia
  // a própria dica ("Bot ativar.") como se fosse fala, e o bot ativava sozinho.
  // + nomes próprios do CTA (projetos, contratos), para a transcrição acertar palavras como "MELICIDADE"
  if (!opc.rapido) form.append('prompt', (process.env.STT_VOCABULARIO || 'VRV, VRF, EEV, PMOC, R-410A, R-32, superaquecimento, sub-resfriamento.') + (opc.nomes && opc.nomes.length ? ' ' + opc.nomes.slice(0, 40).join(', ') + '.' : ''));
  await antesDaApi('openai');   // pausa antes da chamada da API
  let r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { authorization: `Bearer ${chave}` },
    body: form,
  });
  // Reserva: se o modelo mais preciso não estiver disponível na conta, usa o whisper-1
  if (!r.ok && (r.status === 400 || r.status === 404)) {
    form.set('model', 'whisper-1');
    r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${chave}` }, body: form });
  }
  if (!r.ok) {
    const corpo = (await r.text()).slice(0, 300);
    console.error('[S.A.T] transcrição respondeu', r.status, corpo);
    if (r.status === 401) throw new Error('a chave de voz no servidor é inválida (confira OPENAI_API_KEY no Render).');
    if (/insufficient_quota|credits|billing/i.test(corpo)) throw new Error('a conta de voz (OpenAI) está sem créditos. Adicione em platform.openai.com → Billing.');
    if (r.status === 429) throw new Error('muitas transcrições ao mesmo tempo. Aguarde alguns segundos.');
    throw new Error(`falha na transcrição de voz (${r.status}).`);
  }
  return limparTranscricao((await r.json()).text || '');
}

// Descarta "transcrições" típicas de ruído/silêncio (frases que o modelo inventa quando não há fala)
const FANTASMAS = [/legendas? (pela|por) /i, /amara\.org/i, /obrigad[oa] por assistir/i, /inscreva-se/i, /^\W*(obrigad[oa]|tchau)\W*$/i,
  /^\s*(vrv|vrf|eev|pmoc|r-410a|r-32|superaquecimento|sub-resfriamento)[\s,.]*$/i];
function limparTranscricao(texto) {
  const t = String(texto || '').trim();
  if (!t || FANTASMAS.some(rx => rx.test(t))) return '';
  // Repetição do próprio vocabulário (sinal de alucinação)
  if ((t.match(/\b(VRV|VRF|EEV|PMOC|R-410A|R-32)\b/gi) || []).length >= 4) return '';
  return t;
}

// Fala (texto → voz): gera um MP3 com voz natural em português (usado no app de Windows)
async function sintetizar(texto, voz = 'm') {
  const feminina = voz === 'f';
  if (require('./google').usar()) {
    try { const { audio, tipo } = await require('./google').falar(texto, feminina); audio.tipo = tipo; return audio; }
    catch (e) { if (!process.env.OPENAI_API_KEY) throw e; console.warn('[CTA] voz do Google falhou, usando a da OpenAI:', e.message); }   // reserva também natural
  }
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new Error('a voz no computador ainda não está ativada no servidor (OPENAI_API_KEY).');
  const pedir = corpo => fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const entrada = String(texto).slice(0, 4000);
  let r = await pedir({
    model: process.env.TTS_MODEL || 'gpt-4o-mini-tts', voice: feminina ? (process.env.TTS_VOZ_F || 'marin') : (process.env.TTS_VOZ_M || 'onyx'), input: entrada,
    response_format: 'mp3',
    instructions: `Fale em português do Brasil, com sotaque brasileiro, voz ${feminina ? 'feminina, suave e clara' : 'masculina, grave e firme (voz de homem adulto)'}, tom formal, cortês e profissional, claro e confiante, ritmo natural.`,
  });
  if (!r.ok && r.status !== 401 && r.status !== 429) {
    r = await pedir({ model: 'tts-1', voice: feminina ? 'nova' : 'onyx', input: entrada, response_format: 'mp3' });
  }
  if (!r.ok) {
    const corpo = (await r.text()).slice(0, 300);
    console.error('[S.A.T] síntese de voz respondeu', r.status, corpo);
    if (/insufficient_quota|credits|billing/i.test(corpo)) throw new Error('a conta de voz (OpenAI) está sem créditos.');
    throw new Error(`falha ao gerar a voz (${r.status}).`);
  }
  return Buffer.from(await r.arrayBuffer());
}

module.exports = { transcrever, sintetizar };
