// Active Mind: cursos, game e ranking (Ação, produtividade, foco, inteligência e evolução constante).
// Game (web/game/quiz.html): dois rankings por pessoa, guardando o MELHOR resultado de cada um.
//   survival  -> pontos (maior vence)      avaliacao -> nota de 0 a 10 (maior vence)   Empate: menor tempo.
const perfis = require('./perfis');
const auth = require('./auth');

const loja = perfis.criarLoja('activemind', () => ({ survival: {}, avaliacao: {}, cursos: [], vistos: {} }));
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

// Ranking completo de um modo (já ordenado). Só quem está ativo e não é cliente entra na disputa.
function montarRanking(d, modo, pessoas, usuario) {
  const nomeDe = login => pessoas.find(p => k(p.usuario) === k(login));
  return Object.entries(d[modo] || {})
    .map(([login, v]) => ({ login, valor: Number(v.melhor) || 0, segundos: Number(v.segundos) || 0, pessoa: nomeDe(login) }))
    .filter(x => x.pessoa && x.valor > 0)
    .sort((a, b) => b.valor - a.valor || a.segundos - b.segundos || String(a.pessoa.nome).localeCompare(String(b.pessoa.nome), 'pt-BR'))
    .map((x, i) => ({ posicao: i + 1, login: x.login, nome: x.pessoa.nome || x.pessoa.usuario, cargo: x.pessoa.nivel || '', valor: x.valor, segundos: x.segundos, eu: k(x.login) === k(usuario.usuario) }));
}
const publico = r => r;   // o login segue junto: a tela usa para buscar a foto (o índice de fotos já é aberto a todos)

async function painel(usuario) {
  const d = await lerLimpo();
  const pessoas = (await auth.listarPublico()).filter(u => u.ativo !== false && u.nivel !== 'cliente');
  const rs = montarRanking(d, 'survival', pessoas, usuario), ra = montarRanking(d, 'avaliacao', pessoas, usuario);
  const jogaram = new Set([...Object.keys(d.survival || {}), ...Object.keys(d.avaliacao || {})]);
  const meu = (r, modo) => { const x = r.find(y => y.eu); return { melhor: Number(d[modo]?.[k(usuario.usuario)]?.melhor) || 0, posicao: x ? x.posicao : null }; };
  return { ranking: rs.slice(0, 10).map(publico), rankingAvaliacao: ra.slice(0, 10).map(publico),
    meus: { survival: meu(rs, 'survival'), avaliacao: meu(ra, 'avaliacao') }, participantes: jogaram.size,
    hoje: hojeBR(), cursos: [...(d.cursos || [])].sort((a, b) => String(b.publicadoEm).localeCompare(String(a.publicadoEm))), podePublicar: podePublicar(usuario) };
}

// Grava o resultado de uma partida do Game. Só vale o melhor de cada modo. Confere se os números são possíveis.
const PESO_NIVEL = { facil: 10, medio: 15, dificil: 20 };
const MAX_PERGUNTAS = 5000;   // o Survival percorre o banco inteiro (hoje ~1000 perguntas); o limite antigo de 500 recusava toda partida
const PTS_MIN = 10, PTS_MAX = 25;   // pontos por acerto no Survival: 10/15/20 + bônus de velocidade (até 5)
async function pontuar(dados, usuario) {
  const modo = dados.modo === 'avaliacao' ? 'avaliacao' : dados.modo === 'survival' ? 'survival' : '';
  if (!modo) throw new Error('Modo do game desconhecido.');
  const inteiro = (v, max) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > max) throw new Error('Resultado do game inválido.'); return n; };
  const total = inteiro(dados.total, MAX_PERGUNTAS), acertos = inteiro(dados.acertos, total), segundos = inteiro(dados.segundos, 86400);
  if (total < 1) throw new Error('Resultado do game inválido.');
  let valor;
  if (modo === 'survival') {
    valor = inteiro(dados.valor, MAX_PERGUNTAS * PTS_MAX);
    if (valor < acertos * PTS_MIN || valor > acertos * PTS_MAX) throw new Error('Pontuação incompatível com os acertos.');
  } else {
    if (total < 5) throw new Error('Avaliação curta demais para entrar no ranking.');
    // Nota calculada aqui, não vem do aparelho: soma dos pontos das respostas certas (fácil 10, médio 15, difícil 20)
    // dividida pelo máximo possível da prova, de 0 a 10 com duas casas (ex.: 9,35)
    const pn = dados.porNivel;
    if (pn && typeof pn === 'object') {
      let pts = 0, max = 0, ac = 0, tt = 0;
      for (const [n, peso] of Object.entries(PESO_NIVEL)) {
        const par = Array.isArray(pn[n]) ? pn[n] : [0, 0], t = inteiro(par[1], MAX_PERGUNTAS), a = inteiro(par[0], t);
        pts += a * peso; max += t * peso; ac += a; tt += t;
      }
      if (ac !== acertos || tt !== total || max < 1) throw new Error('Resultado do game inválido.');
      valor = Math.round(pts / max * 1000) / 100;
    } else valor = Math.round(acertos / total * 1000) / 100;      // aparelho antigo, sem os níveis
  }
  if (acertos > 0 && segundos < acertos) throw new Error('Tempo incompatível com os acertos.');
  const login = k(usuario.usuario);
  const r = await loja.alterar(d => {
    d[modo] = d[modo] || {}; const ant = d[modo][login];
    const melhor = !ant || valor > ant.melhor || (valor === ant.melhor && segundos < ant.segundos);
    d[modo][login] = { melhor: melhor ? valor : ant.melhor, segundos: melhor ? segundos : ant.segundos, quando: melhor ? new Date().toISOString() : ant.quando, partidas: ((ant && ant.partidas) || 0) + 1 };
    return melhor && valor > 0;
  });
  const pessoas = (await auth.listarPublico()).filter(u => u.ativo !== false && u.nivel !== 'cliente');
  const rank = montarRanking(await loja.ler(), modo, pessoas, usuario);
  const eu = rank.find(x => x.eu);
  console.log(`[CTA] Active Mind game: ${usuario.usuario} ${modo} ${valor}`);
  return { ok: true, modo, valor, posicao: eu ? eu.posicao : null, melhor: eu ? eu.valor : valor, novoRecorde: !!r };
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
  if (a === 'pontuar') return pontuar(dados, usuario);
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

// Lançamentos manuais pedidos pelo dono (partida que não foi salva por erro do servidor). Cada um roda uma única vez
// e só vale se superar o recorde que a pessoa já tiver. Acertos e tempo não são conhecidos: ficam marcados como manual.
const LANCAMENTOS = [
  { chave: 'survival-lucas_f-71-2026-12-21', modo: 'survival', login: 'lucas_f', valor: 71 },
];
async function aplicarLancamentos() {
  for (const l of LANCAMENTOS) {
    const r = await loja.alterar(d => {
      d.lancados = d.lancados || {};
      if (d.lancados[l.chave]) return null;
      d.lancados[l.chave] = new Date().toISOString();
      d[l.modo] = d[l.modo] || {}; const ant = d[l.modo][l.login];
      if (ant && Number(ant.melhor) >= l.valor) return 'ja-tinha';
      d[l.modo][l.login] = { melhor: l.valor, segundos: 86400, quando: new Date().toISOString(), partidas: ((ant && ant.partidas) || 0) + 1, manual: true };
      return 'lancado';
    });
    if (r) console.log(`[CTA] Active Mind: lançamento ${l.chave} → ${r}`);
  }
}

module.exports = { painel, alerta, acao, loja, aplicarLancamentos };
