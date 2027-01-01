// CTA › Gestão de Contratos: leitura da planilha de 29/12/2026 e PRÉVIA da carga.
// Esta etapa NÃO grava nada: só lê os CSVs versionados e compara com o que já existe (contratos do Team, PMOC e usuários).
// Regras: campo vazio na origem continua vazio; nada é inventado; contrato duvidoso vai para a lista de conferência.
const { linhasCsv } = require('./pmocCarga');

const ORIGEM = 'Planilha Gestão de Contratos (29/12/2026)';

const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const limpo = v => String(v ?? '').replace(/\s+/g, ' ').trim();
// chave de comparação de nomes: sem acento, sem pontuação, sem palavras de ligação
const chave = t => semAcento(t).replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(de|da|do|das|dos|e|edificio|ed|condominio)\b/g, ' ').replace(/\s+/g, ' ').trim();
// "Passareli" x "Passarelli", "Jaredim" x "Jardim": aproxima por distância de edição pequena
function distancia(a, b) {
  const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n);
  let p = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const q = [i]; for (let j = 1; j <= n; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; }
  return p[n];
}
const parecidos = (a, b) => { const x = chave(a), y = chave(b); return x === y || (Math.min(x.length, y.length) >= 6 && distancia(x, y) <= 2); };

const COLUNAS = ['num', 'contrato', 'gerente', 'aniversario', 'telefone', 'email', 'referencia', 'regiao', 'equipe', 'funcao', 'colaboradores', 'cobertura', 'horario', 'supervisao', 'visita', 'apoio', 'coordenador'];

// ----- divisão por supervisor → contratos (linhas de continuação acrescentam pessoas ao contrato anterior)
function lerContratos(texto) {
  const L = linhasCsv(texto), ini = L.findIndex(l => limpo(l[1]) === 'Nº');
  if (ini < 0) throw new Error('Cabeçalho "Nº" não encontrado na divisão por supervisor.');
  const out = [], secoes = []; let cur = null, secao = null;
  for (const l of L.slice(ini + 1)) {
    const c = l.slice(1, 18).map(limpo); while (c.length < 17) c.push('');
    const o = Object.fromEntries(COLUNAS.map((k, i) => [k, c[i]]));
    if (/·/.test(o.num) && !o.contrato) { secao = o.num; secoes.push(secao); cur = null; continue; }
    if (/^\d+$/.test(o.num) && o.contrato) {
      cur = { ...o, num: +o.num, secao, colaboradores: [], cobertura: [], apoio: [], visita: o.visita ? [o.visita] : [], origemLinhas: 1 };
      for (const k of ['colaboradores', 'cobertura', 'apoio']) if (o[k]) cur[k].push(o[k]);
      out.push(cur); continue;
    }
    if (cur && !o.num && !o.contrato) {                   // continuação da equipe do contrato anterior
      for (const k of ['colaboradores', 'cobertura', 'apoio']) if (o[k]) cur[k].push(o[k]);
      if (o.visita) cur.visita.push(o.visita); cur.origemLinhas++;
    }
  }
  const tipoSecao = s => (/VOLANTE/i.test(s) ? 'volante' : /RESIDENTE/i.test(s) ? 'residente' : '');
  for (const c of out) { c.supervisao = c.supervisao; c.visita = c.visita.join(' / '); c.tipo = tipoSecao(c.secao); }
  return { contratos: out, secoes };
}

// Contratos com o mesmo nome e o mesmo supervisor (vários contratos de mesmo nome no mesmo supervisor) continuam separados; a chave do contrato leva a ordem entre os homônimos
function numerarHomonimos(lista) {
  const n = new Map(), homonimos = new Map();
  for (const c of lista) { const k = chave(c.contrato) + '|' + chave(c.supervisao), i = (n.get(k) || 0) + 1; n.set(k, i); c.chave = k + '|' + i; homonimos.set(k, i); }
  return [...homonimos].filter(([, v]) => v > 1).map(([k, v]) => `${lista.find(c => c.chave.startsWith(k + '|')).contrato} (${lista.find(c => c.chave.startsWith(k + '|')).supervisao}) ×${v}`);
}

// ----- painel (conferência dos totais)
function lerPainel(texto) {
  const L = linhasCsv(texto).map(l => l.map(limpo)), n = v => Number(String(v).replace(',', '.')) || 0;
  const tot = L.find(l => l[1] === 'TOTAL'), porSup = L.filter(l => /^(Residente|Volante|Ambos)$/.test(l[2]) && l[1] !== 'TOTAL')
    .map(l => ({ supervisor: l[1], tipo: l[2], residentes: n(l[3]), volantes: n(l[4]), total: n(l[5]), hc: n(l[6]) }));
  const ger = L.findIndex(l => l[1] === 'TOTAL DE CONTRATOS');
  return { total: n(L[ger + 1][1]), residentes: n(L[ger + 1][3]), volantes: n(L[ger + 1][5]), porSup, totais: tot ? { residentes: n(tot[3]), volantes: n(tot[4]), total: n(tot[5]), hc: n(tot[6]) } : null };
}

// ----- ferramentas padrão (colunas = kits) e tempos de rotina PMOC
const KITS = [
  { chave: 'individual-pmoc', titulo: 'Ferramentas Individuais (PMOC)', col: 0, vida: 1 }, { chave: 'coletiva', titulo: 'Ferramentas Coletivas', col: 2, vida: 3 },
  { chave: 'apoio', titulo: 'Ferramentas Apoio', col: 4, vida: 5 }, { chave: 'preventiva-volante', titulo: 'Ferramentas Preventiva Volante', col: 6, vida: 7 },
  { chave: 'corretiva', titulo: 'Ferramentas Corretiva (PMOC + Corretiva)', col: 8 }, { chave: 'especiais', titulo: 'Ferramentas Especiais / Uso Coletivo', col: 9 },
  { chave: 'insumos', titulo: 'Insumos', col: 10, fracao: 11 }];
function lerFerramentas(texto) {
  const L = linhasCsv(texto).map(l => l.map(limpo)), cab = L.findIndex(l => l[0] === 'Ferramentas Individuais (PMOC)'), decl = L[cab + 1], dados = L.slice(cab + 2);
  return KITS.map(k => {
    const itens = dados.filter(l => l[k.col]).map(l => ({ nome: l[k.col], ...(k.vida ? { vidaUtil: l[k.vida] } : {}), ...(k.fracao ? { fracaoPorEquip: l[k.fracao] } : {}) }));
    const dito = parseInt(decl[k.col]) || null;
    return { chave: k.chave, titulo: k.titulo, declarado: dito, itens, divergencia: dito !== null && dito !== itens.length ? `a planilha diz ${dito} itens e lista ${itens.length}` : '',
      base: k.fracao ? decl[k.fracao] : '' };
  });
}
function lerTempos(texto) {
  return linhasCsv(texto).map(l => l.map(limpo)).filter(l => l[0] && l[0] !== 'Tipo de equipamento').map(l => ({ tipo: l[0], minutos: Number(l[1]) })).filter(t => t.minutos > 0);
}

// A planilha NÃO fica no repositório (tem dado pessoal): o administrador envia os 4 CSVs pelo app e eles ficam no armazenamento do servidor.
const ARQUIVOS = { divisao: 'divisão por supervisor', painel: 'painel', ferramentas: 'ferramentas padrão', tempos: 'tempo de rotina PMOC' };
function carregar(origem) {
  for (const k of Object.keys(ARQUIVOS)) if (typeof (origem || {})[k] !== 'string' || !origem[k].trim()) throw Object.assign(new Error(`Falta o arquivo "${ARQUIVOS[k]}".`), { status: 400 });
  const d = lerContratos(origem.divisao);
  return { ...d, painel: lerPainel(origem.painel), kits: lerFerramentas(origem.ferramentas), tempos: lerTempos(origem.tempos) };
}
const MAX_ARQ = 1_000_000;
async function guardarOrigem(perfis, arquivos) {
  const origem = {}; for (const k of Object.keys(ARQUIVOS)) { const t = String((arquivos || {})[k] || ''); if (t.length > MAX_ARQ) throw Object.assign(new Error('Arquivo grande demais.'), { status: 400 }); origem[k] = t; }
  const d = carregar(origem); // valida: se não der para ler, não guarda
  let dec = null;
  if (arquivos && arquivos.decisoes) { try { dec = JSON.parse(String(arquivos.decisoes)); } catch { throw Object.assign(new Error('O arquivo de decisões não é um JSON válido.'), { status: 400 }); }
    const ok = o => o && typeof o === 'object' && (dec.fundir || []).every(x => typeof x === 'string') && (dec.vincular || []).every(v => v && typeof v.nome === 'string' && typeof v.usuario === 'string'); if (!ok(dec)) throw Object.assign(new Error('Decisões em formato inválido (use "fundir" e "vincular").'), { status: 400 }); }
  if (dec) await lojaGestao(perfis).alterar(x => { x.decisoesEntrada = { fundir: dec.fundir || [], vincular: dec.vincular || [] }; });
  await lojaOrigem(perfis).alterar(x => { Object.keys(x).forEach(k => delete x[k]); Object.assign(x, origem, { enviadoEm: new Date().toISOString() }); });
  return { contratos: d.contratos.length, kits: d.kits.length, tempos: d.tempos.length, decisoes: !!dec };
}


// ----- pessoas: nome da planilha → usuário existente (todas as palavras do nome batem), sem adivinhar
const SEM_NOME = /^(definir|n\/a|[-—–]+)$/i;
// Decisões do dono sobre esta planilha (29/12/2026), aplicadas e registradas no relatório
const DECISOES = [
  'Contrato com dois supervisores na célula de supervisão (UACE – Einstein Pinheiros) é 1 contrato só, com os dois como supervisores; a contagem 2 do Painel está errada.',
  'Icon Alphaville vale o supervisor da planilha, não o do PMOC: supervisor trocado.',
  'Contratos da lista de conferência do PMOC: nada é criado nem vinculado até decisão caso a caso; ficam marcados como pendentes de conferência.',
  'Logins repetidos: quem já existe nunca é sobrescrito; o desempate usa duas letras do sobrenome.',
  'Pessoas só com primeiro nome: nenhum usuário é criado; ficam listadas como pendentes.'];
const RE_SEP = /\s*(?:\+|\/| e )\s*/;
function pessoasDosContratos(contratos, coordSup) {
  const m = new Map(); const add = (nome, papel, ctr) => {
    nome = limpo(nome).replace(/\s+-\s+.*$/, '').replace(/\s+(segunda|terca|terça|quarta|quinta|sexta|sabado|sábado|domingo)\b.*$/i, ''); if (nome === nome.toUpperCase()) nome = nome.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toUpperCase()); if (!nome || SEM_NOME.test(nome)) return; const k = chave(nome); if (!k) return;
    const p = m.get(k) || { nome, papeis: new Set(), contratos: new Set() }; p.papeis.add(papel); p.contratos.add(ctr); m.set(k, p); };
  for (const c of contratos) {
    add(c.coordenador, 'coordenador', c.contrato);
    for (const s of String(c.supervisao).split('+')) add(s, 'supervisor', c.contrato);
    for (const k of ['colaboradores', 'cobertura', 'apoio']) for (const n of c[k]) add(n, k === 'colaboradores' ? 'colaborador' : k, c.contrato);
  }
  return m;
}
const ordem = ['coordenador', 'supervisor', 'colaborador', 'cobertura', 'apoio'];
const nivelDoPapel = ps => (ps.has('coordenador') ? 'coordenador' : ps.has('supervisor') ? 'supervisor' : 'tecnico');

// Nome exato (sem acento) ou todas as palavras de um dos lados contidas no outro; mais de um candidato = dúvida
function acharUsuario(usuarios, nome) {
  const ws = chave(nome).split(' '); if (!ws[0]) return { achados: [] };
  const exatos = usuarios.filter(u => chave(u.nome || u.usuario) === chave(nome));
  if (exatos.length) return { achados: exatos, tipo: 'exato' };
  const parc = usuarios.filter(u => { const x = chave(u.nome || u.usuario).split(' '); return ws.length >= 2 && (ws.every(w => x.includes(w)) || (x.length >= 2 && x.every(w => ws.includes(w)))); });
  return { achados: parc, tipo: parc.length ? 'parcial' : '' };
}
const loginSugerido = nome => { const ws = limpo(nome).split(' ').filter(w => !/^(de|da|do|das|dos|e)$/i.test(w)); const f = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  const sem = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return ws.length < 2 ? '' : sem(f(ws[0])) + '_' + sem(ws[ws.length - 1]).charAt(0).toUpperCase(); };

// Candidatos de login, do mais curto ao mais longo: Nome_S; depois Nome_TS (iniciais dos 2 primeiros sobrenomes, nomes com 3+ palavras) ou Nome_SO (2 primeiras letras do sobrenome); depois 3 letras
function loginsCandidatos(nome) {
  const ws = limpo(nome).split(' ').filter(w => !/^(de|da|do|das|dos|e)$/i.test(w)); if (ws.length < 2) return [];
  const sem = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z]/g, ''), up = t => sem(t).toUpperCase();
  const pn = sem(ws[0]).charAt(0).toUpperCase() + sem(ws[0]).slice(1).toLowerCase(), sob = ws.slice(1), ult = sob[sob.length - 1];
  const dois = sob.length >= 2 ? up(sob[0]).charAt(0) + up(sob[1]).charAt(0) : up(ult).slice(0, 2);
  return [...new Set([`${pn}_${up(ult).charAt(0)}`, `${pn}_${dois}`, `${pn}_${up(ult).slice(0, 2)}`, `${pn}_${up(ult).slice(0, 3)}`].filter(l => /^\p{Lu}\p{Ll}+_\p{Lu}{1,3}$/u.test(l)))];
}

// ----- PRÉVIA: não grava. `estado` = { usuarios, clientesPmoc, contratosTeam } lidos pelo servidor (ou vazios no teste).
function previa(dados, estado = {}) {
  const { usuarios = [], clientesPmoc = [], contratosTeam = [], decisoes = {} } = estado;
  const vmap = new Map((decisoes.vincular || []).map(v => [chave(v.nome), v.usuario]));
  const unicos = dados.contratos, homonimos = numerarHomonimos(unicos);
  const rel = { origem: ORIGEM, contratos: { linhasNaOrigem: dados.contratos.length, unicos: unicos.length, homonimosNaOrigem: homonimos }, hierarquia: [], pmoc: [], conferencia: [], usuarios: { criar: [], vincular: [], duvidosos: [], incompletos: [], adiadas: [], loginsDesempatados: [] },
    painel: [], ferramentas: dados.kits.map(k => ({ kit: k.titulo, itens: k.itens.length, divergencia: k.divergencia })), tempos: dados.tempos.length, vazios: {} };

  // hierarquia e contadores contra o Painel
  const sup = new Map();
  for (const c of unicos) { const s = c.supervisao, h = sup.get(s) || { supervisor: s, coordenador: c.coordenador, contratos: 0, residentes: 0, volantes: 0, hc: 0 };
    h.contratos++; if (c.tipo === 'volante' || /volante/i.test(c.funcao)) h.volantes++; else h.residentes++; h.hc += Number(String(c.equipe).replace(',', '.')) || 0; sup.set(s, h); }
  rel.hierarquia = [...sup.values()].map(h => ({ ...h, hc: Math.round(h.hc * 10) / 10 }));
  for (const p of dados.painel.porSup) { const h = sup.get(p.supervisor);
    const aceito = /\+/.test(p.supervisor) && !!h && h.contratos === 1; rel.painel.push({ supervisor: p.supervisor, aceito, painel: { total: p.total, residentes: p.residentes, volantes: p.volantes, hc: p.hc }, planilha: h ? { total: h.contratos, residentes: h.residentes, volantes: h.volantes, hc: Math.round(h.hc * 10) / 10 } : null,
      confere: !!h && h.contratos === p.total && h.residentes === p.residentes && h.volantes === p.volantes && Math.abs(h.hc - p.hc) < 0.06 }); }
  rel.totais = { painel: dados.painel.total, planilha: unicos.length, diferenca: dados.painel.total - unicos.length };
  rel.decisoes = DECISOES;

  // conferência com os 7 contratos do PMOC e com os contratos que o Team já tem (nunca duplica, nunca apaga)
  const alvos = [...clientesPmoc.map(c => ({ fonte: 'PMOC', id: c.id, nome: c.nome, ativos: (c.ativos || []).length })), ...contratosTeam.map(c => ({ fonte: 'Team', id: c.id, nome: c.nome, ativos: 0 }))];
  const cfgPmoc = require('./pmocCarga').CONTRATOS.map(c => ({ fonte: 'PMOC (carga 22/12)', id: '', nome: c.nome, ativos: c.esperado }));
  const lado = [...alvos, ...cfgPmoc.filter(c => !alvos.some(a => a.fonte === 'PMOC' && chave(a.nome) === chave(c.nome)))];
  for (const c of unicos) {
    const achados = lado.filter(a => parecidos(a.nome, c.contrato));
    const base = { contrato: c.contrato, supervisor: c.supervisao };
    if (!achados.length) { c.acao = 'criar'; continue; }  // (pode virar pendente mais abaixo)
    let fundidosTeam = 0;
    let exato = achados.every(a => chave(a.nome) === chave(c.contrato));
    const fundir = (decisoes.fundir || []).some(n => chave(n) === chave(c.contrato)), pm = achados.filter(a => a.fonte === 'PMOC');
    if (fundir && exato && pm.length === 1) { fundidosTeam = achados.length - 1; achados.splice(0, achados.length, pm[0]); }
    const item = { ...base, candidatos: achados.map(a => `${a.fonte}: ${a.nome}${a.ativos ? ` (${a.ativos} ativos)` : ''}`) };
    if (exato && achados.length === 1) { c.acao = 'atualizar'; c.clienteId = achados[0].fonte === 'PMOC' ? achados[0].id : ''; const sp = require('./pmocCarga').CONTRATOS.find(x => chave(x.nome) === chave(c.contrato)); const dif = sp && chave(sp.supervisor) !== chave(c.supervisao.split('+')[0]);
      rel.pmoc.push({ ...item, decisao: 'mesmo contrato (nome igual sem acento/pontuação): atualizar, sem mexer em ativos nem histórico' + (fundidosTeam ? `. FUSÃO decidida: ${fundidosTeam} cadastro(s) duplicado(s) do Team entram no cadastro do PMOC` : '') + (dif ? `. TROCA DE SUPERVISOR (decisão do dono): no PMOC era ${sp.supervisor}; vale ${c.supervisao}` : '') }); }
    else { c.acao = 'pendente-conferencia'; rel.conferencia.push({ ...item, motivo: exato ? 'mais de um cadastro com o mesmo nome' : 'nome parecido, não igual' }); }
  }
  // contratos do PMOC sem par na planilha ou ligados a nomes diferentes
  for (const c of cfgPmoc) if (!unicos.some(u => parecidos(u.contrato, c.nome))) rel.conferencia.push({ contrato: c.nome, supervisor: '', candidatos: [], motivo: 'contrato do PMOC sem nome parecido na planilha — conferir à mão' });
  // contratos da planilha que citam um cliente PMOC no nome (ex.: "Sulamérica Asset"): só entram depois de aprovação
  for (const c of unicos) for (const p of cfgPmoc) { const a = chave(p.nome).split(' ')[0]; if (a.length >= 5 && chave(c.contrato).includes(a) && c.acao !== 'atualizar' && c.acao !== 'pendente-conferencia' && !rel.conferencia.some(x => x.contrato === c.contrato)) { c.acao = 'pendente-conferencia'; rel.conferencia.push({ contrato: c.contrato, supervisor: c.supervisao, candidatos: [`PMOC: ${p.nome}`], motivo: 'cita o mesmo cliente do PMOC; pode ser outro contrato' }); } }
  rel.contratos.criar = unicos.filter(c => !c.acao || c.acao === 'criar').length; rel.contratos.atualizar = unicos.filter(c => c.acao === 'atualizar').length; rel.contratos.pendentesConferencia = unicos.filter(c => c.acao === 'pendente-conferencia').length;

  // pessoas (contratos pendentes de conferência não geram usuário nem vínculo)
  const pessoas = pessoasDosContratos(unicos), liberadas = pessoasDosContratos(unicos.filter(c => c.acao !== 'pendente-conferencia'));
  const ocupados = new Set(usuarios.map(u => String(u.usuario).toLowerCase()));
  const novos = [];
  for (const [k, p] of [...pessoas].sort((a, b) => a[1].nome.localeCompare(b[1].nome, 'pt-BR'))) {
    const papeis = ordem.filter(o => p.papeis.has(o)), nivel = nivelDoPapel(p.papeis);
    if (p.nome.split(/\s+/).length < 2) { rel.usuarios.incompletos.push({ nome: p.nome, papeis, contratos: [...p.contratos] }); continue; }
    if (!liberadas.has(k)) { rel.usuarios.adiadas.push({ nome: p.nome, papeis, motivo: 'só aparece em contrato pendente de conferência', contratos: [...p.contratos] }); continue; }
    const forcado = vmap.get(k) && usuarios.find(u => String(u.usuario).toLowerCase() === String(vmap.get(k)).toLowerCase());
    if (forcado) { rel.usuarios.vincular.push({ nome: p.nome, usuario: forcado.usuario, papeis, via: 'decisão do dono', contratos: p.contratos.size }); continue; }
    const r = acharUsuario(usuarios, p.nome);
    // um único usuário com o mesmo nome (exato ou parcial, ex.: "Renato Custódio" × "Renato Custodio Rosario") é a mesma pessoa: vincula, não cria outro e não deixa o contrato sem supervisor
    if (r.achados.length === 1) rel.usuarios.vincular.push({ nome: p.nome, usuario: r.achados[0].usuario, papeis, via: r.tipo === 'exato' ? 'exato' : 'nome parcial único', contratos: p.contratos.size });
    else if (r.achados.length) rel.usuarios.duvidosos.push({ nome: p.nome, papeis, motivo: 'usuário parecido já existe (não vinculei sozinho): ' + r.achados.map(u => u.usuario).join(', ') });
    else novos.push({ nome: p.nome, chave: k, nivel, papeis, contratos: p.contratos.size });
  }
  // logins: quem já existe nunca é sobrescrito; no empate fica com o login curto quem tem nível mais alto, depois nome mais curto, depois ordem alfabética
  const peso = n => ({ coordenador: 0, supervisor: 1 }[n] ?? 2);
  novos.sort((a, b) => peso(a.nivel) - peso(b.nivel) || a.nome.split(' ').length - b.nome.split(' ').length || a.nome.localeCompare(b.nome, 'pt-BR'));
  for (const u of novos) {
    const cand = loginsCandidatos(u.nome), livre = cand.find(l => !ocupados.has(l.toLowerCase()));
    if (livre) { ocupados.add(livre.toLowerCase()); u.login = livre; if (livre !== cand[0]) rel.usuarios.loginsDesempatados.push({ nome: u.nome, login: livre, padrao: cand[0] }); rel.usuarios.criar.push(u); }
    else rel.usuarios.duvidosos.push({ nome: u.nome, papeis: u.papeis, motivo: 'sem login livre no padrão; decidir' });
  }
  rel.usuarios.vinculosAdiados = [...vmap].filter(([k]) => rel.usuarios.adiadas.some(a => chave(a.nome) === k)).map(([k, u]) => ({ nome: (rel.usuarios.adiadas.find(a => chave(a.nome) === k) || {}).nome, usuario: u }));
  rel.usuarios.criar.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  rel.usuarios.pessoasNaPlanilha = pessoas.size;
  const mapa = new Map(); for (const v of rel.usuarios.vincular) mapa.set(chave(v.nome), { usuario: v.usuario, novo: false }); for (const c of rel.usuarios.criar) mapa.set(c.chave, { usuario: c.login, novo: true });
  Object.defineProperty(rel, 'plano', { value: { contratos: unicos, pessoas: mapa }, enumerable: false });

  // campos vazios na origem
  const f = { gerente: 'Gerente', aniversario: 'Aniversário', telefone: 'Telefone', email: 'E-mail Gerente', referencia: 'Referência', regiao: 'Região', equipe: 'Equipe', funcao: 'Função', horario: 'Horário', visita: 'Visita Fábrica' };
  for (const [k, nome] of Object.entries(f)) rel.vazios[nome] = unicos.filter(c => !(Array.isArray(c[k]) ? c[k].length : c[k])).length;
  rel.vazios['Colaboradores'] = unicos.filter(c => !c.colaboradores.length).length; rel.vazios['Cobertura'] = unicos.filter(c => !c.cobertura.length).length; rel.vazios['Apoio'] = unicos.filter(c => !c.apoio.length).length;
  return rel;
}


// ----- relatório (markdown) e prévia lendo o estado real do servidor
const tab = (cab, linhas) => `| ${cab.join(' | ')} |\n|${cab.map(() => '---').join('|')}|\n${linhas.map(l => `| ${l.map(x => String(x ?? '').replace(/\|/g, '/')).join(' | ')} |`).join('\n')}\n`;
function relatorioMd(r, origemEstado) {
  const u = r.usuarios;
  return `# Prévia da carga de contratos — ${ORIGEM}

> Prévia **sem gravar nada**. Estado lido: ${origemEstado}.

## Decisões do dono aplicadas
${r.decisoes.map(d => '- ' + d).join('\n')}

## Resumo
- Linhas de contrato na planilha: **${r.contratos.linhasNaOrigem}**. O Painel mostra ${r.totais.painel}; a diferença é o UACE (1 contrato, 2 supervisores), conforme decisão.
- Homônimos mantidos separados: ${r.contratos.homonimosNaOrigem.join('; ') || 'nenhum'}.
- Contratos: criar **${r.contratos.criar}**, atualizar **${r.contratos.atualizar}**, pendentes de conferência **${r.contratos.pendentesConferencia}** (não criados nem vinculados).
- Pessoas na planilha: **${u.pessoasNaPlanilha}** → criar **${u.criar.length}**, vincular ${u.vincular.length}, parecidas com usuário existente (decidir) ${u.duvidosos.length}, só primeiro nome (pendentes) **${u.incompletos.length}**, adiadas por contrato pendente ${u.adiadas.length}.

## Hierarquia × Painel
${tab(['Supervisor', 'Coordenador', 'Contratos', 'Residentes', 'Volantes', 'HC', 'Painel (tot/res/vol/HC)', 'Confere'], r.hierarquia.map(h => { const p = r.painel.find(x => x.supervisor === h.supervisor); return [h.supervisor, h.coordenador, h.contratos, h.residentes, h.volantes, h.hc, p ? `${p.painel.total}/${p.painel.residentes}/${p.painel.volantes}/${p.painel.hc}` : '', p && p.confere ? 'sim' : p && p.aceito ? 'divergência aceita (Painel errado)' : 'NÃO']; }))}
## Contratos já existentes: atualizar sem mexer em ativos nem histórico
${tab(['Contrato da planilha', 'Supervisor', 'Cadastro existente', 'Observação'], r.pmoc.map(x => [x.contrato, x.supervisor, x.candidatos.join('; '), (x.decisao.split('. ')[1] || '')]))}
## Pendentes de conferência (nada criado nem vinculado)
${tab(['Contrato', 'Supervisor', 'Candidatos', 'Motivo'], r.conferencia.map(x => [x.contrato, x.supervisor, x.candidatos.join('; '), x.motivo]))}
## Usuários a criar (${u.criar.length})
Senha inicial pelo fluxo atual do CTA (troca no 1º acesso). Nenhum usuário existente é alterado.
${tab(['Nome', 'Login', 'Nível', 'Função na planilha', 'Contratos'], u.criar.map(x => [x.nome, x.login, x.nivel, x.papeis.join(', '), x.contratos]))}
### Logins desempatados (${u.loginsDesempatados.length})
${tab(['Nome', 'Login usado', 'Login padrão (já ocupado)'], u.loginsDesempatados.map(x => [x.nome, x.login, x.padrao]))}
### Parecidas com usuário existente ou sem login livre — decidir
${tab(['Nome', 'Motivo'], u.duvidosos.map(x => [x.nome, x.motivo]))}
### Só primeiro nome — pendentes, sem usuário (${u.incompletos.length})
${tab(['Nome na planilha', 'Contratos'], u.incompletos.map(x => [x.nome, x.contratos.join('; ')]))}
### Adiadas: só aparecem em contrato pendente (${u.adiadas.length})
${tab(['Nome', 'Contrato'], u.adiadas.map(x => [x.nome, x.contratos.join('; ')]))}
## Vincular a usuário existente (${u.vincular.length})
${tab(['Nome', 'Usuário', 'Função'], u.vincular.map(x => [x.nome, x.usuario, x.papeis.join(', ')]))}
## Ferramentas padrão e tempos de rotina
${tab(['Kit', 'Itens listados', 'Divergência'], r.ferramentas.map(f => [f.kit, f.itens, f.divergencia]))}
Tempos de rotina PMOC: ${r.tempos} tipos de equipamento.

## Campos vazios na origem (de ${r.contratos.unicos} contratos)
${tab(['Campo', 'Vazios'], Object.entries(r.vazios))}`;
}
// Lê o estado REAL (usuários de qualquer situação, clientes do PMOC e contratos do Team) por injeção de dependências e gera a prévia. Não grava.
const lojas = new WeakMap();
const lojaOrigem = perfis => { if (!lojas.has(perfis)) lojas.set(perfis, perfis.criarLoja('contratos-origem', () => ({}))); return lojas.get(perfis); };
async function previaReal({ auth, pmoc, perfis, origem }) {
  origem = origem || await (perfis.origemContratos ? perfis.origemContratos() : lojaOrigem(perfis).ler());
  if (!origem || !origem.divisao) throw Object.assign(new Error('Envie primeiro a planilha de contratos (4 arquivos CSV).'), { status: 409 });
  const usuarios = await auth.listarPublico(), clientesPmoc = await pmoc.listarClientes(), contratosTeam = ((await perfis.team.ler()).contratos) || [];
  const dec = ((await lojaGestao(perfis).ler()).decisoesEntrada) || {};
  const r = previa(carregar(origem), { usuarios, clientesPmoc, contratosTeam, decisoes: dec });
  return { rel: r, md: relatorioMd(r, `${usuarios.length} usuários, ${clientesPmoc.length} clientes do PMOC e ${contratosTeam.length} contratos do Team lidos do servidor`) };
}

// ----- CARGA (grava). Só depois da prévia aprovada. Idempotente: contrato = chave da carga; usuário existente nunca é alterado.
const crypto = require('crypto');
const lojasG = new WeakMap();
const lojaGestao = perfis => { if (!lojasG.has(perfis)) lojasG.set(perfis, perfis.criarLoja('contratos-gestao', () => ({ pendentes: [], kits: [], tempos: [], decisoes: {}, cargas: [] }))); return lojasG.get(perfis); };
const idCarga = chaveC => 'g-' + crypto.createHash('sha1').update(chaveC).digest('hex').slice(0, 10);
const mantem = (velho, novo) => (novo !== undefined && novo !== '' && !(Array.isArray(novo) && !novo.length) ? novo : velho);
const hc = v => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) && String(v).trim() ? n : ''; };

async function carga({ auth, pmoc, perfis, quem, origem, decisoes = {} }) {
  const usuarios = await auth.listarPublico(), clientesPmoc = await pmoc.listarClientes();
  const team = await perfis.team.ler(), contratosTeam = team.contratos || [];
  const dados = carregar(origem), prev = previa(dados, { usuarios, clientesPmoc, contratosTeam, decisoes });
  const plano = prev.plano, res = { criados: { usuarios: [], contratos: 0 }, atualizados: { contratos: 0, pmoc: [] }, fundidos: [], falhas: [], jaExistiam: [] };
  const g = lojaGestao(perfis);
  // cópia de segurança dos contratos do Team antes de qualquer mudança
  await g.alterar(x => { x.backupTeam = { em: new Date().toISOString(), contratos: JSON.parse(JSON.stringify(contratosTeam)) }; });

  // 1) usuários novos: coordenadores, depois supervisores, depois o resto; chefe imediato = coordenador/supervisor do 1º contrato da pessoa
  const loginDe = nome => (plano.pessoas.get(chave(nome)) || {}).usuario || '';
  const chefeDe = (u, tipo) => { for (const c of plano.contratos) { const sups = String(c.supervisao).split('+').map(limpo), coord = loginDe(c.coordenador), sup = loginDe(sups[0]);
      if (tipo === 'supervisor' && sups.some(n => chave(n) === u.chave)) return coord;
      if (tipo === 'tecnico' && ['colaboradores', 'cobertura', 'apoio'].some(k => c[k].some(n => chave(String(n).replace(/\s+-\s+.*$/, '')) === u.chave))) return sup; } return ''; };
  const existentes = new Set(usuarios.map(x => String(x.usuario).toLowerCase()));
  for (const nivel of ['coordenador', 'supervisor', 'tecnico']) for (const u of prev.usuarios.criar.filter(x => x.nivel === nivel)) {
    if (existentes.has(u.login.toLowerCase())) { res.jaExistiam.push(u.login); continue; }   // nunca sobrescreve
    try { await auth.gerenciar({ acao: 'adicionar', usuario: u.login, nome: u.nome, nivel, superior: nivel === 'coordenador' ? '' : chefeDe(u, nivel) }, quem, { loginLegado: true }); existentes.add(u.login.toLowerCase()); res.criados.usuarios.push(u.login); }
    catch (e) { res.falhas.push({ usuario: u.login, nome: u.nome, erro: e.message }); }
  }
  const okLogin = nome => { const l = loginDe(nome); return l && existentes.has(l.toLowerCase()) ? l : ''; };
  const agora = new Date().toISOString(), por = quem.usuario;
  const montar = c => { const pessoas = []; for (const [k, papel] of [['colaboradores', 'colaborador'], ['cobertura', 'cobertura'], ['apoio', 'apoio']]) for (const n of c[k]) { const nome = limpo(n).replace(/\s+-\s+.*$/, ''); if (!nome || SEM_NOME.test(nome)) continue; pessoas.push({ nome, papel, usuario: okLogin(nome) }); }
    const sups = String(c.supervisao).split('+').map(limpo).filter(Boolean).map(okLogin);
    return { pessoas, supervisores: sups.filter(Boolean), semSupervisor: sups.some(x => !x), coordenador: okLogin(c.coordenador),
      gestao: { gerente: c.gerente, gerenteEmail: c.email, gerenteTelefone: c.telefone, aniversario: c.aniversario, referencia: c.referencia, regiao: c.regiao, equipeHC: hc(c.equipe), equipeTexto: c.equipe, funcao: c.funcao, tipo: c.tipo, horario: c.horario, visitaFabrica: c.visita, origem: ORIGEM, chaveCarga: c.chave, atualizadoEm: agora } }; };

  // 2) contratos já existentes no PMOC: acrescenta o bloco "gestao" (e funde duplicado do Team, se decidido). Ativos e histórico não são tocados.
  const fundir = new Set((decisoes.fundir || []).map(chave)), tirarDoTeam = [];
  for (const c of plano.contratos.filter(x => x.acao === 'atualizar' && x.clienteId)) {
    const m = montar(c); if (m.semSupervisor) { res.falhas.push({ contrato: c.contrato, erro: 'supervisor sem usuário: ' + String(c.supervisao) }); continue; }
    await pmoc.alterarClientes(lista => { const cl = lista.find(x => x.id === c.clienteId); if (!cl) return;
      const velho = cl.gestao || {}; cl.gestao = { ...velho, ...Object.fromEntries(Object.entries(m.gestao).filter(([, v]) => v !== '' && v !== undefined)), supervisor: m.supervisores[0], supervisores: m.supervisores, coordenador: m.coordenador, pessoas: m.pessoas };
      const dup = fundir.has(chave(c.contrato)) ? contratosTeam.filter(t => chave(t.nome) === chave(c.contrato)) : [];
      for (const t of dup) { cl.gestao.fundidoDeTeam = [...(cl.gestao.fundidoDeTeam || []).filter(f => f.id !== t.id), JSON.parse(JSON.stringify(t))]; tirarDoTeam.push(t.id); res.fundidos.push(`${c.contrato}: contrato ${t.id} do Team`); }
      cl.atualizado_em = agora; cl.atualizado_por = por; });
    res.atualizados.pmoc.push(c.contrato);
  }

  // 3) contratos novos (ou já carregados antes) no Team; pendentes de conferência não entram
  await perfis.team.alterar(d => {
    d.contratos = (d.contratos || []).filter(t => !tirarDoTeam.includes(t.id));
    for (const c of plano.contratos.filter(x => x.acao === 'criar')) {
      const m = montar(c); if (m.semSupervisor || !m.supervisores.length) { res.falhas.push({ contrato: c.contrato, erro: 'supervisor sem usuário: ' + String(c.supervisao) }); continue; }
      const id = idCarga(c.chave), i = d.contratos.findIndex(t => t.id === id || (t.gestao && t.gestao.chaveCarga === c.chave));
      const tecnicos = [...new Set(m.pessoas.map(p => p.usuario).filter(Boolean))];
      const base = { id, nome: c.contrato, cliente: '', local: c.referencia, supervisor: m.supervisores[0], supervisores: m.supervisores.slice(1), coordenador: m.coordenador, tecnicos, obs: '', pessoas: m.pessoas, gestao: m.gestao, atualizadoPor: por, atualizadoEm: agora };
      if (i >= 0) { const v = d.contratos[i]; d.contratos[i] = { ...v, ...Object.fromEntries(Object.entries(base).filter(([k, x]) => mantem(undefined, x) !== undefined)), tecnicos: [...new Set([...(v.tecnicos || []), ...tecnicos])], obs: v.obs, gestao: { ...(v.gestao || {}), ...Object.fromEntries(Object.entries(m.gestao).filter(([, x]) => x !== '' && x !== undefined)) } }; res.atualizados.contratos++; }
      else { d.contratos.push(base); res.criados.contratos++; }
    }
  });

  // 4) pendências, kits de ferramentas, tempos e decisões (base também para o CTA Inspec)
  await g.alterar(x => { x.pendentes = prev.conferencia.map(c => ({ ...c, situacao: 'pendente de conferência' })); x.kits = dados.kits; x.tempos = dados.tempos; x.decisoes = { ...decisoes, registradasEm: agora, vinculosAdiados: prev.usuarios.vinculosAdiados };
    x.incompletos = prev.usuarios.incompletos; x.cargas = [...(x.cargas || []), { em: agora, por, contratosCriados: res.criados.contratos, usuariosCriados: res.criados.usuarios.length }].slice(-50); });
  const planejado = { contratos: prev.contratos.criar, atualizar: prev.contratos.atualizar, usuarios: prev.usuarios.criar.length };
  res.diferencas = [];
  if (res.criados.usuarios.length !== planejado.usuarios) res.diferencas.push(`usuários: prévia ${planejado.usuarios}, criados ${res.criados.usuarios.length}`);
  if (res.criados.contratos + res.atualizados.contratos !== planejado.contratos) res.diferencas.push(`contratos novos: prévia ${planejado.contratos}, gravados ${res.criados.contratos + res.atualizados.contratos}`);
  if (res.atualizados.pmoc.length !== planejado.atualizar) res.diferencas.push(`contratos do PMOC: prévia ${planejado.atualizar}, atualizados ${res.atualizados.pmoc.length}`);
  return { res, prev, planejado, md: relatorioCargaMd(res, prev, planejado) };
}
function relatorioCargaMd(res, prev, pl) {
  return `# Relatório final da carga de contratos — ${ORIGEM}

## Números
${tab(['Item', 'Prévia', 'Gravado'], [['Contratos novos no CTA', pl.contratos, res.criados.contratos + res.atualizados.contratos], ['Contratos do PMOC atualizados (ativos intactos)', pl.atualizar, res.atualizados.pmoc.length], ['Usuários criados', pl.usuarios, res.criados.usuarios.length], ['Usuários já existentes vinculados', prev.usuarios.vincular.length, prev.usuarios.vincular.length], ['Contratos pendentes de conferência (não gravados)', prev.contratos.pendentesConferencia, prev.contratos.pendentesConferencia], ['Kits de ferramentas / tempos de rotina', `${prev.ferramentas.length} / ${prev.tempos}`, `${prev.ferramentas.length} / ${prev.tempos}`]])}
## Diferenças em relação à prévia
${res.diferencas.length ? res.diferencas.map(d => '- ' + d).join('\n') : '- Nenhuma.'}
${res.jaExistiam.length ? '- Logins que já existiam na hora da gravação (não alterados): ' + res.jaExistiam.join(', ') : ''}

## Fusões com o Team
${res.fundidos.length ? res.fundidos.map(d => '- ' + d).join('\n') : '- Nenhuma.'}

## Falhas
${res.falhas.length ? tab(['Item', 'Erro'], res.falhas.map(f => [f.contrato || f.usuario, f.erro])) : '- Nenhuma.'}
## Continuam pendentes
${tab(['Contrato', 'Motivo'], prev.conferencia.map(c => [c.contrato, c.motivo]))}
Pessoas só com primeiro nome (sem usuário): ${prev.usuarios.incompletos.length}. Vínculos decididos que aguardam o contrato pendente: ${(prev.usuarios.vinculosAdiados || []).map(v => `${v.nome} → ${v.usuario}`).join('; ') || 'nenhum'}.

## Painel
Planilha: ${prev.totais.planilha} contratos; Painel: ${prev.totais.painel} (diferença do contrato com 2 supervisores, decisão registrada).
`;
}

module.exports = { lojaGestao, lojaOrigem, carga, guardarOrigem, relatorioMd, previaReal, carregar, lerContratos, lerPainel, lerFerramentas, lerTempos, previa, loginsCandidatos, numerarHomonimos, chave, parecidos, acharUsuario, loginSugerido, ORIGEM };
