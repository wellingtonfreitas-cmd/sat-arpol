// Estoque HVAC (CTA Supply): dados guardados no CTA e compartilhados com quem tem o CTA Supply.
// Mesmo formato do app original (coleções itens, pcs, locais, movimentos; cada registro é um objeto com id).
const perfis = require('./perfis');
const loja = perfis.criarLoja('estoque-hvac', () => ({ versao: 0, itens: {}, pcs: {}, locais: {}, movimentos: {} }));
const COLS = ['itens', 'pcs', 'locais', 'movimentos'];

async function ler(desde) {
  const d = await loja.ler();
  const versao = d.versao || 0;
  if (desde != null && Number(desde) === versao) return { versao, igual: true };
  return { versao, ...Object.fromEntries(COLS.map(c => [c, d[c] || {}])) };
}
async function gravar({ col, objs }) {
  if (!COLS.includes(col)) throw new Error('Coleção inválida.');
  const lista = (Array.isArray(objs) ? objs : [objs]).filter(o => o && typeof o === 'object' && o.id);
  if (!lista.length) return { ok: true };
  let versao;
  await loja.alterar(d => { d[col] = d[col] || {}; for (const o of lista) d[col][String(o.id)] = o; versao = d.versao = (d.versao || 0) + 1; });
  return { ok: true, versao };
}
async function apagar({ col, id }) {
  if (!COLS.includes(col)) throw new Error('Coleção inválida.');
  let versao;
  await loja.alterar(d => { if (d[col]) delete d[col][String(id)]; versao = d.versao = (d.versao || 0) + 1; });
  return { ok: true, versao };
}
module.exports = { ler, gravar, apagar };
