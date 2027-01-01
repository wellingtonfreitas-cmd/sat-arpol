// CTA › PRÉVIA da base única de contratos, pessoas, hierarquia e alocação (Etapa 2). SOMENTE LEITURA: não grava, não apaga, não funde.
// Lê o mesmo que a auditoria (coletar) + o que o CTA Hub e o CTA Team mostram hoje, monta o modelo oficial em memória e compara.
// Nada de nome real aqui: as decisões do dono chegam por texto em tempo de execução (ver lerDecisoes em auditoriaContratos.js).
const au = require('./auditoriaContratos');
const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const cheia = t => semAcento(t).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const K = s => String(s || '').toLowerCase();
const esc = s => String(s ?? '').replace(/\|/g, '/').replace(/\n/g, ' ');
const tab = (cab, linhas) => linhas.length ? `| ${cab.join(' | ')} |\n|${cab.map(() => '---').join('|')}|\n${linhas.map(l => `| ${l.map(esc).join(' | ')} |`).join('\n')}\n` : '_Nenhum._\n';
const NIVEL_EXIGE_SUPERIOR = ['supervisor', 'tecnico', 'coordenador'];

// nome de pessoa sem horário/dia da semana grudado ("Fulano de Tal 07:00 às 16:00", "Fulano (segunda a sexta)")
const limparNome = n => String(n || '').replace(/\s*[\(\[].*?[\)\]]/g, ' ').replace(/\s+-\s+.*$/, '').replace(/\s+(?:segunda|terça|terca|quarta|quinta|sexta|sábado|sabado|domingo|seg|ter|qua|qui|sex|sab|dom)\b.*$/i, '')
  .replace(/\s+(?:das?|às|as|de)\s+\d.*$/i, '').replace(/\s*\d{1,2}\s*(?::|h|hs)\s*\d{0,2}.*$/i, '').replace(/\s*\d{1,2}\s*[-/]\s*\d{1,2}.*$/, '').replace(/\s+/g, ' ').trim();
// pessoa por nome (exato sem acento) ou por login; mais de um candidato = dúvida (nunca escolhe sozinho)
function acharPessoa(gente, txt) {
  const n = cheia(txt), l = K(txt);
  const porLogin = gente.filter(p => K(p.usuario) === l); if (porLogin.length === 1) return { p: porLogin[0] };
  const ex = gente.filter(p => cheia(p.nome || p.usuario) === n); if (ex.length === 1) return { p: ex[0] }; if (ex.length > 1) return { duvida: ex };
  const ws = n.split(' ').filter(Boolean);
  const parc = ws.length >= 2 ? gente.filter(p => { const x = cheia(p.nome || p.usuario).split(' '); return ws.every(w => x.includes(w)); }) : [];
  return parc.length === 1 ? { p: parc[0], aprox: true } : parc.length > 1 ? { duvida: parc } : {};
}

// ---------- modelo oficial (puro; usado nos testes) ----------
function montar(col, dec, hoje = {}, planilha = []) { // planilha === null: origem não carregada no servidor
  const aud = au.analisar(col, dec);
  const { contratos, gente, nomeDe } = col, porId = new Map(contratos.map(c => [c.id, c]));
  const avisos = [], pendencias = [], aliasesOpcionais = [];
  const nomeChaveX = n => au.chave(n) || cheia(n);
  const gNome = txt => { const r = acharPessoa(gente, txt); if (!r.p) avisos.push(`Pessoa "${txt}" ${r.duvida ? 'é ambígua (' + r.duvida.map(x => x.usuario).join(', ') + ')' : 'não foi achada'}: nada foi aplicado para ela.`); return r.p || null; };
  // 1) pessoas: redirecionar logins duplicados (decisão) e corrigir superior (decisão)
  const destino = new Map(); // login antigo (minúsculo) → login oficial
  const loginsSoNoContrato = [];
  for (const d of dec.pessoaDestino) { const a = acharPessoa(gente, d.de).p, b = acharPessoa(gente, d.para).p;
    if (!b) { avisos.push(`pessoa-destino "${d.de} -> ${d.para}": não achei o login oficial de destino.`); continue; }
    if (a && a.usuario !== b.usuario) destino.set(K(a.usuario), b.usuario);
    else if (!a && !/\s/.test(d.de)) { destino.set(K(d.de), b.usuario); loginsSoNoContrato.push({ de: d.de, para: b.usuario }); }   // login gravado no contrato, sem usuário cadastrado
    else if (!a) avisos.push(`pessoa-destino "${d.de} -> ${d.para}": não achei a pessoa de origem.`); }
  const oficial = l => destino.get(K(l)) || l;
  const pessoas = new Map(gente.filter(p => !destino.has(K(p.usuario))).map(p => [K(p.usuario), { ...p, superiorNovo: p.superior || '', motivoSuperior: '' }]));
  for (const d of dec.superiores) { const p = gNome(d.pessoa), s = gNome(d.superior); if (p && s && pessoas.get(K(p.usuario))) { const x = pessoas.get(K(p.usuario)); x.superiorNovo = s.usuario; x.motivoSuperior = 'decisão do dono'; } }
  // 2) contratos oficiais: só fundem os grupos "igual" da decisão; cada grupo permanece no cadastro do PMOC
  const absorvido = new Map(), grupoPor = new Map();
  for (const g of aud.A.filter(g => g.pares.some(p => /dono/.test(p.decisao)))) { const fica = g.proposta.permanece; for (const id of g.ids) if (id !== fica) absorvido.set(id, fica); grupoPor.set(fica, g.ids); }
  const oficiais = [], vinculosPorNome = [];
  for (const c of contratos.filter(c => !c.inativo && !absorvido.has(c.id))) {
    const membros = (grupoPor.get(c.id) || [c.id]).map(i => porId.get(i));
    const sups = [...new Set(membros.flatMap(m => [...m.supervisores, ...(m.supervisoresAdicionais || [])]).map(oficial))].filter(Boolean);
    const aloc = new Map(); // login|papel → alocação
    const addAloc = (u, papel, nome, origem) => { let nomeOriginal = '', porNome = false;
      if (!u && nome) { const limpo = limparNome(nome), r = limpo ? acharPessoa(gente.filter(p => p.ativo), limpo) : {};
        if (r.p) { u = r.p.usuario; porNome = true; vinculosPorNome.push({ nome, limpo, login: oficial(u), contrato: c.nome }); }
        else { if (limpo !== nome) nomeOriginal = nome; nome = limpo || nome; } }
      const k = (u ? K(oficial(u)) : 'sem:' + cheia(nome)) + '|' + papel; if (!aloc.has(k)) aloc.set(k, { usuario: u ? oficial(u) : '', nome: nome || (u ? nomeDe(oficial(u)) : ''), papel, origem: porNome ? origem + ' · vinculado pelo nome limpo (confira)' : origem, nomeOriginal }); };
    for (const s of sups) addAloc(s, 'supervisor', '', 'contrato');
    for (const m of membros) for (const a of m.alocacoes || m.equipe.map(u => ({ usuario: u, papel: 'tecnico' }))) addAloc(a.usuario, a.papel === 'colaborador' ? 'tecnico' : a.papel, a.nome, m.id);
    oficiais.push({ id: c.id, nome: c.nome, apelidos: membros.filter(m => m.id !== c.id).map(m => m.nome).filter(n => n !== c.nome), membros: membros.map(m => m.id), cliente: membros.map(m => m.cliente).find(Boolean) || '', local: membros.map(m => m.local).find(Boolean) || '',
      supervisores: sups, coordenadorGravado: [...new Set(membros.map(m => m.coordenadorGravado).filter(Boolean).map(oficial))], aloc: [...aloc.values()], origemSup: sups.length ? 'cadastro' : '' });
  }
  // 2b) contrato que só existe na planilha Gestão de Contratos (decisão "criar-contrato-planilha"): nasce no Team com o supervisor da decisão
  const criados = [];
  for (const d of dec.criarContratos || []) {
    const s = gNome(d.pessoa); if (!s) continue;
    if (oficiais.some(c => [c.nome, ...c.apelidos].some(x => nomeChaveX(x) === nomeChaveX(d.nome)) && c.supervisores.map(K).includes(K(s.usuario)))) continue;   // já existe: idempotente
    const linha = (planilha || []).find(x => nomeChaveX(x.contrato) === nomeChaveX(d.nome) && cheia(x.supervisao).includes(cheia(s.nome || s.usuario)))
      || (planilha || []).find(x => nomeChaveX(x.contrato) === nomeChaveX(d.nome));
    if (!linha) { avisos.push(`criar-contrato-planilha "${d.nome}": não achei a linha na planilha Gestão de Contratos${planilha === null ? ' (planilha não está no servidor)' : ''}.`); pendencias.push({ tipo: 'contrato a criar sem linha na planilha', c: { nome: d.nome, id: '—', supervisores: [s.usuario] }, nota: 'enviar a planilha e rodar de novo' }); continue; }
    const id = 't:bu-' + (nomeChaveX(linha.contrato).replace(/ /g, '-').slice(0, 40) || 'novo');
    const c = { id, nome: linha.contrato, apelidos: [], membros: [id], cliente: '', local: '', supervisores: [s.usuario], coordenadorGravado: [], aloc: [{ usuario: s.usuario, nome: s.nome, papel: 'supervisor', origem: 'decisão do dono' }], origemSup: 'decisão do dono', criadoDaPlanilha: true };
    oficiais.push(c); criados.push(c);
  }
  // 3) supervisor por decisão (contratos hoje sem supervisor)
  const nomeChave = n => au.chave(n) || cheia(n), porNome = nm => oficiais.filter(c => [c.nome, ...c.apelidos].some(x => nomeChave(x) === nomeChave(nm)));
  for (const d of dec.supervisorDoContrato) { const s = gNome(d.pessoa); if (!s) continue; const algum = d.contratos.some(nm => porNome(nm).length); for (const nm of d.contratos) { const cs = porNome(nm); if (!cs.length) { if (algum) aliasesOpcionais.push(nm); else avisos.push(`supervisor-do-contrato: não achei o contrato "${nm}".`); }
    for (const c of cs) { if (c.supervisores.length && !c.supervisores.map(K).includes(K(s.usuario))) avisos.push(`"${c.nome}" já tinha ${c.supervisores.map(nomeDe).join(' + ')}; a decisão define ${s.nome}: conferir.`);
      if (!c.supervisores.map(K).includes(K(s.usuario))) { c.supervisores = c.supervisores.length ? c.supervisores : [s.usuario]; c.aloc.push({ usuario: s.usuario, nome: s.nome, papel: 'supervisor', origem: 'decisão do dono' }); c.origemSup = 'decisão do dono'; } } } }
  // 3b) contrato com dois ou mais supervisores na decisão "esperado": os que faltam entram (nunca se tira ninguém, nunca se cria outro contrato)
  for (const e of dec.esperados || []) {
    if (!e.sups || !e.sups.length) continue;
    const st = aud.status.find(x => x.tipo === 'esperado' && x.nomes[0] === e.nome), ids = st ? [...new Set(st.ids.map(i => absorvido.get(i) || i))] : [], cs = oficiais.filter(c => ids.includes(c.id));
    if (cs.length !== 1) continue; const c = cs[0], faltam = [];
    for (const nm of e.sups) { const r = acharPessoa(gente.filter(p => p.ativo), nm); if (!r.p) { avisos.push(`esperado "${e.nome}": supervisor "${nm}" ${r.duvida ? 'é ambíguo' : 'não foi achado'}: nada foi aplicado para ele.`); continue; }
      const lg = oficial(r.p.usuario); if (!c.supervisores.map(K).includes(K(lg))) faltam.push(r.p); }
    if (faltam.length && (e.sups.length > 1 || !c.supervisores.length)) for (const p of faltam) { c.supervisores.push(oficial(p.usuario)); c.aloc.push({ usuario: oficial(p.usuario), nome: p.nome, papel: 'supervisor', origem: 'decisão do dono (esperado)' }); }
  }
  // 4) hierarquia: coordenador vem do superior imediato do supervisor (oficial); se não houver, pendência. Exceção só por decisão.
  const sup = l => pessoas.get(K(l)), coordDe = login => { let a = sup(login); const v = new Set(); while (a && !v.has(K(a.usuario))) { v.add(K(a.usuario)); const s = sup(a.superiorNovo); if (!s) return ''; if (s.nivel === 'coordenador') return s.usuario; a = s; } return ''; };
  const excecao = new Map(); for (const d of dec.coordenadorDoContrato) { const co = gNome(d.pessoa); if (!co) continue; for (const nm of d.contratos) { const cs = porNome(nm); if (!cs.length) avisos.push(`coordenador-do-contrato: não achei "${nm}".`); for (const c of cs) excecao.set(c.id, co.usuario); } }
  for (const c of oficiais) { c.coordenador = excecao.get(c.id) || (c.supervisores[0] ? coordDe(c.supervisores[0]) : ''); c.coordenadorOrigem = excecao.get(c.id) ? 'exceção aprovada' : c.coordenador ? 'hierarquia' : '';
    const diverg = c.coordenadorGravado.filter(x => K(x) !== K(c.coordenador)); if (c.coordenador && diverg.length) c.divergenciaCoordenador = diverg; }
  // 5) superior vazio → supervisor (decisão por supervisor), salvo cobertura (alocado em contratos de outro supervisor)
  const propostasSup = [];
  for (const nm of dec.superiorVazio) { const s = gNome(nm); if (!s) continue; const meus = oficiais.filter(c => c.supervisores.map(K).includes(K(s.usuario)));
    const cand = new Map(); for (const c of meus) for (const a of c.aloc.filter(a => a.usuario && a.papel !== 'supervisor')) cand.set(K(a.usuario), a.usuario);
    for (const login of cand.values()) { const p = pessoas.get(K(login)); if (!p || p.nivel === 'supervisor' || p.nivel === 'coordenador') continue;
      if (p.superiorNovo) continue;
      const outros = [...new Set(oficiais.filter(c => c.aloc.some(a => K(a.usuario) === K(login) && a.papel !== 'supervisor')).flatMap(c => c.supervisores.map(K)))].filter(x => x !== K(s.usuario));
      if (outros.length) { propostasSup.push({ pessoa: p, novo: '', nota: `alocado também com ${outros.map(nomeDe).join(' + ')}: cobertura? decidir` }); continue; }
      p.superiorNovo = s.usuario; p.motivoSuperior = `decisão do dono (técnico só dos contratos de ${s.nome})`; propostasSup.push({ pessoa: p, novo: s.usuario, nota: 'vira superior imediato' }); } }
  // 6) planilha: equipe dos contratos sem alocação de pessoas (colaborador/cobertura/apoio), sem inventar
  const planPor = new Map(); for (const c of planilha || []) { const k = nomeChave(c.contrato) + '|' + cheia(c.supervisao); (planPor.get(k) || planPor.set(k, []).get(k)).push(c); }
  const daPlanilha = [];
  for (const c of oficiais) {
    if (c.aloc.some(a => a.papel !== 'supervisor')) continue;
    const sups = c.supervisores.map(nomeDe); let pl = null;
    for (const s of sups.length ? sups : ['']) { const l = planPor.get(nomeChave(c.nome) + '|' + cheia(s)); if (l && l.length === 1) { pl = l[0]; break; } }
    if (!pl) { const l = [...planPor].filter(([k]) => k.startsWith(nomeChave(c.nome) + '|')).flatMap(([, v]) => v); if (l.length === 1) pl = l[0]; }
    if (!pl) { pendencias.push({ tipo: planilha === null ? 'sem equipe (planilha Gestão de Contratos NÃO está no servidor)' : 'sem equipe e sem linha na planilha', c, nota: planilha === null ? 'enviar a planilha e rodar de novo' : 'o supervisor preenche no CTA' }); continue; }
    const achados = [];
    for (const [k, papel] of [['colaboradores', 'tecnico'], ['cobertura', 'cobertura'], ['apoio', 'apoio']]) for (const nome of (pl[k] || []).filter(x => /[a-z0-9]/i.test(semAcento(x)))) { const r = acharPessoa(gente.filter(p => p.ativo), limparNome(nome)); achados.push({ nome, papel, login: r.p ? oficial(r.p.usuario) : '', duvida: !r.p }); }
    daPlanilha.push({ c, achados }); for (const a of achados) c.aloc.push(a.login ? { usuario: a.login, nome: nomeDe(a.login), papel: a.papel, origem: 'planilha Gestão de Contratos' } : { usuario: '', nome: limparNome(a.nome) || a.nome, papel: a.papel, origem: 'planilha Gestão de Contratos (sem login único: preservada até o supervisor vincular)', nomeOriginal: a.nome });
    if (achados.some(a => a.duvida)) pendencias.push({ tipo: 'pessoa da planilha sem cadastro/sem login único', c, nota: achados.filter(a => a.duvida).map(a => a.nome).join(', ') });
    if (!achados.length) pendencias.push({ tipo: 'sem equipe na planilha', c, nota: 'o supervisor preenche no CTA' });
  }
  // 7) pendências de integridade
  for (const c of oficiais) {
    if (!c.supervisores.length) pendencias.push({ tipo: 'contrato sem supervisor', c, nota: 'sem decisão' });
    else if (!c.coordenador) pendencias.push({ tipo: 'contrato sem coordenador (pela hierarquia)', c, nota: c.supervisores.map(nomeDe).join(' + ') + ' sem coordenador acima' });
    if (c.divergenciaCoordenador) pendencias.push({ tipo: 'coordenador gravado no contrato ≠ hierarquia (será corrigido para a hierarquia)', c, nota: c.divergenciaCoordenador.map(nomeDe).join(', ') + ' → ' + nomeDe(c.coordenador) });
    for (const a of c.aloc) if (a.usuario && (!pessoas.get(K(a.usuario)) || !pessoas.get(K(a.usuario)).ativo)) pendencias.push({ tipo: 'alocação para pessoa inexistente ou desativada', c, nota: nomeDe(a.usuario) || a.usuario });
    for (const a of c.aloc) if (!a.usuario && a.nome) pendencias.push({ tipo: 'pessoa alocada sem login', c, nota: a.nome });
  }
  for (const x of pendencias) x.classe = /sem supervisor|sem coordenador|inexistente ou desativada|contrato a criar sem linha|PMOC absorvido/.test(x.tipo) ? 'bloqueia a gravação' : 'pode ficar como pendência visível';
  const semSuperior = [...pessoas.values()].filter(p => p.ativo && NIVEL_EXIGE_SUPERIOR.includes(p.nivel) && !p.superiorNovo);
  // 8) contadores da base única (o mesmo número para Hub e Team)
  const porSup = new Map();
  for (const c of oficiais) for (const s of c.supervisores) { const x = porSup.get(K(s)) || { contratos: [], equipe: new Set(), cobertura: new Set() }; x.contratos.push(c);
    for (const a of c.aloc.filter(a => a.usuario && a.papel !== 'supervisor')) (a.papel === 'cobertura' || a.papel === 'apoio' ? x.cobertura : x.equipe).add(K(a.usuario)); porSup.set(K(s), x); }
  // técnicos sem superior: proposta (não aplicada) quando só aparecem com um supervisor; dúvida quando aparecem com vários
  const propostasGerais = [];
  for (const p of pessoas.values()) { if (!p.ativo || p.nivel !== 'tecnico' || p.superiorNovo) continue;
    const cs = oficiais.filter(c => c.aloc.some(a => K(a.usuario) === K(p.usuario) && a.papel !== 'supervisor')); if (!cs.length) continue;
    const ss = [...new Set(cs.flatMap(c => c.supervisores.map(K)))];
    propostasGerais.push({ pessoa: p, contratos: cs.map(c => c.nome), supervisores: ss, proposta: ss.length === 1 ? ss[0] : '' }); }
  // conciliação com a planilha: por que o número de contratos de um supervisor difere do da planilha/Painel
  const conciliacao = [];
  if (planilha) { const usados = new Set(), pend = new Set((col.pendentesGestao || []).map(nomeChave));
    for (const pl of planilha) { const k = nomeChave(pl.contrato), sps = String(pl.supervisao).split('+').map(x => acharPessoa(gente, limparNome(x)).p).filter(Boolean);
      const cands = oficiais.filter(c => !usados.has(c.id) && [c.nome, ...c.apelidos].some(nm => nomeChave(nm) === k || String(nm).split('/').map(nomeChave).includes(k)));
      let ach = cands.find(c => sps.some(x => c.supervisores.map(K).includes(K(x.usuario)))) || (cands.length === 1 && !sps.length ? cands[0] : null) || (cands.length === 1 ? cands[0] : null);
      if (ach) usados.add(ach.id);
      conciliacao.push({ contrato: pl.contrato, supervisao: pl.supervisao, sups: sps.map(x => x.usuario), oficial: ach ? ach.id : '', motivo: ach ? (sps.some(x => ach.supervisores.map(K).includes(K(x.usuario))) ? '' : 'contrato existe, mas com outro supervisor no CTA') : pend.has(k) ? 'estava pendente de conferência na carga: nunca foi criado no CTA' : 'não existe no CTA com esse nome' }); }
  }
  const filhos = l => [...pessoas.values()].filter(p => p.ativo && K(p.superiorNovo) === K(l));
  const redirecionados = [...destino].map(([de, para]) => ({ de, para, cadastrado: gente.some(p => K(p.usuario) === de), vezes: contratos.filter(c => !c.inativo).reduce((t, c) => t + [...c.supervisores, c.coordenadorGravado, ...c.equipe].filter(x => K(x) === de).length, 0), contratos: contratos.filter(c => !c.inativo && [...c.supervisores, c.coordenadorGravado, ...c.equipe].some(x => K(x) === de)).map(c => c.nome) }));
  return { criados, aliasesOpcionais, vinculosPorNome, propostasGerais, conciliacao, redirecionados, planilhaCarregada: planilha !== null, oficiais, pessoas, absorvido, avisos, pendencias, propostasSup, daPlanilha, porSup, semSuperior, coordDe, filhos, aud, destino, hoje };
}

// ---------- o que Hub e Team mostram HOJE ----------
function contarHoje(col, hub) {
  const { gente, nomeDe } = col, out = { hubPorSup: new Map(), teamFilhos: new Map(), coordHub: new Map() };
  const pmNomes = new Set(hub.pmoc.map(c => cheia(c.nome)));
  const teamHub = hub.team.filter(c => !pmNomes.has(cheia(c.nome)));
  for (const c of teamHub) { const k = K(c.supervisor); out.hubPorSup.set(k, (out.hubPorSup.get(k) || 0) + 1); }
  out.origem = new Map(); const marca = (u, k) => { const o = out.origem.get(K(u)) || { team: 0, pmocGestao: 0, pmocListaFixa: 0 }; o[k]++; out.origem.set(K(u), o); };
  for (const c of teamHub) marca(c.supervisor, 'team');
  for (const c of hub.pmoc) { const g = c.gestao || {}, temGestao = !!(g.supervisor || (g.supervisores || []).length);
    for (const u of (c.supervisores && c.supervisores.length ? c.supervisores : [c.supervisor]).filter(Boolean)) { out.hubPorSup.set(K(u), (out.hubPorSup.get(K(u)) || 0) + 1); marca(u, temGestao ? 'pmocGestao' : 'pmocListaFixa'); } }
  for (const p of gente.filter(p => p.ativo)) out.teamFilhos.set(K(p.superior), (out.teamFilhos.get(K(p.superior)) || 0) + 1);
  const coordPrimeiro = u => { const c = teamHub.find(x => K(x.supervisor) === K(u) && x.coordenadorNome) || hub.pmoc.find(x => (x.supervisores || [x.supervisor]).map(K).includes(K(u)) && x.coordenadorNome); return c ? c.coordenadorNome : 'Outros'; };
  for (const k of out.hubPorSup.keys()) out.coordHub.set(k, coordPrimeiro(k));
  return out;
}

// ---------- relatório ----------
function relatorio(col, m, hoje, dec, info = {}, agora = new Date()) {
  const n = col.nomeDe, ativos = m.oficiais.length, rot = p => `${p.nome || p.usuario} (${p.usuario})`;
  const sups = [...m.pessoas.values()].filter(p => p.ativo && (p.nivel === 'supervisor' || m.porSup.has(K(p.usuario)))).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  const linhaSup = p => { const x = m.porSup.get(K(p.usuario)) || { contratos: [], equipe: new Set(), cobertura: new Set() };
    return [rot(p), n(m.coordDe(p.usuario)) || '—', hoje.hubPorSup.get(K(p.usuario)) || 0, x.contratos.length, hoje.teamFilhos.get(K(p.usuario)) || 0, m.filhos(p.usuario).length, x.equipe.size, x.cobertura.size]; };
  const nomesAloc = (c, papeis) => c.aloc.filter(x => papeis.includes(x.papel) && (x.usuario || x.nome)).map(x => x.usuario ? n(x.usuario) : `${x.nome} (sem login)`).join(', ');
  const coords = [...new Set(sups.map(p => m.coordDe(p.usuario)).filter(Boolean))];
  let r = `# Prévia da base única — SOMENTE LEITURA (nada foi gravado)\n\nGerada em ${agora.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. **Este arquivo tem nomes reais: não colocar no GitHub.**\n\n` +
  `## Resumo\n\n${tab(['Item', 'Hoje', 'Base única (proposta)'], [['Cadastros de contrato ativos (Team + PMOC)', col.contratos.filter(c => !c.inativo).length, ativos], ['Fusões que seguem a sua decisão', '—', m.absorvido.size], ['Pessoas ativas', col.ativos.length, [...m.pessoas.values()].filter(p => p.ativo).length], ['Logins redirecionados (decisão)', '—', m.destino.size], ['Pessoas sem superior onde o nível exige', col.ativos.filter(p => NIVEL_EXIGE_SUPERIOR.includes(p.nivel) && !p.superior).length, m.semSuperior.length], ['Pendências para o supervisor/dono', '—', m.pendencias.length]])}\n` +
  (m.avisos.length ? `### Avisos (nada aplicado nesses itens)\n${m.avisos.map(a => '- ' + a).join('\n')}\n\n` : '') +
  (m.aliasesOpcionais.length ? `Aliases opcionais não encontrados (informativo, sem problema: o contrato já entrou pelo outro nome): ${m.aliasesOpcionais.join('; ')}\n\n` : '') +
  `## Regra usada em "Hub hoje" (a mesma da tela do CTA HUB › Contratos)\n\nContratos do Team contam só para o supervisor principal gravado no contrato (supervisores adicionais não contam) e somem quando existe cadastro do PMOC com o mesmo nome. Contratos do PMOC contam para o supervisor do bloco de gestão; **se o PMOC não tem supervisor gravado, a tela usa uma lista fixa de supervisores por nome do contrato** (é por isso que Evolution e Jatobá aparecem com o Diego no Hub mesmo sem supervisor no cadastro). Na base única isso deixa de existir: todo supervisor vem da alocação oficial, e contrato com dois supervisores conta para os dois.\n\n${tab(['Supervisor', 'Hub hoje (total)', 'do Team', 'do PMOC (gestão)', 'do PMOC (lista fixa por nome)'], [...hoje.hubPorSup.keys()].map(k => { const o = (hoje.origem && hoje.origem.get(k)) || { team: 0, pmocGestao: 0, pmocListaFixa: 0 }; return [n(k), hoje.hubPorSup.get(k), o.team, o.pmocGestao, o.pmocListaFixa]; }))}\n` +
  `## Planilha Gestão de Contratos\n\n${info.planilha && info.planilha.carregada ? `Origem carregada no servidor: **${info.planilha.linhas} linhas de contrato lidas**. A equipe só é aproveitada de contratos sem alocação e cujo nome (e supervisor) bate com uma única linha.` : '**AVISO: a planilha Gestão de Contratos não está no servidor' + (info.planilha && info.planilha.erro ? ` (${info.planilha.erro})` : '') + '.** Os contratos sem equipe aparecem como "planilha não está no servidor", não como "sem linha na planilha". Envie a planilha (botão "Enviar planilha de contratos") e rode de novo.'}\n\n` +
  `## Redirecionamento de logins (decisão)\n\n${tab(['Login antigo', 'Login oficial', 'Cadastrado como usuário?', 'Aparece em (vezes)', 'Contratos afetados'], m.redirecionados.map(x => [x.de, x.para, x.cadastrado ? 'sim (será redirecionado)' : 'não: só gravado no contrato (será trocado no vínculo)', x.vezes, x.contratos.join('; ') || '—']))}\n` +
  `## Conferência das suas decisões\n\n${tab(['Tipo', 'Linha', 'O que achei'], m.aud.status.map(x => [x.tipo, x.nomes.join(' ≡ '), x.achados.map(a => a.ids.length ? a.ids.map(i => { const c = col.contratos.find(y => y.id === i); return c ? `${c.nome} [${i}]` : i; }).join(', ') : a.opcional ? `${a.nome}: alias opcional, não existe como cadastro (sem problema)` : `${a.nome}: NÃO ACHEI`).join('  ||  ')]))}\n` +
  `### Contagem esperada\n\n${tab(['Pessoa', 'Esperado', 'Base única', 'Resultado'], dec.contagemEsperada.map(e => { const a = acharPessoa(col.gente, e.pessoa).p, got = a ? (m.porSup.get(K(a.usuario)) || { contratos: [] }).contratos.length : null; return [e.pessoa, e.n, got ?? 'pessoa não achada', got === e.n ? '✔ confere' : '✖ DIFERENTE: ver lista de contratos abaixo']; }))}\n` +
  `## Contadores por supervisor: Hub hoje × Team hoje × base única\n\nNa base única, o Hub e o Team passam a mostrar os números das duas últimas colunas de cada lado (contratos; pessoas).\n\n${tab(['Supervisor', 'Coordenador (hierarquia)', 'Hub hoje: contratos', 'Base única: contratos', 'Team hoje: pessoas abaixo', 'Base única: pessoas abaixo (superior)', 'Base única: equipe alocada', 'Base única: cobertura/apoio'], sups.map(linhaSup))}\n` +
  `## Contadores por coordenador (base única)\n\n${tab(['Coordenador', 'Supervisores', 'Contratos'], coords.map(c => { const ss = sups.filter(p => K(m.coordDe(p.usuario)) === K(c)); return [n(c), ss.map(p => p.nome).join(', '), ss.reduce((t, p) => t + (m.porSup.get(K(p.usuario)) || { contratos: [] }).contratos.length, 0)]; }))}\n`;
  // pessoas conferidas
  r += `## Antes e depois — pessoas que você pediu para conferir\n\n`;
  for (const nm of dec.conferirPessoa) { const a = acharPessoa(col.gente, nm); if (!a.p) { r += `### ${nm}\nNão achei uma pessoa única (${a.duvida ? a.duvida.map(x => x.usuario).join(', ') : 'sem resultado'}).\n\n`; continue; }
    const p = a.p, novo = m.pessoas.get(K(p.usuario)) || m.pessoas.get(K(m.destino.get(K(p.usuario)) || ''));
    const meus = (m.porSup.get(K(p.usuario)) || { contratos: [] }).contratos, antesHub = col.contratos.filter(c => !c.inativo && c.supervisores.map(K).includes(K(p.usuario)));
    r += `### ${rot(p)} — ${p.nivel}\n\n- **Hoje:** superior no cadastro ${p.superior ? n(p.superior) : '(vazio)'}; contratos onde consta como supervisor ${antesHub.length}; pessoas com ele como superior ${hoje.teamFilhos.get(K(p.usuario)) || 0}; Hub mostra ${hoje.hubPorSup.get(K(p.usuario)) || 0}.\n`;
    r += `- **Base única:** superior ${novo && novo.superiorNovo ? n(novo.superiorNovo) + (novo.motivoSuperior ? ' (' + novo.motivoSuperior + ')' : '') : '(vazio)'}; contratos ${meus.length}; coordenador ${n(m.coordDe(p.usuario)) || '(nenhum)'}; pessoas abaixo ${m.filhos(p.usuario).length}.\n\n`;
    if (meus.length) r += tab(['Contrato', 'ID', 'Coordenador', 'Equipe alocada', 'Cobertura/apoio'], meus.map(c => [c.nome, c.id, n(c.coordenador) || '—', nomesAloc(c, ['tecnico']) || '(sem equipe: pendência)', nomesAloc(c, ['cobertura', 'apoio'])]));
    const abaixo = m.filhos(p.usuario); if (abaixo.length) r += `\nPessoas abaixo dele(a): ${abaixo.map(x => x.nome).join(', ')}\n`; r += '\n'; }
  r += `## Mudanças propostas na hierarquia (superior imediato)\n\n${tab(['Pessoa', 'Superior hoje', 'Superior proposto', 'Motivo'], [...m.pessoas.values()].filter(p => K(p.superior) !== K(p.superiorNovo)).map(p => [rot(p), p.superior ? n(p.superior) : '(vazio)', n(p.superiorNovo), p.motivoSuperior]))}\n` +
  `### Técnicos alocados com superior vazio (decisão "superior-vazio")\n\n${tab(['Pessoa', 'Resultado'], m.propostasSup.map(x => [rot(x.pessoa), x.novo ? 'superior → ' + n(x.novo) : x.nota]))}\n` +
  `## Contratos oficiais (${ativos})\n\n${tab(['ID', 'Nome oficial', 'Apelidos de busca', 'Cadastros reunidos', 'Supervisor(es)', 'Coordenador', 'Origem do coordenador', 'Equipe', 'Cobertura/apoio'], m.oficiais.map(c => [c.id, c.nome, c.apelidos.join('; '), c.membros.join(' + '), c.supervisores.map(n).join(' + ') || '—', n(c.coordenador) || '—', c.coordenadorOrigem || '—', c.aloc.filter(a => a.papel === 'tecnico').length, c.aloc.filter(a => ['cobertura', 'apoio'].includes(a.papel)).length]))}\n` +
  `## Contratos mantidos separados por decisão\n\n${tab(['Contrato 1', 'Contrato 2', 'Motivo'], m.aud.C.contratos.filter(p => /separados/.test(p.decisao)).map(p => { const a = col.contratos.find(c => c.id === p.a), b = col.contratos.find(c => c.id === p.b); return [`${a.nome} [${a.id}]`, `${b.nome} [${b.id}]`, p.decisao]; }))}\n` +
  `## Equipe vinda da planilha Gestão de Contratos (contratos sem alocação)\n\n${tab(['Contrato', 'Pessoa na planilha', 'Papel', 'Login achado'], m.daPlanilha.flatMap(x => x.achados.map(a => [x.c.nome, a.nome, a.papel, a.login || 'SEM LOGIN ÚNICO: pendência'])))}\n` +
  `## Pendências: o que bloqueia a gravação e o que pode ficar visível\n\n${tab(['Tipo', 'Classe', 'Quantidade'], Object.entries(m.pendencias.reduce((a, p) => { const k = p.tipo + '¦' + p.classe; a[k] = (a[k] || 0) + 1; return a; }, {})).map(([k, v]) => [...k.split('¦'), v]).sort((a, b) => (a[1] > b[1] ? 1 : -1)))}\nBloqueiam a gravação: **${m.pendencias.filter(p => p.classe.startsWith('bloqueia')).length}** · podem ficar como pendência visível para o supervisor: **${m.pendencias.filter(p => !p.classe.startsWith('bloqueia')).length}**. Pessoa sem login **não some**: a alocação fica gravada com nome, papel e contrato até o supervisor vincular ao usuário certo.\n\n` +
  `### Pendências por supervisor\n\n` + [...new Set(m.pendencias.map(p => (p.c.supervisores[0] ? n(p.c.supervisores[0]) : '(sem supervisor)')))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(sv => `#### ${sv}\n\n${tab(['Classe', 'Tipo', 'Contrato', 'ID', 'Detalhe'], m.pendencias.filter(p => (p.c.supervisores[0] ? n(p.c.supervisores[0]) : '(sem supervisor)') === sv).map(p => [p.classe, p.tipo, p.c.nome, p.c.id, p.nota]))}`).join('\n') + '\n' +
  `### Pessoas alocadas sem login (preservadas na base única)\n\n${tab(['Pessoa', 'Papel', 'Contrato', 'Supervisor', 'Nome como estava', 'Origem'], m.oficiais.flatMap(c => c.aloc.filter(a => !a.usuario && a.nome).map(a => [a.nome, a.papel, c.nome, c.supervisores.map(n).join(' + ') || '—', a.nomeOriginal || '', a.origem])))}\n` +
  `### Pessoas vinculadas ao usuário pelo nome limpo (horário/dia removidos; confira)\n\n${tab(['Como estava no contrato', 'Nome limpo', 'Login', 'Contrato'], m.vinculosPorNome.map(x => [x.nome, x.limpo, x.login, x.contrato]))}\n` +
  `### Técnicos sem superior: proposta (NÃO aplicada; precisa da sua aprovação)\n\n${tab(['Pessoa', 'Contratos onde aparece', 'Supervisor(es)', 'Proposta'], m.propostasGerais.map(x => [rot(x.pessoa), x.contratos.slice(0, 6).join('; ') + (x.contratos.length > 6 ? '…' : ''), x.supervisores.map(n).join(' + '), x.proposta ? `superior → ${n(x.proposta)} (só aparece com ele)` : 'DÚVIDA: aparece com mais de um supervisor (cobertura?)']))}\n` +
  `## Conciliação com a planilha Gestão de Contratos (por que o número de contratos difere)\n\n${tab(['Supervisor', 'Planilha/Painel', 'Base única', 'Diferença'], [...new Set(m.conciliacao.flatMap(x => x.sups))].map(l => { const pl = m.conciliacao.filter(x => x.sups.map(K).includes(K(l))).length, bu = (m.porSup.get(K(l)) || { contratos: [] }).contratos.length; return [n(l), pl, bu, pl - bu]; }).filter(x => x[3] !== 0 || dec.conferirPessoa.some(nm => cheia(nm) === cheia(x[0]))))}\n### Contratos da planilha que não casaram com um contrato oficial do mesmo supervisor\n\n${tab(['Contrato na planilha', 'Supervisor na planilha', 'Motivo'], m.conciliacao.filter(x => !x.oficial || x.motivo).map(x => [x.contrato, x.supervisao, x.motivo || 'sem motivo identificado']))}\n` +
  `### Pessoas ativas sem superior onde o nível exige\n\n${tab(['Pessoa', 'Nível'], m.semSuperior.map(p => [rot(p), p.nivel]))}\n` +
  `## Como será a gravação (só depois da sua aprovação)\n\n1. Cópia de segurança completa de team, pmoc-clientes, perfis, tt-*, etiquetas, fotos de contrato e usuários, com o caminho de restauração.\n2. Uma única gravação transacional (tudo ou nada), idempotente: rodar de novo não duplica.\n3. Histórico de cada mudança (quem, quando, campo, valor anterior e novo).\n4. Vínculos redirecionados para o ID oficial: ativos, unidades, documentos, fotos, etiquetas, chamados, previsões, alertas, e-mails e ocorrências.\n`;
  return r;
}

async function preparar(deps, textoDecisoes = '') {
  const dec = au.lerDecisoes(textoDecisoes), col = await au.coletar(deps);
  const sistema = { usuario: 'cta-sistema', nivel: 'admin', papel: 'admin' };
  let hub = { team: [], pmoc: [] };
  try { hub = { team: (await deps.team.contratosHub(sistema)).contratos, pmoc: (await deps.pmoc.contratosHub(sistema)).contratos }; } catch {}
  let planilha = null, info = { planilha: { carregada: false, linhas: 0, erro: 'origem ausente' } };
  try { const cg = require('./contratosGestao'), origem = await cg.lojaOrigem(deps.perfis).ler();
    if (origem && origem.divisao) { planilha = cg.carregar(origem).contratos; info = { planilha: { carregada: true, linhas: planilha.length } }; } }
  catch (e) { info = { planilha: { carregada: false, linhas: 0, erro: String(e.message).slice(0, 80) } }; planilha = null; }
  const hoje = contarHoje(col, hub), m = montar(col, dec, hoje, planilha);
  return { dec, col, hoje, m, info };
}
async function gerar(deps, textoDecisoes = '') {
  const { dec, col, hoje, m, info } = await preparar(deps, textoDecisoes);
  return { md: relatorio(col, m, hoje, dec, info), resumo: { contratosOficiais: m.oficiais.length, fusoes: m.absorvido.size, pendencias: m.pendencias.length, semSuperior: m.semSuperior.length, avisos: m.avisos.length } };
}
module.exports = { gerar, preparar, montar, contarHoje, relatorio, acharPessoa };
