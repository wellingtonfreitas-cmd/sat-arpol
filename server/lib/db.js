// Acesso ao banco (Supabase: PostgreSQL + Storage) pela API REST, sem dependências.
// Se SUPABASE_URL/SUPABASE_KEY não estiverem configurados, o CTA continua funcionando com os arquivos locais.
const URL_BASE = (process.env.SUPABASE_URL || '').replace(/\s+/g, '').replace(/\/$/, '');
const CHAVE = (process.env.SUPABASE_KEY || '').replace(/\s+/g, '');
const ativo = !!(URL_BASE && CHAVE);
const BUCKET = 'arquivos';

function cabecalhos(extra = {}) {
  const h = { apikey: CHAVE, ...extra };
  // Chaves antigas (JWT "service_role") também vão no Authorization; as novas (sb_secret_) só no apikey
  if (CHAVE.startsWith('eyJ')) h.authorization = `Bearer ${CHAVE}`;
  return h;
}

async function rest(metodo, caminho, { corpo, prefer } = {}) {
  if (!ativo) throw new Error('Banco de dados não configurado (SUPABASE_URL/SUPABASE_KEY).');
  const r = await fetch(`${URL_BASE}/rest/v1/${caminho}`, {
    method: metodo,
    headers: cabecalhos({ 'content-type': 'application/json', ...(prefer ? { prefer } : {}) }),
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`Banco (${r.status}): ${texto.slice(0, 200)}`);
  return texto ? JSON.parse(texto) : null;
}

const q = v => encodeURIComponent(v);

module.exports = {
  ativo,
  q,
  selecionar: (tabela, consulta = 'select=*') => rest('GET', `${tabela}?${consulta}`),
  inserir: (tabela, linhas, { retornar = true, upsert = false } = {}) =>
    rest('POST', tabela, {
      corpo: linhas,
      prefer: [retornar ? 'return=representation' : 'return=minimal', upsert ? 'resolution=merge-duplicates' : ''].filter(Boolean).join(','),
    }),
  atualizar: (tabela, filtro, dados) => rest('PATCH', `${tabela}?${filtro}`, { corpo: dados, prefer: 'return=representation' }),
  apagar: (tabela, filtro) => rest('DELETE', `${tabela}?${filtro}`, { prefer: 'return=minimal' }),
  rpc: (funcao, args) => rest('POST', `rpc/${funcao}`, { corpo: args }),

  async enviarArquivo(caminho, buffer, tipo = 'application/octet-stream') {
    const r = await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}/${caminho}`, {
      method: 'POST', headers: cabecalhos({ 'content-type': tipo, 'x-upsert': 'true' }), body: buffer,
    });
    if (!r.ok) throw new Error(`Armazenamento (${r.status}): ${(await r.text()).slice(0, 200)}`);
  },
  async baixarArquivo(caminho) {
    const r = await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}/${caminho}`, { headers: cabecalhos() });
    if (!r.ok) throw new Error(`Armazenamento (${r.status})`);
    return Buffer.from(await r.arrayBuffer());
  },
  async apagarArquivo(caminho) {
    await fetch(`${URL_BASE}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE', headers: cabecalhos({ 'content-type': 'application/json' }), body: JSON.stringify({ prefixes: [caminho] }),
    }).catch(() => {});
  },
};
