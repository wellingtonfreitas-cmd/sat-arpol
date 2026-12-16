// Painel do CTA HUB · Implantação: projetos de implantação (UACE, MELICIDADE…) feitos a partir do
// arquivo "Gerenciamento de Implantação" (modulos/implantacao/base.html). Cada projeto guarda o seu
// estado (o objeto S do arquivo) no banco; o arquivo é aberto dentro do HUB e salva no servidor.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const db = require('./db');
const mesclar = require('./mesclar');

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
  const base = { rows: [], at: [], cc: {}, lc: {}, prem: [], sp: [], pav: [], emp: { nome: '', cliente: '', local: '', img: '' },
    d0: hojeISO(), ref: '', atv: DEF.atv ?? 1, lct: clonar(DEF.lct || {}), rev: Date.now() };
  if (tipo === 'estrutura') {
    // mesmas atividades, fases, responsáveis e tarefas do UACE — sem datas, status ou observações
    // nomes do cliente do UACE (Einstein/HIAE) viram "Cliente", para editar no novo projeto
    const gen = v => String(v || '').replace(/\bEinstein\b/g, 'Cliente').replace(/\bHIAE\b/g, 'Cliente');
    base.rows = (DEF.rows || []).map(r => ({
      id: r.id, n: gen(r.n), f: r.f, r: gen(r.r), e: gen(r.e), st: 'A Iniciar', ob: '', ini: '', fim: '',
      tk: (r.tk || []).map(t => ({ t: gen(t.t), p: '', ok: false })),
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

// Linhas especiais na mesma tabela: cópias do histórico (modelo "historico") e projetos excluídos (modelo "excluido")
const ESPECIAL = new Set(['historico', 'excluido', 'sistema']);
const resumos = new Map(); // id → { rev, resumo }: evita baixar os dados de todos os projetos a cada listagem
async function listar() {
  return comFallback(async banco => {
    await garantirUACE();
    let linhas;
    if (banco) {
      linhas = await db.selecionar('implantacoes', `select=${COLS}&or=(modelo.is.null,modelo.not.in.(historico,excluido,sistema))&order=criado_em.asc`);
      const faltam = linhas.filter(l => { const c = resumos.get(l.id); return !c || Number(c.rev) !== Number(l.rev); });
      if (faltam.length) {
        const ds = await db.selecionar('implantacoes', `select=id,rev,dados&id=in.(${faltam.map(l => '"' + String(l.id).replace(/"/g, '') + '"').join(',')})`);
        for (const d of ds) resumos.set(d.id, { rev: d.rev, resumo: resumo(d.dados) });
      }
      return linhas.map(l => ({ ...l, resumo: (resumos.get(l.id) || {}).resumo || resumo(null) }));
    }
    linhas = [...memoria.values()].filter(l => !ESPECIAL.has(l.modelo));
    return linhas.map(l => { const { dados, ...resto } = l; return { ...resto, resumo: resumo(dados) }; });
  });
}

async function obter(id) {
  return comFallback(async banco => {
    await garantirUACE();
    const l = banco ? (await db.selecionar('implantacoes', `select=*&id=eq.${db.q(id)}`))[0] : memoria.get(id);
    return l && !ESPECIAL.has(l.modelo) ? l : null;
  });
}

// Forma canônica de um pavimento, para reconhecer o mesmo andar escrito de jeitos diferentes
function canonPav(v) {
  let s = String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[º°ª]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const regras = [
    [/(\d+)\s*o?\s*(ss|sub ?solo)\b/, m => 'ss' + Number(m[1])], [/\bsub ?solo\s*(\d+)/, m => 'ss' + Number(m[1])],
    [/\bterreo\b/, () => 'ter'], [/\bmezanino\b/, () => 'mez'], [/\bcobertura\b/, () => 'cob'], [/\batico\b/, () => 'atc'],
    [/(\d+)\s*o?\s*(p|pav|pavto|pavimento|andar)\b\.?/, m => 'p' + Number(m[1])], [/\b(pavimento|andar)\s*(\d+)/, m => 'p' + Number(m[2])],
  ];
  for (const [re, f] of regras) {
    const m = s.match(re); if (!m) continue;
    // o que sobra (ex.: "bloco a", "edificio 1") faz parte da chave, para não juntar andares de blocos diferentes
    const resto = s.replace(m[0], ' ').replace(/\b(pavimento|pavto|pav|andar|piso|nivel)\b/g, ' ').replace(/[^a-z0-9]/g, '');
    return (resto ? resto + ':' : '') + f(m);
  }
  return s.replace(/[^a-z0-9]/g, '');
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

// ---------- sincronização colaborativa: aplica só o que o usuário mudou sobre a versão mais nova ----------
const filas = new Map();
function emFila(id, fn) {
  const ant = filas.get(id) || Promise.resolve();
  const prox = ant.catch(() => {}).then(fn);
  filas.set(id, prox.finally(() => { if (filas.get(id) === prox) filas.delete(id); }));
  return prox;
}
async function sincronizar(id, patch, autor) {
  return emFila(id, async () => {
    const atual = await obter(id);
    if (!atual) throw new Error('Projeto não encontrado.');
    const dados = atual.dados && typeof atual.dados === 'object' ? atual.dados : modelo('estrutura');
    const chaves = mesclar.garantirChaves(dados);
    if (!patch && !chaves) return { dados, rev: Number(atual.rev) || dados.rev || 0, por: atual.atualizado_por, em: atual.atualizado_em };
    if (patch && db.ativo && !tabelaOk) throw new Error('Banco de dados indisponível: as alterações não seriam guardadas. Tente de novo em alguns minutos.');
    if (patch) await guardarCopia(atual, 'auto');
    if (patch) mesclar.aplicar(dados, patch);
    if (!Array.isArray(dados.rows)) throw new Error('Dados inválidos.');
    const rev = Math.max(Date.now(), (Number(atual.rev) || 0) + 1);
    dados.rev = rev;
    const mud = { dados, rev, atualizado_por: patch ? autor : atual.atualizado_por, atualizado_em: patch ? new Date().toISOString() : (atual.atualizado_em || new Date().toISOString()) };
    await comFallback(async banco => {
      if (banco) await db.atualizar('implantacoes', `id=eq.${db.q(id)}`, mud);
      else memoria.set(id, { ...memoria.get(id), ...mud });
    });
    return { dados, rev, por: mud.atualizado_por, em: mud.atualizado_em };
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

// ---------- histórico: cópias do projeto (a cada 30 min de edição, antes de excluir e antes de restaurar) ----------
const MAX_COPIAS = 40;
const ultimaCopia = new Map();
async function guardarCopia(atual, motivo, autor) {
  if (!atual || !atual.dados) return;
  if (motivo === 'auto') {
    const ult = ultimaCopia.get(atual.id) || 0;
    if (Date.now() - ult < 30 * 60_000) return;
  }
  ultimaCopia.set(atual.id, Date.now());
  const agora = new Date().toISOString();
  const linha = { id: `${atual.id}~h~${Date.now()}`, nome: atual.nome, modelo: 'historico', dados: atual.dados, rev: Number(atual.rev) || 0,
    criado_por: autor || atual.atualizado_por || 'sistema', atualizado_por: motivo };
  try {
    await comFallback(async banco => {
      if (banco) {
        await db.inserir('implantacoes', [linha], { retornar: false });
        const antigas = await db.selecionar('implantacoes', `select=id&modelo=eq.historico&id=like.${encodeURIComponent(atual.id + '~h~')}*&order=criado_em.desc`);
        const sobra = antigas.slice(MAX_COPIAS).map(x => x.id);
        if (sobra.length) await db.apagar('implantacoes', `id=in.(${sobra.map(i => '"' + i + '"').join(',')})`);
      } else {
        memoria.set(linha.id, { ...linha, criado_em: agora, atualizado_em: agora });
        const minhas = [...memoria.keys()].filter(k => k.startsWith(atual.id + '~h~')).sort().reverse();
        minhas.slice(MAX_COPIAS).forEach(k => memoria.delete(k));
      }
    });
  } catch (e) { console.warn('[implantação] não guardei a cópia do histórico:', e.message); }
}
async function historico(id) {
  return comFallback(async banco => {
    const linhas = banco
      ? await db.selecionar('implantacoes', `select=id,rev,criado_por,atualizado_por,criado_em&modelo=eq.historico&id=like.${encodeURIComponent(id + '~h~')}*&order=criado_em.desc`)
      : [...memoria.values()].filter(l => l.modelo === 'historico' && l.id.startsWith(id + '~h~')).sort((a, b) => b.id.localeCompare(a.id));
    const MOT = { auto: 'Cópia automática', excluir: 'Antes de excluir', restaurar: 'Antes de restaurar' };
    return linhas.map(l => ({ hid: l.id, em: l.criado_em, por: l.criado_por, motivo: MOT[l.atualizado_por] || l.atualizado_por }));
  });
}
async function restaurar(id, hid, autor) {
  if (!String(hid).startsWith(id + '~h~')) throw new Error('Cópia de outro projeto.');
  return emFila(id, async () => {
    const atual = await obter(id);
    if (!atual) throw new Error('Projeto não encontrado.');
    const c = await comFallback(async banco => banco ? (await db.selecionar('implantacoes', `select=dados&id=eq.${db.q(hid)}`))[0] : memoria.get(hid));
    if (!c || !c.dados) throw new Error('Cópia não encontrada.');
    await guardarCopia(atual, 'restaurar', autor);
    const rev = Math.max(Date.now(), (Number(atual.rev) || 0) + 1);
    const dados = { ...c.dados, rev };
    const mud = { dados, rev, atualizado_por: autor, atualizado_em: new Date().toISOString() };
    await comFallback(async banco => { if (banco) await db.atualizar('implantacoes', `id=eq.${db.q(id)}`, mud); else memoria.set(id, { ...memoria.get(id), ...mud }); });
    return { ok: true, rev };
  });
}

// Excluir: guarda uma cópia antes. O UACE (base dos modelos) só sai da lista; os outros são apagados.
async function apagar(id, autor) {
  return emFila(id, async () => {
    const atual = await obter(id);
    if (!atual) throw new Error('Projeto não encontrado.');
    await guardarCopia(atual, 'excluir', autor);
    resumos.delete(id);
    return comFallback(async banco => {
      if (id === 'uace') {
        if (banco) await db.atualizar('implantacoes', `id=eq.uace`, { modelo: 'excluido', atualizado_por: autor || 'sistema', atualizado_em: new Date().toISOString() });
        else memoria.set('uace', { ...memoria.get('uace'), modelo: 'excluido' });
      } else if (banco) await db.apagar('implantacoes', `id=eq.${db.q(id)}`);
      else memoria.delete(id);
    });
  });
}

// ---------- página do projeto (o arquivo original, ajustado para o projeto e ligado ao HUB) ----------
const MESCLA = path.join(__dirname, 'mesclar.js');
const AJUSTES = path.join(__dirname, '..', 'modulos', 'implantacao', 'ajustes.js');
const COLAB = path.join(__dirname, '..', 'modulos', 'implantacao', 'colaboracao.js');
function pagina(proj, opc) {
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
    h = projetoEditavel(h);
  }
  h = h.replace('<span id="sv">Salvo neste navegador</span>', '<span id="sv">Salvo no CTA</span>');
  // correções do arquivo original: mensagem com ${...} sem template e porcentagens "NaN%" quando o total é zero
  h = h.split(`'<p class="note">Nenhuma reprovação ou pendência registrada \${f.all?"no edifício":"neste pavimento"}.</p>'`).join('`<p class="note">Nenhuma reprovação ou pendência registrada ${f.all?"no edifício":"neste pavimento"}.</p>`');
  h = h.split('${Math.round(alloc/tot*100)}%').join('${tot?Math.round(alloc/tot*100):0}%').split('${Math.round(gen/tot*100)}%').join('${tot?Math.round(gen/tot*100):0}%')
       .split('${(v/tot*100).toFixed(1)}%').join('${(tot?v/tot*100:0).toFixed(1)}%').split('${(V/tot*100).toFixed(1)}%').join('${(tot?V/tot*100:0).toFixed(1)}%');
  const dadosJson = JSON.stringify(proj.dados || padrao).replace(/</g, '\\u003c');
  const ponte = `<script>/* CTA HUB · ponte do projeto */(function(){
  var CHAVE=${JSON.stringify('cta-impl-' + proj.id)};
  try{ localStorage.removeItem('sb-url'); localStorage.removeItem('sb-key'); }catch(e){}
  try{ localStorage.setItem(CHAVE, ${JSON.stringify(dadosJson)}); }catch(e){}
  var NOMES=${proj.modelo === 'uace' ? '{}' : JSON.stringify({ CFM: 'ML', Temon: 'ML', Monti: 'ML', 'Automação': 'ML' })};
  window.EN=function(k){ try{ var n=(typeof S!=="undefined")&&S&&S.empn&&S.empn[k]; if(n!=null&&String(n).trim()) return String(n).trim(); }catch(e){} return NOMES[k]!=null?NOMES[k]:k; };
  var orig=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){ orig.call(this,k,v); if(this===window.localStorage && k===CHAVE && window.__ctaMudou) window.__ctaMudou(); };
})();</script>`;
  const sinc = { id: proj.id, passe: (opc && opc.passe) || '', rev: Number(proj.rev) || 0, usuario: (opc && opc.usuario) || '', leitura: !!(opc && opc.leitura), abas: (opc && opc.abas) || [], restringirAbas: !!(opc && opc.restringirAbas) };
  const fim = `<script>window.__ctaUace=${proj.modelo === 'uace'};window.__ctaSinc=${JSON.stringify(sinc)};</script><script>${fs.readFileSync(MESCLA, 'utf8')}</script><script>${fs.readFileSync(AJUSTES, 'utf8')}</script><script>${fs.readFileSync(COLAB, 'utf8')}</script>`;
  const k = h.lastIndexOf('</body>');
  h = k >= 0 ? h.slice(0, k) + fim + h.slice(k) : h + fim;
  h = h.replace('<head>', '<head>' + ponte);
  return h;
}

// Logo CTA (sem "SCREEN"/"HUB") usado enquanto a imagem do empreendimento está pendente
let LOGO_PEND = null;
function logoPendente() {
  if (LOGO_PEND == null) {
    // logo oficial do CTA (imagem inteira): o recorte transparente antigo ficava falhado no fundo claro
    try { LOGO_PEND = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'assets', 'cta-oficial-p.jpg')).toString('base64'); }
    catch { LOGO_PEND = ''; }
  }
  return LOGO_PEND;
}

// Projetos novos: o que era fixo do prédio da UACE vira editável (aba "🏢 Empreendimento")
const EXTRA = path.join(__dirname, '..', 'modulos', 'implantacao', 'empreendimento.js');
function projetoEditavel(h) {
  const trocar = (de, para, obrig = true) => {
    const n = h.split(de).length - 1;
    if (!n) { if (obrig) console.warn('[implantação] trecho não encontrado:', de.slice(0, 60)); return; }
    h = h.split(de).join(para);
  };
  // pavimentos: lista do próprio projeto (S.pav), não mais os 17 pavimentos da UACE
  h = h.replace(/const NRMAP=\[\[.*?\]\];/s, 'if(!Array.isArray(S.pav))S.pav=[];const NRMAP=S.pav;');
  // corte do edifício: no lugar do desenho da UACE, a imagem do empreendimento + um bloco simples por pavimento
  const ini = h.indexOf('function bld(f,i,bad,sp){'), fimMarca = '<i class="co"></i></div></div></div>`}';
  const fim = h.indexOf(fimMarca, ini);
  if (ini >= 0 && fim > ini) h = h.slice(0, ini) + 'function bld(f,i,bad,sp){return`<div class="bd ${bad?"no":"ok"}"${sp}><div class="lb"><b>${esc(f.p)}</b><small>${f.s?esc(f.s)+" · ":""}${f.ver}/${f.tot} ativos verif.</small></div><div class="dr"><div class="pvx"></div></div></div>`}' + h.slice(fim + fimMarca.length);
  else console.warn('[implantação] desenho do corte não encontrado');
  trocar(`\${M(S[0])?'<div class="roof"><div class="rf"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div></div><div style="grid-column:2/-1"></div>':""}`,
    `\${(window.__ctaEmp&&window.__ctaEmp.img)?'<div class="empimg"><img src="'+window.__ctaEmp.img+'" alt="Empreendimento"></div>':'<div class="empimg pend" role="button"><img src="'+(window.__ctaPend||'')+'" alt="CTA" style="border-radius:18px;box-shadow:0 0 18px rgba(60,140,255,.35)"><b>Imagem do empreendimento pendente</b><span>Clique aqui para incluir a imagem na aba 🏢 Empreendimento</span></div>'}\${D.length?"":'<div class="empimg vazio">Cadastre os pavimentos na aba <b>Empreendimento</b> para montar o painel.</div>'}`);
  trocar('if(i>=14&&!lv)', 'if(/Subsolo/i.test(f.p)&&!lv)');
  trocar('${Math.round(100*ver/tot)}%', '${tot?Math.round(100*ver/tot):0}%', false);
  trocar('const NRCSS="', 'const NRCSS=".empimg{grid-column:1/-1;display:flex;align-items:center;justify-content:center;border:1px solid var(--bd);border-radius:10px;background:#0b1630;overflow:hidden;margin-bottom:6px}.empimg img{max-width:100%;max-height:420px;display:block}.empimg.vazio{background:#f4f6fc;border:2px dashed #9fb0e0;color:var(--mu);padding:28px;font-size:14px;text-align:center}.empimg.pend{flex-direction:column;gap:6px;padding:22px;cursor:pointer;border:2px dashed #ffce07;color:#cfd8f5;text-align:center}.empimg.pend img{width:220px;max-height:none}.empimg.pend b{font-size:16px;color:#ffce07;letter-spacing:.5px}.empimg.pend span{font-size:12.5px}.pvx{height:100%;min-height:34px;border:1px solid var(--bd);border-radius:6px;background:linear-gradient(180deg,#eef2fc,#dde5f9)}');
  trocar('Infográfico em corte · 3º Subsolo à Cobertura · base:', 'Pavimentos e imagem do empreendimento cadastrados na aba Empreendimento · base:');
  // spare parts: começa vazio (a lista padrão era a da UACE)
  trocar('(S.sp||SPDATA)', '(S.sp||[])');
  h = h.replace(/<p>Lista de Spare Parts HIAE UHP[^<]*<\/p>/, '<p>Spare parts do projeto (cadastro no quadro acima) integrados à Lista de Ativos: a base instalada de cada item é distribuída pelos pavimentos conforme os ativos da família em cada andar; itens sem família correspondente ficam no estoque geral do site.</p>');
  trocar('<small>da planilha Rev. 2</small>', '<small>cadastrados no projeto</small>', false);
  // nomes do cliente da UACE nos textos padrão (tarefas sugeridas etc.)
  h = h.replace(/(?<=[\s"'(/·,.+-])(Einstein|HIAE)(?=[\s"')/·,.:+|-])/g, 'Cliente');
  // Controle Consolidado: nomes das empresas editáveis (padrão "ML" para Civil, Elétrica, Hidráulica e Automação)
  trocar('<span class="ccchip" style="background:${e[2]}">${e[0]}</span><small>${e[1]}</small>', '<span class="ccchip" style="background:${e[2]}"><span class="ccen" contenteditable="true" title="Clique para editar o nome" data-cen="${esc(e[0])}">${esc(EN(e[0]))}</span></span><small>${e[1]}</small>');
  trocar('<span class="n"><b>${e[0]}</b><small>${e[1]}</small></span>', '<span class="n"><b class="ccen" contenteditable="true" title="Clique para editar o nome" data-cen="${esc(e[0])}">${esc(EN(e[0]))}</b><small>${e[1]}</small></span>');
  trocar('${CCF.emp==e[0]?" selected":""}>${e[0]} – ${e[1]}</option>', '${CCF.emp==e[0]?" selected":""}>${esc(EN(e[0]))} – ${e[1]}</option>');
  trocar('<span class="ccchip" style="background:${e[2]}">${e[0]} ${M[p][e[0]].size}</span>', '<span class="ccchip" style="background:${e[2]}">${esc(EN(e[0]))} ${M[p][e[0]].size}</span>');
  trocar('<span class="ccchip" style="background:${ce[2]}">${x.e}</span>', '<span class="ccchip" style="background:${ce[2]}">${esc(EN(x.e))}</span>');
  trocar('CFM – Civil · Temon – Elétrica:', '${esc(EN("CFM"))} – Civil · ${esc(EN("Temon"))} – Elétrica:');
  trocar('· Monti – Hidráulica · Automação – termostatos', '· ${esc(EN("Monti"))} – Hidráulica · ${esc(EN("Automação"))} – termostatos');
  // nova aba "🏢 Empreendimento"
  trocar('<button data-v="2" class="">Premissas</button></nav>', '<button data-v="2" class="">Premissas</button><button data-v="12">🏢 Empreendimento</button></nav>');
  const i = h.lastIndexOf('</main>');
  if (i >= 0) h = h.slice(0, i) + '<section class="v" id="v12"><div id="emp"></div></section>' + h.slice(i);
  const j = h.lastIndexOf('</body>');
  const extra = `<script>window.__ctaPend=${JSON.stringify(logoPendente())};</script><script>` + fs.readFileSync(EXTRA, 'utf8') + '</script>';
  h = j >= 0 ? h.slice(0, j) + extra + h.slice(j) : h + extra;
  return h;
}

function servir(req, res, proj, opc) {
  const bruto = Buffer.from(pagina(proj, opc));
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
  res.end(gz ? zlib.gzipSync(bruto) : bruto);
}

// ---------- importação de planilhas para um projeto (roda uma vez por arquivo, ao iniciar o servidor) ----------
// server/dados/<projeto>.json traz { chave, emp, pav, at, prem, rows }. Só acrescenta: não apaga nem troca o que já existe.
const DADOS_DIR = path.join(__dirname, '..', 'dados');
async function aplicarImportacoes() {
  let arquivos = [];
  try { arquivos = fs.readdirSync(DADOS_DIR).filter(f => f.endsWith('.json')).sort((a, b) => a.length - b.length || a.localeCompare(b)); } catch { return; } // base primeiro, complementos depois
  for (const arq of arquivos) {
    const imp = JSON.parse(fs.readFileSync(path.join(DADOS_DIR, arq), 'utf8'));
    const alvo = idDe(imp.projeto || arq.replace(/\.json$/, ''));
    const lista = await listar();
    let proj = lista.find(p => p.id === alvo || idDe(p.nome) === alvo || idDe(p.nome).includes(alvo));
    if (!proj) { await criar({ nome: alvo.toUpperCase(), modelo: 'estrutura' }, 'sistema'); proj = { id: alvo }; }
    await aplicarImp(proj.id, imp, 'importação de planilhas', arq);
  }
}

// Atualiza situação/observação/fim de atividades existentes (vindo do "Adicionar novas informações")
async function atualizarAtividades(projId, muda, autor) {
  const atual = await obter(projId); if (!atual || !atual.dados) return 0;
  const d = atual.dados; let n = 0;
  for (const r of d.rows || []) {
    const u = muda[r.id]; if (!u) continue;
    if (u.st) r.st = u.st;
    if (u.fim) r.fim = u.fim;
    if (u.ob && !String(r.ob || '').includes(u.ob)) r.ob = r.ob ? `${r.ob} · ${u.ob}` : u.ob;
    n++;
  }
  if (!n) return 0;
  d.rev = Date.now();
  const mud = { dados: d, rev: d.rev, atualizado_por: autor, atualizado_em: new Date().toISOString() };
  await comFallback(async banco => {
    if (banco) await db.atualizar('implantacoes', `id=eq.${db.q(projId)}`, mud);
    else memoria.set(projId, { ...memoria.get(projId), ...mud });
  });
  return n;
}

// Edita os dados de um projeto com uma função (usado na inclusão das conversas revisadas)
async function editarDados(projId, fn, autor) {
  const atual = await obter(projId); if (!atual) throw new Error('Projeto não encontrado.');
  const d = atual.dados || modelo('estrutura');
  const ret = await fn(d);
  d.rev = Date.now();
  const mud = { dados: d, rev: d.rev, atualizado_por: autor, atualizado_em: new Date().toISOString() };
  await comFallback(async banco => {
    if (banco) await db.atualizar('implantacoes', `id=eq.${db.q(projId)}`, mud);
    else memoria.set(projId, { ...memoria.get(projId), ...mud });
  });
  return ret;
}

// Aplica um pacote de importação { chave, emp, pav, at, prem, rows, apont, status, statusPorTipo } num projeto.
// Só acrescenta: não apaga nem troca o que já existe. Usado pelas planilhas do servidor e pelo "Criar a partir dos arquivos".
async function aplicarImp(projId, imp, autor = 'importação de planilhas', arq = '') {
  {
    const proj = { id: projId };
    const atual = await obter(proj.id);
    const d = atual && atual.dados ? atual.dados : modelo('estrutura');
    d.importados = Array.isArray(d.importados) ? d.importados : [];
    if (d.importados.includes(imp.chave)) return null;
    // empreendimento: preenche só os campos vazios (a imagem nunca é trocada)
    d.emp = d.emp && typeof d.emp === 'object' ? d.emp : { nome: '', cliente: '', local: '', img: '' };
    for (const k of ['nome', 'cliente', 'local']) if (!d.emp[k] && imp.emp && imp.emp[k]) d.emp[k] = imp.emp[k];
    // imagem: só entra quando o projeto ainda não tem (nunca troca a existente)
    if (!d.emp.img && imp.emp && /^data:image\/(jpeg|png|webp);base64,/.test(imp.emp.img || '')) d.emp.img = imp.emp.img;
    // pavimentos: acrescenta os que faltam, na ordem da planilha. Um pavimento já cadastrado com outro
    // código/nome equivalente (ex.: "1º ANDAR" × "1º PAVIMENTO", "TERREO" × "TÉRREO") é reaproveitado.
    d.pav = Array.isArray(d.pav) ? d.pav : [];
    const cods = new Set(d.pav.map(x => x[0]));
    const porCanon = new Map();
    for (const x of d.pav) for (const v of [x[0], x[1]]) { const c = canonPav(v); if (c && !porCanon.has(c)) porCanon.set(c, x[0]); }
    const mapaPav = {};
    for (const p of imp.pav || []) {
      if (cods.has(p[0])) continue;
      const alias = [p[0], p[1], ...((imp.pavAlias || {})[p[0]] || [])];
      const ja = alias.map(canonPav).filter(Boolean).map(c => porCanon.get(c)).find(Boolean);
      if (ja) { mapaPav[p[0]] = ja; continue; }
      d.pav.push(p); cods.add(p[0]);
    }
    // ativos: acrescenta os que ainda não estão na lista (pela TAG; com imp.prefixoTag, "WT-FC1-1P-01" também
    // reconhece "FC1-1P-01" já cadastrado). Com imp.mesclar, o ativo existente só recebe os campos que estão vazios.
    d.at = Array.isArray(d.at) ? d.at : [];
    const chaveTag = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const semPref = t => { const pf = chaveTag(imp.prefixoTag); const k = chaveTag(t); return pf && k.startsWith(pf) && k.length > pf.length + 2 ? k.slice(pf.length) : k; };
    const existentes = new Map();
    for (const a of d.at) { const k = chaveTag(a.t); if (k) { if (!existentes.has(k)) existentes.set(k, a); const k2 = semPref(a.t); if (!existentes.has(k2)) existentes.set(k2, a); } }
    let novos = 0, mesclados = 0;
    for (const a0 of imp.at || []) {
      const a = { ...a0 };
      if (mapaPav[a.p]) a.p = mapaPav[a.p];
      const k = chaveTag(a.t);
      const ex = k && (existentes.get(k) || existentes.get(semPref(a.t)));
      if (ex && !/repetida/i.test(a.a || '')) {
        if (imp.mesclar) {
          let mudou = false;
          for (const c of ['d', 's', 'te', 'f', 'p', 'l', 'o']) if (!String(ex[c] || '').trim() && String(a[c] || '').trim()) { ex[c] = a[c]; mudou = true; }
          if (a.s && ex.s && chaveTag(a.s) !== chaveTag(ex.s)) { const l = `• Nº de série na ${imp.origem || 'lista importada'}: ${a.s} (diferente do cadastro: ${ex.s}).`; if (!String(ex.a || '').includes(l)) { ex.a = (ex.a ? ex.a + '\n' : '') + l; mudou = true; } }
          for (const l of String(a.a || '').split('\n').filter(Boolean)) if (!String(ex.a || '').includes(l)) { ex.a = (ex.a ? ex.a + '\n' : '') + l; mudou = true; }
          if (mudou) mesclados++;
        }
        continue;
      }
      d.at.push(a); if (k) { existentes.set(k, a); existentes.set(semPref(a.t), a); } novos++;
    }
    if (mesclados) console.log(`[implantação] ${mesclados} ativos já cadastrados complementados com os campos vazios.`);
    // premissas: acrescenta o resumo do mapeamento, as divergências R07 e as pendências
    d.prem = Array.isArray(d.prem) ? d.prem : [];
    d.prem.push(...(imp.prem || []));
    // atividades (fases, chamados e ocorrências): acrescenta as que ainda não existem (pelo id)
    d.rows = Array.isArray(d.rows) ? d.rows : [];
    const ids = new Set(d.rows.map(r => r.id));
    let ativ = 0;
    for (const r of imp.rows || []) if (r && r.id && !ids.has(r.id)) { d.rows.push(r); ids.add(r.id); ativ++; }
    // apontamentos extras em ativos já existentes (pela TAG), sem repetir texto
    for (const [tag, txt] of Object.entries(imp.apont || {})) {
      const a = d.at.find(x => chaveTag(x.t) === chaveTag(tag));
      if (a && !String(a.a || '').includes(txt)) a.a = (a.a ? a.a + '\n' : '') + txt;
    }
    if (imp.d0) d.d0 = imp.d0;
    // verificações lançadas: status (Aprov. / Reprov. / Aprov. com Pendência), histórico nas observações e apontamentos
    let verif = 0;
    for (const [tag, v] of Object.entries(imp.status || {})) {
      const a = d.at.find(x => chaveTag(x.t) === chaveTag(tag));
      if (!a) { console.warn('[implantação] ativo não encontrado para verificação:', tag); continue; }
      let ap = String(a.a || '').split('\n').filter(l => !(v.limpar || []).some(pre => l.startsWith(pre))).join('\n').trim();
      for (const l of v.a || []) if (!ap.includes(l)) ap = (ap ? ap + '\n' : '') + l;
      a.a = ap;
      if (v.o && !String(a.o || '').includes(v.o)) a.o = a.o ? a.o + ' ' + v.o : v.o;
      if (v.v !== undefined) { if (v.v) a.v = v.v; else delete a.v; }
      if (v.l) a.l = v.l;
      if (v.p) a.p = v.p;
      verif++;
    }
    // status por tipo de equipamento (ex.: todos os FANCOIL), com histórico do status anterior
    const NOMEST = { 'Aprov.': 'Aprovado', 'Reprov.': 'Reprovado', 'Aprov. com Pendência': 'Aprovado com pendência' };
    for (const [tipo, v] of Object.entries(imp.statusPorTipo || {})) {
      for (const a of d.at) {
        if (String(a.te || '').trim().toUpperCase() !== tipo.toUpperCase()) continue;
        const ant = NOMEST[a.v] || 'Não verificado';
        if (v.o) { const linha = v.o.split('{ant}').join(ant); if (!String(a.o || '').includes(linha)) a.o = a.o ? a.o + ' ' + linha : linha; }
        for (const l of v.a || []) if (!String(a.a || '').includes(l)) a.a = (a.a ? a.a + '\n' : '') + l;
        if (v.v) a.v = v.v;
        verif++;
      }
    }
    if (verif) console.log(`[implantação] ${verif} ativos com verificação lançada.`);
    d.importados.push(imp.chave);
    d.rev = Date.now();
    const mud = { dados: d, rev: d.rev, atualizado_por: autor, atualizado_em: new Date().toISOString() };
    await comFallback(async banco => {
      if (banco) await db.atualizar('implantacoes', `id=eq.${db.q(proj.id)}`, mud);
      else memoria.set(proj.id, { ...memoria.get(proj.id), ...mud });
    });
    console.log(`[implantação] ${arq || imp.chave} importado em "${proj.id}": ${novos} ativos (+${mesclados} complementados), ${ativ} atividades, ${(imp.pav || []).length} pavimentos, ${(imp.prem || []).length} linhas de premissas.`);
    return { ativos: novos, complementados: mesclados, atividades: ativ, pavimentos: d.pav.length, premissas: (imp.prem || []).length, verificacoes: verif };
  }
}

module.exports = { canonPav, editarDados, historico, restaurar, sincronizar, aplicarImportacoes, aplicarImp, atualizarAtividades, modelo, idDe, listar, obter, criar, renomear, apagar, servir, persistente: () => tabelaOk };
