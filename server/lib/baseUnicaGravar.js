// CTA › GRAVAÇÃO da base única de contratos, pessoas, hierarquia e alocações (Etapa 2).
// Só o CTA Administrador chama (a rota confere no servidor). Fluxo: conferir → cópia de segurança → gravar tudo (ou desfazer tudo) → conferir de novo.
// Regras: só acrescenta/corrige o que a decisão do dono manda; nunca apaga contrato, pessoa, ativo, foto ou documento (o contrato absorvido fica guardado, marcado com o ID oficial).
// Nenhum dado real aqui: as decisões chegam por texto em tempo de execução (ver lerDecisoes em auditoriaContratos.js).
const crypto = require('crypto');
const fotosLib = require('./fotos');
const perfisLib = require('./perfis');
const bu = require('./baseUnica');
const au = require('./auditoriaContratos');

const K = s => String(s || '').toLowerCase();
const clone = x => JSON.parse(JSON.stringify(x));
// forma canônica: chaves dos objetos em ordem fixa (o banco jsonb devolve outra ordem que o arquivo local), para comparar CONTEÚDO e nunca a ordem das chaves
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;
const txtCanon = v => JSON.stringify(canon(v));
const igual = (a, b) => txtCanon(a) === txtCanon(b);
const CONFIRMA_GRAVAR = 'GRAVAR BASE UNICA', CONFIRMA_RESTAURAR = 'RESTAURAR COPIA';

// lojas que a gravação pode tocar (as mesmas que a cópia de segurança guarda)
const LISTA = ['perfis', 'team', 'pmoc-clientes', 'pmoc-docs', 'tt-config', 'tt-chamados', 'tt-previsoes', 'tt-alertas', 'tt-emails', 'etiquetas', 'fotos-indice', 'pcs-contratos'];
const VAZIOS = { 'pcs-contratos': () => ({ versao: 0, pcs: {}, conflitos: [], historico: [] }), perfis: () => ({ u: {} }), team: () => ({ contratos: [] }), 'pmoc-clientes': () => ({ clientes: [], seq: 0 }), 'pmoc-docs': () => ({ docs: [], seq: 0 }), 'tt-config': () => ({ contratos: {} }),
  'tt-chamados': () => ({ itens: [], seq: 0 }), 'tt-previsoes': () => ({ vigentes: {}, historico: [], geradoEm: null }), 'tt-alertas': () => ({ itens: [] }), 'tt-emails': () => ({ itens: [], seq: 0 }), etiquetas: () => ({ registros: [], seq: 0 }) };
// as fotos ficam em linhas/arquivos próprios e nunca são alteradas nem apagadas: a cópia guarda o ÍNDICE (quem tem foto, alias e conflitos)
const lojaFotos = () => ({ existe: async () => true, lerFresco: () => fotosLib.indiceBruto(), alterar: async fn => { const d = await fotosLib.indiceBruto(), r = await fn(d); await fotosLib.gravarIndiceBruto(d); return r; } });
const lojaDe = chave => chave === 'fotos-indice' ? lojaFotos() : perfisLib.criarLoja(chave, VAZIOS[chave] || (() => ({})));
const lojaBase = () => perfisLib.criarLoja('base-unica', () => ({ versao: 0, contratos: [], redirecionamentos: {}, aplicacoes: [], copias: [], restauracoes: [], historico: [] }));
let ocupado = false;

// ---------- conferência (pura) ----------
function conferir(prep) {
  const { m, dec, col } = prep, itens = [], ok = (nome, passou, detalhe) => itens.push({ nome, ok: !!passou, detalhe: detalhe || '' });
  const nChave = n => au.chave(n) || String(n).toLowerCase();
  const acha = txt => bu.acharPessoa(col.gente, txt).p || null;
  ok('Arquivo de decisões tem a linha "total-contratos-oficiais"', dec.totalOficial > 0, dec.totalOficial ? String(dec.totalOficial) : 'faltando: acrescente "total-contratos-oficiais: N"');
  // fusões feitas depois da decisão (CTA › PCs e fusão) reduzem o total automaticamente: o arquivo de decisões antigo continua valendo
  const aj = prep.ajusteTotal || 0, esperadoTotal = dec.totalOficial - aj;
  if (dec.totalOficial) ok('Total de contratos oficiais', m.oficiais.length === esperadoTotal, `esperado ${esperadoTotal}${aj ? ` (${dec.totalOficial} da decisão − ${aj} de fusão posterior)` : ''}, base única ${m.oficiais.length}`);
  const bloq = m.pendencias.filter(p => p.classe.startsWith('bloqueia'));
  ok('Pendências que bloqueiam a gravação', bloq.length === 0, bloq.length ? bloq.slice(0, 8).map(p => `${p.tipo}: ${p.c.nome}`).join('; ') : '0');
  for (const e of dec.contagemEsperada) { const a = acha(e.pessoa), got = a ? (m.porSup.get(K(a.usuario)) || { contratos: [] }).contratos.length : null; ok(`Contagem de ${e.pessoa}`, got === e.n, `esperado ${e.n}, base única ${got === null ? 'pessoa não achada' : got}`); }
  for (const d of dec.superiores) { const p = acha(d.pessoa), s = acha(d.superior), x = p && m.pessoas.get(K(p.usuario)); ok(`Superior de ${d.pessoa}`, !!(x && s && K(x.superiorNovo) === K(s.usuario)), s ? `deve ficar abaixo de ${d.superior}` : 'superior não achado'); }
  for (const d of dec.coordenadorDoContrato) { const co = acha(d.pessoa); for (const nm of d.contratos) { const cs = m.oficiais.filter(c => [c.nome, ...c.apelidos].some(x => nChave(x) === nChave(nm))); if (!cs.length) continue; ok(`Coordenador do contrato "${nm}"`, !!co && cs.every(c => K(c.coordenador) === K(co.usuario)), `deve ser ${d.pessoa}`); } }
  for (const d of dec.criarContratos) { const s = acha(d.pessoa); ok(`Contrato criado da planilha: ${d.nome}`, !!(s && m.oficiais.some(c => nChave(c.nome) === nChave(d.nome) && c.supervisores.map(K).includes(K(s.usuario)))), `supervisor ${d.pessoa}`); }
  const sepRuim = [];
  for (const s of m.aud.status.filter(x => /^separado/.test(x.tipo))) { const orig = [...new Set(s.achados.flatMap(a => a.ids))], of = new Set(orig.map(i => m.absorvido.get(i) || i)); if (of.size !== orig.length) sepRuim.push(s.nomes.join(' | ')); }
  ok('Contratos "separado" continuam separados (homônimos e pares)', sepRuim.length === 0, sepRuim.length ? 'fundidos por engano: ' + sepRuim.join('; ') : 'preservados');
  const absComDados = [...m.absorvido].filter(([de]) => de.startsWith('p:')).map(([de]) => col.contratos.find(c => c.id === de)).filter(c => c && (c.qtdAtivos > 0 || c.unidades > 0));
  ok('Cadastro PMOC absorvido sem ativos/unidades (fusão automática só sem dados)', absComDados.length === 0, absComDados.length ? absComDados.map(c => c.nome).join('; ') + ': fundir à mão' : 'nenhum');
  ok('Planilha Gestão de Contratos carregada no servidor', m.planilhaCarregada || !dec.criarContratos.length, m.planilhaCarregada ? 'sim' : 'não');
  return { ok: itens.every(i => i.ok), itens };
}
const mdChecks = c => `## Conferência antes de gravar: ${c.ok ? '✔ TUDO CONFERE' : '✖ NÃO PODE GRAVAR'}\n\n| Conferência | Resultado | Detalhe |\n|---|---|---|\n${c.itens.map(i => `| ${i.nome} | ${i.ok ? '✔' : '✖'} | ${String(i.detalhe).replace(/\|/g, '/')} |`).join('\n')}\n`;

// ---------- o que será escrito (mudanças puras sobre o conteúdo de cada loja) ----------
function montarMudancas(prep, agora, por, execucao) {
  const { m, col } = prep, n = col.nomeDe;
  const redir = {}; for (const [de, para] of m.absorvido) redir[de] = para;
  const reg = (h, entidade, id, campo, antes, depois) => h.push({ quando: agora, por, execucao, entidade, id, campo, antes: antes ?? null, depois: depois ?? null });
  const troca = (h, entidade, id, obj, campo, novo) => { if (!igual(obj[campo] ?? (Array.isArray(novo) ? [] : ''), novo)) { reg(h, entidade, id, campo, obj[campo], novo); obj[campo] = novo; } };
  const ord = l => [...l].map(canon).sort((a, b) => txtCanon(a).localeCompare(txtCanon(b)));
  const desejado = o => { const sups = o.supervisores, tec = [], pes = [], vis = new Set();
    for (const a of o.aloc) { if (a.papel === 'supervisor') continue; const k = (a.usuario ? K(a.usuario) : 'sem:' + K(a.nome)) + '|' + a.papel; if (vis.has(k)) continue; vis.add(k);
      if (a.papel === 'tecnico' && a.usuario) tec.push(a.usuario); else pes.push({ nome: a.nome || n(a.usuario), papel: a.papel === 'tecnico' ? 'colaborador' : a.papel, usuario: a.usuario || '' }); }
    return { sups, coordenador: o.coordenador || '', tecnicos: [...new Set(tec)], pessoas: ord(pes) }; };
  const porLoja = {};
  porLoja.perfis = (d, h) => { d.u = d.u || {}; for (const p of m.pessoas.values()) { if (!p.motivoSuperior) continue; const pf = d.u[K(p.usuario)]; if (!pf) continue; if (K(pf.superior) !== K(p.superiorNovo)) { reg(h, 'pessoa', p.usuario, 'superior', pf.superior || '', p.superiorNovo); pf.superior = p.superiorNovo; } } };
  porLoja.team = (d, h) => { d.contratos = d.contratos || []; const por = new Map(d.contratos.map(c => [String(c.id), c]));
    for (const o of m.oficiais.filter(x => x.id.startsWith('t:'))) { const raw = o.id.slice(2); let c = por.get(raw);
      if (!c) { if (!o.criadoDaPlanilha) continue; c = { id: raw, nome: o.nome, cliente: '', local: '', obs: '', tecnicos: [], pessoas: [], criadoPor: 'base-unica', criadoEm: agora }; d.contratos.push(c); por.set(raw, c); reg(h, 'contrato', o.id, 'criado', null, o.nome); }
      const w = desejado(o); troca(h, 'contrato', o.id, c, 'supervisor', w.sups[0] || ''); troca(h, 'contrato', o.id, c, 'supervisores', w.sups.slice(1)); troca(h, 'contrato', o.id, c, 'coordenador', w.coordenador);
      if (!igual(ord(c.tecnicos || []), ord(w.tecnicos))) { reg(h, 'contrato', o.id, 'tecnicos', c.tecnicos || [], w.tecnicos); c.tecnicos = w.tecnicos; }
      if (!igual(ord((c.pessoas || []).map(x => ({ nome: x.nome, papel: x.papel, usuario: x.usuario || '' }))), w.pessoas)) { reg(h, 'contrato', o.id, 'pessoas', c.pessoas || [], w.pessoas); c.pessoas = w.pessoas; }
      troca(h, 'contrato', o.id, c, 'baseUnica', o.id); }
    for (const [de, para] of m.absorvido) if (de.startsWith('t:')) { const c = por.get(de.slice(2)); if (c && c.absorvidoPor !== para) { reg(h, 'contrato', de, 'absorvidoPor', c.absorvidoPor || null, para); c.absorvidoPor = para; c.inativo = true; } } };
  porLoja['pmoc-clientes'] = (d, h) => { const por = new Map((d.clientes || []).map(c => [String(c.id), c]));
    for (const o of m.oficiais.filter(x => x.id.startsWith('p:'))) { const c = por.get(o.id.slice(2)); if (!c) continue; c.gestao = c.gestao || {}; const g = c.gestao, w = desejado(o);
      troca(h, 'contrato', o.id, g, 'supervisor', w.sups[0] || ''); troca(h, 'contrato', o.id, g, 'supervisores', w.sups.slice(1)); troca(h, 'contrato', o.id, g, 'coordenador', w.coordenador);
      const pes = ord([...w.tecnicos.map(u => ({ nome: n(u), papel: 'colaborador', usuario: u })), ...w.pessoas]);
      if (!igual(ord((g.pessoas || []).map(x => ({ nome: x.nome, papel: x.papel, usuario: x.usuario || '' }))), pes)) { reg(h, 'contrato', o.id, 'pessoas', g.pessoas || [], pes); g.pessoas = pes; }
      troca(h, 'contrato', o.id, c, 'baseUnica', o.id); }
    for (const [de, para] of m.absorvido) if (de.startsWith('p:')) { const c = por.get(de.slice(2)); if (!c || c.absorvidoPor === para) continue;
      if ((c.ativos || []).length || (c.unidades || []).length) throw new Error(`O cadastro PMOC absorvido "${c.nome}" tem ativos/unidades: a fusão tem de ser feita à mão.`);
      reg(h, 'contrato', de, 'absorvidoPor', null, para); c.absorvidoPor = para; c.inativo = true; } };
  // vínculos (chamados, alertas, e-mails, configuração e previsão do Thermal Twin; documentos e etiquetas do PMOC) seguem o ID oficial
  const lista = (campo, lojaChave) => (d, h) => { for (const x of d.itens || d.docs || d.registros || []) { const v = x[campo]; const novo = redir[v] || (/^p:/.test(String(v)) ? v : redir['p:' + v] ? redir['p:' + v].slice(2) : null);
    if (novo && novo !== v) { reg(h, lojaChave, x.id || v, campo, v, novo); x[campo + 'Anterior'] = x[campo + 'Anterior'] || v; x[campo] = novo; } } };
  for (const c of ['tt-chamados', 'tt-alertas', 'tt-emails']) porLoja[c] = lista('contrato', c);
  porLoja['pmoc-docs'] = (d, h) => { for (const x of d.docs || []) { const novo = redir['p:' + x.clienteId]; if (novo && novo !== 'p:' + x.clienteId) { reg(h, 'documento', x.id || x.clienteId, 'clienteId', x.clienteId, novo.slice(2)); x.clienteIdAnterior = x.clienteIdAnterior || x.clienteId; x.clienteId = novo.slice(2); } } };
  porLoja.etiquetas = (d, h) => { for (const x of d.registros || []) { const v = x.clienteId || (x.ficha && x.ficha.clienteId), novo = v && redir['p:' + v]; if (novo && novo.slice(2) !== v) { reg(h, 'etiqueta', x.id || v, 'clienteId', v, novo.slice(2)); if (x.clienteId) { x.clienteIdAnterior = x.clienteIdAnterior || x.clienteId; x.clienteId = novo.slice(2); } else x.ficha.clienteId = novo.slice(2); } } };
  porLoja['tt-config'] = (d, h) => { d.contratos = d.contratos || {}; for (const [de, para] of Object.entries(redir)) if (d.contratos[de] && !d.contratos[para]) { reg(h, 'tt-config', de, 'contrato', de, para); d.contratos[para] = d.contratos[de]; delete d.contratos[de]; } };
  porLoja['tt-previsoes'] = (d, h) => { d.vigentes = d.vigentes || {}; for (const k of Object.keys(d.vigentes)) { const [id, ...resto] = k.split('|'), para = redir[id]; if (!para) continue; const nk = [para, ...resto].join('|'); if (d.vigentes[nk]) continue; reg(h, 'tt-previsao', k, 'chave', k, nk); d.vigentes[nk] = d.vigentes[k]; delete d.vigentes[k]; } };
  // foto de contrato absorvido passa a valer para o oficial (alias, sem copiar nem apagar); se o oficial já tem foto própria, as duas ficam guardadas e o conflito é registrado
  porLoja['fotos-indice'] = (d, h) => { d.__alias = d.__alias || {}; d.__conflitos = d.__conflitos || {};
    for (const [de, para] of m.absorvido) { if (!de.startsWith('t:')) continue; const abs = 'ct-' + de.slice(2), of = 'ct-' + para.slice(2); if (!d[abs]) continue;
      if (d[of]) { if (d.__conflitos[of] !== abs) { reg(h, 'foto', para, 'conflito (as duas fotos foram mantidas; o supervisor escolhe)', of, abs); d.__conflitos[of] = abs; } }
      else if (d.__alias[of] !== abs) { reg(h, 'foto', para, 'aponta para a foto de', d.__alias[of] || null, abs); d.__alias[of] = abs; } }
    if (!Object.keys(d.__alias).length) delete d.__alias; if (!Object.keys(d.__conflitos).length) delete d.__conflitos; };
  // base oficial: nome de quem tem login vem SEMPRE do cadastro de usuários (nunca de um nome antigo digitado no contrato), para a gravação ser estável
  porLoja['base-unica'] = (d, h) => {
    const novos = m.oficiais.map(o => ({ id: o.id, nome: o.nome, apelidos: o.apelidos, membros: o.membros, supervisores: o.supervisores, coordenador: o.coordenador || '',
      equipe: ord(o.aloc.filter(a => a.papel !== 'supervisor').map(a => ({ usuario: a.usuario, nome: a.usuario ? n(a.usuario) : a.nome, papel: a.papel }))) })).sort((x, y) => x.id.localeCompare(y.id));
    const uniao = (x, y) => [...new Set([...(x || []), ...(y || [])])];   // apelidos e cadastros absorvidos nunca se perdem entre gravações
    // diz o que de fato difere na equipe: ordem dos logins, nome, papel ou quantidade (sem despejar nomes)
    const loginsDe = v => (v || []).map(e => e.usuario || '(sem login)');
    const descEquipe = (a, b) => { const la = loginsDe(a), lb = loginsDe(b);
      if (la.length !== lb.length || !igual([...la].sort(), [...lb].sort())) return ['pessoas: ' + la.join(',').slice(0, 150), 'pessoas: ' + lb.join(',').slice(0, 150)];
      if (!igual(la, lb)) return ['ordem dos logins: ' + la.join(',').slice(0, 150), 'ordem dos logins: ' + lb.join(',').slice(0, 150)];
      const por = (l, k) => (l || []).map(e => e[k]), dif = k => por(a, k).filter((v, i) => v !== por(b, k)[i]).length;
      const partes = ['nome', 'papel', 'usuario'].filter(k => dif(k)).map(k => `campo ${k} difere em ${dif(k)} de ${la.length}`);
      return partes.length ? ['(login e ordem iguais)', partes.join('; ')] : ['(iguais)', '(iguais)']; };
    const resumo = (campo, v) => campo === 'equipe' ? (v || []).map(e => `${e.usuario || '(sem login)'}:${e.papel}`).join(',').slice(0, 160) : Array.isArray(v) ? v.join(',').slice(0, 160) : String(v ?? '').slice(0, 160);
    const antes = new Map((d.contratos || []).map(y => [y.id, y]));
    for (const x of novos) { const ant = antes.get(x.id); if (ant) { x.apelidos = uniao(ant.apelidos, x.apelidos); x.membros = uniao(ant.membros, x.membros); } }
    const lista = [];
    for (const x of novos) { const ant = antes.get(x.id);
      if (!ant) { reg(h, 'base-unica', x.id, 'contrato oficial', null, `${x.supervisores.join(',')} / ${x.equipe.length} na equipe`); lista.push(x); continue; }
      for (const campo of ['nome', 'apelidos', 'membros', 'supervisores', 'coordenador', 'equipe']) if (!igual(ant[campo], x[campo])) { if (campo === 'equipe') { const [e1, e2] = descEquipe(ant.equipe, x.equipe); reg(h, 'base-unica', x.id, campo, e1, e2); } else reg(h, 'base-unica', x.id, campo, resumo(campo, ant[campo]), resumo(campo, x[campo])); }
      lista.push(x); }
    for (const [id, ant] of antes) if (!novos.some(x => x.id === id)) lista.push(ant);      // contrato que saiu da conferência não é apagado da base
    if (!igual(d.contratos || [], lista)) d.contratos = lista;
    d.redirecionamentos = d.redirecionamentos || {}; for (const [de, para] of Object.entries(redir)) if (d.redirecionamentos[de] !== para) { reg(h, 'base-unica', de, 'redirecionamento', d.redirecionamentos[de] || null, para); d.redirecionamentos[de] = para; } };
  return { porLoja, redir };
}

// roda as mudanças numa cópia de cada loja (nada é gravado) e conta o que mudaria
async function simular(prep, por) {
  const { porLoja } = montarMudancas(prep, new Date().toISOString(), por, 'simulacao'), h = [];
  for (const chave of [...LISTA, 'base-unica']) { const loja = chave === 'base-unica' ? lojaBase() : lojaDe(chave); if (!porLoja[chave]) continue; if (chave !== 'base-unica' && !(await loja.existe())) continue; const d = clone(await loja.lerFresco()); porLoja[chave](d, h); }
  return h;
}

// ---------- cópia de segurança e restauração ----------
const nomeCopia = (id, chave) => `bu-copia-${id}-${chave}`;
async function copiar(por, agora = new Date()) {
  const id = agora.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + '-' + crypto.randomBytes(2).toString('hex'), guardadas = [];
  for (const chave of [...LISTA, 'base-unica']) { const origem = chave === 'base-unica' ? lojaBase() : lojaDe(chave); if (!(await origem.existe())) continue;
    const dados = clone(await origem.lerFresco()), dest = perfisLib.criarLoja(nomeCopia(id, chave), () => ({}));
    await dest.alterar(d => { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, { dados }); });
    const volta = (await dest.lerFresco()).dados; if (!igual(volta, dados)) throw new Error(`A cópia de segurança de "${chave}" não conferiu: nada foi gravado.`);
    guardadas.push(chave); }
  await lojaBase().alterar(d => { d.copias = d.copias || []; d.copias.push({ id, quando: agora.toISOString(), por, lojas: guardadas }); });
  return { id, lojas: guardadas };
}
async function restaurar(id, por, agora = new Date()) {
  const idx = (await lojaBase().lerFresco()).copias || [], c = idx.find(x => x.id === String(id));
  if (!c) throw new Error('Cópia de segurança não encontrada.');
  const feitas = [];
  for (const chave of c.lojas) { const snap = (await perfisLib.criarLoja(nomeCopia(c.id, chave), () => ({})).lerFresco()).dados; if (!snap) throw new Error(`A cópia de "${chave}" está vazia: restauração interrompida.`); }
  for (const chave of c.lojas) { const snap = (await perfisLib.criarLoja(nomeCopia(c.id, chave), () => ({})).lerFresco()).dados, alvo = chave === 'base-unica' ? lojaBase() : lojaDe(chave);
    await alvo.alterar(d => { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, clone(snap)); });
    if (!igual(await alvo.lerFresco(), snap)) throw new Error(`"${chave}" não voltou igual à cópia.`); feitas.push(chave); }
  await lojaBase().alterar(d => { d.restauracoes = d.restauracoes || []; d.restauracoes.push({ copia: c.id, quando: agora.toISOString(), por }); d.copias = d.copias || []; if (!d.copias.find(x => x.id === c.id)) d.copias.push(c); });
  perfisLib.invalidarTudo();
  return { copia: c.id, lojas: feitas };
}
async function listarCopias() { return ((await lojaBase().lerFresco()).copias || []).map(c => ({ id: c.id, quando: c.quando, por: c.por, lojas: c.lojas.length })); }

// ---------- diferenças entre o Hub hoje e a base única (depois de gravar) ----------
function divergenciasHub(prep) {
  const hoje = prep.hoje.hubPorSup, base = prep.m.porSup, fora = [];
  for (const [k, x] of base) if ((hoje.get(k) || 0) !== x.contratos.length) fora.push(`${prep.col.nomeDe(k)}: Hub ${hoje.get(k) || 0} × base ${x.contratos.length}`);
  for (const [k, v] of hoje) if (!base.has(k) && v) fora.push(`${prep.col.nomeDe(k)}: Hub ${v} × base 0`);
  return fora;
}

// lista curta das mudanças que sobraram (entidade, ID, campo, antes → depois), sem dado pessoal além de logins e IDs
const descreverPendentes = l => l.slice(0, 5).map(x => `${x.entidade} ${x.id} [${x.campo}]: ${String(JSON.stringify(x.antes)).slice(0, 80)} → ${String(JSON.stringify(x.depois)).slice(0, 80)}`).join(' | ') + (l.length > 5 ? ` | … +${l.length - 5}` : '');

// ---------- fluxo completo ----------
// contratos absorvidos por fusões posteriores à decisão (guardadas na base única): reduzem o total esperado
async function ajusteTotal() { const f = (await lojaBase().lerFresco()).fusoesDeContratos || []; return new Set(f.flatMap(x => x.absorvidos || [])).size; }
async function executar(deps, textoDecisoes, { gravar = false, confirmacao = '', por = 'admin' } = {}) {
  if (ocupado) throw new Error('Já existe uma gravação em andamento. Aguarde.');
  ocupado = true;
  try {
    perfisLib.invalidarTudo();
    const prep = await bu.preparar(deps, textoDecisoes); prep.ajusteTotal = await ajusteTotal(); const chk = conferir(prep), mudancas = await simular(prep, por);
    const md = bu.relatorio(prep.col, prep.m, prep.hoje, prep.dec, prep.info) + '\n' + mdChecks(chk) + `\n**Mudanças que a gravação faria agora: ${mudancas.length}.**\n`;
    const base = { ok: chk.ok, checks: chk.itens, mudancas: mudancas.length, md, contratosOficiais: prep.m.oficiais.length };
    if (!gravar) return { ...base, gravado: false };
    if (confirmacao !== CONFIRMA_GRAVAR) throw new Error(`Confirmação ausente: digite exatamente "${CONFIRMA_GRAVAR}".`);
    if (!chk.ok) throw new Error('A conferência não passou: nada foi gravado.');
    if (!mudancas.length) return { ...base, gravado: false, jaAplicada: true };
    const copia = await copiar(por), agora = new Date().toISOString(), execucao = crypto.createHash('sha1').update(JSON.stringify(mudancas.map(x => [x.entidade, x.id, x.campo, x.depois]))).digest('hex').slice(0, 10), hist = [];
    try {
      const { porLoja } = montarMudancas(prep, agora, por, execucao);
      for (const chave of LISTA) { if (!porLoja[chave] || !(await lojaDe(chave).existe())) continue; await lojaDe(chave).alterar(d => { porLoja[chave](d, hist); }); }
      await lojaBase().alterar(d => { porLoja['base-unica'](d, hist); d.versao = (d.versao || 0) + 1; d.historico = (d.historico || []).concat(hist); d.aplicacoes = (d.aplicacoes || []).concat([{ execucao, quando: agora, por, copia: copia.id, mudancas: hist.length }]); });
      perfisLib.invalidarTudo();
      const depois = await bu.preparar(deps, textoDecisoes); depois.ajusteTotal = await ajusteTotal(); const chk2 = conferir(depois), resto = await simular(depois, por), hub = divergenciasHub(depois);
      if (!chk2.ok || resto.length > 0 || hub.length) throw new Error(`Verificação depois de gravar falhou (${!chk2.ok ? 'conferência: ' + chk2.itens.filter(i => !i.ok).map(i => i.nome).slice(0, 3).join('; ') : resto.length ? resto.length + ' mudanças ainda pendentes: ' + descreverPendentes(resto) : 'Hub × base: ' + hub.slice(0, 3).join('; ')}).`);
    } catch (e) {
      let volta = ''; try { await restaurar(copia.id, por + ' (automático)'); volta = 'Tudo foi desfeito e os dados voltaram como estavam.'; } catch (e2) { volta = 'ATENÇÃO: a restauração automática falhou (' + e2.message + '). Restaure a cópia ' + copia.id + ' pelo botão de restauração.'; }
      throw new Error(`A gravação não foi concluída: ${e.message} ${volta}`);
    }
    return { ...base, gravado: true, copia: copia.id, execucao, mudancas: hist.length };
  } finally { ocupado = false; }
}

module.exports = { lojaDe, lojaBase, descreverPendentes, executar, conferir, montarMudancas, simular, copiar, restaurar, listarCopias, divergenciasHub, CONFIRMA_GRAVAR, CONFIRMA_RESTAURAR };
