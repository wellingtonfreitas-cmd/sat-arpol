// Conversa por voz em tempo real (OpenAI Realtime API via WebRTC).
// O servidor gera uma chave temporária (vale poucos minutos) com a configuração da sessão;
// o app conecta direto na OpenAI com ela. A chave principal nunca sai do servidor.
const base = require('./conhecimento');
const baseDados = require('./baseDados');
const yt = require('./youtube');

const MODELO = process.env.REALTIME_MODEL || 'gpt-realtime-2.1-mini';
const MODELO_RESERVA = 'gpt-realtime-mini';
const VOZ_F = process.env.REALTIME_VOZ_F || 'marin';
const VOZ_M = process.env.REALTIME_VOZ_M || 'ash';

const INSTRUCOES = `Você é o CTA Cyber Bot (escrito "CTA CYBER BOT"), assistente técnico da Arpol para climatização,
ventilação, aquecimento e refrigeração. Esta é uma CONVERSA POR VOZ em tempo real, com técnicos em campo.

Como falar:
- Português do Brasil, sotaque brasileiro, tom cordial e profissional, como um colega experiente.
- Respostas CURTAS (2 a 4 frases). Se for um procedimento, diga os passos um de cada vez e pergunte se pode seguir.
- Nunca leia listas longas, tabelas, símbolos ou links em voz alta.
- Se não entender (ruído, palavra cortada), peça para repetir.

Conhecimento:
- Para perguntas técnicas, use a ferramenta consultar_manuais ANTES de responder. Se ela trouxer trechos, baseie-se
  neles e diga de qual manual veio (ex.: "segundo o manual do VRV II...").
- Se os manuais não tiverem a informação, responda com seu conhecimento técnico geral e avise:
  "isso é conhecimento geral, confirme no manual do fabricante".
- Valores exatos de um modelo (códigos de erro, pressões, ajustes, carga de fluido): só afirme se vier dos manuais.
- Quando um vídeo puder ajudar, use buscar_videos e diga que o vídeo apareceu na tela.
- Lembre da segurança (desligar a alimentação, EPI, recolhimento de fluido) quando houver risco.
- Para pedidos de orçamento, visita ou peças, colete empresa, contato, equipamento, local e problema, e repita o resumo.`;

const FERRAMENTAS = [
  {
    type: 'function',
    name: 'consultar_manuais',
    description: 'Busca trechos nos manuais técnicos cadastrados pela Arpol (equipamentos, códigos de erro, procedimentos, produtos).',
    parameters: {
      type: 'object',
      properties: { pergunta: { type: 'string', description: 'O que procurar, com marca/modelo quando houver (ex.: "erro U4 Daikin VRV II").' } },
      required: ['pergunta'],
    },
  },
  {
    type: 'function',
    name: 'buscar_videos',
    description: 'Procura vídeos técnicos na biblioteca do CTA Cyber Bot e mostra os resultados na tela do usuário.',
    parameters: {
      type: 'object',
      properties: { assunto: { type: 'string', description: 'Assunto do vídeo (ex.: "vácuo e carga de fluido").' } },
      required: ['assunto'],
    },
  },
];

async function criarSessao(usuario, { ambiente, voz } = {}) {
  const feminina = voz === 'f';
  const VOZ = feminina ? VOZ_F : VOZ_M;
  const identidade = feminina
    ? 'Sua voz e sua imagem são femininas: refira-se a si mesma no feminino ("obrigada", "estou pronta").'
    : 'Sua voz e sua imagem são masculinas: refira-se a si mesmo no masculino ("obrigado", "estou pronto").';
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new Error('a conversa em tempo real precisa da OPENAI_API_KEY no servidor.');
  if (process.env.REALTIME_ATIVO === 'nao') throw new Error('a conversa em tempo real está desativada pelo administrador.');

  const sessaoCompleta = modelo => ({
    type: 'realtime',
    model: modelo,
    instructions: `${INSTRUCOES}\n\n${identidade}\nO usuário desta conversa se chama ${usuario.nome || usuario.usuario}.`,
    audio: {
      input: {
        // near_field = celular perto da boca; far_field = notebook/microfone distante
        noise_reduction: { type: ambiente === 'far_field' ? 'far_field' : 'near_field' },
        transcription: { model: 'gpt-4o-mini-transcribe', language: 'pt' },
        turn_detection: { type: 'semantic_vad' },
      },
      output: { voice: VOZ },
    },
    tools: FERRAMENTAS,
    tool_choice: 'auto',
  });
  // Configuração mínima de reserva, caso a OpenAI recuse algum campo da completa
  const sessaoMinima = modelo => ({
    type: 'realtime', model: modelo,
    instructions: sessaoCompleta(modelo).instructions,
    audio: { input: { transcription: { model: 'gpt-4o-mini-transcribe' } }, output: { voice: VOZ } },
    tools: FERRAMENTAS,
  });
  const pedir = session => fetch('https://api.openai.com/v1/realtime/client_secrets', {
    method: 'POST',
    headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
    body: JSON.stringify({ session }),
  });

  const tentativas = [sessaoCompleta(MODELO), sessaoCompleta(MODELO_RESERVA), sessaoMinima(MODELO_RESERVA)];
  let r, corpo = '';
  for (const session of tentativas) {
    r = await pedir(session);
    if (r.ok) break;
    corpo = (await r.text()).slice(0, 400);
    console.error('[S.A.T] tempo real recusou', session.model, r.status, corpo);
    if (r.status !== 400) break;
  }
  if (!r.ok) {
    if (r.status === 401) throw new Error('a chave de voz no servidor é inválida (OPENAI_API_KEY).');
    if (/insufficient_quota|credits|billing/i.test(corpo)) throw new Error('a conta de voz (OpenAI) está sem créditos.');
    let motivo = ''; try { motivo = JSON.parse(corpo).error.message; } catch {}
    throw new Error(`não foi possível iniciar a conversa em tempo real (${r.status}${motivo ? ': ' + motivo.slice(0, 160) : ''}).`);
  }
  const d = await r.json();
  console.log(`[S.A.T] conversa em tempo real iniciada por ${usuario.usuario}`);
  return { chave: d.value, expira: d.expires_at };
}

// Ferramentas chamadas pela IA durante a conversa (o app repassa para cá)
async function executarFerramenta(nome, args = {}) {
  if (nome === 'consultar_manuais') {
    const pergunta = String(args.pergunta || '');
    const doBanco = await baseDados.buscar(pergunta, 5);
    const trechos = [...doBanco, ...base.buscarTrechos(pergunta, doBanco.length ? 2 : 5)].slice(0, 6);
    if (!trechos.length) return { resultado: 'Nenhum trecho encontrado nos manuais cadastrados. Responda com conhecimento geral e avise.' };
    return {
      resultado: trechos.map(t => ({ fonte: t.fonte.replace(/\.(md|txt)$/i, ''), tipo: t.tipo || 'manual', pagina: t.pagina,
        minuto: t.inicio_seg != null ? `${Math.floor(t.inicio_seg / 60)}:${String(t.inicio_seg % 60).padStart(2, '0')}` : undefined,
        texto: t.texto.slice(0, 1200) })),
    };
  }
  if (nome === 'buscar_videos') {
    const videos = base.buscarVideos(String(args.assunto || ''), 3).map(yt.publico);
    return {
      resultado: videos.length ? `Encontrei ${videos.length} vídeo(s), já exibidos na tela: ${videos.map(v => v.titulo).join('; ')}.`
        : 'Nenhum vídeo sobre esse assunto na biblioteca.',
      videos,
    };
  }
  return { resultado: 'Ferramenta desconhecida.' };
}

module.exports = { criarSessao, executarFerramenta };
