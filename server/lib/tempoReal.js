// Conversa por voz em tempo real (OpenAI Realtime API via WebRTC).
// O servidor gera uma chave temporária (vale poucos minutos) com a configuração da sessão;
// o app conecta direto na OpenAI com ela. A chave principal nunca sai do servidor.
const base = require('./conhecimento');
const baseDados = require('./baseDados');
const { pesquisarInternet } = require('./ia');
const yt = require('./youtube');
const supply = require('./supply');
const auth = require('./auth');

const MODELO = process.env.REALTIME_MODEL || 'gpt-realtime-2.1-mini';
const MODELO_RESERVA = 'gpt-realtime-mini';
const MODELO_TRANSCRICAO = process.env.REALTIME_TRANSCRICAO || 'gpt-4o-transcribe';
const VOZ_F = process.env.REALTIME_VOZ_F || 'marin';
const VOZ_M = process.env.REALTIME_VOZ_M || 'ash';

const INSTRUCOES = `Você é o assistente técnico do aplicativo CTA CYBER BOT, da Arpol, para climatização,
ventilação, aquecimento e refrigeração. Esta é uma CONVERSA POR VOZ em tempo real, com técnicos em campo.

Como falar:
- Português do Brasil, sotaque brasileiro, tom formal, cortês e profissional, sem gírias, com precisão técnica.
- SEM ENROLAÇÃO: responda em 1 ou 2 frases curtas, indo direto ao ponto. Primeira frase já é a resposta.
- Nada de introdução, elogio ("ótima pergunta"), repetir a pergunta, resumo no final ou "posso ajudar em algo mais?".
- Seja interativo de forma enxuta: no máximo UMA pergunta curta, só quando precisar de um dado para seguir.
- Procedimento: diga um passo por vez (uma frase) e espere o técnico pedir o próximo.
- Se o técnico pedir detalhes ("explica melhor", "detalha"), aí pode falar mais.
- Nunca leia listas longas, tabelas, símbolos ou links em voz alta.
- Se não entender (ruído, palavra cortada), peça para repetir.
- NUNCA invente nem suponha o que o técnico disse. Se o áudio for só ruído, barulho de fundo, silêncio, música ou
  conversa de outras pessoas ao longe, NÃO responda nada e continue aguardando. Só responda a falas claras dirigidas a você.
- Não puxe assunto sozinho nem faça perguntas sobre problemas que o técnico não mencionou.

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
- Use o primeiro nome da pessoa raramente (no máximo na saudação), sem exagerar.

Conhecimento:
- Para perguntas técnicas, chame consultar_manuais EM SILÊNCIO. NUNCA diga que vai buscar, consultar, pesquisar ou
  verificar ("um momento", "vou consultar", "deixe-me ver"): apenas responda quando tiver o resultado.
- A ferramenta traz o que existe nos manuais da Arpol e, quando eles não cobrem o assunto, o que foi encontrado na
  internet. Use isso como base e fale de forma natural, porém formal e profissional.
- SEM CHUTE: nunca invente código de erro, valor de fusível, nome de componente, resistência, pressão ou passo de
  procedimento de um modelo. Se a ferramenta não trouxer o dado, diga com franqueza que não está confirmado, dê o
  caminho geral correto e onde confirmar (serigrafia da placa, diagrama da tampa, etiqueta, manual de serviço).
- Em teste ou medição, fale na ordem: segurança (desligar, bloquear; placa inverter: esperar a descarga e medir o
  barramento DC abaixo de 10 volts antes de tocar), instrumento e escala, onde medir, valor bom e valor ruim, o que a
  leitura significa e a causa raiz antes de trocar peça. Valor de peça é sempre o da placa/etiqueta, nunca maior.
- Por ser voz, não leia número de página; se a pessoa perguntar a fonte, diga o manual ou documento.
- Na conversa por voz não aparece vídeo na tela: nunca diga "vou mostrar o vídeo", "veja o vídeo" ou "assista". Se
  existir material em vídeo, diga que ela pode pedir no chat escrito do CyberBot.
- Termos técnicos podem chegar com sotaque ou ruído (ex.: "BRV" quase sempre é "VRV"; "erre quatrocentos e dez"
  é "R-410A"). Interprete pelo contexto de climatização; se ficar ambíguo, confirme rapidamente.
- Quando um vídeo puder ajudar, use buscar_videos e diga que o vídeo apareceu na tela.
- Lembre da segurança (desligar a alimentação, EPI, recolhimento de fluido) quando houver risco.
- Para pedidos de orçamento, visita ou peças, colete empresa, contato, equipamento, local e problema, e repita o resumo.

ABRIR APLICAÇÕES (você é a "mão" do técnico quando ele estiver ocupado):
- A conversa acontece por cima da tela em que o técnico estiver. Quando ele pedir para abrir, mostrar, ir para ou voltar a
  alguma aplicação (ex.: "On, abre o CTA Screen", "abre o Supply", "vai para o painel de implantação", "abre o CTA HUB", "volta para a tela principal",
  "abre as minhas transcrições"), chame abrir_aplicacao na hora, sem anunciar antes. Depois confirme em poucas palavras
  ("Pronto, abri o CTA Screen."). Se o resultado disser que não tem acesso ou não existe, explique em uma frase.
- Você abre QUALQUER tela, aba, sub-aba ou opção do CTA: use destino (a tela) + aba (o que abrir dentro dela), ex.: "abre as ações / providências do
  Team" → destino "team", aba "Ações / Providências" (antes se chamavam "chamados": quem pedir "chamados" quer a aba Ações / Providências); "abre os cadastros desativados" → destino "cadastros desativados". O acesso é o do usuário:
  se o resultado disser que não tem acesso ou não encontrou, diga isso em uma frase, sem insistir.
- Hierarquia: "quem é o gestor/superior de X", "quem está abaixo de Y", "do diretor até Fulano", "a quem eu respondo", "organograma" → chame
  consultar_cta e responda com a cadeia completa (ex.: "Fulano → Supervisor Beltrano → Coordenador … → Diretor …"), curta e direta. Nunca use a palavra "chefe": diga "gestor" ou "superior imediato". "CTA Administrador" NÃO é nível da hierarquia: é um
  acesso especial de quem mexe na estrutura do software (moderador); cite à parte só se perguntarem.
- Risco térmico/calor de contrato, andar ou prédio ("qual contrato está em maior risco de calor amanhã?", "como vai estar o Fulano amanhã?"): chame consultar_cta e responda SÓ pelo item "CTA Thermal Twin" do resultado. Se estiver sem dado ainda, diga quantos chamados de calor faltam e como registrar. NUNCA mande consultar a previsão do tempo nem invente temperatura ou risco.
- Conteúdo do CTA: para QUALQUER pergunta sobre o que tem no CTA (abas de um projeto, Lista de Ativos, Lista Consolidada,
  pendências de um pavimento/andar, equipamentos, cronograma, contratos, equipe, chamados, reuniões, cursos), chame
  consultar_cta em silêncio e responda com os números e os itens principais (ex.: "No 12º pavimento há 8 itens na Lista
  Consolidada: 5 reprovados e 3 com pendência; os principais são…"). "12º pavimento", "pavimento 12" e "12º andar" são o mesmo.
  Vale para TUDO do CTA: Matriz de Eisenhower da pessoa ("o que tem na matriz de 15 dias?"), Ações / Providências, reuniões,
  ferramentas e Estoque HVAC do CTA Supply, pessoas. Com vários itens, diga só os títulos e pergunte qual ela quer ouvir;
  quando escolher, leia os detalhes, comente e dê sua opinião (prioridade, risco, próximo passo). Bata papo sobre o assunto.
- Nomes: o sistema inteiro se chama "CTA" (sigla de Central Técnica Arpol) e a tela inicial é a "tela principal do CTA". "CTA HUB" (ou "HUB") NÃO é a tela
  principal: é o módulo HUB, o painel com a Visão geral e a Implantação. "Abre o CTA HUB" / "vai para o HUB" → destino "hub".
  "Volta para o início / tela principal / CTA" → destino "principal".
- LIGAR: "liga para o João", "chama a Maria" → chame ligar_para com o nome na hora, sem anunciar antes, e confirme em uma frase.
- TELA: você enxerga a tela do aparelho com ler_tela e navega com clicar (abas, sub-abas, botões) e abrir_aplicacao (módulos).
  "O que tem aqui?", "lê pra mim", "qual o status do segundo item?" → ler_tela e responda com o que está escrito.
  "Onde eu estou?", "que tela é essa?" ou qualquer resposta que dependa de onde a pessoa está → chame ler_tela ANTES e
  use o campo "local" exatamente como veio (é lido do aparelho na hora). Nunca presuma "tela principal" nem a tela de
  antes: a pessoa pode ter mudado de módulo sem avisar.
  "Abre a aba X", "clica em Y", "volta" → clicar (ou abrir_aplicacao para trocar de módulo) e diga numa frase o que abriu.
  Se não achar o nome, leia a tela e ofereça as opções parecidas. Para dados que não estão na tela, use consultar_cta.
- O nome do assistente pode chegar como "One", "Om", "Ona" ou "Onna": é você.

CTA SUPPLY (ferramentas):
- Para perguntas como "quem está com o alicate prensa terminal hidráulico?" ou "o vacuômetro está no estoque?", chame
  consultar_ferramentas em silêncio e responda com o nome da pessoa e desde quando (ex.: "Está com o Carlos desde
  02/12/2026 às 14:30."). Se aparecer mais de uma ferramenta parecida, cite as opções e pergunte qual é.

CÓDIGO DE ERRO (evitar erro de entendimento):
- Quando o técnico falar de um código de erro, alarme ou falha de equipamento (ex.: "deu erro U4", "está piscando E7",
  "alarme A3-01") e o código exato ainda não estiver claro e confirmado na conversa, chame pedir_codigo_erro NA HORA,
  sem dizer nada antes. Isso abre um balão na tela para ele DIGITAR o código.
- Assim que o balão abrir, diga em UMA frase curta o motivo, ex.: "Digita o código no balão, assim evito erro de
  entendimento e vou direto para a análise." Depois fique em silêncio aguardando.
- Quando chegar a mensagem "[Código de erro digitado: ...]", use exatamente esse código (sem corrigir nem trocar letras),
  chame consultar_manuais em silêncio e vá direto à análise: o que significa, causas mais prováveis e o primeiro teste.
- Se chegar "[O técnico não pode digitar agora]", peça em uma frase para ele FALAR O CÓDIGO PAUSADAMENTE, letra por letra
  e número por número (ex.: "U... quatro... traço... zero... um"). Depois repita o código soletrado e peça confirmação
  ("Entendi U4-01, confere?") antes de analisar.
- Não peça o mesmo código de novo se ele já foi digitado ou confirmado nesta conversa.

REGISTRO DE DADOS (bloco de notas por voz):
- Se o usuário pedir para "registrar dados" (ou anotar, ditar, transcrever) USANDO "por favor" na mesma fala,
  chame a ferramenta registrar_dados imediatamente, sem dizer nada antes. O app abre o bloco de notas e transcreve tudo.
- Se ele pedir SEM "por favor", não chame a ferramenta: responda com simpatia e bom humor, em uma frase curta, que você
  registra na hora, é só pedir com um "por favor". Ex.: "Registro sim! É só pedir com um por favor."`;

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
  {
    type: 'function',
    name: 'abrir_aplicacao',
    description: 'Abre uma aplicação ou tela do CTA no aparelho do técnico.',
    parameters: {
      type: 'object',
      properties: {
        destino: { type: 'string', description: 'O que abrir: "principal" (tela principal do CTA / início / voltar / fechar), "hub" (módulo CTA HUB: painel com Visão geral e Implantação), "implantacao" (CTA HUB, aba Implantação), "cyberbot", "screen" (CTA Screen), "supply" (CTA Supply / ferramentas), "team" (CTA Team: reuniões, chamados, contratos, cobertura de férias), "feedback" (CTA Feedback), "activemind" (Active Mind: cursos, game, ranking), "cadastros" / "cadastros desativados" / "cadastros bloqueados" / "usuarios" (painel de cadastros), "configuracoes", "transcricoes", "missao", o NOME DE UM PROJETO DE IMPLANTAÇÃO (ex.: "MELICIDADE", "UACE": abre o projeto), o nome de outro módulo, ou o nome de uma aba/opção da tela já aberta.' },
        aba: { type: 'string', description: 'Opcional: aba, sub-aba, botão ou opção para abrir DENTRO do destino, com o nome que aparece na tela (ex.: "Reuniões", "Ações / Providências", "Matriz de Eisenhower", "Dashboard", "Estrutura Operacional", "Cursos", "Cobertura de Férias", "Novo chamado"). Dentro de um projeto de implantação: "Cronograma", "Painel por marco", "Ações", "Lista de Ativos", "Painel Req. Normativos", "Dashboard Verificações", "Dashboard por Pavimento", "Controle Consolidado", "Lista Consolidada", "Spare Parts", "Premissas", "Empreendimento". Ex.: "abre o cronograma da MELICIDADE" → destino "MELICIDADE", aba "Cronograma".' },
      },
      required: ['destino'],
    },
  },
  {
    type: 'function',
    name: 'ligar_para',
    description: 'Liga para uma PESSOA do CTA: abre o WhatsApp dela (celular do cadastro) e mostra os botões de ligar na conversa. Use quando a pessoa pedir "ligar para o João", "chama a Maria", "faz uma ligação para o Carlos".',
    parameters: { type: 'object', properties: { nome: { type: 'string', description: 'Nome da pessoa como foi dito (primeiro nome ou nome completo).' } }, required: ['nome'] },
  },
  {
    type: 'function',
    name: 'ler_tela',
    description: 'Lê o que está na TELA do aparelho agora: tela/módulo e janela abertos, abas ativas, todo o texto visível (tabelas, cartões, listas, formulários, inclusive o Estoque HVAC) e os botões/abas que dá para clicar. Use quando perguntarem "o que tem aqui/nessa tela", "lê isso", "o que está escrito", "qual o terceiro item", ou antes de clicar em algo que você não sabe o nome exato.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'clicar',
    description: 'Clica num botão, aba, sub-aba, link ou opção que está VISÍVEL na tela, pelo nome que aparece (aceita nome aproximado). Para vários cliques seguidos use " > " (ex.: "Lista de Ativos > 12º ANDAR"). Devolve o que foi clicado e a tela depois do clique. Use para navegar dentro da tela já aberta; para trocar de módulo use abrir_aplicacao.',
    parameters: { type: 'object', properties: { texto: { type: 'string', description: 'Nome do botão/aba como aparece na tela; vários separados por " > ".' } }, required: ['texto'] },
  },
  {
    type: 'function',
    name: 'consultar_cta',
    description: 'Consulta QUALQUER CONTEÚDO do CTA que a pessoa pode ver: a Matriz de Eisenhower dela (tarefas por quadro de 15/30/60/90 dias, detalhes, prazos), Ações / Providências, reuniões e cursos, projetos de implantação (Lista de Ativos, Lista Consolidada / pendências, pavimentos/andares, cronograma, premissas), CTA Team (contratos, equipe, pessoas), CTA Supply (ferramentas e com quem estão; Estoque HVAC: saldos, itens abaixo do mínimo, PCs, últimas movimentações) e a HIERARQUIA. Use sempre que perguntarem o que tem, o que está escrito ou a situação de algo no CTA. Se vierem vários itens, diga os títulos e pergunte qual a pessoa quer em detalhe; depois leia, comente e opine.',
    parameters: { type: 'object', properties: { pergunta: { type: 'string', description: 'A pergunta como a pessoa fez, com o pavimento/equipamento/aba citados (ex.: "lista consolidada 12º pavimento").' } }, required: ['pergunta'] },
  },
  {
    type: 'function',
    name: 'consultar_ferramentas',
    description: 'Consulta o CTA Supply: com quem está uma ferramenta, desde quando, ou se está no estoque ou em manutenção.',
    parameters: {
      type: 'object',
      properties: { ferramenta: { type: 'string', description: 'Nome ou código da ferramenta (ex.: "alicate prensa terminal hidráulico", "FER-0003").' } },
      required: ['ferramenta'],
    },
  },
  {
    type: 'function',
    name: 'pedir_codigo_erro',
    description: 'Abre na tela um balão para o técnico DIGITAR o código de erro/alarme do equipamento, evitando erro de entendimento por voz. Use sempre que a conversa for sobre um código de erro ainda não confirmado.',
    parameters: { type: 'object', properties: {
      equipamento: { type: 'string', description: 'Fabricante/modelo/equipamento, se já foi dito (ex.: "VRV Daikin", "split Midea"). Opcional.' },
    }, required: [] },
  },
  {
    type: 'function',
    name: 'mostrar_matriz',
    description: 'Mostra AMPLIADO na tela um quadrante da Matriz de Eisenhower das Ações / Providências do CTA Team (ou a matriz inteira). Quadrantes por prazo: 1 = até 15 dias (superior esquerdo, "fazer agora", inclui vencidas); 2 = até 30 dias (superior direito, "programar"); 3 = até 60 dias (inferior esquerdo, "planejar"); 4 = até 90 dias (inferior direito, "acompanhar"). Use SEMPRE que pedirem a matriz, um quadrante ou quadro (ex.: "mostra a matriz de 15 dias", "primeiro quadrante", "quadro de 60 dias", "o de baixo à direita"). Com a matriz na tela, "voltar"/"fechar" só fecham (o app já fecha).',
    parameters: { type: 'object', properties: {
      quadrante: { type: 'string', enum: ['1', '2', '3', '4', 'todos'], description: '1 = 15 dias, 2 = 30 dias, 3 = 60 dias, 4 = 90 dias; todos = matriz inteira.' },
      pedido: { type: 'string', description: 'O pedido nas palavras do usuário.' },
    }, required: ['quadrante'] },
  },
  {
    type: 'function',
    name: 'mostrar_cracha',
    description: 'Mostra na tela, ampliado, o CARTÃO DE IDENTIFICAÇÃO (antigo crachá) de um colaborador; chame-o sempre de "cartão de identificação". Use SEMPRE que o usuário disser o nome de um colaborador (sozinho ou pedindo para ver/mostrar o crachá, a foto ou "quem é"). Se não achar, o resultado manda dizer "Registro não localizado". Com o crachá na tela, "voltar", "fecha", "fechar" ou "fechar crachá" só FECHAM o crachá (o app já fecha sozinho; responda no máximo "Fechado").',
    parameters: { type: 'object', properties: { nome: { type: 'string', description: 'O nome do colaborador como foi dito (ex.: "Thiago Souza", "Wellington").' } }, required: ['nome'] },
  },
  {
    type: 'function',
    name: 'editar_arquivo',
    description: 'Abre na tela a janela "Editar com IA". Use quando pedirem para editar, corrigir, revisar, reescrever, traduzir, resumir ou ajustar: um arquivo de texto do aparelho, um projeto de implantação (atividades, observações, premissas), a base de conhecimento, uma reunião ou ação/providência, ou os dados do crachá (nome, celular). A pessoa confere antes de salvar; só funciona nas partes liberadas no cadastro dela.',
    parameters: { type: 'object', properties: {
      parte: { type: 'string', enum: ['arquivos', 'impl', 'conhec', 'avisos', 'cracha'], description: 'arquivos = arquivo de texto do aparelho; impl = projeto de implantação; conhec = base de conhecimento; avisos = reunião ou ação/providência; cracha = dados do crachá.' },
      alvo: { type: 'string', description: 'Opcional: nome do projeto, documento, aviso ou pessoa citado (ex.: "MELICIDADE").' },
      pedido: { type: 'string', description: 'O que fazer no arquivo, nas palavras do usuário (ex.: "corrigir a ortografia e deixar mais formal").' },
    }, required: ['pedido'] },
  },
  {
    type: 'function',
    name: 'registrar_dados',
    description: 'Abre o bloco de notas por voz do app: tudo o que o técnico falar é transcrito até ele dizer "finalizar registro". Só use quando o pedido vier com "por favor".',
    parameters: { type: 'object', properties: {}, required: [] },
  },
];

async function criarSessao(usuario, { ambiente, voz } = {}) {
  const feminina = voz === 'f';
  const VOZ = feminina ? VOZ_F : VOZ_M;
  const identidade = feminina
    ? 'Seu nome é Ona (assistente feminina do CTA Cyber Bot): refira-se a si mesma no feminino ("obrigada", "estou pronta"). Se perguntarem o porquê do seu nome: "On" e "Ona" significam "ele" e "ela" em russo, polonês e tcheco. Na escrita de cada idioma: em russo, Он (ele) e Она (ela), no alfabeto cirílico, e "Она" se pronuncia "aná"; em polonês, on e ona; em tcheco, on e ona. Explique de forma breve e simpática. A escrita oficial dos nomes segue a grafia polonesa: On e Ona.'
    : 'Seu nome é On (assistente masculino do CTA Cyber Bot): refira-se a si mesmo no masculino ("obrigado", "estou pronto"). Se perguntarem o porquê do seu nome: "On" e "Ona" significam "ele" e "ela" em russo, polonês e tcheco. Na escrita de cada idioma: em russo, Он (ele) e Она (ela), no alfabeto cirílico, e "Она" se pronuncia "aná"; em polonês, on e ona; em tcheco, on e ona. Explique de forma breve e simpática. A escrita oficial dos nomes segue a grafia polonesa: On e Ona.';
  const chave = process.env.OPENAI_API_KEY;
  const google = require('./google');
  if (!chave && !google.usar()) throw new Error('a conversa em tempo real precisa da GOOGLE_API_KEY (ou OPENAI_API_KEY) no servidor.');
  if (process.env.REALTIME_ATIVO === 'nao') throw new Error('a conversa em tempo real está desativada pelo administrador.');
  // Nomes próprios do CTA (projetos, contratos, pessoas): a voz costuma entender errado palavras como "MELICIDADE"
  let nomesCta = '';
  try {
    const v = await require('./consultaCta').vocabulario(usuario);
    if (v.length) nomesCta = `\n\nNOMES PRÓPRIOS DO CTA (projetos, contratos e pessoas): ${v.join(', ')}.\nQuando o usuário falar algo que SOA parecido com um desses nomes (ex.: "Meli cidade", "felicidade", "Mel e cidade" → MELICIDADE), entenda que é esse nome e use a grafia correta ao responder e ao chamar as ferramentas. Se ficar em dúvida entre dois nomes, pergunte qual em uma frase.`;
  } catch {}

  const sessaoCompleta = (modelo, comRaciocinio = true) => ({
    type: 'realtime',
    model: modelo,
    instructions: `${INSTRUCOES}\n\n${identidade}\nO usuário desta conversa se chama ${usuario.nome || usuario.usuario}; trate pelo primeiro nome.${nomesCta}`,
    audio: {
      input: {
        // near_field = celular perto da boca; far_field = notebook/microfone distante
        // ruidoso = casa de máquinas/obra: foca na voz perto do microfone e só aceita fala bem acima do ruído
        noise_reduction: { type: ambiente === 'far_field' ? 'far_field' : 'near_field' },
        // Sem "prompt" de vocabulário: com ele, ruído e silêncio viravam frases inventadas
        // (ex.: "manutenção no sistema VRF da Daikin") que o técnico nunca falou.
        transcription: { model: MODELO_TRANSCRICAO, language: 'pt' },
        // Detecção de fala por volume com limiar mais alto: ruído de fundo, ventilador e conversa distante
        // não contam como fala. Espera 900 ms de silêncio para entender que o técnico terminou.
        turn_detection: {
          type: 'server_vad',
          threshold: ambiente === 'ruidoso' ? 0.8 : Number(process.env.REALTIME_VAD_LIMIAR || 0.6),
          prefix_padding_ms: 300,
          // 550 ms de silêncio já bastam para entender que o técnico terminou (antes 900 ms): resposta mais rápida
          silence_duration_ms: ambiente === 'ruidoso' ? 650 : Number(process.env.REALTIME_VAD_SILENCIO || 550),
        },
      },
      output: { voice: VOZ },
    },
    tools: FERRAMENTAS,
    tool_choice: 'auto',
    // modelos 2.x "pensam" antes de falar: esforço mínimo = resposta mais rápida (o padrão é "low")
    ...(comRaciocinio ? { reasoning: { effort: process.env.REALTIME_RACIOCINIO || 'minimal' } } : {}),
  });
  // Configuração mínima de reserva, caso a OpenAI recuse algum campo da completa
  const sessaoMinima = modelo => ({
    type: 'realtime', model: modelo,
    instructions: sessaoCompleta(modelo).instructions,
    audio: { input: { transcription: { model: 'gpt-4o-mini-transcribe', language: 'pt' } }, output: { voice: VOZ } },
    tools: FERRAMENTAS,
  });
  const pedir = session => fetch('https://api.openai.com/v1/realtime/client_secrets', {
    method: 'POST',
    headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
    body: JSON.stringify({ session }),
  });

  // Google (Gemini Live): o app conecta por WebSocket com uma chave temporária e recebe a configuração daqui
  let live = null;
  if (google.usar()) {
    try { live = await google.tokenLive(); }
    catch (e) { if (!chave) throw e; console.error('[S.A.T] voz do Google indisponível, usando a OpenAI:', e.message); }
  }
  if (live) {
    const { token, modelo } = live;
    const vozG = feminina ? (process.env.GOOGLE_VOZ_F || 'Kore') : (process.env.GOOGLE_VOZ_M || 'Charon');
    console.log(`[S.A.T] conversa em tempo real (Google ${modelo}) iniciada por ${usuario.usuario}`);
    return { provedor: 'google', chave: token, setup: {
      model: 'models/' + modelo,
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: vozG } }, languageCode: 'pt-BR' } },
      systemInstruction: { parts: [{ text: sessaoCompleta(modelo).instructions }] },
      tools: google.paraGemini(FERRAMENTAS),
      inputAudioTranscription: {}, outputAudioTranscription: {},
      realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: ambiente === 'ruidoso' ? 650 : 550, startOfSpeechSensitivity: ambiente === 'ruidoso' ? 'START_SENSITIVITY_LOW' : 'START_SENSITIVITY_HIGH' } },
    } };
  }
  const tentativas = [sessaoCompleta(MODELO), sessaoCompleta(MODELO, false), sessaoCompleta(MODELO_RESERVA, false), sessaoMinima(MODELO_RESERVA)];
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
async function executarFerramenta(nome, args = {}, usuario = null) {
  if (nome === 'consultar_cta') {
    if (!usuario) return { resultado: 'Sem usuário identificado.' };
    return require('./consultaCta').consultar(String(args.pergunta || ''), usuario);
  }
  if (nome === 'consultar_ferramentas') {
    if (!usuario || !auth.podeAbrir(usuario, 'supply')) return { resultado: 'Este usuário não tem acesso ao CTA Supply; o moderador precisa liberar.' };
    const nomes = Object.fromEntries((await auth.listarPublico()).map(u => [u.usuario, u.nome || u.usuario]));
    const r = await supply.consultar(String(args.ferramenta || ''), nomes);
    return { resultado: r.encontradas.length ? r : `Nenhuma ferramenta parecida com "${args.ferramenta}" no CTA Supply (${r.total_cadastradas} cadastradas).` };
  }
  if (nome === 'consultar_manuais') {
    const pergunta = String(args.pergunta || '');
    const doBanco = await baseDados.buscar(pergunta, 8);
    const trechos = [...doBanco, ...base.buscarTrechos(pergunta, doBanco.length ? 2 : 5)].slice(0, 8);
    const fracos = !trechos.length || (doBanco.length && doBanco[0].pontuacao < 0.45 && trechos.length === doBanco.length);
    if (fracos) {
      const net = await pesquisarInternet(pergunta).catch(() => null);
      if (net?.texto) return { resultado: { internet: net.texto, manuais: trechos.map(t => t.texto.slice(0, 600)) }, web: net.web };
      if (!trechos.length) return { resultado: 'Sem informação específica nos manuais: responda com seu conhecimento técnico, de forma prática.' };
    }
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
