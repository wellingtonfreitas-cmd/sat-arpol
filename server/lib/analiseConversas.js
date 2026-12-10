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
const BLOCO = 32000; // caracteres de conversa por chamada da IA
const LIMITE = 420000; // acima disso, lê a parte mais recente
const F_CH = '05 Chamados de climatização (WhatsApp)', F_OC = '06 Ocorrências técnicas';

const chaveTag = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const ddmm = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';
const isoOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';

function sisEventos(fases, tags, abertos) {
  return `Você é o analista de implantação da Arpol (manutenção de climatização/HVAC).
Recebe um trecho de conversa do WhatsApp de um projeto. Cada mensagem vem numa linha: "#N DD/MM/AAAA HH:MM Autor: texto".
Extraia os EVENTOS do projeto. Responda SÓ com JSON: {"emp":{"nome":"","cliente":"","local":""},"eventos":[ ... ]}
Cada evento:
{"m":[N,...],"data":"AAAA-MM-DD","hora":"HH:MM","tipo":"chamado|ocorrencia|atividade|verificacao|decisao|pendencia|informativo|atualizacao",
 "local":"pavimento / ambiente","tag":"TAG do equipamento, se citada","equip":"tipo de equipamento","desc":"o que foi pedido/aconteceu (até 200 caracteres, claro e objetivo)",
 "status":"aberto|andamento|aguardando|resolvido","retorno":"resposta/solução dada e quando (DD/MM HH:MM)","resp":"Contratada|Cliente|Contratada / Cliente",
 "fase":"só para atividade: uma das fases da lista","ref":"só para atualizacao: id do item já aberto (ex.: E12, CH-01, OC-03, AT-02)","resultado":"só para verificacao: Aprov.|Reprov.|Aprov. com Pendência"}
Como classificar:
- chamado: pedido de atendimento do cliente/usuário (sala quente, vazamento, ruído, equipamento desligado…). Se a solução aparece depois no trecho, junte no MESMO evento (status "resolvido", retorno com a solução e o horário).
- ocorrencia: falha técnica relevante, troca de peça, problema de obra/infraestrutura, acidente, pendência técnica.
- atividade: etapa do plano de implantação (mobilização, inventário, cadastro, comissionamento, treinamento, documentação, entrega…). Fases: ${fases.join(' | ')}
- verificacao: resultado de inspeção/teste de um equipamento com TAG (aprovado, reprovado, aprovado com pendência).
- decisao (acordo/definição), pendencia (algo em aberto que depende de alguém), informativo (escopo, contatos-chave SEM telefone, horários, regras do local).
- atualizacao: a mensagem resolve ou muda a situação de um item JÁ ABERTO da lista abaixo. Use "ref" com o id e NÃO crie outro evento.
- Ignore cumprimentos, "ok", "obrigado", figurinhas, mídia sem contexto e conversa pessoal.
- Seja fiel ao texto: não invente nada. Todo evento precisa listar em "m" os números das mensagens de origem.
- "data"/"hora" = da primeira mensagem do evento. Datas sempre AAAA-MM-DD.
- Nunca copie telefones, CPF, RG, placas, e-mails ou senhas.${tags.length ? `
TAGs conhecidas do projeto (use exatamente esta escrita quando o equipamento citado for um deles): ${tags.slice(0, 400).join(', ')}` : ''}${abertos.length ? `
Itens JÁ ABERTOS (para "atualizacao"):
${abertos.slice(-120).join('\n')}` : ''}`;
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

function blocos(msgs) {
  const out = []; let atual = [], tam = 0;
  for (const m of msgs) {
    const l = `#${m.n} ${m.data.split('-').reverse().join('/')} ${m.hora} ${m.autor}: ${limparPessoal(m.msg).replace(/\n/g, ' ⏎ ').slice(0, 1500)}`;
    if (tam + l.length > BLOCO && atual.length) { out.push(atual.join('\n')); atual = []; tam = 0; }
    atual.push(l); tam += l.length + 1;
  }
  if (atual.length) out.push(atual.join('\n'));
  return out;
}

const limparEvento = (e, fases) => ({
  tipo: TIPOS.includes(e.tipo) ? e.tipo : 'informativo',
  data: isoOk(e.data), hora: /^\d{2}:\d{2}$/.test(e.hora || '') ? e.hora : '',
  local: String(e.local || '').slice(0, 80), tag: String(e.tag || '').slice(0, 40), equip: String(e.equip || '').slice(0, 60),
  desc: limparPessoal(String(e.desc || '')).slice(0, 300), retorno: limparPessoal(String(e.retorno || '')).slice(0, 300),
  status: STATUS[e.status] ? e.status : 'aberto', resp: ['Contratada', 'Cliente', 'Contratada / Cliente'].includes(e.resp) ? e.resp : 'Contratada',
  fase: fases.includes(e.fase) ? e.fase : '', ref: String(e.ref || '').slice(0, 12), resultado: VERIF.includes(e.resultado) ? e.resultado : '',
  m: (Array.isArray(e.m) ? e.m : []).map(Number).filter(Number.isFinite).slice(0, 30),
});

// ---------- 1) ANALISAR ----------
async function analisar({ id, arquivos }, progresso = () => {}) {
  if (!Array.isArray(arquivos) || !arquivos.length) throw new Error('Inclua pelo menos um arquivo.');
  const atual = id ? (await implantacao.obter(id)) : null;
  if (id && !atual) throw new Error('Projeto não encontrado.');
  const d = (atual && atual.dados) || {};
  const fases = [...new Set([...implantacao.modelo('estrutura').rows.map(r => r.f), ...(d.rows || []).map(r => r.f).filter(Boolean)])];
  let tags = (d.at || []).map(a => a.t).filter(Boolean);
  const res = { conversas: [], planilhas: [], eventos: [], emp: {}, avisos: [] };
  const textos = [];

  // planilhas primeiro: a Lista de Ativos ajuda a reconhecer as TAGs das conversas
  for (const a of arquivos) {
    if (!a || !a.texto) continue;
    if (a.tipo === 'planilha') {
      try {
        const imp = await planilhaParaImp({ nome: String(a.nome), texto: String(a.texto) });
        if (!imp) continue;
        if (imp.texto) { textos.push({ nome: a.nome, msgs: lerCsv(a.texto).slice(0, 600).map((l, i) => ({ n: i + 1, data: '', hora: '', autor: 'planilha', msg: l.join(' | ') })) }); continue; }
        if (!imp.pav.length && imp.at.length) imp.pav = [...new Set(imp.at.map(x => x.p))].map(p => [p, p.charAt(0) + p.slice(1).toLowerCase(), '']);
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
  const abertosProj = (d.rows || []).filter(r => r.st !== 'Concluído').map(r => `${r.id} · ${String(r.n).slice(0, 90)} · ${r.st || 'A Iniciar'}`);
  const evs = [];
  let nBlocos = 0;
  const todos = textos.map(t => ({ ...t, partes: blocos(t.msgs) }));
  const totalBlocos = todos.reduce((s, t) => s + t.partes.length, 0);
  for (const t of todos) {
    const porN = new Map(t.msgs.map(m => [m.n, m]));
    for (const parte of t.partes) {
      nBlocos++; progresso(`Lendo ${t.nome}: parte ${nBlocos} de ${totalBlocos}…`);
      const abertos = [...abertosProj, ...evs.filter(e => e.tipo !== 'atualizacao' && !['resolvido'].includes(e.status) && ['chamado', 'ocorrencia', 'atividade', 'pendencia'].includes(e.tipo))
        .map(e => `${e.id} · ${ddmm(e.data)} · ${e.tipo} · ${e.tag ? e.tag + ' · ' : ''}${e.desc.slice(0, 90)} · ${e.status}`)];
      let r;
      try { r = await ia(sisEventos(fases, tags, abertos), `Arquivo: ${t.nome}\n\n${parte}`, 12000); }
      catch (e) { res.avisos.push(`${t.nome} (parte ${nBlocos}): ${e.message}`); continue; }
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
  res.eventos = evs;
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
  const evs = (Array.isArray(eventos) ? eventos : []).slice(0, 3000).map(e => ({ ...limparEvento(e, [...new Set([e.fase].filter(Boolean))]), fase: String(e.fase || '').slice(0, 80), id: e.id }));
  const prem = [], status = {}, apont = {};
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
        if (STATUS[e.status]) r.st = STATUS[e.status];
        const txt = `${e.data ? `[${ddmm(e.data)}] ` : ''}${e.retorno || e.desc}`;
        if (!String(r.ob || '').includes(txt)) r.ob = r.ob ? `${r.ob} · ${txt}` : txt;
        if (e.status === 'resolvido' && !r.fim) r.fim = e.data;
        resumo.atualizadas++;
      } else if (['decisao', 'pendencia', 'informativo'].includes(e.tipo)) {
        prem.push({ b: `[${ddmm(e.data) || 's/ data'}] ${e.desc.slice(0, 180)}`, c: { decisao: 'Decisão', pendencia: 'Pendência', informativo: 'Informativo' }[e.tipo], d: e.retorno || null });
      }
      if (e.tipo === 'verificacao' && e.tag && e.resultado) { status[e.tag] = { v: e.resultado, o: e.desc.slice(0, 200) }; resumo.verificacoes++; }
      if (e.tag) { const l = `[${ddmm(e.data)}] ${ROT[e.tipo] || e.tipo}: ${e.desc}`.slice(0, 300); apont[e.tag] = apont[e.tag] ? apont[e.tag] + '\n' + l : l; resumo.apontamentos++; }
    }
    // lembra até onde cada conversa foi lida (no próximo envio só entram as mensagens novas)
    d.whats = d.whats && typeof d.whats === 'object' ? d.whats : {};
    for (const c of Array.isArray(conversas) ? conversas : []) if (c && c.chave && c.marca && c.marca.ultima) d.whats[String(c.chave).slice(0, 80)] = { ultima: String(c.marca.ultima).slice(0, 16), ass: (c.marca.ass || []).slice(0, 50).map(String), em: new Date().toISOString() };
  }, autor);
  // premissas, status e apontamentos pelo caminho já existente (casa a TAG com a Lista de Ativos)
  const nomes = [...(planilhas || []).map(p => p.nome), ...(conversas || []).map(c => c.nome)].filter(Boolean);
  prem.unshift({ b: `${criado ? 'PROJETO CRIADO A PARTIR DOS ARQUIVOS' : 'NOVAS INFORMAÇÕES ADICIONADAS'} (${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })})`, c: null, d: nomes.join(' · ') });
  const r = await implantacao.aplicarImp(projId, { chave: 'rev:' + Date.now(), emp: emp || {}, prem, status, apont, rows: [], at: [], pav: [] }, autor, 'revisão de conversas');
  if (r) { resumo.premissas += r.premissas; }
  return { id: projId, criado, resumo };
}

module.exports = { analisar, aplicar, acharTag, semanaDe };
