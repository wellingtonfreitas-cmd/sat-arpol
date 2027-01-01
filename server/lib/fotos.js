// Fotos dos usuários (cadastro e crachá). Cada foto fica numa linha própria da tabela "implantacoes"
// (id "__cta-foto-<login>"), ou num arquivo local sem banco. Um índice pequeno guarda quem tem foto.
const fs = require('fs');
const path = require('path');
const db = require('./db');

const DIR = path.join(process.env.SAT_DATA_DIR || path.join(__dirname, '..', 'data'), 'fotos');
const k = u => String(u || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '');
const cache = new Map();
let indice = null;

async function linha(id) { const [l] = await db.selecionar('implantacoes', `select=dados&id=eq.${db.q(id)}`); return l && l.dados; }
async function gravar(id, dados) {
  await db.inserir('implantacoes', [{ id, nome: 'CTA · foto', modelo: 'sistema', dados, rev: Date.now(), criado_por: 'sistema', atualizado_por: 'sistema', atualizado_em: new Date().toISOString() }], { upsert: true, retornar: false });
}

async function lerIndice() {
  if (indice) return indice;
  try {
    if (db.ativo) indice = (await linha('__cta-fotos-indice')) || {};
    else indice = JSON.parse(fs.readFileSync(path.join(DIR, 'indice.json'), 'utf8'));
  } catch { indice = {}; }
  return indice;
}
async function salvarIndice() {
  if (db.ativo) await gravar('__cta-fotos-indice', indice);
  else { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, 'indice.json'), JSON.stringify(indice)); }
}

async function obter(usuario) {
  let u = k(usuario); if (!u) return null;
  { const x = await lerIndice(); if (!x[u] && x.__alias && x.__alias[u]) u = x.__alias[u]; }   // foto de contrato absorvido pela base única: vale para o contrato oficial
  if (cache.has(u)) return cache.get(u);
  const idx = await lerIndice(); if (!idx[u]) return null;
  let img = null;
  try {
    if (db.ativo) img = ((await linha('__cta-foto-' + u)) || {}).img || null;
    else img = fs.readFileSync(path.join(DIR, u + '.txt'), 'utf8');
  } catch { img = null; }
  cache.set(u, img);
  return img;
}

// img: data URL JPEG/PNG/WEBP (até ~400 KB). Vazio = remove a foto.
async function definir(usuario, img) {
  const u = k(usuario); if (!u) throw new Error('Usuário inválido.');
  img = String(img || '');
  if (img && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) throw new Error('Formato de imagem inválido.');
  if (img.length > 560000) throw new Error('A foto está muito grande. Tente outra imagem.');
  const idx = await lerIndice();
  if (db.ativo) await gravar('__cta-foto-' + u, { img });
  else { fs.mkdirSync(DIR, { recursive: true }); if (img) fs.writeFileSync(path.join(DIR, u + '.txt'), img); else try { fs.unlinkSync(path.join(DIR, u + '.txt')); } catch {} }
  if (img) idx[u] = Date.now(); else delete idx[u];
  cache.set(u, img || null);
  await salvarIndice();
  return { ok: true, versao: idx[u] || 0 };
}

// índice "de leitura": quem tem foto; o contrato oficial herda a versão da foto do absorvido (alias), sem copiar a imagem
async function indiceLeitura() {
  const { __alias, __conflitos, ...x } = await lerIndice();
  for (const [oficial, absorvido] of Object.entries(__alias || {})) if (!x[oficial] && x[absorvido]) x[oficial] = x[absorvido];
  return x;
}
// uso da base única: índice completo (com alias e conflitos) para cópia de segurança, restauração e vínculo
const indiceBruto = async () => JSON.parse(JSON.stringify(await lerIndice()));
async function gravarIndiceBruto(novo) { await lerIndice(); for (const c of Object.keys(indice)) delete indice[c]; Object.assign(indice, JSON.parse(JSON.stringify(novo))); await salvarIndice(); }

module.exports = { obter, definir, indice: indiceLeitura, indiceBruto, gravarIndiceBruto };
