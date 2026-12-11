// Vetores de significado (embeddings) para a busca inteligente — OpenAI text-embedding-3-small (1536 dimensões).
const MODELO = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';

// qual modelo gerou os vetores (se mudar, os manuais precisam ser reindexados)
const google = require('./google');
const { antesDaApi } = require('./pausa');
const modeloAtual = async () => google.usar() ? 'google:' + await google.modelo('vetor') : 'openai:' + MODELO;

async function gerarVetores(textos, tarefa = 'RETRIEVAL_DOCUMENT', provedor = '') {
  if (provedor ? provedor === 'google' : google.usar()) return google.vetores(textos, tarefa);
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new Error('OPENAI_API_KEY necessária para a busca inteligente.');
  const saida = [];
  for (let i = 0; i < textos.length; i += 64) {
    const lote = textos.slice(i, i + 64).map(t => String(t).slice(0, 8000));
    await antesDaApi('openai');   // pausa antes da chamada da API
    const r = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODELO, input: lote }),
    });
    if (!r.ok) throw new Error(`Embeddings (${r.status}): ${(await r.text()).slice(0, 200)}`);
    const d = await r.json();
    d.data.sort((a, b) => a.index - b.index).forEach(x => saida.push(x.embedding));
  }
  return saida;
}

// pgvector aceita o vetor como texto "[0.1,0.2,...]"
const paraPg = v => `[${v.join(',')}]`;

module.exports = { gerarVetores, paraPg, modeloAtual };
