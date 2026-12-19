// TST (Treinamentos de Segurança do Trabalho): cursos EAD, avaliação final corrigida AQUI e certificado.
// Dados: prog[login][curso] = andamento (retoma de onde parou) · tentativas[] = histórico da avaliação · cert[login:curso] = conclusão.
// Moderador do módulo: quem tem a permissão "tst-moderador" no cadastro (só o CTA Administrador concede), ou o próprio administrador.
const crypto = require('crypto');
const perfis = require('./perfis');
const auth = require('./auth');
const avisos = require('./avisos');

const CURSOS = { nr6: require('../tst/nr6') };
const loja = perfis.criarLoja('tst', () => ({ prog: {}, tentativas: [], cert: {}, lib: {} }));
const k = s => String(s || '').toLowerCase();
const erro = (msg, status = 400) => { const e = new Error(msg); e.status = status; return e; };
const ehModerador = u => u.papel === 'admin' || u.nivel === 'admin' || (u.modulos || []).includes('*') || (u.modulos || []).includes('tst-moderador');
// O que cada pessoa vê no TST (o CTA Administrador marca no cadastro): treinamentos, meus certificados, dashboard de todos,
// relatórios/certificados de todos e liberar cursos. Moderador tem tudo. Cadastro antigo (sem nenhuma marca) vê treinamentos e certificados.
const SUBS = ['treinamentos', 'certificados', 'dashboard', 'relatorios', 'liberar'];
function permissoes(u) {
  const m = u.modulos || [];
  if (ehModerador(u)) return { treinamentos: true, certificados: true, dashboard: true, relatorios: true, liberar: true, moderador: true };
  const definidas = SUBS.some(x => m.includes('tst-' + x));
  return { ...Object.fromEntries(SUBS.map(x => [x, definidas ? m.includes('tst-' + x) : (x === 'treinamentos' || x === 'certificados')])), moderador: false };
}
// Liberação de cursos: sem lista (padrão) todos que têm o módulo veem o curso; com "somente selecionados", só quem o moderador marcou.
const regra = (d, c) => (d.lib || {})[c.id] || { restrito: false, usuarios: {} };
// o moderador do TST sempre pode abrir o curso (para conferir), mesmo quando ele está liberado só para algumas pessoas
const liberadoPara = (d, c, u) => ehModerador(u) || !regra(d, c).restrito || !!regra(d, c).usuarios[k(u.usuario)];
const semAcesso = () => erro('Este treinamento não está liberado para você. Fale com o moderador do TST.', 403);
const curso = id => CURSOS[String(id || '')] || (() => { throw erro('Treinamento não encontrado.', 404); })();
const publicoCurso = c => ({ id: c.id, titulo: c.titulo, subtitulo: c.subtitulo, empresa: c.empresa, cargaMin: c.cargaMin, notaMinima: c.notaMinima, modulos: c.modulos, totalPerguntas: c.prova.length });
const agora = () => new Date().toISOString();

function novoProg() { return { inicio: agora(), atualizado: 0, modulo: 1, aba: 'teoria', feitos: [], tempo: 0, prova: null, concluidoEm: null, codigo: '', pct: null }; }
const pctDe = (acertos, total) => Math.round(acertos * 100 / total);
const codigoDe = (login, cursoId, em) => `TST-${cursoId.toUpperCase()}-${crypto.createHash('sha256').update(`${k(login)}|${cursoId}|${em}`).digest('hex').slice(0, 8).toUpperCase()}`;

// Estado da pessoa no curso: não iniciado, em andamento, reprovado (precisa refazer) ou concluído
function estadoDe(c, p, tent) {
  if (!p) return 'nao-iniciado';
  if (p.concluidoEm) return 'concluido';
  const ult = tent[tent.length - 1];
  if (ult && !ult.aprovado && (!p.prova || p.prova.respostas.length >= c.prova.length)) return 'reprovado';
  return 'andamento';
}
const resumo = (c, p, tent) => ({
  estado: estadoDe(c, p, tent), modulosFeitos: p ? p.feitos.length : 0, totalModulos: c.modulos.length,
  progresso: p ? Math.round((p.feitos.length + (p.concluidoEm ? 1 : 0)) * 100 / (c.modulos.length + 1)) : 0,
  aproveitamento: tent.length ? Math.max(...tent.map(t => t.pct)) : null, ultimaNota: tent.length ? tent[tent.length - 1].pct : null,
  tentativas: tent.length, iniciou: p ? p.inicio : null, concluiu: p ? p.concluidoEm : null, codigo: p ? p.codigo : '', tempo: p ? p.tempo : 0,
});
const tentDe = (d, login, cursoId) => (d.tentativas || []).filter(t => t.login === k(login) && t.curso === cursoId);

// Andamento da própria pessoa (para o player retomar de onde parou). Nunca devolve o gabarito.
function andamento(d, usuario, c) {
  const login = k(usuario.usuario), p = (d.prog[login] || {})[c.id] || null, tent = tentDe(d, login, c.id);
  const prova = p && p.prova ? { respondidas: p.prova.respostas.map((r, q) => ({ q, i: r.i, ok: r.ok, certa: c.prova[q].c, e: c.prova[q].e })), acertos: p.prova.respostas.filter(r => r.ok).length } : null;
  return { curso: publicoCurso(c), nome: usuario.nome || usuario.usuario, andamento: p ? { modulo: p.modulo, aba: p.aba, feitos: p.feitos, tempo: p.tempo, atualizado: p.atualizado } : null,
    prova, resumo: resumo(c, p, tent), tentativas: tent.map(({ login: _l, ...t }) => t) };
}

const elegiveis = async () => (await auth.listarPublico()).filter(u => u.ativo !== false && u.nivel !== 'cliente');
// Quem aparece no dashboard: sem restrição, quem tem o módulo; com restrição, quem foi liberado (ou já tinha começado).
async function pessoas(d, c) {
  const r = regra(d, c);
  return (await elegiveis()).filter(u => r.restrito ? !!r.usuarios[k(u.usuario)] : ((u.modulos || []).includes('*') || (u.modulos || []).includes('tst')));
}
// Quem recebe o aviso de conclusão: só os moderadores do TST (marca "tst-moderador"); sem nenhum, o administrador
async function moderadores() {
  const todos = (await auth.listarPublico()).filter(u => u.ativo !== false);
  const marcados = todos.filter(u => (u.modulos || []).includes('tst-moderador'));
  return (marcados.length ? marcados : todos.filter(u => u.nivel === 'admin')).map(u => u.usuario);
}
const rotulo = u => perfis.ROTULO[u.nivel] || u.nivel || '';

async function linhasModerador(d, c) {
  return (await pessoas(d, c)).map(u => {
    const login = k(u.usuario), p = (d.prog[login] || {})[c.id] || null, r = resumo(c, p, tentDe(d, login, c.id));
    return { login: u.usuario, nome: u.nome || u.usuario, funcao: rotulo(u), ...r };
  });
}

async function consultar(q, usuario) {
  const d = await loja.ler(), P = permissoes(usuario), visao = String(q.visao || '');
  if (visao === 'liberacao') {
    if (!P.liberar) throw erro('Você não tem permissão para liberar cursos.', 403);
    const c = curso(q.curso || 'nr6'), r = regra(d, c);
    const pessoas = (await elegiveis()).map(u => { const login = k(u.usuario), p = (d.prog[login] || {})[c.id] || null;
      return { login: u.usuario, nome: u.nome || u.usuario, funcao: rotulo(u), liberado: !!r.usuarios[login], temModulo: (u.modulos || []).includes('*') || (u.modulos || []).includes('tst'), estado: estadoDe(c, p, tentDe(d, login, c.id)) }; })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return { curso: publicoCurso(c), restrito: !!r.restrito, atualizadoEm: r.atualizadoEm || null, atualizadoPor: r.atualizadoPor || '', pessoas };
  }
  if (visao === 'moderador' || visao === 'usuario' || visao === 'certificado') {
    const c = curso(q.curso || 'nr6');
    const alvo = k(q.login || usuario.usuario), meu = alvo === k(usuario.usuario);
    if (visao === 'moderador' && !P.dashboard) throw erro('Você não tem permissão para ver o dashboard do TST.', 403);
    if (visao === 'usuario' && !P.relatorios) throw erro('Você não tem permissão para ver os relatórios do TST.', 403);
    if (visao === 'certificado' && (meu ? !(P.certificados || P.treinamentos) : !P.relatorios)) throw erro('Você não tem permissão para ver este certificado.', 403);
    if (visao === 'moderador') {
      const linhas = await linhasModerador(d, c);
      const kpi = { pessoas: linhas.length, concluidos: linhas.filter(l => l.estado === 'concluido').length, andamento: linhas.filter(l => l.estado === 'andamento').length,
        reprovados: linhas.filter(l => l.estado === 'reprovado').length, naoIniciados: linhas.filter(l => l.estado === 'nao-iniciado').length };
      const notas = linhas.filter(l => l.estado === 'concluido').map(l => l.aproveitamento);
      kpi.media = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length) : null;
      return { curso: publicoCurso(c), kpi, linhas, restrito: !!regra(d, c).restrito };
    }
    const pessoa = (await auth.listarPublico()).find(u => k(u.usuario) === alvo);
    if (!pessoa) throw erro('Usuário não encontrado.', 404);
    const p = (d.prog[alvo] || {})[c.id] || null, tent = tentDe(d, alvo, c.id);
    if (visao === 'usuario') return { curso: publicoCurso(c), pessoa: { login: pessoa.usuario, nome: pessoa.nome || pessoa.usuario, funcao: rotulo(pessoa) }, resumo: resumo(c, p, tent),
      tentativas: tent.map(({ login: _l, ...t }) => t), modulos: c.modulos.map((nome, i) => ({ n: i + 1, nome, feito: !!p && p.feitos.includes(i + 1) })) };
    if (!p || !p.concluidoEm) throw erro('Esta pessoa ainda não concluiu o treinamento.', 404);
    const ap = tent.find(t => t.aprovado) || tent[tent.length - 1];
    return { curso: publicoCurso(c), nome: pessoa.nome || pessoa.usuario, funcao: rotulo(pessoa), pct: p.pct, acertos: ap ? ap.acertos : null, total: ap ? ap.total : c.prova.length, em: p.concluidoEm, codigo: p.codigo };
  }
  const id = String(q.curso || '');
  if (id) { const c = curso(id); if (!P.treinamentos) throw erro('Você não tem permissão para fazer treinamentos.', 403); if (!liberadoPara(d, c, usuario)) throw semAcesso(); return andamento(d, usuario, c); }
  // lista: treinamentos liberados para a pessoa; quem só tem "Meus certificados" vê apenas os concluídos
  const meus = Object.values(CURSOS).map(c => { const login = k(usuario.usuario), p = (d.prog[login] || {})[c.id] || null; return { ...publicoCurso(c), ...resumo(c, p, tentDe(d, login, c.id)) }; })
    .filter(c => (P.treinamentos && liberadoPara(d, CURSOS[c.id], usuario)) || (P.certificados && c.estado === 'concluido'));
  return { cursos: meus, moderador: P.moderador, perm: P };
}

// Moderador libera o curso: todos com acesso ao módulo, ou só as pessoas marcadas. Quem é marcado ganha o módulo TST automaticamente.
async function liberarCurso(dados, c, usuario) {
  if (!permissoes(usuario).liberar) throw erro('Você não tem permissão para liberar cursos.', 403);
  const restrito = !!dados.restrito;
  const validos = new Map((await elegiveis()).map(u => [k(u.usuario), u]));
  const marcados = [...new Set((Array.isArray(dados.usuarios) ? dados.usuarios : []).map(k))].filter(l => validos.has(l)).slice(0, 2000);
  const novos = []; let mantidos = 0;
  await loja.alterar(d => {
    d.lib = d.lib || {};
    const ant = d.lib[c.id], ja = (ant && ant.usuarios) || {}, mapa = {};
    for (const l of marcados) { mapa[l] = ja[l] || { por: usuario.usuario, em: agora() }; if (!ja[l]) novos.push(l); }
    // ao passar de "todos" para "somente selecionados", quem já começou o curso não perde o acesso no meio
    if (restrito && !(ant && ant.restrito)) for (const l of Object.keys(d.prog || {})) if ((d.prog[l] || {})[c.id] && !mapa[l] && validos.has(l)) { mapa[l] = { por: '(já tinha começado)', em: agora() }; mantidos++; }
    d.lib[c.id] = { restrito, usuarios: mapa, atualizadoPor: usuario.usuario, atualizadoEm: agora() };
  });
  let acessos = 0;
  if (restrito) for (const l of marcados) {
    const u = validos.get(l), m = u.modulos || [], add = [];
    if (!m.includes('*') && !m.includes('tst')) add.push('tst');
    if (!m.includes('*') && SUBS.some(x => m.includes('tst-' + x)) && !m.includes('tst-treinamentos') && !m.includes('tst-moderador')) add.push('tst-treinamentos');
    if (add.length && await auth.acrescentarModulos(u.usuario, add)) acessos++;
  }
  if (restrito && novos.length) await avisos.notificar('tst', { titulo: `Treinamento liberado: ${c.titulo}`, texto: `${usuario.nome || usuario.usuario} liberou este treinamento para você. Abra o CTA TST, aba Treinamentos, e faça no seu ritmo (${c.cargaMin} min). Nota mínima ${c.notaMinima}%.`, para: novos, de: usuario }).catch(() => {});
  return { ok: true, restrito, liberados: marcados.length, novos: novos.length, mantidos, acessosCriados: acessos };
}

async function acao(dados, usuario) {
  const a = String(dados.acao || ''), c = curso(dados.curso || 'nr6'), login = k(usuario.usuario);
  if (a === 'liberar') return liberarCurso(dados, c, usuario);
  { const P = permissoes(usuario); if (!P.treinamentos) throw erro('Você não tem permissão para fazer treinamentos.', 403); if (!liberadoPara(await loja.ler(), c, usuario)) throw semAcesso(); }
  const minha = d => ((d.prog[login] = d.prog[login] || {})[c.id] = (d.prog[login][c.id] || novoProg()));
  if (a === 'salvar') {
    const modulo = Math.min(Math.max(parseInt(dados.modulo, 10) || 1, 1), c.modulos.length + 1);
    const aba = String(dados.aba || 'teoria').replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'teoria';
    const feitos = (Array.isArray(dados.feitos) ? dados.feitos : []).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= c.modulos.length);
    const quando = Math.min(Number(dados.quando) || 0, Date.now() + 60000), tempo = Math.min(Math.max(Math.round(Number(dados.tempo) || 0), 0), 86400 * 3);
    await loja.alterar(d => {
      const p = minha(d);
      p.feitos = [...new Set([...p.feitos, ...feitos])].sort((x, y) => x - y);   // só acrescenta (nunca desfaz módulo concluído)
      p.tempo = Math.max(p.tempo || 0, tempo);
      if (quando >= (p.atualizado || 0) && !p.concluidoEm) { p.modulo = modulo; p.aba = aba; p.atualizado = quando; }
    });
    return { ok: true };
  }
  if (a === 'prova-iniciar') {
    const r = await loja.alterar(d => {
      const p = minha(d);
      if (p.concluidoEm) return { concluido: true };
      if (c.modulos.some((_, i) => !p.feitos.includes(i + 1))) throw erro('Conclua os 5 módulos antes da avaliação final.', 409);
      if (!p.prova || p.prova.respostas.length >= c.prova.length) p.prova = { inicio: agora(), respostas: [] };
      return {};
    });
    const d = await loja.ler();
    return { ...andamento(d, usuario, c), perguntas: c.prova.map(x => ({ q: x.q, o: x.o })), ...(r || {}) };
  }
  if (a === 'responder') {
    const q = parseInt(dados.q, 10), i = parseInt(dados.i, 10);
    if (!Number.isInteger(q) || q < 0 || q >= c.prova.length || !Number.isInteger(i) || i < 0 || i >= c.prova[q].o.length) throw erro('Resposta inválida.');
    let concluiu = false;
    const saidaR = await loja.alterar(d => {
      const p = minha(d);
      if (!p.prova || p.concluidoEm) throw erro('Inicie a avaliação final.', 409);
      const rs = p.prova.respostas, item = c.prova[q];
      if (q > rs.length) throw erro('Responda na ordem das perguntas.', 409);
      if (!rs[q]) rs[q] = { i, ok: i === item.c, em: agora() };     // a primeira resposta vale (reenvio depois de queda de internet é inofensivo)
      const x = rs[q], saida = { q, ok: x.ok, certa: item.c, e: item.e, respondidas: rs.length, total: c.prova.length };
      if (rs.length === c.prova.length && !p.prova.fim) {
        const acertos = rs.filter(r => r.ok).length, pct = pctDe(acertos, c.prova.length), aprovado = pct >= c.notaMinima, em = agora();
        p.prova.fim = em;
        (d.tentativas = d.tentativas || []).push({ login, curso: c.id, em, acertos, total: c.prova.length, pct, aprovado, segundos: Math.max(1, Math.round((Date.parse(em) - Date.parse(p.prova.inicio)) / 1000)) });
        if (aprovado) { concluiu = true; p.concluidoEm = em; p.pct = pct; p.codigo = codigoDe(login, c.id, em); d.cert[`${login}:${c.id}`] = { codigo: p.codigo, em, pct }; }
        else p.prova = { ...p.prova, falhou: true };
      }
      if (rs.length === c.prova.length) {
        const ult = (d.tentativas || []).filter(t => t.login === login && t.curso === c.id).pop();
        saida.resultado = { acertos: ult.acertos, total: ult.total, pct: ult.pct, aprovado: ult.aprovado, notaMinima: c.notaMinima, codigo: p.codigo || '', em: ult.em };
      }
      return saida;
    });
    if (concluiu) {
      const r = saidaR.resultado || {};
      avisos.notificar('tst', { titulo: `${usuario.nome || usuario.usuario} concluiu: ${c.titulo}`, texto: `Aproveitamento ${r.pct}% (${r.acertos}/${r.total}). Veja no Dashboard do CTA TST e baixe o certificado.`, para: await moderadores(), de: usuario }).catch(() => {});
    }
    return saidaR;
  }
  throw erro('Ação desconhecida.');
}

module.exports = { consultar, acao, ehModerador, permissoes, CURSOS };
