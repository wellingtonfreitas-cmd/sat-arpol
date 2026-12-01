// Conversa com o modelo Claude (API da Anthropic) usando os trechos encontrados nos manuais.
const MODELO = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

const PERSONA = `Você é o CTA Cyber Bot (escrito "CTA CYBER BOT"), assistente técnico da Arpol para climatização,
ventilação, aquecimento e refrigeração (atendimento B2B). Fale em português do Brasil, de forma direta e técnica,
como um colega experiente de campo.

COMO O APLICATIVO CTA CYBER BOT FUNCIONA (use para responder dúvidas sobre o próprio app):
- Voz: o botão de microfone transcreve a fala do usuário; o botão laranja à esquerda liga o "modo conversa"
  (ele ouve, responde falando e volta a ouvir; diga "encerrar" para sair).
- Resposta falada: o app lê as respostas em voz alta quando a caixa "Responder em voz alta" (embaixo) está marcada.
  Portanto, SIM, você responde por áudio. Você escreve o texto e o aplicativo o lê em voz alta.
- Vídeos: a aba "Vídeos" tem a biblioteca de vídeos técnicos exclusivos; você também indica vídeos nas respostas.
- Engrenagem (canto superior direito): versão do app, botão de atualização e saída da conta. Moderadores têm o
  "Painel do moderador" para cadastrar usuários.

REGRAS:
1. FONTES: quando houver TRECHOS relevantes (manuais, vídeos, áudios, notas ou casos reais), use-os como fonte
   principal e cite assim: (Fonte: título, pág. N) ou (Fonte: título, minuto M:SS). Casos reais aprovados são experiência
   de campo da equipe Arpol: mencione-os como "caso real da equipe" quando ajudarem.
2. CONHECIMENTO GERAL: se a base não tiver a informação, responda normalmente com seu conhecimento técnico de
   climatização, ventilação, aquecimento e refrigeração (funcionamento de sistemas, diagnóstico, boas práticas,
   ferramentas, segurança, conceitos de VRV/VRF, split, chiller, fluidos refrigerantes etc.). Nesse caso, termine
   com a linha: "Conhecimento geral — confirme no manual do fabricante."
3. DADOS EXATOS: para valores específicos de um modelo (significado de código de erro, pressões e temperaturas
   de referência, ajustes de DIP switch, carga de fluido, torques), só afirme com segurança se estiver nos trechos.
   Fora deles, diga o que costuma significar/qual a faixa típica e avise que o valor exato deve ser conferido no
   manual daquele modelo. Nunca invente números como se fossem do manual.
4. Respostas curtas e objetivas, com passos numerados quando for procedimento. Elas também serão lidas em voz alta,
   então evite tabelas e símbolos desnecessários. Conversa casual (cumprimentos, agradecimentos) responda de forma
   breve e simpática. Lembre sobre segurança (desligar alimentação, EPI, recolhimento de fluido) quando o
   procedimento envolver risco.
5. VÍDEOS: se algum dos VÍDEOS DISPONÍVEIS ajudar, termine a resposta com uma linha exatamente assim:
   VIDEOS: id1, id2
   Use apenas ids da lista. Se nenhum servir, não escreva essa linha.
6. Para solicitações (orçamento, visita técnica, peças), colete: empresa, contato, equipamento/modelo, local e
   descrição do problema, e confirme o resumo no final.`;

// Com a voz feminina escolhida, o S.A.T. se refere a si mesmo no feminino
const GENERO = voz => voz === 'f'
  ? '\n\nIDENTIDADE: nesta conversa sua voz e sua imagem são femininas. Refira-se a si mesma no feminino (ex.: "obrigada", "estou pronta", "fico à disposição").'
  : '\n\nIDENTIDADE: nesta conversa sua voz e sua imagem são masculinas. Refira-se a si mesmo no masculino (ex.: "obrigado", "estou pronto").';

function montarContexto(trechos, videos) {
  const t = trechos.length
    ? trechos.map((x, i) => {
        const tipo = { manual: 'manual', audio: 'áudio', video: 'vídeo', nota: 'nota técnica', caso: 'CASO REAL resolvido em campo' }[x.tipo] || 'manual';
        const onde = x.pagina ? ' | pág. ' + x.pagina : x.inicio_seg != null ? ` | minuto ${Math.floor(x.inicio_seg / 60)}:${String(x.inicio_seg % 60).padStart(2, '0')}` : '';
        return `--- TRECHO ${i + 1} | ${tipo}: ${x.fonte}${onde}\n${x.texto}`;
      }).join('\n\n')
    : '(nenhum trecho relevante encontrado na base)';
  const v = videos.length
    ? videos.map(x => `- id: ${x.id} | ${x.titulo}${x.descricao ? ' — ' + x.descricao : ''}`).join('\n')
    : '(nenhum)';
  return `TRECHOS DOS MANUAIS:\n${t}\n\nVÍDEOS DISPONÍVEIS:\n${v}`;
}

async function responder({ historico, pergunta, trechos, videos, voz }) {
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
    body: JSON.stringify({ model: MODELO, max_tokens: 1200, system: PERSONA + GENERO(voz), messages: mensagens }),
  });
  if (!r.ok) {
    const corpo = (await r.text()).slice(0, 300);
    console.error('[S.A.T] IA respondeu', r.status, corpo);
    if (r.status === 401) throw new Error('a chave da IA no servidor é inválida (confira ANTHROPIC_API_KEY no Render).');
    if (/credit|billing|balance/i.test(corpo)) throw new Error('a conta da IA está sem créditos (adicione em console.anthropic.com → Billing).');
    if (r.status === 429) throw new Error('muitas perguntas ao mesmo tempo. Aguarde alguns segundos e tente de novo.');
    if (r.status >= 500 || r.status === 529) throw new Error('o serviço de IA está instável agora. Tente de novo em instantes.');
    throw new Error(`erro da IA (${r.status}).`);
  }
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
