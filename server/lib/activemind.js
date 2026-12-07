// Active Mind: cursos, game e ranking (Ação, produtividade, foco, inteligência e evolução constante).
// O game ainda está em desenvolvimento: os pontos ficam guardados aqui e o ranking mostra os 10 primeiros.
const perfis = require('./perfis');
const auth = require('./auth');

const loja = perfis.criarLoja('activemind', () => ({ pontos: {}, cursos: [] }));
const k = s => String(s || '').toLowerCase();

async function painel(usuario) {
  const d = await loja.ler();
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
    cursos: d.cursos || [], gameEmDesenvolvimento: true };
}

module.exports = { painel, loja };
