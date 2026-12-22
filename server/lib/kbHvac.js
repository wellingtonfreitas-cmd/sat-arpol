// Base de conhecimento HVAC (tabelas kb_* do Supabase, só leitura): kb_fontes, kb_trechos, kb_modelos_equipamentos, kb_procedimentos e kb_experiencias.
// O servidor lê com a chave de servidor que o CTA já usa (as tabelas têm RLS sem policy pública). As tabelas são pequenas (centenas de linhas):
// ficam em cache por 5 minutos e a busca é feita aqui, sem depender dos nomes exatos das colunas (o campo é achado entre nomes comuns).
// Nunca grava nas tabelas kb_*; só registra as consultas do bot (pergunta resumida, fontes, se respondeu) numa loja própria.
const db = require('./db');
const perfis = require('./perfis');

const TABELAS = { fontes: 'kb_fontes', trechos: 'kb_trechos', modelos: 'kb_modelos_equipamentos', procedimentos: 'kb_procedimentos', experiencias: 'kb_experiencias' };
const TTL = 5 * 60 * 1000;
let cache = null, cacheEm = 0, injetado = null;
const logLoja = perfis.criarLoja('kb-consultas', () => ({ itens: [], total: { respondeu: 0, nao_encontrou: 0 } }));

const sa = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const alnum = s => sa(s).replace(/[^a-z0-9]/g, '');
const PARADAS = new Set('de da do das dos a o as os um uma para por com sem que no na nos nas em e ou se meu minha como qual quais esta esta esse essa isso ele ela ao aos tem ter fazer faz pode posso preciso quero favor'.split(' '));
const tokens = s => [...new Set(sa(s).split(/[^a-z0-9]+/).filter(t => t.length > 2 && !PARADAS.has(t)))];
const pegar = (row, nomes) => { for (const n of nomes) { const v = row && row[n]; if (v !== undefined && v !== null && String(typeof v === 'object' ? JSON.stringify(v) : v).trim() !== '') return v; } return ''; };
const str = v => Array.isArray(v) ? v.map(str).join('; ') : (v && typeof v === 'object') ? Object.values(v).map(str).join(' ') : String(v ?? '');
const tudo = row => Object.entries(row || {}).filter(([k]) => !/^(id|criado|atualizado|created|updated|busca|fts|tsv|embedding)/i.test(k)).map(([, v]) => str(v)).join(' ');

async function carregar(forcar = false) {
  if (injetado) return injetado;
  if (cache && !forcar && Date.now() - cacheEm < TTL) return cache;
  if (!db.ativo) return (cache = { ativo: false, erro: 'banco não configurado' });
  const out = { ativo: true, erros: {} };
  await Promise.all(Object.entries(TABELAS).map(async ([k, t]) => {
    try { out[k] = await db.selecionar(t, 'select=*&limit=3000'); } catch (e) { out[k] = []; out.erros[k] = e.message.slice(0, 120); }
  }));
  cache = out; cacheEm = Date.now(); return out;
}
const limparCache = () => { cache = null; };

// ----- leitura tolerante dos campos
const F = {
  fonte: r => ({ id: r.id, titulo: str(pegar(r, ['titulo', 'título', 'nome', 'fonte', 'referencia', 'referência'])), ref: str(pegar(r, ['referencia', 'referência', 'codigo', 'código', 'numero', 'sigla'])), status: str(pegar(r, ['status', 'situacao', 'situação', 'vigencia', 'vigência'])), tipo: str(pegar(r, ['tipo', 'categoria'])) }),
  trecho: r => ({ id: r.id, fonteId: pegar(r, ['fonte_id', 'kb_fonte_id', 'id_fonte']), secao: str(pegar(r, ['secao', 'seção', 'titulo', 'título', 'assunto', 'capitulo', 'capítulo', 'topico', 'tópico'])), texto: str(pegar(r, ['texto', 'conteudo', 'conteúdo', 'trecho', 'corpo', 'descricao', 'descrição'])), assunto: str(pegar(r, ['assunto', 'tema', 'categoria', 'tags', 'palavras_chave'])) }),
  modelo: r => ({ marca: str(pegar(r, ['marca', 'fabricante'])), modelo: str(pegar(r, ['modelo', 'codigo', 'código'])), tipo: str(pegar(r, ['tipo', 'tipo_equipamento', 'equipamento'])), quantidade: pegar(r, ['quantidade', 'qtd', 'qtde', 'quantidade_ativos', 'total_ativos', 'ativos']), prioridade: str(pegar(r, ['prioridade_manual', 'prioridade', 'prioridade_de_manual'])) }),
  proc: r => ({ tipo: str(pegar(r, ['tipo_equipamento', 'tipo', 'equipamento', 'categoria'])), titulo: str(pegar(r, ['titulo', 'título', 'nome', 'procedimento'])), itens: pegar(r, ['itens', 'checklist', 'passos', 'etapas', 'conteudo', 'conteúdo', 'texto', 'descricao']), freq: str(pegar(r, ['frequencia', 'frequência', 'periodicidade'])) }),
};
const revogada = f => /revogad|cancelad|substitu[ií]d|obsolet/i.test(f.status);

function pontuar(consulta, texto, peso = 1) {
  const q = tokens(consulta), t = ' ' + sa(texto) + ' ';
  if (!q.length) return 0;
  let n = 0; for (const w of q) { const rx = new RegExp(`[^a-z0-9]${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`); if (rx.test(t)) n += w.length >= 6 ? 1.4 : 1; }
  return (n / q.length) * peso * Math.min(1.5, 0.6 + q.length * 0.2);
}

// ----- buscas
function buscarTrechos(kb, consulta, limite = 4) {
  const fontes = new Map((kb.fontes || []).map(r => [String(r.id), F.fonte(r)]));
  return (kb.trechos || []).map(r => { const t = F.trecho(r), f = fontes.get(String(t.fonteId)) || null;
    return { ...t, fonte: f, nota: pontuar(consulta, `${t.secao} ${t.assunto} ${t.texto} ${f ? f.titulo + ' ' + f.ref : ''}`) }; })
    .filter(x => x.nota >= 0.45).sort((a, b) => b.nota - a.nota).slice(0, limite);
}
function buscarModelos(kb, consulta) {
  const q = alnum(consulta), ts = tokens(consulta);
  return (kb.modelos || []).map(F.modelo).filter(m => { const mm = alnum(m.modelo); return mm.length >= 4 && (q.includes(mm) || ts.some(t => alnum(t) === mm)); });
}
function buscarProcedimentos(kb, consulta) {
  return (kb.procedimentos || []).map(F.proc).map(p => ({ ...p, nota: pontuar(consulta, `${p.tipo} ${p.titulo}`, 1.2) + (tokens(consulta).some(t => alnum(p.tipo).includes(t) && t.length > 4) ? 0.5 : 0) }))
    .filter(p => p.nota >= 0.5).sort((a, b) => b.nota - a.nota).slice(0, 2);
}
function buscarFontes(kb, consulta) {
  const q = sa(consulta).replace(/[^a-z0-9]+/g, ' ');
  return (kb.fontes || []).map(F.fonte).filter(f => { const r = sa(f.ref + ' ' + f.titulo).replace(/[^a-z0-9]+/g, ' ').trim(); return r.length >= 4 && (q.includes(r) || tokens(f.ref).some(t => /\d/.test(t) && t.length >= 3 && q.includes(t) && tokens(f.titulo + ' ' + f.ref).filter(x => q.includes(x)).length >= 2)); }).slice(0, 3);
}

const RE_9_2003 = /\b(re|resolu[cç][aã]o)\s*(n[º°o.]*\s*)?0?9\s*(\/|de|-)?\s*(2003)\b|\banvisa\b.*\b9\b.*\b2003\b/i;
const RE_TECNICA = /refriger|resfri|diagn[oó]stic|defeit|falha|alarme|c[oó]digo de erro|erro [a-z]?\d|n[aã]o (gela|liga|refrigera|resfria)|vazamento|compressor|g[aá]s refrigerante|press[aã]o|superaquec|subresfri|procedimento|checklist|passo a passo|preventiva|corretiva|manuten[cç][aã]o|\bpmoc\b|qualidade do ar|\bqai\b|\bco2\b|seguran[cç]a|\bnr[- ]?\d+|\bnbr\b|norma|portaria|anvisa|modelo|\bvrf?\b|chiller|fan ?coil|split|cassete|evaporadora|condensadora|filtro|dreno|serpentina/i;

// Pergunta é técnica (vai à base primeiro)? Usa palavras-chave ou um modelo que está na base
const ehTecnica = (kb, q) => RE_TECNICA.test(sa(q)) || buscarModelos(kb, q).length > 0;

async function consultar(pergunta, anterior = '') {
  const kb = await carregar();
  const q = String(pergunta || '').trim();
  const r = { tecnica: false, hits: 0, fontes: [], contexto: '', direta: null };
  if (!kb.ativo || !q) return r;
  const curta = q.split(/\s+/).length <= 5, consulta = curta && anterior ? `${q} ${anterior}` : q;
  r.tecnica = ehTecnica(kb, q);
  // 1) RE 9/2003: sempre responde que foi revogada (nunca como vigente)
  if (RE_9_2003.test(q)) {
    const f = (kb.fontes || []).map(F.fonte).find(x => /9\s*\/?\s*2003|re\s*9/i.test(x.ref + ' ' + x.titulo));
    const nbr = (kb.fontes || []).map(F.fonte).find(x => /17037/.test(x.ref + ' ' + x.titulo));
    r.tecnica = true; r.hits = 1; r.fontes = [f && f.titulo, nbr && nbr.titulo].filter(Boolean);
    r.direta = `A RE ANVISA nº 9/2003 foi **revogada em 2024**${f && f.status ? ` (na base consta: ${f.status})` : ''} e não deve ser citada como vigente. A referência técnica atual na base é a **ABNT NBR 17037:2023**${nbr ? ` (fonte: ${nbr.titulo})` : ''}.`;
    return r;
  }
  if (!r.tecnica) return r;
  const trechos = buscarTrechos(kb, consulta), modelos = buscarModelos(kb, consulta), procs = buscarProcedimentos(kb, consulta), fontes = buscarFontes(kb, consulta);
  r.hits = trechos.length + modelos.length + procs.length + fontes.length;
  // 2) só o código de um modelo: ficha do modelo com a quantidade de ativos
  if (modelos.length && tokens(q).length <= 3 && !trechos.length) {
    r.fontes = ['Base de modelos dos contratos (kb_modelos_equipamentos)'];
    r.direta = modelos.map(m => `**${m.marca} ${m.modelo}**${m.tipo ? ` (${m.tipo})` : ''}: ${m.quantidade !== '' ? `${m.quantidade} ativo(s) nos contratos` : 'quantidade de ativos não informada na base'}${m.prioridade ? ` · prioridade de manual: ${m.prioridade}` : ''}.`).join('\n') + '\n\n(Fonte: base de modelos dos ativos dos contratos.)';
    return r;
  }
  // 3) contexto para a IA responder só com o que a base trouxe, citando fonte e seção
  const linhas = [];
  for (const t of trechos) { const tit = t.fonte ? t.fonte.titulo : 'fonte não identificada', av = t.fonte && revogada(t.fonte) ? ' [NORMA REVOGADA: não apresentar como vigente]' : '';
    linhas.push(`• (Fonte: ${tit}${t.secao ? ' — ' + t.secao : ''})${av}: ${t.texto.slice(0, 900)}`); r.fontes.push(`${tit}${t.secao ? ' — ' + t.secao : ''}`); }
  for (const f of fontes) { linhas.push(`• (Fonte: ${f.titulo}) status: ${f.status || 'não informado'}${revogada(f) ? ' [REVOGADA: não apresentar como vigente]' : ''}`); r.fontes.push(f.titulo); }
  for (const m of modelos) { linhas.push(`• (Fonte: base de modelos) ${m.marca} ${m.modelo}: ${m.quantidade !== '' ? m.quantidade + ' ativos nos contratos' : 'quantidade não informada'}${m.prioridade ? ', prioridade de manual ' + m.prioridade : ''}`); r.fontes.push('Base de modelos dos contratos'); }
  for (const p of procs) { linhas.push(`• (Fonte: procedimento — ${p.titulo || p.tipo}) ${str(p.itens).slice(0, 900)}`); r.fontes.push(`Procedimento: ${p.titulo || p.tipo}`); }
  if (linhas.length) r.contexto = 'BASE HVAC (única fonte permitida para esta resposta técnica; cite sempre (Fonte: título — seção); não complete com procedimento, código de erro, peça ou valor que não esteja aqui; norma marcada como revogada nunca é vigente):\n' + linhas.join('\n');
  r.fontes = [...new Set(r.fontes)];
  return r;
}

// Comando de teste do Wellington: contagens e um exemplo de busca funcionando
async function testeBase() {
  const kb = await carregar(true);
  if (!kb.ativo) return 'Base HVAC: o banco de dados não está configurado neste servidor.';
  const n = k => (kb[k] || []).length;
  const l = [`**Teste da base HVAC**`, `• kb_fontes: ${n('fontes')}`, `• kb_trechos: ${n('trechos')}`, `• kb_modelos_equipamentos: ${n('modelos')}`, `• kb_procedimentos: ${n('procedimentos')}`, `• kb_experiencias: ${n('experiencias')}`];
  for (const [k, e] of Object.entries(kb.erros || {})) l.push(`⚠️ ${TABELAS[k]}: não consegui ler (${e})`);
  const ex = buscarTrechos(kb, 'equipamento não refrigera', 1)[0];
  l.push(ex ? `\nExemplo de busca ("equipamento não refrigera"): ${ex.fonte ? ex.fonte.titulo : 'fonte'}${ex.secao ? ' — ' + ex.secao : ''} → ${ex.texto.slice(0, 160)}…` : '\nExemplo de busca ("equipamento não refrigera"): nenhum trecho encontrado.');
  const m = (kb.modelos || []).map(F.modelo).find(x => x.modelo);
  if (m) l.push(`Exemplo de modelo: ${m.marca} ${m.modelo}${m.quantidade !== '' ? ' — ' + m.quantidade + ' ativo(s)' : ''}.`);
  return l.join('\n');
}

// Registro das consultas técnicas (pergunta resumida e sem dados sensíveis; sem texto da resposta)
const resumir = s => String(s || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[e-mail]').replace(/\d[\d\s().-]{6,}\d/g, '[número]').replace(/\s+/g, ' ').trim().slice(0, 120);
async function registrar(usuario, pergunta, fontes, respondeu) {
  try { await logLoja.alterar(d => { d.itens.unshift({ em: new Date().toISOString(), usuario: String(usuario || '').toLowerCase(), pergunta: resumir(pergunta), fontes: (fontes || []).slice(0, 5), resultado: respondeu ? 'respondeu' : 'nao_encontrou' });
    d.itens.length = Math.min(d.itens.length, 2000); d.total[respondeu ? 'respondeu' : 'nao_encontrou']++; }); } catch (e) { console.warn('[CTA] kb: consulta não registrada:', e.message); }
}
async function consultas() { const d = await logLoja.ler(); return { total: d.total, naoEncontradas: d.itens.filter(x => x.resultado === 'nao_encontrou').slice(0, 50), ultimas: d.itens.slice(0, 30) }; }
// Modelo da etiqueta na base (marca + modelo)
async function modeloDaBase(marca, modelo) {
  const kb = await carregar(); if (!kb.ativo || !alnum(modelo)) return null;
  const m = (kb.modelos || []).map(F.modelo).find(x => alnum(x.modelo) === alnum(modelo) && (!marca || !x.marca || alnum(x.marca) === alnum(marca)));
  return m || null;
}

module.exports = { consultar, testeBase, registrar, consultas, modeloDaBase, carregar, limparCache, resumir, _injetar: d => { injetado = d; } };
