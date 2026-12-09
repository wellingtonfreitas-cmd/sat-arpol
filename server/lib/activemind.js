// Active Mind: cursos, game e ranking (Ação, produtividade, foco, inteligência e evolução constante).
// O game ainda está em desenvolvimento: os pontos ficam guardados aqui e o ranking mostra os 10 primeiros.
const perfis = require('./perfis');
const auth = require('./auth');

const loja = perfis.criarLoja('activemind', () => ({ pontos: {}, cursos: [], vistos: {} }));
const crypto = require('crypto');
// Publicam e apagam cursos: administrador e gerente
const podePublicar = u => ['admin', 'diretor', 'gerente'].includes(u.nivel) || (u.modulos || []).includes('*');
const k = s => String(s || '').toLowerCase();
// Data de hoje no horário de Brasília (AAAA-MM-DD)
const hojeBR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const vencido = c => !!c.limite && hojeBR() > c.limite;
// Lê a loja e exclui de vez os cursos cuja data limite de inscrição já passou (a partir do dia seguinte)
async function lerLimpo() {
  const d = await loja.ler();
  if ((d.cursos || []).some(vencido)) {
    const saem = d.cursos.filter(vencido).map(c => c.titulo);
    await loja.alterar(x => { x.cursos = (x.cursos || []).filter(c => !vencido(c)); });
    console.log('[CTA] Active Mind: inscrições encerradas, publicação excluída:', saem.join('; '));
    return loja.ler();
  }
  return d;
}

async function painel(usuario) {
  const d = await lerLimpo();
  const pessoas = (await auth.listarPublico()).filter(u => u.ativo !== false && u.nivel !== 'cliente');
  const nomeDe = login => pessoas.find(p => k(p.usuario) === k(login));
  const ranking = Object.entries(d.pontos || {})
    .map(([login, v]) => ({ login, pontos: Number(v.pontos) || 0, nivel: v.nivel || 1, pessoa: nomeDe(login) }))
    .filter(x => x.pessoa && x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || String(a.pessoa.nome).localeCompare(String(b.pessoa.nome), 'pt-BR'))
    .slice(0, 10)
    .map((x, i) => ({ posicao: i + 1, nome: x.pessoa.nome || x.pessoa.usuario, cargo: x.pessoa.nivel || '', pontos: x.pontos, nivelJogo: x.nivel, eu: k(x.login) === k(usuario.usuario) }));
  const meus = d.pontos?.[k(usuario.usuario)] || null;
  return { ranking, meusPontos: meus ? Number(meus.pontos) || 0 : 0, participantes: Object.keys(d.pontos || {}).length,
    hoje: hojeBR(), cursos: [...(d.cursos || [])].sort((a, b) => String(b.publicadoEm).localeCompare(String(a.publicadoEm))), podePublicar: podePublicar(usuario), gameEmDesenvolvimento: true };
}

// Alerta de curso novo: vale até a pessoa abrir o Active Mind depois da publicação
async function alerta(usuario) {
  const d = await lerLimpo();
  const ultimo = [...(d.cursos || [])].sort((a, b) => String(b.publicadoEm).localeCompare(String(a.publicadoEm)))[0];
  if (!ultimo) return null;
  const visto = d.vistos?.[k(usuario.usuario)] || '';
  return visto >= ultimo.publicadoEm ? null : { curso: ultimo.titulo, em: ultimo.publicadoEm };
}

async function acao(dados, usuario) {
  const a = String(dados.acao || '');
  if (a === 'visto') { await loja.alterar(d => { d.vistos = d.vistos || {}; d.vistos[k(usuario.usuario)] = new Date().toISOString(); }); return { ok: true }; }
  if (!podePublicar(usuario)) { const e = new Error('Somente administrador ou gerente publicam cursos.'); e.status = 403; throw e; }
  if (a === 'publicar') {
    const titulo = String(dados.titulo || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const descricao = String(dados.descricao || '').trim().slice(0, 600);
    let url = String(dados.url || '').trim().slice(0, 500);
    if (titulo.length < 3) throw new Error('Dê um título para o curso.');
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    const limite = String(dados.limite || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(limite)) throw new Error('Informe a data limite de inscrição.');
    if (limite < hojeBR()) throw new Error('A data limite de inscrição não pode ser no passado.');
    const curso = { id: crypto.randomUUID(), titulo, descricao, url, limite, publicadoEm: new Date().toISOString(), publicadoPor: usuario.nome || usuario.usuario };
    await loja.alterar(d => { d.cursos = [...(d.cursos || []), curso]; d.vistos = d.vistos || {}; d.vistos[k(usuario.usuario)] = curso.publicadoEm; });
    console.log(`[CTA] Active Mind: curso publicado "${titulo}" por ${usuario.usuario}`);
    return { ok: true, curso };
  }
  if (a === 'apagar') { await loja.alterar(d => { d.cursos = (d.cursos || []).filter(c => c.id !== dados.id); }); return { ok: true }; }
  throw new Error('Ação desconhecida.');
}

module.exports = { painel, alerta, acao, loja };
