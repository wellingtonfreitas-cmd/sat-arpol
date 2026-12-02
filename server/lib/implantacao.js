// Painel do CTA HUB · Implantação: projetos de implantação (UACE, MELICIDADE…) feitos a partir do
// arquivo "Gerenciamento de Implantação" (modulos/implantacao/base.html). Cada projeto guarda o seu
// estado (o objeto S do arquivo) no banco; o arquivo é aberto dentro do HUB e salva no servidor.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const db = require('./db');

const BASE = path.join(__dirname, '..', 'modulos', 'implantacao', 'base.html');
let baseHtml = null, DEF = null;
function carregarBase() {
  if (baseHtml) return;
  baseHtml = fs.readFileSync(BASE, 'utf8');
  const a = baseHtml.indexOf('const DEF=') + 'const DEF='.length, b = baseHtml.indexOf(',LOGO="', a);
  DEF = JSON.parse(baseHtml.slice(a, b));
}

const hojeISO = () => new Date().toISOString().slice(0, 10);
const clonar = o => JSON.parse(JSON.stringify(o));

// Modelos para novos projetos
function modelo(tipo) {
  carregarBase();
  const base = { rows: [], at: [], cc: {}, lc: {}, prem: [], d0: hojeISO(), ref: '', atv: DEF.atv ?? 1, lct: clonar(DEF.lct || {}), rev: Date.now() };
  if (tipo === 'estrutura') {
    // mesmas atividades, fases, responsáveis e tarefas do UACE — sem datas, status ou observações
    base.rows = (DEF.rows || []).map(r => ({
      id: r.id, n: r.n, f: r.f, r: r.r, e: r.e, st: 'A Iniciar', ob: '', ini: '', fim: '',
      tk: (r.tk || []).map(t => ({ t: t.t, p: '', ok: false })),
    }));
  }
  return base;
}

// ---------- armazenamento: tabela "implantacoes" (ou memória, se a tabela ainda não existir) ----------
let tabelaOk = db.ativo;
const memoria = new Map();
const COLS = 'id,nome,modelo,rev,criado_por,criado_em,atualizado_por,atualizado_em';

async function garantirUACE() {
  carregarBase();
  const existe = tabelaOk ? (await db.selecionar('implantacoes', 'select=id&id=eq.uace')).length : memoria.has('uace');
  if (existe) return;
  const linha = { id: 'uace', nome: 'UACE', modelo: 'uace', dados: DEF, rev: DEF.rev || Date.now(), criado_por: 'sistema', atualizado_por: 'sistema' };
  if (tabelaOk) await db.inserir('implantacoes', [linha], { retornar: false, upsert: true });
  else memoria.set('uace', { ...linha, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() });
}

async function comFallback(fn) {
  if (tabelaOk) {
    try { return await fn(true); }
    catch (e) {
      if (/implantacoes|42P01|PGRST205/.test(e.message)) { tabelaOk = false; console.warn('[implantação] tabela "implantacoes" não existe; usando memória.'); }
      else throw e;
    }
  }
  return fn(false);
}

// Resumo do cronograma para o painel
function resumo(dados) {
  const rows = (dados && dados.rows) || [], hoje = hojeISO();
  const n = st => rows.filter(r => r.st === st).length;
  const concl = n('Concluído');
  return {
    atividades: rows.length, concluidas: concl, andamento: n('Em Andamento'), aguardando: n('Aguardando'), iniciar: n('A Iniciar'),
    atrasadas: rows.filter(r => r.fim && r.fim < hoje && r.st !== 'Concluído').length,
    ativos: ((dados && dados.at) || []).length,
    pct: rows.length ? Math.round(concl / rows.length * 100) : 0,
  };
}

async function listar() {
  return comFallback(async banco => {
    await garantirUACE();
    const linhas = banco ? await db.selecionar('implantacoes', `select=${COLS},dados&order=criado_em.asc`) : [...memoria.values()];
    return linhas.map(l => { const { dados, ...resto } = l; return { ...resto, resumo: resumo(dados) }; });
  });
}

async function obter(id) {
  return comFallback(async banco => {
    await garantirUACE();
    if (!banco) return memoria.get(id) || null;
    const [l] = await db.selecionar('implantacoes', `select=*&id=eq.${db.q(id)}`);
    return l || null;
  });
}

function idDe(nome) {
  return String(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'projeto';
}

async function criar({ nome, modelo: tipo }, autor) {
  nome = String(nome || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (nome.length < 2) throw new Error('Informe o nome do projeto (ex.: MELICIDADE).');
  const id = idDe(nome);
  if (await obter(id)) throw new Error('Já existe um projeto de implantação com esse nome.');
  const dados = modelo(tipo === 'estrutura' ? 'estrutura' : 'vazio');
  const linha = { id, nome, modelo: tipo === 'estrutura' ? 'estrutura' : 'vazio', dados, rev: dados.rev, criado_por: autor, atualizado_por: autor };
  return comFallback(async banco => {
    if (banco) await db.inserir('implantacoes', [linha], { retornar: false });
    else memoria.set(id, { ...linha, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() });
    return { id, nome };
  });
}

async function salvar(id, dados, autor) {
  if (!dados || !Array.isArray(dados.rows)) throw new Error('Dados inválidos.');
  const atual = await obter(id);
  if (!atual) throw new Error('Projeto não encontrado.');
  const rev = Number(dados.rev) || Date.now();
  if (Number(atual.rev) > rev) { const e = new Error('Outra pessoa salvou uma versão mais nova deste projeto. Feche e abra o projeto de novo.'); e.conflito = true; throw e; }
  const mud = { dados, rev, atualizado_por: autor, atualizado_em: new Date().toISOString() };
  return comFallback(async banco => {
    if (banco) await db.atualizar('implantacoes', `id=eq.${db.q(id)}`, mud);
    else memoria.set(id, { ...memoria.get(id), ...mud });
    return { ok: true, rev };
  });
}

async function renomear(id, nome) {
  nome = String(nome || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (nome.length < 2) throw new Error('Nome inválido.');
  return comFallback(async banco => {
    if (banco) await db.atualizar('implantacoes', `id=eq.${db.q(id)}`, { nome });
    else if (memoria.has(id)) memoria.get(id).nome = nome;
  });
}

async function apagar(id) {
  if (id === 'uace') throw new Error('O projeto UACE é a base dos modelos e não pode ser apagado.');
  return comFallback(async banco => { if (banco) await db.apagar('implantacoes', `id=eq.${db.q(id)}`); else memoria.delete(id); });
}

// ---------- página do projeto (o arquivo original, ajustado para o projeto e ligado ao HUB) ----------
function pagina(proj) {
  carregarBase();
  let h = baseHtml;
  const a = h.indexOf('const DEF=') + 'const DEF='.length, b = h.indexOf(',LOGO="', a);
  // "Restaurar padrão" volta ao modelo do projeto (UACE: dados originais; novos: modelo em branco/estrutura)
  const padrao = proj.modelo === 'uace' ? DEF : modelo(proj.modelo);
  padrao.rev = 1;
  h = h.slice(0, a) + JSON.stringify(padrao).replace(/</g, '\\u003c') + h.slice(b);
  // cada projeto com a sua própria chave de armazenamento
  h = h.replace('K="arpol-uace-gerenciamento-v1"', `K="cta-impl-${proj.id}"`);
  // desliga a sincronização antiga do arquivo (outro banco): aqui quem salva é o CTA HUB
  h = h.replace(/const SBC=\{url:"[^"]*",key:"[^"]*"\}/, 'const SBC={url:"",key:""}');
  if (proj.modelo !== 'uace') {
    // troca o nome só nos textos (título, cabeçalhos, nome do arquivo) — nunca dentro das imagens embutidas
    const sigla = proj.nome.toUpperCase().replace(/[$]/g, '');
    h = h.replace(/(?<=[\s_(·])UACE(?=[\s_)<·.,:"\\-])/g, sigla);
  }
  h = h.replace('<span id="sv">Salvo neste navegador</span>', '<span id="sv">Salvo no CTA HUB</span>');
  const dadosJson = JSON.stringify(proj.dados || padrao).replace(/</g, '\\u003c');
  const ponte = `<script>/* CTA HUB · ponte do projeto */(function(){
  var CHAVE=${JSON.stringify('cta-impl-' + proj.id)}, ID=${JSON.stringify(proj.id)};
  try{ localStorage.removeItem('sb-url'); localStorage.removeItem('sb-key'); }catch(e){}
  try{ localStorage.setItem(CHAVE, ${JSON.stringify(dadosJson)}); }catch(e){}
  var orig=Storage.prototype.setItem, t=0, ultimo=null;
  Storage.prototype.setItem=function(k,v){ orig.call(this,k,v); if(this===window.localStorage && k===CHAVE){ ultimo=v; clearTimeout(t); t=setTimeout(enviar,1500); } };
  function enviar(){ if(ultimo==null) return; var v=ultimo; ultimo=null; try{ window.parent.postMessage({type:'cta-impl:salvar', id:ID, dados:v}, '*'); }catch(e){} }
  window.addEventListener('beforeunload', enviar);
  window.addEventListener('message', function(ev){ var d=ev.data||{}; if(d.type==='cta-impl:status'){ var e=document.getElementById('sv'); if(e){ e.textContent=d.texto; e.style.color=d.erro?'#ff9b9b':'#ffce07'; } } if(d.type==='cta-impl:enviar-agora') enviar(); });
})();</script>`;
  h = h.replace('<head>', '<head>' + ponte);
  return h;
}

function servir(req, res, proj) {
  const bruto = Buffer.from(pagina(proj));
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
  res.end(gz ? zlib.gzipSync(bruto) : bruto);
}

module.exports = { listar, obter, criar, salvar, renomear, apagar, servir, persistente: () => tabelaOk };
