// Transcrição de voz (fala → texto) para o app de Windows.
// No Android a transcrição é feita no próprio celular e não passa por aqui.
// Usa a API de transcrição da OpenAI (Whisper). Basta definir OPENAI_API_KEY.

async function transcrever(audio, tipo = 'audio/webm') {
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new Error('Transcrição de voz não configurada (defina OPENAI_API_KEY no servidor).');
  const form = new FormData();
  form.append('file', new Blob([audio], { type: tipo }), 'fala.webm');
  form.append('model', process.env.STT_MODEL || 'whisper-1');
  form.append('language', 'pt');
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { authorization: `Bearer ${chave}` },
    body: form,
  });
  if (!r.ok) throw new Error(`Erro na transcrição (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).text || '';
}

module.exports = { transcrever };
