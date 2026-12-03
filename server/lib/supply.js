// CTA SUPPLY · Ferramentas: cadastro com foto e código, responsável (login) de cada ferramenta,
// transferência entre pessoas por QR Code / código curto e histórico de movimentações.
const crypto = require('crypto');
const db = require('./db');

let tabelaOk = db.ativo;
const mem = { ferramentas: new Map(), mov: [] };
const pendentes = new Map(); // código curto → { codigo, de, por, exp }  (vale 10 minutos)
const VALIDADE = 10 * 60 * 1000;

async function comFallback(fn) {
  if (tabelaOk) {
    try { return await fn(true); }
    catch (e) {
      if (/ferramentas|42P01|PGRST205/.test(e.message)) { tabelaOk = false; console.warn('[supply] tabelas de ferramentas não existem; usando memória.'); }
      else throw e;
    }
  }
  return fn(false);
}

const SEM_FOTO = 'codigo,nome,categoria,descricao,status,responsavel,atualizado_por,atualizado_em,criado_em,foto_rev';
const limparCodigo = c => String(c || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 30);

async function listar() {
  return comFallback(async banco => banco
    ? db.selecionar('ferramentas', `select=${SEM_FOTO}&order=codigo.asc`)
    : [...mem.ferramentas.values()].map(({ foto, ...r }) => r).sort((a, b) => a.codigo.localeCompare(b.codigo)));
}

async function obter(codigo, comFoto = false) {
  return comFallback(async banco => {
    if (!banco) { const f = mem.ferramentas.get(codigo); if (!f) return null; if (comFoto) return f; const { foto, ...r } = f; return r; }
    const [f] = await db.selecionar('ferramentas', `select=${comFoto ? '*' : SEM_FOTO}&codigo=eq.${db.q(codigo)}`);
    return f || null;
  });
}

async function registrar(m) {
  const linha = { ...m, em: new Date().toISOString() };
  return comFallback(async banco => { if (banco) await db.inserir('ferramentas_mov', [linha], { retornar: false }); else mem.mov.unshift({ id: mem.mov.length + 1, ...linha }); });
}

async function historico(codigo) {
  return comFallback(async banco => banco
    ? db.selecionar('ferramentas_mov', `select=*&order=em.desc&limit=200${codigo ? `&codigo=eq.${db.q(codigo)}` : ''}`)
    : mem.mov.filter(m => !codigo || m.codigo === codigo).slice(0, 200));
}

async function proximoCodigo() {
  const lista = await listar();
  const n = lista.map(f => (/^FER-(\d+)$/.exec(f.codigo) || [])[1]).filter(Boolean).map(Number);
  return 'FER-' + String((n.length ? Math.max(...n) : 0) + 1).padStart(4, '0');
}

async function gravar(f) {
  return comFallback(async banco => {
    if (banco) await db.inserir('ferramentas', [f], { retornar: false, upsert: true });
    else mem.ferramentas.set(f.codigo, { ...(mem.ferramentas.get(f.codigo) || {}), ...f });
  });
}

// ---------- moderador: cadastro / edição / remoção / entrega e devolução ----------
async function salvar(dados, autor) {
  const nome = String(dados.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (nome.length < 2) throw new Error('Informe o nome da ferramenta.');
  let codigo = limparCodigo(dados.codigo);
  const antigo = codigo ? await obter(codigo) : null;
  if (!codigo) codigo = await proximoCodigo();
  if (dados.novo && antigo) throw new Error(`Já existe uma ferramenta com o código ${codigo}.`);
  const f = {
    codigo, nome,
    categoria: String(dados.categoria || '').trim().slice(0, 40),
    descricao: String(dados.descricao || '').trim().slice(0, 300),
    status: antigo ? antigo.status : 'estoque', responsavel: antigo ? antigo.responsavel : null,
    atualizado_por: autor, atualizado_em: new Date().toISOString(),
  };
  if (typeof dados.foto === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(dados.foto)) {
    if (dados.foto.length > 700_000) throw new Error('Foto grande demais.');
    f.foto = dados.foto; f.foto_rev = Date.now();
  }
  if (dados.status && ['estoque', 'em_uso', 'manutencao'].includes(dados.status) && dados.status !== f.status) {
    f.status = dados.status; if (dados.status !== 'em_uso') f.responsavel = null;
  }
  await gravar(f);
  if (!antigo) await registrar({ codigo, tipo: 'cadastro', de: null, para: null, por: autor, obs: nome });
  return { codigo };
}

async function apagar(codigo) {
  const f = await obter(codigo); if (!f) throw new Error('Ferramenta não encontrada.');
  if (f.responsavel) throw new Error('Esta ferramenta está com alguém. Devolva ao estoque antes de apagar.');
  return comFallback(async banco => { if (banco) await db.apagar('ferramentas', `codigo=eq.${db.q(codigo)}`); else mem.ferramentas.delete(codigo); });
}

async function atribuir(codigo, para, autor) {
  const f = await obter(codigo); if (!f) throw new Error('Ferramenta não encontrada.');
  const de = f.responsavel || null;
  const nova = { ...f, responsavel: para || null, status: para ? 'em_uso' : 'estoque', atualizado_por: autor, atualizado_em: new Date().toISOString() };
  delete nova.foto;
  await gravar(nova);
  await registrar({ codigo, tipo: para ? (de ? 'transferencia' : 'retirada') : 'devolucao', de, para: para || null, por: autor, obs: para ? '' : 'Devolvida ao estoque' });
}

// ---------- transferência por QR Code ----------
function gerarCurto() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = '';
  const b = crypto.randomBytes(6); for (const x of b) s += A[x % A.length];
  return s;
}

async function iniciarTransferencia(codigo, usuario) {
  const f = await obter(codigo); if (!f) throw new Error('Ferramenta não encontrada.');
  const ehAdmin = usuario.papel === 'admin';
  if (f.responsavel !== usuario.usuario && !ehAdmin) throw new Error('Só quem está com a ferramenta pode transferi-la.');
  if (!f.responsavel && !ehAdmin) throw new Error('Esta ferramenta está no estoque.');
  for (const [k, p] of pendentes) if (p.codigo === codigo || p.exp < Date.now()) pendentes.delete(k);
  let curto; do curto = gerarCurto(); while (pendentes.has(curto));
  pendentes.set(curto, { codigo, de: f.responsavel || null, por: usuario.usuario, exp: Date.now() + VALIDADE, feita: null });
  return { curto, qr: 'CTASUPPLY:' + curto, exp: Date.now() + VALIDADE, ferramenta: { codigo: f.codigo, nome: f.nome } };
}

function estadoTransferencia(curto) {
  const p = pendentes.get(String(curto || '').toUpperCase());
  if (!p) return { estado: 'expirada' };
  if (p.feita) return { estado: 'feita', para: p.feita };
  if (p.exp < Date.now()) return { estado: 'expirada' };
  return { estado: 'aguardando' };
}

async function receber(curto, usuario) {
  curto = String(curto || '').toUpperCase().replace(/^CTASUPPLY:/, '').replace(/[^A-Z0-9]/g, '');
  const p = pendentes.get(curto);
  if (!p || p.exp < Date.now()) throw new Error('Código inválido ou vencido. Peça para gerar um novo QR Code.');
  if (p.feita) throw new Error('Esta transferência já foi feita.');
  const f = await obter(p.codigo); if (!f) throw new Error('Ferramenta não encontrada.');
  if ((f.responsavel || null) !== p.de) throw new Error('A ferramenta mudou de responsável desde que o QR Code foi gerado.');
  if (f.responsavel === usuario.usuario) throw new Error('Esta ferramenta já está com você.');
  await atribuir(p.codigo, usuario.usuario, usuario.usuario);
  p.feita = usuario.usuario;
  return { codigo: f.codigo, nome: f.nome, de: p.de };
}

// ---------- consulta por voz (On/Ona): "quem está com o alicate…?" ----------
const normal = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 -]/g, ' ');
const PARADAS = new Set(['o', 'a', 'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'com', 'quem', 'esta', 'ta', 'ferramenta', 'qual', 'onde', 'e', 'um', 'uma']);
async function consultar(busca, nomes = {}) {
  const termos = normal(busca).split(/\s+/).filter(w => w.length > 1 && !PARADAS.has(w));
  const lista = await listar();
  const pont = f => {
    const alvo = normal(`${f.codigo} ${f.nome} ${f.categoria || ''} ${f.descricao || ''}`);
    return termos.reduce((s, w) => s + (alvo.includes(w) ? (w.length > 3 ? 2 : 1) : (w.length > 4 && alvo.includes(w.slice(0, -1)) ? 1 : 0)), 0);
  };
  const achadas = termos.length ? lista.map(f => [pont(f), f]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 5).map(x => x[1]) : [];
  const data = iso => iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' às') : null;
  const out = [];
  for (const f of achadas) {
    let desde = f.atualizado_em;
    try { const ult = (await historico(f.codigo)).find(m => (m.para || null) === (f.responsavel || null) || (!f.responsavel && m.tipo === 'devolucao')); if (ult?.em) desde = ult.em; } catch {}
    out.push({ codigo: f.codigo, nome: f.nome, situacao: f.status === 'em_uso' ? 'com uma pessoa' : f.status === 'manutencao' ? 'em manutenção' : 'no estoque',
      com: f.responsavel ? (nomes[f.responsavel] || f.responsavel) : null, desde: data(desde) });
  }
  return { total_cadastradas: lista.length, encontradas: out };
}

module.exports = { consultar, listar, obter, historico, salvar, apagar, atribuir, iniciarTransferencia, estadoTransferencia, receber, proximoCodigo, persistente: () => tabelaOk };
