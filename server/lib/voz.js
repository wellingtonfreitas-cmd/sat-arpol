// Transcrição de voz (fala → texto) para o app de Windows.
// No Android a transcrição é feita no próprio celular e não passa por aqui.
// Usa a API de transcrição da OpenAI (Whisper). Basta definir OPENAI_API_KEY.

async function transcrever(audio, tipo = 'audio/webm') {
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new Error('a voz no computador ainda não está ativada no servidor (OPENAI_API_KEY).');
  const form = new FormData();
  form.append('file', new Blob([audio], { type: tipo }), 'fala.webm');
  form.append('model', process.env.STT_MODEL || 'whisper-1');
  form.append('language', 'pt');
  // Vocabulário técnico: ajuda a transcrever siglas e marcas corretamente (ex.: VRV e não "BRV")
  form.append('prompt', process.env.STT_VOCABULARIO ||
    'Climatização e refrigeração: VRV, VRF, Daikin, Midea, LG, Samsung, Gree, Carrier, Trane, Hitachi, Fujitsu, ' +
    'condensadora, evaporadora, compressor inverter, split, cassete, piso-teto, chiller, fan coil, self contained, ' +
    'fluido refrigerante R-410A, R-32, R-22, R-134a, vácuo, mícrons, manifold, pressostato, válvula de expansão, ' +
    'placa eletrônica, código de erro, U4, E3, A1, superaquecimento, sub-resfriamento, PMOC, BTU, TR.');
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { authorization: `Bearer ${chave}` },
    body: form,
  });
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

module.exports = { transcrever };
