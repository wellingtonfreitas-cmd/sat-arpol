// "Novas informações" / "Criar a partir dos arquivos", em duas etapas:
//  1) analisar: a conversa do WhatsApp vira planilha (data, hora, autor, mensagem) e a IA lê em blocos,
//     devolvendo EVENTOS estruturados (chamado, ocorrência, atividade, verificação, decisão, pendência…),
//     cada um apontando as mensagens de origem. Planilhas de ativos são mapeadas coluna a coluna.
//     Só as mensagens que ainda não foram lidas naquele projeto entram (o CTA lembra até onde leu).
//  2) aplicar: o usuário revisa/marca os eventos e o servidor inclui no projeto de forma determinística
//     (chamados por semana, ocorrências, atividades nas fases, status e apontamentos nos ativos pela TAG).
const implantacao = require('./implantacao');
const wa = require('./whatsapp');
const { lerCsv, limparPessoal, planilhaParaImp, ia } = require('./importarArquivos');

const ST = ['A Iniciar', 'Em Andamento', 'Aguardando', 'Concluído'];
const VERIF = ['Aprov.', 'Reprov.', 'Aprov. com Pendência'];
const TIPOS = ['chamado', 'ocorrencia', 'atividade', 'verificacao', 'decisao', 'pendencia', 'informativo', 'atualizacao'];
const STATUS = { aberto: 'A Iniciar', andamento: 'Em Andamento', aguardando: 'Aguardando', resolvido: 'Concluído' };
const ROT = { chamado: 'Chamado', ocorrencia: 'Ocorrência', atividade: 'Atividade', verificacao: 'Verificação', decisao: 'Decisão', pendencia: 'Pendência', informativo: 'Informativo', atualizacao: 'Atualização' };
// caracteres de conversa por chamada da IA: o Google aceita trechos bem maiores (≈4× menos pedidos, rende mais a cota)
const BLOCO = 32000, BLOCO_GOOGLE = 120000;
const tamanhoBloco = () => { try { return require('./google').usar() ? BLOCO_GOOGLE : BLOCO; } catch { return BLOCO; } };
const LIMITE = 420000; // acima disso, lê a parte mais recente
const F_CH = '05 Chamados de climatização (WhatsApp)', F_OC = '06 Ocorrências técnicas';

const chaveTag = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const ddmm = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';
const isoOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';

function sisEventos(fases, tags, abertos, pavs = [], plano = []) {
  return `Você é o analista de implantação da Arpol (manutenção de climatização/HVAC), extremamente rigoroso e preciso.
Recebe um trecho de conversa do WhatsApp de um projeto. Cada mensagem vem numa linha: "#N DD/MM/AAAA HH:MM Autor: texto".
Extraia os EVENTOS do projeto. Responda SÓ com JSON: {"emp":{"nome":"","cliente":"","local":""},"eventos":[ ... ]}
Cada evento:
{"m":[N,...],"data":"AAAA-MM-DD","hora":"HH:MM","tipo":"chamado|ocorrencia|atividade|verificacao|decisao|pendencia|informativo|atualizacao",
 "autor":"quem relatou","pav":"pavimento/andar (use a lista de pavimentos do projeto)","local":"ambiente/sala","tag":"TAG do equipamento, se citada","equip":"tipo de equipamento","serie":"nº de série, se citado",
 "desc":"o que foi pedido/aconteceu (até 200 caracteres, claro e objetivo)","itens":["cada problema/apontamento técnico separado, curto"],
 "status":"aberto|andamento|aguardando|resolvido","retorno":"resposta/solução dada e quando (DD/MM HH:MM)","resp":"Contratada|Cliente|Contratada / Cliente",
 "fase":"só para atividade: uma das fases da lista","ref":"só para atualizacao: id do item já aberto ou da atividade do PLANO (ex.: 1.3, E12, CH-01, OC-03, AT-02)","resultado":"só para verificacao: Aprov.|Reprov.|Aprov. com Pendência",
 "ini":"só para atualizacao de atividade do PLANO: data de início real AAAA-MM-DD, se o texto mostrar","fim":"idem: data de conclusão real","tarefas":["só para atualizacao do PLANO: texto EXATO das tarefas da atividade que o texto mostra como feitas"]}
Como classificar:
- chamado: pedido de atendimento do cliente/usuário (sala quente, vazamento, ruído, equipamento desligado…). Se a solução aparece depois no trecho, junte no MESMO evento (status "resolvido", retorno com a solução e o horário).
- ocorrencia: falha técnica relevante, troca de peça, problema de obra/infraestrutura, acidente, pendência técnica.
- atividade: etapa do plano de implantação (mobilização, inventário, cadastro, comissionamento, treinamento, documentação, entrega…). Fases: ${fases.join(' | ')}
- verificacao: resultado de inspeção/teste/comissionamento de um equipamento com TAG (aprovado, reprovado, aprovado com pendência). Um evento por equipamento.
  Em "itens" liste cada problema encontrado, um por item, usando de preferência ESTAS expressões (os painéis classificam por elas):
  elétrica: "sem energia", "sem alimentação", "quadro elétrico não encontrado", "quadro desligado", "cabeamento solto", "falta ligar a parte elétrica", "limpeza do quadro";
  componente: "botoeira com mau contato", "bloco de contato com defeito"; comunicação: "falta cabo de comunicação", "não está ligada no sistema de automação";
  funcionamento: "equipamento não liga", "não está climatizando", "climatiza pouco", "ruído anormal", "motoventilador desligado";
  controle: "termostato sem parametrização", "controlador com defeito"; hidráulica: "registro fechado", "sem saída de dreno", "válvula não modula", "atuador com defeito";
  isolamento/filtros: "isolamento danificado", "sem filtro"; acesso/obra: "sem acesso para manutenção", "alçapão a ampliar", "acesso inadequado", "rack próximo ao equipamento";
  cadastro: "série divergente do cadastro", "código não consta na planilha"; identificação: "sem etiqueta TAG", "placa de identificação ausente"; teste: "não testado", "reverificar".
- decisao (acordo/definição), pendencia (algo em aberto que depende de alguém), informativo (escopo, contatos-chave SEM telefone, horários, regras do local).
- atualizacao: a mensagem resolve ou muda a situação de um item JÁ ABERTO da lista abaixo, ou mostra o andamento de uma ATIVIDADE DO PLANO. Use "ref" com o id e NÃO crie outro evento.
- PLANO DE IMPLANTAÇÃO (estrutura padrão da Arpol): quando o texto mostrar que uma etapa do plano começou, avançou ou terminou
  (ex.: "mobilização concluída", "inventário do 3º andar finalizado", "treinamento da equipe amanhã", "entregamos o as built"),
  gere UM evento "atualizacao" com "ref" = id da atividade do plano, "status" (andamento/resolvido/aguardando), "ini"/"fim" quando houver data,
  "retorno" com o resumo do que foi feito, e em "tarefas" as tarefas daquela atividade que ficaram prontas (copie o texto exato da lista).
  Prefira SEMPRE atualizar a atividade do plano a criar uma "atividade" nova; crie "atividade" só se não existir nada equivalente no plano.
Regras de precisão (obrigatórias):
- Leia o trecho inteiro antes de responder. Um fato = um evento; junte pergunta, resposta e solução do mesmo assunto num evento só.
- Status: "resolvido" só se o texto confirmar a conclusão/solução; "andamento" se começou e não terminou; "aguardando" se depende de terceiro,
  peça, acesso ou do cliente; senão "aberto". Na dúvida, NÃO marque como resolvido.
- Datas: use a data da mensagem; "hoje/ontem/amanhã/segunda" convertem a partir dela; ano ausente = ano da mensagem. Nunca invente data.
- TAG: só preencha se o texto citar o equipamento (ou se ele for inequívoco pela lista de TAGs); escreva igual à lista. Não chute.
- Não repita evento que já está na lista de itens abertos: use "atualizacao".
- Textos curtos, técnicos e objetivos, em português correto; não copie gírias nem mensagens inteiras.
- Ignore cumprimentos, "ok", "obrigado", figurinhas, mídia sem contexto e conversa pessoal.
- Seja fiel ao texto: não invente nada. Todo evento precisa listar em "m" os números das mensagens de origem.
- "data"/"hora" = da primeira mensagem do evento. Datas sempre AAAA-MM-DD.
- Ocorrência ou chamado ligado a um equipamento: preencha "tag", "pav" e "local" sempre que der para saber pelo texto ou pela lista de TAGs.
- Nunca copie telefones, CPF, RG, placas, e-mails ou senhas.${tags.length ? `
TAGs conhecidas do projeto (use exatamente esta escrita quando o equipamento citado for um deles): ${tags.slice(0, 400).join(', ')}` : ''}${pavs.length ? `
Pavimentos do projeto (use exatamente estes códigos em "pav"): ${pavs.join(', ')}` : ''}${abertos.length ? `
Itens JÁ ABERTOS (para "atualizacao"):
${abertos.slice(-120).join('\n')}` : ''}${plano.length ? `
ATIVIDADES DO PLANO (id · fase · atividade · situação · tarefas):
${plano.join('\n')}` : ''}`;
}

// tenta casar a TAG citada com uma TAG conhecida do projeto
function acharTag(ev, conhecidas) {
  const mapa = new Map(conhecidas.map(t => [chaveTag(t), t]));
  const k = chaveTag(ev.tag);
  if (k && mapa.has(k)) return mapa.get(k);
  const texto = chaveTag(`${ev.tag} ${ev.desc}`);
  if (texto) for (const [kk, t] of mapa) if (kk.length >= 3 && /\d/.test(kk) && texto.includes(kk)) return t;
  return String(ev.tag || '').trim().slice(0, 40);
}

// "2º andar", "segundo pavimento", "2 pav", "térreo", "subsolo 1" → código do pavimento do projeto
const ORD = { primeiro: 1, segundo: 2, terceiro: 3, quarto: 4, quinto: 5, sexto: 6, setimo: 7, oitavo: 8, nono: 9, decimo: 10 };
const semAc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function chavePav(t) {
  const x = semAc(t).replace(/º|°|ª/g, ' ');
  if (/terreo|\bterr\b/.test(x)) return 'T';
  if (/cobertura|\bcob\b|telhado|casa de maquinas/.test(x)) return 'C';
  if (/mezanino/.test(x)) return 'M' + ((x.match(/\d+/) || [''])[0]);
  const num = (x.match(/\d+/) || [ORD[Object.keys(ORD).find(k => x.includes(k))] || ''])[0];
  if (/subsolo|\bss\b|intermedi/.test(x)) return 'S' + num;
  if (/andar|pav|piso|\bnivel\b/.test(x) && num) return 'A' + num;
  return '';
}
function normalizarPav(texto, pavs) {
  if (!texto) return '';
  const alvo = String(texto).trim(), k = chavePav(alvo);
  for (const p of pavs) if (semAc(p[0]) === semAc(alvo) || semAc(p[1]) === semAc(alvo)) return p[0];
  if (k) for (const p of pavs) if (chavePav(p[0]) === k || chavePav(p[1]) === k || chavePav(p[2]) === k) return p[0];
  // pavimento novo no padrão do projeto ("3 andar" → "3º ANDAR")
  const n = k.slice(1);
  if (k === 'T') return 'TÉRREO';
  if (k === 'C') return 'COBERTURA';
  if (k[0] === 'A' && n) return `${n}º ANDAR`;
  if (k[0] === 'S') return n ? `${n}º SUBSOLO` : 'SUBSOLO';
  if (k[0] === 'M') return n ? `MEZANINO ${n}` : 'MEZANINO';
  return alvo.toUpperCase().slice(0, 40);
}

function blocos(msgs, limite = tamanhoBloco()) {
  const out = []; let atual = [], tam = 0;
  for (const m of msgs) {
    const l = `#${m.n} ${m.data.split('-').reverse().join('/')} ${m.hora} ${m.autor}: ${limparPessoal(m.msg).replace(/\n/g, ' ⏎ ').slice(0, 1500)}`;
    if (tam + l.length > limite && atual.length) { out.push(atual.join('\n')); atual = []; tam = 0; }
    atual.push(l); tam += l.length + 1;
  }
  if (atual.length) out.push(atual.join('\n'));
  return out;
}

const limparEvento = (e, fases) => ({
  tipo: TIPOS.includes(e.tipo) ? e.tipo : 'informativo',
  data: isoOk(e.data), hora: /^\d{2}:\d{2}$/.test(e.hora || '') ? e.hora : '',
  autor: String(e.autor || '').slice(0, 60), pav: String(e.pav || '').slice(0, 40), serie: String(e.serie || '').slice(0, 40),
  itens: (Array.isArray(e.itens) ? e.itens : []).map(x => limparPessoal(String(x || '')).trim().slice(0, 160)).filter(Boolean).slice(0, 12),
  local: String(e.local || '').slice(0, 80), tag: String(e.tag || '').slice(0, 40), equip: String(e.equip || '').slice(0, 60),
  desc: limparPessoal(String(e.desc || '')).slice(0, 300), retorno: limparPessoal(String(e.retorno || '')).slice(0, 300),
  status: STATUS[e.status] ? e.status : 'aberto', resp: ['Contratada', 'Cliente', 'Contratada / Cliente'].includes(e.resp) ? e.resp : 'Contratada',
  fase: fases.includes(e.fase) ? e.fase : '', ref: String(e.ref || '').slice(0, 12), resultado: VERIF.includes(e.resultado) ? e.resultado : '',
  m: (Array.isArray(e.m) ? e.m : []).map(Number).filter(Number.isFinite).slice(0, 30),
  ini: isoOk(e.ini), fim: isoOk(e.fim),
  tarefas: (Array.isArray(e.tarefas) ? e.tarefas : []).map(x => String(x || '').trim().slice(0, 160)).filter(Boolean).slice(0, 20),
});

// lê de volta o CSV/HTML de eventos salvo pela revisão (cabeçalho: ID; Incluir; Data; …; O que aconteceu; …)
const TIPO_DE = { chamado: 'chamado', ocorrencia: 'ocorrencia', atividade: 'atividade', verificacao: 'verificacao', atualizacao: 'atualizacao', decisao: 'decisao', pendencia: 'pendencia', informativo: 'informativo' };
const SIT_DE = { aberto: 'aberto', 'em andamento': 'andamento', andamento: 'andamento', aguardando: 'aguardando', resolvido: 'resolvido' };
function eventosSalvos(texto, fases) {
  const linhas = lerCsv(texto.replace(/^\ufeff/, ''));
  if (linhas.length < 2) return null;
  const cab = linhas[0].map(c => semAc(c).trim());
  if (cab[0] !== 'id' || !cab.includes('tipo') || !cab.includes('o que aconteceu')) return null;
  const col = n => cab.indexOf(n), v = (l, n) => col(n) >= 0 ? String(l[col(n)] ?? '').replace(/ ⏎ /g, '\n').trim() : '';
  const iso = t => { const m = String(t).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  return linhas.slice(1).filter(l => v(l, 'o que aconteceu') || v(l, 'retorno / solucao')).map(l => {
    const e = limparEvento({ tipo: TIPO_DE[semAc(v(l, 'tipo'))] || 'informativo', data: iso(v(l, 'data')), hora: v(l, 'hora'), pav: v(l, 'pavimento'), local: v(l, 'local'), tag: v(l, 'tag'),
      desc: v(l, 'o que aconteceu'), itens: v(l, 'apontamentos').split('|').map(x => x.trim()).filter(Boolean), status: SIT_DE[semAc(v(l, 'situacao'))] || 'aberto',
      resultado: v(l, 'resultado'), retorno: v(l, 'retorno / solucao'), resp: v(l, 'responsavel'), autor: v(l, 'autor'), ref: v(l, 'atualiza'), fase: v(l, 'fase'),
      m: v(l, 'mensagens').split(',').map(x => Number(x.trim())).filter(Boolean),
      ini: iso(v(l, 'inicio')), fim: iso(v(l, 'fim')), tarefas: v(l, 'tarefas feitas').split('|').map(x => x.trim()).filter(Boolean) }, fases);
    e.sel = !/^n(a|ã)o$/i.test(v(l, 'incluir'));
    return e;
  });
}

// ---------- 1) ANALISAR ----------
async function analisar({ id, arquivos }, progresso = () => {}) {
  if (!Array.isArray(arquivos) || !arquivos.length) throw new Error('Inclua pelo menos um arquivo.');
  const atual = id ? (await implantacao.obter(id)) : null;
  if (id && !atual) throw new Error('Projeto não encontrado.');
  // projeto novo: parte da estrutura do UACE (atividades, fases e tarefas em branco), que os arquivos vão preencher
  const d = (atual && atual.dados) || implantacao.modelo('estrutura');
  const fases = [...new Set([...implantacao.modelo('estrutura').rows.map(r => r.f), ...(d.rows || []).map(r => r.f).filter(Boolean)])];
  let tags = (d.at || []).map(a => a.t).filter(Boolean);
  const pavs = (Array.isArray(d.pav) ? d.pav : []).map(p => [String(p[0] || ''), String(p[1] || ''), String(p[2] || '')]).filter(p => p[0]);
  const ativoPor = new Map((d.at || []).map(a => [chaveTag(a.t), a]));
  const res = { conversas: [], planilhas: [], eventos: [], emp: {}, avisos: [] };
  const evs = [];
  const textos = [];

  // planilhas primeiro: a Lista de Ativos ajuda a reconhecer as TAGs das conversas
  for (const a of arquivos) {
    if (!a || !a.texto) continue;
    if (a.tipo === 'planilha') {
      // planilha/HTML de eventos salvo na revisão (e corrigido pelo usuário): volta direto, sem IA
      const ev = eventosSalvos(String(a.texto), fases);
      if (ev) { for (const e of ev) { e.id = 'E' + (evs.length + 1); e.arquivo = a.nome; e.origem = `Arquivo ${a.nome}`; evs.push(e); } res.planilhas.push({ nome: a.nome, ativos: 0, novos: 0, eventos: ev.length, imp: null }); continue; }
      try {
        const imp = await planilhaParaImp({ nome: String(a.nome), texto: String(a.texto) });
        if (!imp) continue;
        if (imp.texto) { textos.push({ nome: a.nome, msgs: lerCsv(a.texto).slice(0, 600).map((l, i) => ({ n: i + 1, data: '', hora: '', autor: 'planilha', msg: l.join(' | ') })) }); continue; }
        if (imp.ver) {
          // relatório de verificação: cada linha vira um evento de verificação (revisado na tela)
          for (const v of imp.ver) {
            const itens = String(v.ap || '').split(/;|\n|\s•\s/).map(x => x.trim()).filter(Boolean).slice(0, 12);
            evs.push({ id: 'E' + (evs.length + 1), tipo: 'verificacao', data: v.dt, hora: '', autor: 'Planilha', pav: v.p, local: v.l, tag: v.t, equip: v.te || v.d, serie: v.s,
              desc: (itens[0] || (v.v ? `Verificação: ${v.v}` : 'Verificação registrada')).slice(0, 300), itens, retorno: v.o.slice(0, 300), status: v.v === 'Aprov.' ? 'resolvido' : 'aberto',
              resp: 'Contratada', fase: '', ref: '', resultado: v.v, m: [], arquivo: a.nome, origem: `Planilha ${a.nome}` });
          }
          res.planilhas.push({ nome: a.nome, ativos: 0, novos: 0, verificacoes: imp.ver.length, resumo: '', imp: null });
          continue;
        }
        // pavimentos da planilha no padrão do projeto ("2º andar" = "2º ANDAR")
        if (pavs.length) for (const x of imp.at) x.p = normalizarPav(x.p, pavs);
        if (!imp.pav.length && imp.at.length) imp.pav = [...new Set(imp.at.map(x => x.p))].filter(p => !pavs.some(q => q[0] === p)).map(p => [p, p.charAt(0) + p.slice(1).toLowerCase(), '']);
        for (const x of imp.at) if (!ativoPor.has(chaveTag(x.t))) ativoPor.set(chaveTag(x.t), x);
        const existentes = new Set(tags.map(chaveTag));
        const novos = imp.at.filter(x => !existentes.has(chaveTag(x.t))).length;
        res.planilhas.push({ nome: a.nome, ativos: imp.at.length, novos, resumo: (imp.prem[0] || {}).d || '', imp });
        tags.push(...imp.at.map(x => x.t).filter(Boolean));
      } catch (e) { res.avisos.push(`${a.nome}: ${e.message}`); }
      continue;
    }
    const conv = wa.lerConversa(a.texto);
    if (!conv.ehWhatsapp) {
      // texto comum: cada parágrafo vira uma "mensagem" sem data
      const par = String(a.texto).split(/\n\s*\n/).map(t => t.trim()).filter(Boolean).slice(0, 2000);
      textos.push({ nome: a.nome, msgs: par.map((t, i) => ({ n: i + 1, data: '', hora: '', autor: 'texto', msg: t })) });
      continue;
    }
    const chave = wa.chaveConversa(a.nome);
    const marca = ((d.whats || {})[chave]) || null;
    let msgs = conv.msgs;
    // só o que ainda não foi lido neste projeto
    if (marca && marca.ultima) {
      const ass = new Set(marca.ass || []);
      msgs = msgs.filter(m => { const k = `${m.data} ${m.hora}`; return k > marca.ultima || (k === marca.ultima && !ass.has(wa.assinatura(m))); });
    }
    const total = conv.msgs.length;
    let cortado = false, tam = 0;
    for (let i = msgs.length - 1; i >= 0; i--) { tam += msgs[i].msg.length + 40; if (tam > LIMITE) { msgs = msgs.slice(i + 1); cortado = true; break; } }
    const ult = msgs.length ? msgs[msgs.length - 1] : null;
    const ultima = ult ? `${ult.data} ${ult.hora}` : (marca && marca.ultima) || '';
    res.conversas.push({
      nome: a.nome, chave, total, novas: msgs.length, jaLidas: marca ? total - msgs.length : 0, cortado,
      de: msgs[0] ? msgs[0].data : '', ate: ult ? ult.data : '', participantes: [...new Set(msgs.map(m => m.autor))].slice(0, 40),
      marca: { ultima, ass: msgs.filter(m => `${m.data} ${m.hora}` === ultima).map(wa.assinatura) },
      msgs,
    });
    if (cortado) res.avisos.push(`${a.nome}: conversa muito longa; foram lidas as mensagens mais recentes (a planilha baixada mostra o que foi lido).`);
    if (marca && !msgs.length) res.avisos.push(`${a.nome}: nenhuma mensagem nova desde ${marca.ultima.split(' ')[0].split('-').reverse().join('/')}.`);
    if (msgs.length) textos.push({ nome: a.nome, msgs, conversa: res.conversas.length - 1 });
  }

  // leitura pela IA, bloco a bloco, levando a lista do que está em aberto
  const codPavs = [...new Set([...pavs.map(p => p[0]), ...res.planilhas.flatMap(p => p.imp ? p.imp.at.map(x => x.p) : [])])];
  // atividades do plano = as da estrutura padrão (UACE) e as que seguem as mesmas fases com lista de tarefas
  const estr = implantacao.modelo('estrutura').rows, idsPlano = new Set(estr.map(r => r.id)), fasesPlano = new Set(estr.map(r => r.f));
  const ehPlano = r => idsPlano.has(r.id) || (!/^(CH|OC)-/.test(String(r.id)) && fasesPlano.has(r.f) && (r.tk || []).length > 1);
  const abertosProj = (d.rows || []).filter(r => r.st !== 'Concluído' && !ehPlano(r)).map(r => `${r.id} · ${String(r.n).slice(0, 90)} · ${r.st || 'A Iniciar'}`);
  const plano = (d.rows || []).filter(r => ehPlano(r) && r.st !== 'Concluído').slice(0, 120)
    .map(r => `${r.id} · ${String(r.f || '').slice(0, 40)} · ${String(r.n).slice(0, 100)} · ${r.st || 'A Iniciar'}${(r.tk || []).length ? ' · tarefas: ' + r.tk.filter(t => !t.ok).map(t => String(t.t).slice(0, 70)).slice(0, 12).join('; ') : ''}`);
  let nBlocos = 0, cotaAcabou = '';
  const todos = textos.map(t => ({ ...t, partes: blocos(t.msgs) }));
  let totalBlocos = todos.reduce((s, t) => s + t.partes.length, 0);
  const maxSaida = tamanhoBloco() === BLOCO_GOOGLE ? 60000 : 12000;
  for (const t of todos) {
    const porN = new Map(t.msgs.map(m => [m.n, m]));
    const fila = [...t.partes];
    while (fila.length) {
      const parte = fila.shift();
      nBlocos++;
      if (cotaAcabou) { res.avisos.push(`${t.nome} (parte ${nBlocos}): não lida, ${cotaAcabou}`); continue; }
      progresso(`Lendo ${t.nome}: parte ${nBlocos} de ${totalBlocos}…`);
      const abertos = [...abertosProj, ...evs.filter(e => e.tipo !== 'atualizacao' && !['resolvido'].includes(e.status) && ['chamado', 'ocorrencia', 'atividade', 'pendencia'].includes(e.tipo))
        .map(e => `${e.id} · ${ddmm(e.data)} · ${e.tipo} · ${e.tag ? e.tag + ' · ' : ''}${e.desc.slice(0, 90)} · ${e.status}`)];
      let r;
      try { r = await ia(sisEventos(fases, tags, abertos, codPavs, plano), `Arquivo: ${t.nome}\n\n${parte}`, maxSaida); }
      catch (e) {
        // resposta grande demais para um pedido: divide o trecho em dois e lê cada metade
        const linhas = parte.split('\n');
        if (/incompleto|grande demais|legível/.test(e.message) && linhas.length > 30) {
          const meio = linhas.length >> 1;
          fila.unshift(linhas.slice(0, meio).join('\n'), linhas.slice(meio).join('\n'));
          nBlocos--; totalBlocos++; continue;
        }
        // cota diária acabou: não adianta tentar as outras partes agora
        if (/cota gratuita diária/.test(e.message)) cotaAcabou = 'a cota gratuita diária do Google acabou (volta amanhã).';
        res.avisos.push(`${t.nome} (parte ${nBlocos}): ${e.message}`); continue;
      }
      if (r.emp && typeof r.emp === 'object') for (const k of ['nome', 'cliente', 'local']) if (!res.emp[k] && r.emp[k]) res.emp[k] = String(r.emp[k]).slice(0, 120);
      for (const bruto of Array.isArray(r.eventos) ? r.eventos : []) {
        const e = limparEvento(bruto, fases);
        // atualização de um evento deste mesmo envio: muda o evento original
        if (e.tipo === 'atualizacao' && /^E\d+$/.test(e.ref)) {
          const alvo = evs.find(x => x.id === e.ref);
          if (alvo) { if (e.status) alvo.status = e.status; if (e.retorno || e.desc) alvo.retorno = [alvo.retorno, e.retorno || e.desc].filter(Boolean).join(' · ').slice(0, 300); alvo.m.push(...e.m); continue; }
        }
        if (e.tipo === 'atualizacao' && !(d.rows || []).some(x => x.id === e.ref)) e.tipo = 'informativo';
        if (!e.desc && !e.retorno) continue;
        const m0 = porN.get(e.m[0]);
        if (!e.data && m0) { e.data = m0.data; e.hora = m0.hora; }
        e.tag = acharTag(e, tags);
        const at = e.tag && ativoPor.get(chaveTag(e.tag));
        e.pav = e.pav ? normalizarPav(e.pav, pavs.length ? pavs : codPavs.map(c => [c, c, ''])) : (at ? at.p : '');
        if (!e.local && at) e.local = at.l || '';
        if (!e.autor && m0) e.autor = m0.autor;
        e.id = 'E' + (evs.length + 1);
        e.arquivo = t.nome;
        evs.push(e);
      }
      // trecho das mensagens de origem, para conferir na revisão
      for (const e of evs) if (!e.origem) e.origem = e.m.map(n => porN.get(n)).filter(Boolean).slice(0, 6).map(m => `${ddmm(m.data)} ${m.hora} ${m.autor}: ${limparPessoal(m.msg).slice(0, 160)}`).join('\n');
    }
  }
  // cada mensagem recebe o evento que ela gerou (aparece na planilha baixada)
  for (const c of res.conversas) for (const m of c.msgs) { m.evento = ''; m.msg = limparPessoal(m.msg); }
  for (const e of evs) {
    const c = res.conversas.find(x => x.nome === e.arquivo); if (!c) continue;
    const set = new Set(e.m);
    for (const m of c.msgs) if (set.has(m.n)) m.evento = m.evento ? m.evento + ', ' + e.id : e.id;
  }
  // TAG que ainda não está na Lista de Ativos (vira ativo novo ao incluir)
  for (const e of evs) { if (e.autor === 'Planilha') e.tag = acharTag(e, tags); if (e.tipo === 'verificacao' && e.pav) e.pav = normalizarPav(e.pav, pavs.length ? pavs : codPavs.map(c => [c, c, ''])); e.tagNova = !!(e.tag && !ativoPor.has(chaveTag(e.tag))); }
  res.eventos = evs;
  res.pavs = codPavs;
  res.conhecidas = [...ativoPor.keys()].filter(Boolean).slice(0, 20000);
  res.tags = tags.length;
  return res;
}

// ---------- 2) APLICAR (eventos revisados) ----------
function semanaDe(iso) {
  const dt = new Date(iso + 'T12:00:00Z'); const dia = (dt.getUTCDay() + 6) % 7;
  const ini = new Date(dt); ini.setUTCDate(dt.getUTCDate() - dia);
  const fim = new Date(ini); fim.setUTCDate(ini.getUTCDate() + 6);
  const f = x => x.toISOString().slice(0, 10);
  return { ini: f(ini), fim: f(fim), rotulo: `Chamados semana ${ddmm(f(ini))} a ${ddmm(f(fim))}` };
}
const proximoId = (ids, pre) => { let n = 1; while (ids.has(`${pre}-${String(n).padStart(2, '0')}`)) n++; const id = `${pre}-${String(n).padStart(2, '0')}`; ids.add(id); return id; };

// Lista de Ativos a partir de um evento com TAG: cria o ativo se faltar, completa campos vazios,
// registra o histórico nas Observações (formato "DD/MM/AAAA HH:MM · autor: texto", lido pelos painéis)
// e, nas verificações, o resultado e os apontamentos (base do Painel Req. Normativos, Dashboards e Controle/Lista Consolidada).
function ativoDoEvento(d, e, resumo) {
  d.at = Array.isArray(d.at) ? d.at : []; d.pav = Array.isArray(d.pav) ? d.pav : [];
  const pavs = d.pav.map(p => [String(p[0]), String(p[1] || ''), String(p[2] || '')]);
  let a = d.at.find(x => chaveTag(x.t) === chaveTag(e.tag));
  const pav = e.pav ? normalizarPav(e.pav, pavs) : '';
  if (!a) {
    if (!['verificacao', 'ocorrencia', 'chamado'].includes(e.tipo)) return;
    a = { p: pav || 'GERAL', l: e.local, t: e.tag, d: e.equip || '', s: e.serie || '', te: e.equip || '', f: 'HVAC', c: 'Arpol', st: '', v: '', r: e.autor === 'Planilha' ? 'Relatório de verificação' : 'WhatsApp', o: '', a: '' };
    d.at.push(a); resumo.ativos++;
  } else {
    if (!a.p && pav) a.p = pav;
    if (!a.l && e.local) a.l = e.local;
    if (!a.s && e.serie) a.s = e.serie;
    if (!a.te && e.equip) a.te = e.equip;
  }
  if (a.p && !d.pav.some(p => p[0] === a.p)) d.pav.push([a.p, a.p.charAt(0) + a.p.slice(1).toLowerCase(), '']);
  const quando = e.data ? `${e.data.split('-').reverse().join('/')} ${e.hora || '00:00'}` : new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + ' 00:00';
  const texto = e.tipo === 'verificacao'
    ? [e.resultado ? `Verificação ${e.resultado}` : 'Verificação', (e.itens.length ? e.itens : [e.desc]).join('; '), e.retorno].filter(Boolean).join(' — ')
    : `${ROT[e.tipo] || e.tipo}: ${e.desc}${e.retorno ? ' — ' + e.retorno : ''}`;
  const linha = `${quando} · ${e.autor || 'WhatsApp'}: ${texto}`.slice(0, 600);
  if (!String(a.o || '').includes(texto)) a.o = a.o ? `${a.o}\n${linha}` : linha;
  if (e.tipo === 'verificacao' && e.resultado) {
    a.v = e.resultado; resumo.verificacoes++;
    // apontamentos: um problema por linha (aprovado sem ressalvas não gera apontamento)
    if (e.resultado !== 'Aprov.') {
      let ap = String(a.a || '');
      for (const it of (e.itens.length ? e.itens : [e.desc])) if (it && !ap.toLowerCase().includes(it.toLowerCase())) { ap = ap ? ap + '\n' + it : it; resumo.apontamentos++; }
      a.a = ap;
    }
  } else resumo.historicos = (resumo.historicos || 0) + 1;
}

async function aplicar({ id, nome, eventos = [], planilhas = [], conversas = [], emp = {} }, autor) {
  let projId = id, criado = false;
  if (!projId) {
    if (!String(nome || '').trim()) throw new Error('Informe o nome do projeto.');
    const p = await implantacao.criar({ nome, modelo: 'estrutura' }, autor); projId = p.id; criado = true;
  }
  const resumo = { ativos: 0, chamados: 0, ocorrencias: 0, atividades: 0, atualizadas: 0, verificacoes: 0, apontamentos: 0, premissas: 0 };
  // planilhas de ativos (já mapeadas na análise)
  for (const pl of Array.isArray(planilhas) ? planilhas : []) {
    if (!pl || !pl.imp) continue;
    const imp = { ...pl.imp, chave: 'arq:' + pl.nome + ':' + Date.now() };
    const r = await implantacao.aplicarImp(projId, imp, autor, pl.nome);
    if (r) { resumo.ativos += r.ativos; resumo.premissas += r.premissas; }
  }
  const evs = (Array.isArray(eventos) ? eventos : []).slice(0, 3000).map(e => ({ ...limparEvento(e, [...new Set([e.fase].filter(Boolean))]), fase: String(e.fase || '').slice(0, 80), id: e.id }))
    .sort((x, y) => `${x.data} ${x.hora}`.localeCompare(`${y.data} ${y.hora}`));
  const prem = [];
  await implantacao.editarDados(projId, d => {
    d.rows = Array.isArray(d.rows) ? d.rows : [];
    const ids = new Set(d.rows.map(r => r.id));
    const tarefa = e => ({ t: `${ddmm(e.data)}${e.hora ? ' ' + e.hora : ''} · ${[e.local, e.tag].filter(Boolean).join(' / ') || 'geral'} · ${e.desc}${e.retorno ? ' — ' + e.retorno : ''}`.slice(0, 300), p: e.data, ok: e.status === 'resolvido' });
    // chamados agrupados por semana (acrescenta na linha da semana, se já existir)
    const porSemana = new Map();
    for (const e of evs.filter(e => e.tipo === 'chamado' && e.data)) { const s = semanaDe(e.data); if (!porSemana.has(s.rotulo)) porSemana.set(s.rotulo, { s, itens: [] }); porSemana.get(s.rotulo).itens.push(e); }
    for (const { s, itens } of porSemana.values()) {
      let row = d.rows.find(r => String(r.n || '').startsWith(s.rotulo));
      if (!row) { row = { id: proximoId(ids, 'CH'), n: s.rotulo, f: F_CH, r: 'Contratada', e: 'Equipe Fixa', st: 'A Iniciar', ob: '', ini: s.ini, fim: s.fim, tk: [] }; d.rows.push(row); }
      row.tk = Array.isArray(row.tk) ? row.tk : [];
      for (const e of itens) { const t = tarefa(e); if (!row.tk.some(x => x.t === t.t)) { row.tk.push(t); resumo.chamados++; } }
      row.n = `${s.rotulo} (${row.tk.length} chamado${row.tk.length > 1 ? 's' : ''})`;
      const abertos = row.tk.filter(x => !x.ok).length;
      row.st = abertos ? 'Em Andamento' : 'Concluído';
      row.ob = abertos ? `${abertos} chamado(s) sem retorno registrado.` : 'Todos os chamados da semana atendidos.';
    }
    for (const e of evs) {
      if (e.tipo === 'ocorrencia' || e.tipo === 'atividade') {
        const desc = e.desc || e.retorno;
        if (d.rows.some(r => r.n === desc.slice(0, 120))) continue;
        d.rows.push({ id: proximoId(ids, e.tipo === 'ocorrencia' ? 'OC' : 'AT'), n: desc.slice(0, 120), f: e.tipo === 'ocorrencia' ? F_OC : (e.fase || F_OC), r: e.resp, e: 'Equipe Fixa',
          st: STATUS[e.status] || 'A Iniciar', ob: [e.tag && `TAG ${e.tag}`, e.local, e.retorno].filter(Boolean).join(' · ').slice(0, 800), ini: e.data, fim: e.status === 'resolvido' ? e.data : '', tk: [tarefa(e)] });
        resumo[e.tipo === 'ocorrencia' ? 'ocorrencias' : 'atividades']++;
      } else if (e.tipo === 'atualizacao') {
        const r = d.rows.find(x => x.id === e.ref); if (!r) continue;
        // não volta uma atividade concluída para trás
        if (STATUS[e.status] && !(r.st === 'Concluído' && e.status !== 'resolvido')) r.st = STATUS[e.status];
        const txt = `${e.data ? `[${ddmm(e.data)}] ` : ''}${e.retorno || e.desc}`;
        if (!String(r.ob || '').includes(txt)) r.ob = (r.ob ? `${r.ob} · ${txt}` : txt).slice(0, 1500);
        if (e.ini && (!r.ini || e.ini < r.ini)) r.ini = e.ini;
        if (!r.ini && ['andamento', 'resolvido', 'aguardando'].includes(e.status)) r.ini = e.data;
        if (e.fim && e.status === 'resolvido') r.fim = e.fim;
        if (e.status === 'resolvido' && !r.fim) r.fim = e.data;
        // tarefas da atividade que o texto mostra como feitas
        const norm = s => semAc(String(s || '')).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
        for (const tt of e.tarefas || []) { const k = norm(tt); const t = (r.tk || []).find(x => norm(x.t) === k) || (k.length > 8 && (r.tk || []).find(x => norm(x.t).includes(k) || k.includes(norm(x.t)))); if (t && !t.ok) { t.ok = true; t.p = t.p || e.data; } }
        if (e.status === 'resolvido') for (const t of r.tk || []) if (!t.ok) { t.ok = true; t.p = t.p || e.data; }
        resumo.atualizadas++;
      } else if (['decisao', 'pendencia', 'informativo'].includes(e.tipo)) {
        prem.push({ b: `[${ddmm(e.data) || 's/ data'}] ${e.desc.slice(0, 180)}`, c: { decisao: 'Decisão', pendencia: 'Pendência', informativo: 'Informativo' }[e.tipo], d: e.retorno || null });
      }
      if (e.tag) ativoDoEvento(d, e, resumo);
    }
    // lembra até onde cada conversa foi lida (no próximo envio só entram as mensagens novas)
    d.whats = d.whats && typeof d.whats === 'object' ? d.whats : {};
    for (const c of Array.isArray(conversas) ? conversas : []) if (c && c.chave && c.marca && c.marca.ultima) d.whats[String(c.chave).slice(0, 80)] = { ultima: String(c.marca.ultima).slice(0, 16), ass: (c.marca.ass || []).slice(0, 50).map(String), em: new Date().toISOString() };
  }, autor);
  // premissas, status e apontamentos pelo caminho já existente (casa a TAG com a Lista de Ativos)
  const nomes = [...(planilhas || []).map(p => p.nome), ...(conversas || []).map(c => c.nome)].filter(Boolean);
  prem.unshift({ b: `${criado ? 'PROJETO CRIADO A PARTIR DOS ARQUIVOS' : 'NOVAS INFORMAÇÕES ADICIONADAS'} (${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })})`, c: null, d: nomes.join(' · ') });
  const r = await implantacao.aplicarImp(projId, { chave: 'rev:' + Date.now(), emp: emp || {}, prem, rows: [], at: [], pav: [] }, autor, 'revisão de conversas');
  if (r) { resumo.premissas += r.premissas; }
  return { id: projId, criado, resumo };
}

module.exports = { analisar, aplicar, acharTag, semanaDe, normalizarPav, eventosSalvos };
