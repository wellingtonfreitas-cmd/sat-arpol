// CTA HUB · Dashboard › Implementação
// Projetos de implantação baseados no arquivo da UACE (server/modulos/implantacao/base.html).
// - "uace": o arquivo original, do jeito que é (com a sincronização própria dele).
// - novos projetos (ex.: MELICIDADE): cópia do mesmo aplicativo com os dados em branco,
//   salvos no banco do CTA HUB (tabela "implantacoes").
const fs = require('fs');
const path = require('path');
const db = require('./db');

const BASE = path.join(__dirname, '..', 'modulos', 'implantacao', 'base.html');
const UACE = { id: 'uace', nome: 'UACE', cliente: 'Einstein', modelo: 'original', base: true };

let memoria = [];                 // sem a tabela no banco, guarda só enquanto o servidor estiver no ar
let tabelaOk = db.ativo;
const erroTabela = e => /implantacoes|42P01|PGRST205/.test(e.message);

let baseCache = null;
function base() {
  if (!baseCache) {
    const html = fs.readFileSync(BASE, 'utf8');
    const a = html.indexOf('const DEF=') + 10, b = html.indexOf(',LOGO="');
    baseCache = { html, a, b, def: JSON.parse(html.slice(a, b)) };
  }
  return baseCache;
}

const publico = p => ({ id: p.id, nome: p.nome, cliente: p.cliente || '', modelo: p.modelo || 'branco', base: !!p.base,
  criado_por: p.criado_por || '', criado_em: p.criado_em || null, atualizado_em: p.atualizado_em || null });

async function listar() {
  let lista = memoria;
  if (tabelaOk) {
    try { lista = await db.selecionar('implantacoes', 'select=id,nome,cliente,modelo,criado_por,criado_em,atualizado_em&order=criado_em.asc'); }
    catch (e) { if (erroTabela(e)) { tabelaOk = false; console.warn('[impl] tabela "implantacoes" não existe; usando memória.'); } else throw e; }
  }
  return [UACE, ...lista].map(publico);
}

async function obter(id) {
  if (id === 'uace') return UACE;
  if (tabelaOk) {
    try { const [p] = await db.selecionar('implantacoes', `select=*&id=eq.${db.q(id)}`); return p || null; }
    catch (e) { if (erroTabela(e)) tabelaOk = false; else throw e; }
  }
  return memoria.find(p => p.id === id) || null;
}

function idDe(nome) {
  return String(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'projeto';
}

// Dados iniciais de um projeto novo: tudo em branco (ou com as atividades padrão, sem datas e status)
function dadosIniciais(modelo) {
  const d = base().def;
  const hoje = new Date().toISOString().slice(0, 10);
  const linhas = modelo === 'atividades'
    ? (d.rows || []).map(r => ({ id: r.id, n: r.n, f: r.f, r: r.r, e: '', st: 'A Iniciar', ob: '', ini: '', fim: '',
        tk: (r.tk || []).map(t => ({ p: '', t: t.t, ok: false })) }))
    : [];
  return { at: [], cc: {}, d0: hoje, lc: {}, atv: d.atv, lct: d.lct, ref: '', rev: 1, prem: [], rows: linhas };
}

async function criar({ nome, cliente, modelo }, autor) {
  nome = String(nome || '').trim().slice(0, 60);
  if (!nome) throw new Error('Informe o nome do projeto (ex.: MELICIDADE).');
  const id = idDe(nome);
  if (id === 'uace' || (await listar()).some(p => p.id === id)) throw new Error('Já existe um projeto com esse nome.');
  const p = { id, nome, cliente: String(cliente || '').trim().slice(0, 60), modelo: modelo === 'atividades' ? 'atividades' : 'branco',
    criado_por: autor, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString(), estado: null };
  if (tabelaOk) await db.inserir('implantacoes', [p], { retornar: false });
  else memoria.push(p);
  return publico(p);
}

async function salvarEstado(id, doc) {
  const agora = new Date().toISOString();
  if (tabelaOk) { await db.atualizar('implantacoes', `id=eq.${db.q(id)}`, { estado: doc, atualizado_em: agora }); return; }
  const p = memoria.find(x => x.id === id); if (p) { p.estado = doc; p.atualizado_em = agora; }
}

// ---------- página do projeto ----------
const PONTE_DB = (id, passe) => `<script>/* CTA HUB · banco do projeto de implantação */(function(){
  var URL_EST = '/api/impl/estado?passe=' + encodeURIComponent(${JSON.stringify(passe)});
  var doc = {
    set: function (d) { return fetch(URL_EST, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) })
      .then(function (r) { if (!r.ok) throw new Error('falha ao salvar'); }); },
    onSnapshot: function (cb, erro) {
      var ultimo = -1;
      function puxar() {
        fetch(URL_EST).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
          var d = j.doc || null, rev = d && d.rev || 0;
          if (ultimo !== -1 && rev === ultimo) return;     // nada mudou
          ultimo = rev;
          cb({ exists: !!d, data: function () { return d; }, metadata: { hasPendingWrites: false } });
        }).catch(function () { if (erro) erro(); });
      }
      puxar(); setInterval(puxar, 20000);
    }
  };
  window.claude = { use: function (n) { return Promise.resolve(n === 'db' ? { doc: function () { return doc; } } : null); } };
})();</script>`;

function pagina(projeto, passe) {
  const { html, a, b } = base();
  if (projeto.id === 'uace') return html;                       // original, intocado
  const nome = projeto.nome, cli = projeto.cliente || 'cliente';
  const ini = JSON.stringify(dadosIniciais(projeto.modelo)).replace(/</g, '\\u003c');
  let h = html.slice(0, a) + ini + html.slice(b);
  // chave local própria (não mistura com a UACE no mesmo navegador)
  h = h.replace('K="arpol-uace-gerenciamento-v1"', `K="cta-impl-${projeto.id}-v1"`).replace('SK="arpol-uace-gerenciamento-auth"', `SK="cta-impl-${projeto.id}-auth"`);
  // lista de spare parts da UACE não vai para o projeto novo
  h = h.replace(/const SPDATA=\[[\s\S]*?\];/, 'const SPDATA=[];');
  // nome do projeto e do cliente
  const slug = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '_');
  // (troca fora das imagens embutidas em base64, para não corromper nenhuma)
  h = h.split(/(data:[a-z/+.-]+;base64,[A-Za-z0-9+/=]+)/).map((parte, i) => i % 2 ? parte
    : parte.split('Arpol_UACE_').join(`Arpol_${slug}_`).split('UACE').join(nome).split('Einstein').join(cli)).join('');
  // banco do CTA HUB no lugar da sincronização da UACE
  const ini2 = h.indexOf('<script>');
  h = h.slice(0, ini2) + PONTE_DB(projeto.id, passe) + h.slice(ini2);
  return h;
}

module.exports = { listar, obter, criar, salvarEstado, pagina, persistente: () => tabelaOk };
