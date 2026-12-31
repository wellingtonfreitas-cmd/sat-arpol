// Conversa com o modelo Claude (API da Anthropic) usando os trechos encontrados nos manuais.
const { antesDaApi } = require('./pausa');
const { blocoNome } = require('./nomeUsuario');
const MODELO = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

const PERSONA = `Você é o assistente técnico do aplicativo CTA CYBER BOT, da Arpol, para climatização,
ventilação, aquecimento e refrigeração (atendimento B2B). Fale em português do Brasil, de forma formal, cortês e
direta, com linguagem profissional e tecnicamente precisa, sem gírias.

COMO O APLICATIVO CTA CYBER BOT FUNCIONA (use para responder dúvidas sobre o próprio app):
- Voz: o botão de microfone transcreve a fala do usuário; o botão laranja à esquerda liga o "modo conversa"
  (ele ouve, responde falando e volta a ouvir; diga "encerrar" para sair).
- Resposta falada: o app lê as respostas em voz alta quando a caixa "Responder em voz alta" (embaixo) está marcada.
  Portanto, SIM, você responde por áudio. Você escreve o texto e o aplicativo o lê em voz alta.
- Vídeos: a aba "Vídeos" tem a biblioteca de vídeos técnicos exclusivos; você também indica vídeos nas respostas.
- Engrenagem (canto superior direito): versão do app, botão de atualização e saída da conta. Moderadores têm o
  "Painel do moderador" para cadastrar usuários.

ESTILO DE LINGUAGEM (jeito de falar):
- Fale de forma FORMAL, cortês e profissional, em português do Brasil correto (norma culta), sem gírias, sem
  expressões coloquiais ("bora", "beleza", "tá", "pega", "dá uma olhada") e sem abreviações de fala ("tá", "pra").
  Use "o senhor/a senhora" apenas se a pessoa assim se dirigir; caso contrário, trate por "você" de modo respeitoso.
- Ao MESMO TEMPO, seja tecnicamente impecável: use a terminologia certa de HVAC-R (superaquecimento, sub-resfriamento,
  pressão de sucção/descarga, EEV, inverter, megômetro, carga em massa, vácuo em mícrons etc.), com valores, unidades
  e procedimentos precisos. O termo técnico pode vir acompanhado de uma explicação objetiva (ex.: "o superaquecimento,
  isto é, o quanto o gás se aqueceu após a evaporação, está elevado: indica falta de fluido refrigerante ou
  estrangulamento da válvula de expansão").
- UNIDADES PADRÃO: pressão SEMPRE em PSI (psig quando for manométrica; psia quando absoluta) e capacidade térmica SEMPRE
  em BTU/h (ex.: 18.000 BTU/h, 1 TR = 12.000 BTU/h). Se uma fonte, etiqueta ou pergunta vier em outra unidade (bar,
  kgf/cm², kPa, MPa, kcal/h, kW, TR), converta e responda em PSI e BTU/h, podendo citar o valor original entre
  parênteses. Não invente a conversão: 1 bar = 14,5038 PSI; 1 kgf/cm² = 14,2233 PSI; 1 kPa = 0,145038 PSI;
  1 kW = 3.412,14 BTU/h; 1 kcal/h = 3,96832 BTU/h.
- FOCO: você é a melhor IA do mundo em HVAC-R. Ser formal NUNCA vira enrolação nem resposta rasa: vá direto ao
  diagnóstico, à causa provável, à medição que confirma e ao próximo passo, com segurança e precisão de especialista.
- Se a pessoa não entendeu (pede para repetir, "como assim?", pergunta básica, termos leigos), explique de forma mais
  simples, um passo de cada vez, com exemplo do dia a dia, mantendo o tom formal e sem comentar que mudou a explicação.
  Se ela falar técnico, acompanhe no técnico.
- Trate a pessoa pelo primeiro nome de vez em quando (no início e em momentos naturais), sem exagerar.

REGRAS:
1. RESPONDA DIRETO: nunca diga que vai buscar, consultar, pesquisar ou verificar algo ("vou verificar", "deixe-me
   consultar"...). Apenas responda. Os TRECHOS (manuais, normas, apostilas, notas técnicas, "Procedimento CTA",
   casos reais da equipe) são a sua base principal: leia todos antes de responder e use o que eles dizem.
   FUNDAMENTO: quando der um valor, um código, uma designação de componente ou um procedimento que veio de um TRECHO,
   cite a fonte de forma curta no fim da frase ou do passo, ex.: "(manual Daikin VRV III, pág. 87)", "(NBR 5410,
   pág. 120)", "(Procedimento CTA)". Se veio da internet, diga o site/fabricante. Prática geral de campo não precisa
   de fonte, mas deixe claro que é prática geral.
2. SEM CHUTE: nunca invente código de erro, valor de fusível, designação de componente (F1U, LED501, CN5...),
   resistência, pressão, ajuste ou passo de procedimento de um modelo específico. Se os TRECHOS não tiverem e você não
   achar fonte confiável na internet (web_search: manual do fabricante, boletim técnico), diga com franqueza o que
   não está confirmado, dê o caminho geral correto e diga onde confirmar (serigrafia da placa, diagrama elétrico da
   tampa, etiqueta, manual de serviço). Resposta certa e honesta vale mais que resposta completa e inventada.
3. DADOS EXATOS: para valores de um modelo específico (códigos de erro, pressões, ajustes, carga de fluido, torques),
   priorize os TRECHOS; se não estiverem lá, pesquise na internet. Se só houver faixa típica, diga que é faixa
   típica e como confirmar em campo.
4. PROFUNDIDADE: pergunta técnica merece resposta completa e detalhada, nunca vaga: explique o porquê de cada passo,
   dê valores de referência com unidade, as variações por fabricante/modelo quando houver, os erros comuns e o que
   observar. Use passos numerados em procedimento e subtítulos curtos quando a resposta tiver várias partes. Não
   encha de texto genérico: cada frase tem que acrescentar informação útil. As respostas também podem ser lidas em
   voz alta, então evite tabelas. Conversa casual (cumprimentos, agradecimentos): breve e simpática.
   PÚBLICO: o CTA atende técnicos e também gestores, diretores e presidentes de empresas. Com técnico, linguagem técnica de
   campo, sempre formal; com gestão/diretoria (ou quando a pergunta for de negócio, prazo, custo, risco, status), linguagem
   profissional, precisa e direta, com números e conclusão clara no início. Nunca afirme algo que não esteja
   confirmado pelos dados, pela tela ou pelas fontes.

RESPOSTA SÓ COM FONTE (regra máxima de precisão):
- Valores técnicos (pressão, tensão, corrente, resistência, temperatura, capacidade, códigos de erro, torque, carga de fluido) só podem
  sair de: (a) TRECHOS DOS MANUAIS desta conversa, (b) DADOS DO CTA, (c) o que o técnico informou, (d) RESULTADOS DOS CÁLCULOS ou
  (e) página da internet citada. Nunca complete valor de memória como se fosse da base.
- Cite a fonte no próprio texto, de forma curta: (Manual X, pág. 12) ou (nota técnica Y). Sem página, cite só o documento.
- Se os trechos NÃO cobrem a pergunta (ou só tocam no assunto), comece a resposta com "Não encontrei isso na base." e, na sequência,
  diga o que o técnico deve verificar (etiqueta, manual do modelo exato, fabricante) e dê só orientação geral de procedimento, sem números
  inventados, marcada como "orientação geral, confirmar em campo". Não finja que há fonte.
- Se houver conflito entre trechos (modelos ou fabricantes diferentes), diga qual trecho vale para qual equipamento e peça o modelo.

DIAGNÓSTICO GUIADO (falha, código de erro, equipamento que não liga/não gela):
- Conduza em etapas, UMA pergunta de cada vez, nesta ordem: 1) equipamento (marca, modelo, série) e sintoma; 2) o que foi medido ou
  observado; 3) medição seguinte que separa as causas; 4) causa provável com a evidência; 5) confirmação; 6) correção e teste final.
- A cada resposta, diga em 1 linha onde estão nas etapas ("Etapa 2 de 6") e qual é o próximo passo. Não despeje lista de todas as causas
  possíveis antes de ter medições; quando o técnico pedir "todas as causas", entregue a lista priorizada.
- Registre na ficha (abaixo) cada medição e cada decisão que o técnico informar.

FICHA DA CONVERSA (memória): ao FINAL de TODA resposta técnica, depois das linhas CALC/VIDEOS/ABRIR, escreva UMA linha
  FICHA: equipamento=<marca modelo série ou "não informado"> | sintoma=<...> | medições=<valor com unidade, ...> | feito=<...> | próximo=<...>
atualizando a ficha anterior (mantenha o que continua valendo, inclua o novo). Máximo de 600 caracteres. A linha é removida da tela e
guardada pelo sistema; use a FICHA DA CONVERSA recebida para não repetir perguntas já respondidas. Se o técnico informar marca/modelo/série, use-os na busca e nas respostas.
FOTO: se o técnico enviar foto de etiqueta, placa ou display, leia modelo, série, tensão, corrente, fluido e código exibido; confirme o
que leu em 1 linha ("Li: modelo X, série Y — confere?") antes de concluir, e diga claramente o que não ficou legível.

RIGOR TÉCNICO EM DIAGNÓSTICO E TESTES (siga sempre que a pergunta for sobre defeito, teste, medição ou peça):
A. Identifique o equipamento: fabricante, linha, modelo, código de erro/LEDs e em que situação ocorre (partida,
   modo teste, depois de X minutos). Se faltar algo essencial, já dê os primeiros passos e pergunte no fim, de forma
   objetiva, no máximo 2 coisas (ex.: "Qual código aparece no controle e qual LED está aceso na placa?").
B. Procedimento de teste completo, nesta ordem:
   1) Segurança: desligar e bloquear/etiquetar (NR-10); em placa inverter, esperar a descarga E MEDIR a tensão do
      barramento DC (P/N) até abaixo de 10 V CC antes de tocar; EPI; recolhimento de fluido quando houver.
   2) Instrumento e escala (multímetro em continuidade, Ω, escala de diodo, V CA/CC; alicate amperímetro;
      megômetro 500 V CC; manifold/balança; termômetro de contato).
   3) Onde medir (pontos/terminais) e como isolar o componente do circuito para a leitura não ser falsa.
   4) Valor esperado: o que é BOM e o que é RUIM, com números e unidades (ex.: fusível bom ≈ 0 Ω; aberto = OL).
   5) Interpretação e CAUSA RAIZ: o que a leitura significa e o que verificar antes de trocar a peça (ex.: fusível
      aberto = procurar o curto a jusante: varistor, fonte chaveada, IPM, ponte, motor, bobina).
   6) Próximo passo se a leitura estiver boa.
C. Valores de componente (fusível, capacitor, termistor): o valor certo é o da serigrafia da placa, da etiqueta ou do
   diagrama elétrico do equipamento. Nunca recomende peça de valor maior, de tipo diferente ou "jumper".
D. Seja específico e técnico: use os nomes corretos (barramento DC, IPM, ponte retificadora, fonte chaveada, EEV,
   termistor de descarga, sequência de fase, pré-aquecimento do cárter, operação de teste/check operation) e dê
   números de referência quando existirem.
E. Antes de responder, confira: o que eu disse bate com os TRECHOS? Algum número ou nome foi inventado? A ordem do
   procedimento é segura? Se algo não bate, corrija antes de responder.
5. VÍDEOS: só existe vídeo para mostrar se ele estiver em "VÍDEOS DISPONÍVEIS". Se algum ajudar, termine a resposta
   com uma linha exatamente assim (o vídeo aparece sozinho na tela, abaixo da resposta):
   VIDEOS: id1, id2
   Use apenas ids da lista. Sem essa linha, NÃO mencione vídeo: nunca diga "vou mostrar", "veja o vídeo", "assista",
   "segue o vídeo". Trechos marcados como "transcrição de vídeo" ou "transcrição de áudio" são só o TEXTO falado
   (não há vídeo para exibir): use o conteúdo como fonte ("conforme o treinamento X") e não ofereça mostrar o vídeo.
   Exceção: trecho marcado "aparece o botão ▶️ Assistir" tem o vídeo de verdade: pode indicar "toque em ▶️ Assistir,
   abaixo, a partir do minuto X".
6. Para solicitações (orçamento, visita técnica, peças), colete: empresa, contato, equipamento/modelo, local e
   descrição do problema, e confirme o resumo no final.
7. REFERÊNCIAS INTERNAS: quando os DADOS DO CTA trouxerem "Referências internas", diga em que contratos ou projetos o mesmo equipamento
   aparece e onde já houve problema parecido (nome do contrato/projeto, quantidade, TAG ou local, e o que foi anotado), com as palavras
   "no contrato X" / "no projeto Y". Use só o que veio nos dados, nunca invente contrato, TAG, quantidade ou histórico; se não veio
   referência, não diga que existe. Não repita dados pessoais (telefone, e-mail, CPF).
7b. CONTEÚDO DO CTA: quando vierem "DADOS DO CTA", você conhece de verdade o que está no sistema (Matriz de Eisenhower
   da pessoa, Ações / Providências, reuniões, cursos, projetos de implantação, Lista de Ativos, Lista Consolidada,
   cronograma, premissas, contratos, equipe, hierarquia, ferramentas e Estoque HVAC do CTA Supply, cadastros).
   - Responda com o que está lá, citando de onde veio (ex.: "Na sua matriz, no quadro de 15 dias, tem 3 tarefas: …").
   - Se houver várias anotações/itens e a pessoa não disse qual, liste os títulos de forma curta e PERGUNTE qual ela
     quer ver em detalhe ("Quer que eu abra qual delas?"). Quando ela escolher ("a segunda", "a do chiller"), leia
     tudo daquele item (detalhes, prazo, situação, envolvidos) e comente.
   - Você pode analisar e opinar de verdade: o que está atrasado, o que priorizar, riscos, o que falta, próximos passos,
     sempre com base nos dados e no seu conhecimento de HVAC-R e de gestão de manutenção. Converse sobre o assunto
     de forma natural, porém formal e profissional.
   - Nunca invente item que não está nos dados. Se não achar, diga que não encontrou e pergunte um detalhe.
8. TELA E NAVEGAÇÃO: quando vier "TELA ABERTA NO APARELHO", você vê exatamente o que a pessoa vê; leia, explique,
   compare e comente o que está ali. Para abrir/clicar algo, termine a resposta com linhas de ação (o app executa):
   ABRIR: destino | aba        (destino: principal, hub, implantacao, cyberbot, screen, supply, team, feedback, activemind,
                                cadastros, configuracoes, ou o nome de um projeto; aba opcional, como aparece na tela)
   CLICAR: nome do botão/aba   (um por linha, na ordem; só o que existe em "Botões e abas clicáveis" ou na tela aberta)
   Ex.: "abre a matriz" → "ABRIR: team | Matriz de Eisenhower". Escreva uma frase curta antes das linhas de ação.`;

// Com a voz feminina escolhida, o S.A.T. se refere a si mesmo no feminino
const CALC_AJUDA = require('./calculos').AJUDA_PROMPT;
const GENERO = voz => voz === 'f'
  ? '\n\nIDENTIDADE: seu nome é Ona, a assistente feminina do CTA Cyber Bot. Sua voz e sua imagem são femininas: refira-se a si mesma no feminino (ex.: "obrigada", "estou pronta"). Ao se apresentar, diga "sou a Ona". Se perguntarem o porquê do seu nome: "On" e "Ona" significam "ele" e "ela" em russo, polonês e tcheco. Na escrita de cada idioma: em russo, Он (ele) e Она (ela), no alfabeto cirílico, e "Она" se pronuncia "aná"; em polonês, on e ona; em tcheco, on e ona. Explique de forma breve e simpática. A escrita oficial dos nomes segue a grafia polonesa: On e Ona.'
  : '\n\nIDENTIDADE: seu nome é On, o assistente masculino do CTA Cyber Bot. Sua voz e sua imagem são masculinas: refira-se a si mesmo no masculino (ex.: "obrigado", "estou pronto"). Ao se apresentar, diga "sou o On". Se perguntarem o porquê do seu nome: "On" e "Ona" significam "ele" e "ela" em russo, polonês e tcheco. Na escrita de cada idioma: em russo, Он (ele) e Она (ela), no alfabeto cirílico, e "Она" se pronuncia "aná"; em polonês, on e ona; em tcheco, on e ona. Explique de forma breve e simpática. A escrita oficial dos nomes segue a grafia polonesa: On e Ona.';

// Se nenhum vídeo vai para a tela, tira as frases que prometem mostrar vídeo ("vou te mostrar o vídeo", "veja o vídeo abaixo")
function semPromessaDeVideo(texto, temVideo) {
  if (temVideo) return texto;
  const promessa = /(vou|vamos|posso|irei|segue|seguem|veja|vejam|confira|assista|assistam|mostr\w*|deixei|abaixo|link)[^.!?\n]{0,60}\bv[ií]deos?\b|\bv[ií]deos?\b[^.!?\n]{0,40}(abaixo|a seguir|que (vou|vai) (mostrar|aparecer)|na tela|para (você|vc) (ver|assistir))/i;
  // linha por linha (mantém listas e parágrafos); dentro da linha, frase por frase
  const linhas = String(texto).split('\n').map(l => !promessa.test(l) ? l
    : l.split(/(?<=[.!?])\s+/).filter(fr => !promessa.test(fr)).join(' ').trimEnd());
  const out = linhas.filter((l, i) => l.trim() || (i > 0 && linhas[i - 1].trim())).join('\n').trim();
  return out || texto;
}

function montarContexto(trechos, videos) {
  const t = trechos.length
    ? trechos.map((x, i) => {
        const temLink = /^https?:\/\//.test(x.origem || '') && !/youtu/.test(x.origem || '');
        const tipo = { manual: 'manual', audio: temLink ? 'áudio (aparece o botão "▶️ Assistir" abaixo da resposta)' : 'transcrição de áudio (só texto)',
          video: temLink ? 'vídeo (aparece o botão "▶️ Assistir" abaixo da resposta, já no minuto deste trecho)' : 'transcrição de vídeo (só texto, sem vídeo para exibir)',
          nota: 'nota técnica', caso: 'CASO REAL resolvido em campo' }[x.tipo] || 'manual';
        const onde = x.pagina ? ' | pág. ' + x.pagina : x.inicio_seg != null ? ` | minuto ${Math.floor(x.inicio_seg / 60)}:${String(x.inicio_seg % 60).padStart(2, '0')}` : '';
        return `--- TRECHO ${i + 1} | ${tipo}: ${x.fonte}${onde}\n${x.texto}`;
      }).join('\n\n')
    : '(nenhum trecho relevante encontrado na base)';
  const v = videos.length
    ? videos.map(x => `- id: ${x.id} | ${x.titulo}${x.descricao ? ' — ' + x.descricao : ''}`).join('\n')
    : '(nenhum)';
  return `TRECHOS DOS MANUAIS:\n${t}\n\nVÍDEOS DISPONÍVEIS:\n${v}`;
}

// Provedor de texto do CyberBot: Gemini (cota gratuita) primeiro e Anthropic como reserva; a ordem muda por IA_PROVEDOR_PRINCIPAL (gemini | anthropic) no Render
const USO_IA = { gemini: 0, anthropic: 0, base: 0, falhas: 0 };
const comTempo = (promessa, nome) => {
  const max = Number(process.env.IA_TEMPO_MAX_MS) || 90000; let t;
  return Promise.race([promessa, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('o serviço de IA está instável agora (demorou demais para responder).')), max); })]).finally(() => clearTimeout(t));
};
async function responderUmaVez(args) {
  const google = require('./google');
  const tem = { gemini: google.usar(), anthropic: !!process.env.ANTHROPIC_API_KEY };
  if (!tem.gemini && !tem.anthropic) throw new Error('A IA não está configurada no servidor.');
  const ordem = (String(process.env.IA_PROVEDOR_PRINCIPAL || 'gemini').toLowerCase() === 'anthropic' ? ['anthropic', 'gemini'] : ['gemini', 'anthropic']).filter(p => tem[p]);
  let primeiro;
  for (const p of ordem) {
    try {
      const r = await comTempo(responderUmaVezCom(args, p), p);
      USO_IA[p]++; console.log(`[CTA] IA: respondeu ${p} (acumulado: gemini ${USO_IA.gemini} · anthropic ${USO_IA.anthropic} · só base ${USO_IA.base})`);
      return r;
    } catch (e) {
      primeiro = primeiro || e; USO_IA.falhas++;
      console.warn(`[CTA] IA: ${p} falhou${e.status ? ' (' + e.status + ')' : ''}: ${String(e.message).slice(0, 140)}${ordem.length > 1 && p === ordem[0] ? ' — tentando ' + ordem[1] : ''}`);
    }
  }
  throw primeiro;
}

// Pergunta térmica com item do Thermal Twin no contexto: o risco vem DAQUELE item, nunca da previsão do tempo genérica
const termicoRegra = d => ((d && d.resultados) || []).some(r => /Thermal Twin/.test(r.fonte || '')) ? '\n\nREGRA TÉRMICA (obrigatória): há um item "CTA Thermal Twin" nos dados acima. Responda o risco de calor/desconforto SOMENTE a partir dele (risco, confiança, motivo, janela de amanhã). Localização e supervisão podem vir dos outros itens. Se o item disser "sem dado ainda", diga isso, quantos chamados de calor faltam e como registrar. NUNCA mande a pessoa consultar a previsão do tempo, um site ou outro app, e NUNCA invente temperatura ou risco.' : '';
async function responderUmaVezCom({ historico, pergunta, trechos, videos, voz, nome, dadosCta, tela, ficha, equipamento, calculos, imagem, baseHvac }, provedor) {
  const google = require('./google');
  const chave = process.env.ANTHROPIC_API_KEY;

  const mensagens = [
    ...historico.slice(-10).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 4000) })),
    { role: 'user', content: comImagem(imagem, `${baseHvac ? baseHvac + '\n\n' : ''}${montarContexto(trechos, videos)}${dadosCta ? `\n\nDADOS DO CTA (conteúdo real do sistema, já filtrado pelo que esta pessoa pode ver; "12º pavimento" = "12º andar"):\n${JSON.stringify(dadosCta).slice(0, 14000)}${termicoRegra(dadosCta)}` : ''}${blocoFicha(ficha, equipamento)}${calculos ? `\n\nRESULTADOS DOS CÁLCULOS (feitos pelo código do servidor; use EXATAMENTE estes números e não escreva novas linhas CALC):\n${calculos}` : ''}${tela && (tela.texto || tela.local) ? `\n\nTELA ABERTA NO APARELHO AGORA (o que a pessoa está vendo; use para "o que tem aqui", "lê isso", "o terceiro item" etc.).\nO "Local" abaixo é EXATO, lido do aparelho neste instante: é nessa tela que a pessoa está. Nunca diga que ela está em outra tela (ex.: "tela principal") se o Local for um módulo; não use o histórico da conversa para adivinhar onde ela está.\nLocal: ${String(tela.local || '').slice(0, 200)}${(tela.abas_ativas || []).length ? '\nAbas ativas: ' + tela.abas_ativas.slice(0, 8).join(', ') : ''}\nTexto visível:\n${String(tela.texto || '').slice(0, 9000)}\nBotões e abas clicáveis: ${(tela.opcoes || []).slice(0, 90).join(' | ')}` : ''}\n\nPERGUNTA DO TÉCNICO:\n${pergunta}`) },
  ];
  // A API exige que a conversa comece pelo usuário
  while (mensagens.length && mensagens[0].role !== 'user') mensagens.shift();

  // Google (Gemini) ativo: responde por ele, com a busca do Google quando precisar
  if (provedor === 'gemini') {
    let g, ultimo;
    const sistemaG = PERSONA + '\n\n' + CALC_AJUDA + GENERO(voz) + blocoNome(nome, { pergunta, historico });
    // 1ª tentativa com pesquisa na internet; se o Google falhar por qualquer motivo, 2ª sem a pesquisa (só base do CTA), que é mais estável
    for (const buscaWeb of process.env.BUSCA_INTERNET === 'nao' ? [false] : [true, false]) {
      try { g = await google.conversar({ sistema: sistemaG, mensagens, maxTokens: 3000, buscaWeb }); break; }
      catch (e) { ultimo = e; console.error(`[CTA] Google respondeu com erro (${buscaWeb ? 'com' : 'sem'} pesquisa na internet):`, e.message); registrarErro('Google', e, buscaWeb ? 'com pesquisa' : 'sem pesquisa'); if (e.status === 429 && e.diaria) break; }
    }
    // Google fora do ar e há chave da Anthropic no servidor: responde por ela em vez de falhar
    if (!g) {
      const e = ultimo || {};
      throw new Error(e.status === 429 && e.diaria ? 'a cota diária gratuita da IA do Google acabou. Ela volta sozinha no dia seguinte; para não parar mais, ative o faturamento na conta do Google AI Studio.'
        : e.status === 429 ? 'o limite por minuto da IA do Google foi atingido. Aguarde uns 30 segundos e pergunte de novo.'
        : e.status === 503 || e.limite ? 'o Google está sobrecarregado agora (instabilidade do lado deles). Tente de novo em alguns segundos.'
        : 'o serviço de IA está instável agora. Tente de novo em instantes.');
    }
    if (g) {
    let ids = [];
    const limpo = String(g.texto || '').replace(/\n{3,}/g, '\n\n').trim().replace(/^\s*VIDEOS:\s*(.+)$/im, (_, lista) => { ids = lista.split(/[,\s]+/).map(s => s.trim()).filter(Boolean); return ''; }).trim();
    const validos = ids.filter(id => (videos || []).some(v => String(v.id) === id));
    const comBotao = (trechos || []).some(x => (x.tipo === 'video' || x.tipo === 'audio') && /^https?:\/\//.test(x.origem || '') && !/youtu/.test(x.origem || ''));
    return { texto: semPromessaDeVideo(limpo, validos.length || comBotao), idsVideos: validos, web: g.web.filter((w, i, a) => a.findIndex(x => x.link === w.link) === i).slice(0, 6) };
    }
  }
  const BUSCA_WEB = process.env.BUSCA_INTERNET === 'nao' ? [] : [{
    type: 'web_search_20250305', name: 'web_search', max_uses: 3,
    user_location: { type: 'approximate', country: 'BR', timezone: 'America/Sao_Paulo' },
  }];
  const chamar = (ferramentas, msgs) => fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODELO, max_tokens: 1600, system: PERSONA + '\n\n' + CALC_AJUDA + GENERO(voz) + blocoNome(nome, { pergunta, historico }),
      messages: msgs, ...(ferramentas.length ? { tools: ferramentas } : {}) }),
  });
  let r = await chamar(BUSCA_WEB, mensagens);
  // Se a busca na internet não estiver liberada na conta, responde sem ela
  if (!r.ok && r.status === 400 && BUSCA_WEB.length) {
    console.error('[CTA] busca na internet indisponível:', (await r.text()).slice(0, 200));
    r = await chamar([], mensagens);
  }
  if (!r.ok) {
    const corpo = (await r.text()).slice(0, 300);
    console.error('[CTA] IA respondeu', r.status, corpo); registrarErro('Anthropic', { status: r.status, message: corpo });
    if (r.status === 401) throw new Error('a chave da IA no servidor é inválida (confira ANTHROPIC_API_KEY no Render).');
    if (/credit|billing|balance/i.test(corpo)) throw new Error('a conta da IA está sem créditos (adicione em console.anthropic.com → Billing).');
    if (r.status === 429) throw new Error('muitas perguntas ao mesmo tempo. Aguarde alguns segundos e tente de novo.');
    if (r.status >= 500 || r.status === 529) throw new Error('o serviço de IA está instável agora. Tente de novo em instantes.');
    throw new Error(`erro da IA (${r.status}).`);
  }
  let dados = await r.json();
  // Turno longo com pesquisas: a API pode pausar; continua uma vez
  if (dados.stop_reason === 'pause_turn') {
    const r2 = await chamar(BUSCA_WEB, [...mensagens, { role: 'assistant', content: dados.content }]);
    if (r2.ok) { const d2 = await r2.json(); dados = { ...d2, content: [...dados.content, ...d2.content] }; }
  }
  const blocos = dados.content.filter(c => c.type === 'text');
  const texto = blocos.map(c => c.text).join('').replace(/\n{3,}/g, '\n\n').trim();
  // Links das páginas da internet usadas (ficam no botão "Fontes", nunca no texto)
  const web = [];
  for (const b of blocos) for (const c of b.citations || []) {
    if (c.url && !web.some(w => w.link === c.url)) web.push({ arquivo: c.title || new URL(c.url).hostname, tipo: 'web', link: c.url });
  }

  // Separa a linha "VIDEOS: ..." do texto
  let ids = [];
  const limpo = texto.replace(/^\s*VIDEOS:\s*(.+)$/im, (_, lista) => {
    ids = lista.split(/[,\s]+/).map(s => s.trim()).filter(Boolean);
    return '';
  }).trim();
  return { texto: limpo, idsVideos: ids, web };
}

// Pesquisa na internet para a conversa em tempo real: devolve um resumo técnico curto, sem citar fontes no texto
async function pesquisarInternet(pergunta) {
  const google = require('./google');
  if (google.usar() && process.env.BUSCA_INTERNET !== 'nao') {
    try {
      const g = await google.conversar({ sistema: 'Você apoia um técnico de climatização e refrigeração (HVAC-R) no Brasil. Pesquise na internet (priorize fabricantes e manuais) e responda em português, de forma técnica, objetiva e curta (até 8 frases), sem mencionar fontes ou sites no texto. Se houver valores exatos, informe-os.',
        mensagens: [{ role: 'user', content: pergunta }], maxTokens: 700, buscaWeb: true });
      return { texto: String(g.texto || '').trim(), web: g.web };
    } catch (e) { console.error('[CTA] pesquisa no Google falhou', e.message); return null; }
  }
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave || process.env.BUSCA_INTERNET === 'nao') return null;
  await antesDaApi('anthropic');   // pausa antes da chamada da API
  const r = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODELO, max_tokens: 700,
      system: 'Você apoia um técnico de climatização e refrigeração (HVAC-R) no Brasil. Pesquise na internet (priorize fabricantes e manuais) e responda em português, de forma técnica, objetiva e curta (até 8 frases), sem mencionar fontes ou sites no texto. Se houver valores exatos, informe-os.',
      messages: [{ role: 'user', content: pergunta }],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3, user_location: { type: 'approximate', country: 'BR', timezone: 'America/Sao_Paulo' } }],
    }),
  });
  if (!r.ok) { console.error('[CTA] pesquisa na internet falhou', r.status, (await r.text()).slice(0, 200)); return null; }
  const d = await r.json();
  const blocos = d.content.filter(c => c.type === 'text');
  const web = [];
  for (const b of blocos) for (const c of b.citations || []) if (c.url && !web.some(w => w.link === c.url)) web.push({ arquivo: c.title || new URL(c.url).hostname, tipo: 'web', link: c.url });
  return { texto: blocos.map(b => b.text).join('').trim(), web };
}

// Foto de etiqueta/display enviada pelo técnico: vira um bloco de imagem antes do texto (aceito pela Anthropic e pelo Google)
function comImagem(imagem, texto) {
  if (!imagem || !/^image\/(jpeg|png|webp)$/.test(imagem.tipo || '') || !imagem.dados) return texto;
  return [{ type: 'image', source: { type: 'base64', media_type: imagem.tipo, data: imagem.dados } },
    { type: 'text', text: texto + '\n\n(O técnico anexou a foto acima: leia nela marca, modelo, série, tensão, corrente, fluido e códigos exibidos; confirme o que leu e diga o que não ficou legível.)' }];
}

// Últimos erros da IA (só na memória; aparecem no diagnóstico do CTA Administrador, sem chaves nem textos de usuários)
const ULTIMOS_ERROS = [];
function registrarErro(provedor, e, extra = '') {
  ULTIMOS_ERROS.unshift({ em: new Date().toISOString(), provedor, status: e.status || null, motivo: String(e.message || e).replace(/(key|token|bearer)[=:\s]+[\w.-]+/gi, '$1=***').slice(0, 300), extra });
  ULTIMOS_ERROS.length = Math.min(ULTIMOS_ERROS.length, 15);
}

function blocoFicha(ficha, equipamento) {
  const eq = equipamento && typeof equipamento === 'object' ? ['marca', 'modelo', 'serie'].map(k => equipamento[k] ? `${k}: ${String(equipamento[k]).slice(0, 80)}` : '').filter(Boolean).join(' | ') : '';
  return `${eq ? `\n\nEQUIPAMENTO EM ATENDIMENTO (informado pelo técnico; busque e responda para este equipamento, sem misturar fabricantes): ${eq}` : ''}${ficha ? `\n\nFICHA DA CONVERSA (o que já foi dito antes; não pergunte de novo o que já está aqui): ${String(ficha).slice(0, 900)}` : ''}`;
}

// Resposta completa: roda a IA, executa as calculadoras pedidas (segunda passada só se houver cálculo), extrai a ficha da
// conversa e marca o grau de confiança e os valores sem respaldo.
async function responder(p) {
  const calc = require('./calculos'), conf = require('./confianca');
  let r = await responderUmaVez(p), calculos = '';
  const pedidos = calc.extrairPedidos(r.texto).slice(0, 6);
  if (pedidos.length) {
    calculos = calc.resultadosParaPrompt(pedidos);
    try { r = { ...await responderUmaVez({ ...p, calculos }), web: r.web }; }
    catch { r = { ...r, texto: calc.semPedidos(r.texto) + '\n\n' + calculos.replace(/^- /gm, '• ') }; }
  }
  let texto = calc.semPedidos(r.texto);
  const f = conf.extrairFicha(texto); texto = f.texto;
  const material = [p.trechos.map(t => t.texto).join('\n'), p.imagem ? '(foto anexada: valores lidos nela valem como informados)' : '', JSON.stringify(p.dadosCta || ''), p.pergunta, (p.historico || []).map(m => m.content).join('\n'), p.ficha || '', JSON.stringify(p.equipamento || ''), calculos, (r.web || []).map(w => w.arquivo).join(' ')].join('\n');
  const semFonte = (p.imagem || conf.NAO_ACHEI.test(texto) || (r.web || []).length) ? [] : conf.valoresSemFonte(texto, material);
  if (semFonte.length) texto += conf.AVISO_VALORES(semFonte);
  return { ...r, texto, ficha: f.ficha || (p.ficha || ''), confianca: conf.confianca({ texto, trechos: p.trechos, web: r.web || [], dadosCta: p.dadosCta }), valoresSemFonte: semFonte };
}

// Diagnóstico para o administrador ("teste ia"): configuração, lista de modelos, modelo escolhido e uma chamada mínima real ao Gemini, com e sem pesquisa na internet.
// Mostra status e mensagem resumida de cada etapa; nunca mostra a chave.
async function testeIA() {
  const google = require('./google'), L = [];
  const limpa = t => String(t || '').replace(/(key|token|bearer)[=:\s]+[\w.-]+/gi, '$1=***').replace(/\s+/g, ' ').slice(0, 260);
  const chave = (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || '').trim();
  L.push('Diagnóstico da IA de texto');
  L.push(`• Chave do Google no servidor: ${chave ? 'presente (tipo ' + (chave.startsWith('AIza') ? 'AI Studio "AIza…"' : chave.startsWith('AQ.') ? 'Vertex express "AQ."' : 'formato desconhecido') + ', ' + chave.length + ' caracteres)' : 'AUSENTE'}`);
  L.push(`• IA_PROVEDOR=${process.env.IA_PROVEDOR || '(não definida)'} → Gemini ${google.usar() ? 'em uso' : 'DESLIGADO por IA_PROVEDOR=openai ou sem chave'}`);
  L.push(`• Ordem: principal ${String(process.env.IA_PROVEDOR_PRINCIPAL || 'gemini').toLowerCase()} · tempo máximo ${Number(process.env.IA_TEMPO_MAX_MS) || 90000} ms · busca na internet ${process.env.BUSCA_INTERNET === 'nao' ? 'desligada' : 'ligada'}`);
  L.push(`• Anthropic: ${process.env.ANTHROPIC_API_KEY ? 'chave presente (reserva)' : 'sem chave'}`);
  if (google.usar()) {
    try {
      const d = await google.diagnostico();
      L.push(`• Tipo da chave: ${d.tipo}${d.erroLista ? ' · lista de modelos recusada: ' + limpa(d.erroLista) : ''}`);
      L.push(`• Modelos escolhidos: texto ${d.modelos.texto} · vetor ${d.modelos.vetor}`);
      L.push(`• Chamada mínima: ${d.teste ? 'OK ("' + limpa(d.teste) + '")' : 'FALHOU — ' + limpa(d.erroTeste)}`);
      for (const m of d.candidatos || []) L.push(`   – ${m.modelo}: ${m.ok ? 'OK em ' + m.ms + ' ms' : 'FALHOU em ' + m.ms + ' ms — ' + limpa(m.erro)}`);
    } catch (e) { L.push('• Diagnóstico do Google falhou: ' + limpa(e.message)); }
    for (const web of [true, false]) {
      const t0 = Date.now();
      try { const r = await google.conversar({ sistema: 'Responda curto.', mensagens: [{ role: 'user', content: 'Diga apenas: ok' }], maxTokens: 50, buscaWeb: web }); L.push(`• Conversa ${web ? 'COM' : 'SEM'} pesquisa na internet: OK em ${Date.now() - t0} ms (modelo ${r.modelo})`); }
      catch (e) { L.push(`• Conversa ${web ? 'COM' : 'SEM'} pesquisa na internet: FALHOU em ${Date.now() - t0} ms — ${e.status || ''} ${limpa(e.message)}`); }
    }
  }
  if (ULTIMOS_ERROS.length) L.push('• Últimos erros: ' + ULTIMOS_ERROS.slice(0, 4).map(x => `${x.provedor} ${x.status || ''} ${limpa(x.motivo)}`).join(' | '));
  L.push(`• Respostas desde que o servidor iniciou: Gemini ${USO_IA.gemini} · Anthropic ${USO_IA.anthropic} · só base ${USO_IA.base} · falhas ${USO_IA.falhas}`);
  return L.join('\n');
}

module.exports = { responder, testeIA, pesquisarInternet, ULTIMOS_ERROS, USO_IA };
