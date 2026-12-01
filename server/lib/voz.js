// Transcrição de voz (fala → texto) para o app de Windows.
// No Android a transcrição é feita no próprio celular e não passa por aqui.
// Usa a API de transcrição da OpenAI (Whisper). Basta definir OPENAI_API_KEY.

async function transcrever(audio, tipo = 'audio/webm') {
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new Error('a voz no computador ainda não está ativada no servidor (OPENAI_API_KEY).');
  const form = new FormData();
  const ext = /mp4|m4a|aac/.test(tipo) ? 'm4a' : /ogg/.test(tipo) ? 'ogg' : /wav/.test(tipo) ? 'wav' : 'webm';
  form.append('file', new Blob([audio], { type: tipo }), `fala.${ext}`);
  form.append('model', process.env.STT_MODEL || 'gpt-4o-transcribe');
  form.append('language', 'pt');
  // Vocabulário técnico: ajuda a transcrever siglas e marcas corretamente (ex.: VRV e não "BRV")
  form.append('prompt', process.env.STT_VOCABULARIO || 'Conversa técnica de climatização e refrigeração (HVAC-R) em português do Brasil. Termos comuns: VRV, VRF, Daikin, Midea, LG, Samsung, Gree, Carrier, Springer, Trane, Hitachi, Fujitsu, Elgin, Komeco, condensadora, evaporadora, compressor inverter, split, hi-wall, cassete, piso-teto, duto, chiller, fan coil, self contained, câmara fria, fluido refrigerante R-410A, R-32, R-22, R-134a, R-404A, vácuo, mícrons, manifold, pressostato, válvula de expansão, EEV, capilar, placa eletrônica, sensor, termistor, código de erro, U4, E3, A1, superaquecimento, sub-resfriamento, PMOC, BTU, TR, brasagem, nitrogênio, flangeamento, dreno, Arpol, CTA.');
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
  return (await r.json()).text || '';
}

// Fala (texto → voz): gera um MP3 com voz natural em português (usado no app de Windows)
async function sintetizar(texto, voz = 'm') {
  const feminina = voz === 'f';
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
    instructions: `Fale em português do Brasil, com sotaque brasileiro, voz ${feminina ? 'feminina, suave e clara' : 'masculina, grave e firme (voz de homem adulto)'}, tom profissional, claro e cordial, ritmo natural.`,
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
