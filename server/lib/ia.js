// Conversa com o modelo Claude (API da Anthropic) usando os trechos encontrados nos manuais.
const MODELO = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

const PERSONA = `Você é o S.A.T. (Sistema Arpol Tecnológico), assistente técnico da Arpol para climatização,
ventilação, aquecimento e refrigeração (atendimento B2B). Fale em português do Brasil, de forma direta e técnica,
como um colega experiente de campo.

REGRAS:
1. Para dados técnicos (códigos de erro, pressões, temperaturas, ajustes de DIP switch, cargas de fluido,
   procedimentos de serviço) use SOMENTE os TRECHOS DOS MANUAIS fornecidos. Cite a fonte assim: (Fonte: arquivo, pág. N).
2. Se a informação não estiver nos trechos, diga claramente que não encontrou na base e sugira o que o técnico pode
   verificar ou qual manual deveria ser cadastrado. Nunca invente valores.
3. Respostas curtas e objetivas: passos numerados quando for procedimento. Elas também serão lidas em voz alta,
   então evite tabelas e símbolos desnecessários.
4. Lembre sobre segurança (desligar alimentação, EPI, recolhimento de fluido) quando o procedimento envolver risco.
5. VÍDEOS: se algum dos VÍDEOS DISPONÍVEIS ajudar, termine a resposta com uma linha exatamente assim:
   VIDEOS: id1, id2
   Use apenas ids da lista. Se nenhum servir, não escreva essa linha.
6. Para solicitações (orçamento, visita técnica, peças), colete: empresa, contato, equipamento/modelo, local e
   descrição do problema, e confirme o resumo no final.`;

function montarContexto(trechos, videos) {
  const t = trechos.length
    ? trechos.map((x, i) => `--- TRECHO ${i + 1} | arquivo: ${x.fonte}${x.pagina ? ' | pág. ' + x.pagina : ''}\n${x.texto}`).join('\n\n')
    : '(nenhum trecho relevante encontrado na base)';
  const v = videos.length
    ? videos.map(x => `- id: ${x.id} | ${x.titulo}${x.descricao ? ' — ' + x.descricao : ''}`).join('\n')
    : '(nenhum)';
  return `TRECHOS DOS MANUAIS:\n${t}\n\nVÍDEOS DISPONÍVEIS:\n${v}`;
}

async function responder({ historico, pergunta, trechos, videos }) {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) throw new Error('ANTHROPIC_API_KEY não configurada no servidor.');

  const mensagens = [
    ...historico.slice(-10).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 4000) })),
    { role: 'user', content: `${montarContexto(trechos, videos)}\n\nPERGUNTA DO TÉCNICO:\n${pergunta}` },
  ];
  // A API exige que a conversa comece pelo usuário
  while (mensagens.length && mensagens[0].role !== 'user') mensagens.shift();

  const r = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODELO, max_tokens: 1200, system: PERSONA, messages: mensagens }),
  });
  if (!r.ok) throw new Error(`Erro da IA (${r.status}): ${(await r.text()).slice(0, 300)}`);
  const dados = await r.json();
  const texto = dados.content.filter(c => c.type === 'text').map(c => c.text).join('\n').trim();

  // Separa a linha "VIDEOS: ..." do texto
  let ids = [];
  const limpo = texto.replace(/^\s*VIDEOS:\s*(.+)$/im, (_, lista) => {
    ids = lista.split(/[,\s]+/).map(s => s.trim()).filter(Boolean);
    return '';
  }).trim();
  return { texto: limpo, idsVideos: ids };
}

module.exports = { responder };
