// Pausa para as requisições assíncronas: setTimeout dentro de uma Promise.
// Uso: await pausa(1500)  → espera 1,5 s sem travar o servidor (as outras requisições continuam).
const pausa = ms => new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));

// Antes de cada chamada a uma API de IA: garante um intervalo mínimo entre chamadas à MESMA API.
// Se a última foi há pouco, espera (com a pausa acima) só o que falta; chamadas simultâneas entram em fila.
// Isso evita estourar o limite por minuto (erro 429) do Google, OpenAI e Anthropic.
const INTERVALO = { google: 1000, openai: 300, anthropic: 1000 };   // ms (ajustável por API_INTERVALO_<NOME>_MS)
const proxima = new Map();
async function antesDaApi(api) {
  const intervalo = Number(process.env[`API_INTERVALO_${api.toUpperCase()}_MS`]) || INTERVALO[api] || 500;
  const agora = Date.now(), vez = Math.max(agora, proxima.get(api) || 0);
  proxima.set(api, vez + intervalo);   // reserva a vez desta chamada
  await pausa(vez - agora);
}

module.exports = { pausa, antesDaApi };
