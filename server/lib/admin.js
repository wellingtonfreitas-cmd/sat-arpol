// CTA ADMIN: caixa de mensagens para os administradores (pedidos de acesso, pedidos de senha, recados)
// e Anotações de trabalho (melhorias do CTA). Só quem é CTA Administrador vê.
// O "moderador" (controle do desenvolvedor) não aparece para ninguém: só libera ações extras de curadoria.
const crypto = require('crypto');
const perfis = require('./perfis');
const auth = require('./auth');
const matriz = require('./matriz');

const loja = perfis.criarLoja('cta-admin', () => ({ mensagens: [], notas: [] }));
const k = s => String(s || '').toLowerCase();
const sa = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const limpo = (v, n) => String(v || '').replace(/[ \t]+/g, ' ').trim().slice(0, n);
const ehAdmin = u => u && u.nivel === 'admin';
// moderador: CTA_MODERADOR (login) no servidor; sem a variável, o login "Administrador" (ou o administrador de nome "Wellington")
const ehModerador = u => ehAdmin(u) && (process.env.CTA_MODERADOR ? k(u.usuario) === k(process.env.CTA_MODERADOR) : (k(u.usuario) === 'administrador' || /^wellington\b/.test(sa(u.nome))));
const quem = u => ({ usuario: u.usuario, nome: u.nome || u.usuario, nivel: u.nivel });
const erro = (m, status = 400) => Object.assign(new Error(m), { status });

async function enviarMensagem({ tipo = 'mensagem', de, modulo = '', moduloNome = '', texto = '' }) {
  let nova = null;
  await loja.alterar(d => {
    d.mensagens = d.mensagens || [];
    // pedido de acesso repetido (mesma pessoa e módulo, ainda sem resposta) não duplica
    if (tipo === 'acesso' && d.mensagens.some(m => m.tipo === 'acesso' && m.status !== 'resolvida' && k(m.de.usuario) === k(de.usuario) && m.modulo === modulo)) return;
    nova = { id: crypto.randomUUID(), tipo, de, modulo, moduloNome: limpo(moduloNome, 80), texto: limpo(texto, 1500), criadoEm: new Date().toISOString(), status: 'nova' };
    d.mensagens.unshift(nova);
    d.mensagens = d.mensagens.slice(0, 1000);
  });
  return nova;
}
async function pedirAcesso(dados, u) {
  const modulo = limpo(dados.modulo, 60), moduloNome = limpo(dados.nome || dados.modulo, 80);
  if (!modulo) throw erro('Informe o módulo.');
  const m = await enviarMensagem({ tipo: 'acesso', de: quem(u), modulo, moduloNome, texto: dados.texto });
  return { ok: true, repetido: !m };
}
async function meuPedido(modulo, u) {
  const l = ((await loja.ler()).mensagens || []).filter(m => m.tipo === 'acesso' && m.modulo === modulo && k(m.de.usuario) === k(u.usuario));
  const m = l[0]; if (!m) return { pedido: null };
  return { pedido: { status: m.status, decisao: m.decisao || '', resposta: m.resposta || '', em: m.resolvidoEm || m.criadoEm } };
}
async function caixa(u) {
  if (!ehAdmin(u)) throw erro('Só o CTA Administrador acessa o CTA ADMIN.', 403);
  const d = await loja.ler(), mod = ehModerador(u);
  let ligadas = {}, pessoas = [];
  try { ligadas = await matriz.lerLigadas(); } catch (e) { console.warn('[CTA ADMIN] matriz indisponível:', e.message); }
  try {
    const lista = await auth.listarPublico();
    pessoas = lista.filter(p => !p.excluido && auth.abasTeam(p).includes('matriz'))
      .map(p => ({ usuario: p.usuario, nome: p.nome || p.usuario, nivel: perfis.ROTULO[p.nivel] || p.nivel })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  } catch { /* sem lista: o cronograma só não oferece responsáveis */ }
  return { mensagens: d.mensagens || [], podeModerar: mod, pessoas, novas: (d.mensagens || []).filter(m => m.status === 'nova').length,
    notas: (d.notas || []).map(n => ({ ...n, minha: k(n.autor.usuario) === k(u.usuario), matriz: ligadas[n.id] || null })) };
}
async function resumo(u) {
  if (!ehAdmin(u)) return { novas: 0 };
  const d = await loja.ler();
  return { novas: (d.mensagens || []).filter(m => m.status === 'nova').length };
}
async function acaoMensagem(dados, u) {
  if (!ehAdmin(u)) throw erro('Só o CTA Administrador.', 403);
  const a = String(dados.acao || '');
  // pedido de acesso: autorizar (libera o módulo no cadastro da pessoa) ou negar (com motivo opcional)
  if (a === 'autorizar' || a === 'negar') {
    const m = ((await loja.ler()).mensagens || []).find(x => x.id === dados.id);
    if (!m || m.tipo !== 'acesso') throw erro('Pedido de acesso não encontrado.');
    if (a === 'autorizar') {
      const auth = require('./auth');
      const alvo = (await auth.listarPublico()).find(x => k(x.usuario) === k(m.de.usuario));
      if (!alvo) throw erro('Cadastro de quem pediu não encontrado.');
      const atuais = (alvo.modulos || []).filter(x => x !== '*');
      const novos = [...new Set([...atuais, m.modulo, ...(m.modulo === 'hub' ? ['hub-geral'] : [])])];
      if (!(alvo.modulos || []).includes('*')) await auth.gerenciar({ acao: 'modulos', usuario: alvo.usuario, modulos: novos }, u);
    }
    await loja.alterar(d => {
      const x = (d.mensagens || []).find(y => y.id === m.id); if (!x) return;
      x.status = 'resolvida'; x.decisao = a === 'autorizar' ? 'autorizado' : 'negado';
      x.resolvidoPor = u.nome || u.usuario; x.resolvidoEm = new Date().toISOString(); x.resposta = limpo(dados.resposta, 500);
    });
    console.log(`[CTA] pedido de acesso de ${m.de.usuario} ao ${m.moduloNome || m.modulo}: ${a === 'autorizar' ? 'AUTORIZADO' : 'NEGADO'} por ${u.usuario}`);
    return { ok: true };
  }
  await loja.alterar(d => {
    const m = (d.mensagens || []).find(x => x.id === dados.id); if (!m) throw erro('Mensagem não encontrada.');
    if (a === 'lida') { if (m.status === 'nova') m.status = 'lida'; }
    else if (a === 'resolver') { m.status = 'resolvida'; m.resolvidoPor = u.nome || u.usuario; m.resolvidoEm = new Date().toISOString(); m.resposta = limpo(dados.resposta, 500); }
    else if (a === 'reabrir') { m.status = 'lida'; delete m.resolvidoPor; delete m.resolvidoEm; }
    else if (a === 'apagar') d.mensagens = d.mensagens.filter(x => x.id !== m.id);
    else throw erro('Ação desconhecida.');
  });
  return { ok: true };
}
async function acaoNota(dados, u) {
  if (!ehAdmin(u)) throw erro('Só o CTA Administrador.', 403);
  const a = String(dados.acao || ''), mod = ehModerador(u);
  let saida = { ok: true };
  await loja.alterar(d => {
    d.notas = d.notas || [];
    const achar = () => { const n = d.notas.find(x => x.id === dados.id); if (!n) throw erro('Anotação não encontrada.'); return n; };
    const dono = n => k(n.autor.usuario) === k(u.usuario);
    if (a === 'criar') {
      const texto = limpo(dados.texto, 3000); if (texto.length < 3) throw erro('Escreva a anotação.');
      const n = { id: crypto.randomUUID(), titulo: limpo(dados.titulo, 120), texto, area: limpo(dados.area, 60), autor: quem(u), criadoEm: new Date().toISOString(), status: 'aberta' };
      d.notas.unshift(n); saida.nota = n;
    } else if (a === 'editar') {
      const n = achar(); if (!dono(n) && !mod) throw erro('Só quem escreveu pode editar esta anotação.');
      n.titulo = limpo(dados.titulo, 120); n.texto = limpo(dados.texto, 3000); n.area = limpo(dados.area, 60); n.editadoEm = new Date().toISOString();
    } else if (a === 'apagar') {
      const n = achar(); if (!dono(n) && !mod) throw erro('Só quem escreveu pode excluir esta anotação.');
      d.notas = d.notas.filter(x => x.id !== n.id); saida.excluida = n;
    } else if (a === 'feita' || a === 'reabrir') {
      const n = achar(); if (!dono(n) && !mod && !(n.crono && k(n.crono.resp) === k(u.usuario))) throw erro('Só quem escreveu ou o responsável no cronograma pode mudar a situação desta anotação.');
      n.status = a === 'feita' ? 'feita' : 'aberta'; if (a === 'feita') { n.feitaEm = new Date().toISOString(); n.feitaPor = u.nome || u.usuario; } else { delete n.feitaEm; delete n.feitaPor; }
      saida.sincronizar = n;
    } else if (a === 'agendar' || a === 'desagendar' || a === 'matriz') {
      const n = achar(); saida.nota = n; saida.ligar = a;
    } else if (a === 'comentar') {
      const n = achar(), texto = limpo(dados.texto, 1000); if (!texto) throw erro('Escreva o comentário.');
      n.comentarios = [...(n.comentarios || []), { autor: quem(u), texto, em: new Date().toISOString() }].slice(-50);
    } else throw erro('Ação desconhecida.');
  });
  // ---------- Cronograma anual × Matriz de Eisenhower ----------
  if (saida.ligar) { await ligarCronograma(saida.ligar, saida.nota, dados, u); return { ok: true }; }
  if (saida.sincronizar) {
    const n = saida.sincronizar, resp = n.crono && n.crono.resp;
    if (resp) await matriz.marcarLigada(resp, n.id, n.status === 'feita').catch(e => console.warn('[CTA ADMIN] matriz:', e.message));
    for (const x of n.matrizDe || []) if (k(x) !== k(resp)) await matriz.marcarLigada(x, n.id, n.status === 'feita').catch(() => {});
  }
  if (saida.excluida) for (const x of new Set([...(saida.excluida.matrizDe || []), saida.excluida.crono?.resp].filter(Boolean)))
    await matriz.soltarLigada(x, saida.excluida.id, 'A anotação de trabalho ligada a esta tarefa foi excluída do CTA ADMIN.').catch(() => {});
  delete saida.sincronizar; delete saida.excluida;
  return saida;
}
const dataISO = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
// fim do dia (horário de Brasília) para o prazo da tarefa na matriz
const prazoDe = dia => new Date(dia + 'T18:00:00-03:00').toISOString();
const diaDe = iso => iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) : '';
async function ligarCronograma(a, n, dados, u) {
  const textoTarefa = `${n.texto}\n\n(Anotação de trabalho de ${n.autor?.nome || ''}${n.area ? ' · ' + n.area : ''} · Cronograma anual do CTA ADMIN)`.slice(0, 1000);
  if (a === 'desagendar') {
    if (n.crono?.resp) await matriz.soltarLigada(n.crono.resp, n.id, 'A anotação saiu do Cronograma anual: a tarefa continua aqui, mas não está mais ligada.');
    await loja.alterar(d => { const x = (d.notas || []).find(y => y.id === n.id); if (x) { delete x.crono; x.matrizDe = (x.matrizDe || []).filter(p => k(p) !== k(n.crono?.resp)); } });
    return;
  }
  if (a === 'matriz') {
    // "Enviar para a minha matriz": tarefa ligada na matriz de quem clicou, com o prazo do quadro escolhido
    const quando = dados.quando ? new Date(dados.quando) : null; if (!quando || isNaN(quando)) throw erro('Escolha o quadro da matriz.');
    if (!auth.abasTeam(u).includes('matriz')) throw erro('A Matriz de Eisenhower não está liberada no seu cadastro.');
    await matriz.gravarLigada(u.usuario, n.id, { titulo: n.titulo || n.texto, texto: textoTarefa, quando: quando.toISOString(), prioridade: dados.prioridade });
    await loja.alterar(d => { const x = (d.notas || []).find(y => y.id === n.id); if (x) x.matrizDe = [...new Set([...(x.matrizDe || []), k(u.usuario)])]; });
    return;
  }
  // agendar: início e fim no ano, responsável e (opcional) tarefa na matriz do responsável com prazo = fim
  const ini = dataISO(dados.ini), fim = dataISO(dados.fim);
  if (!ini || !fim) throw erro('Informe o início e o fim da atividade.');
  if (fim < ini) throw erro('O fim não pode ser antes do início.');
  const resp = limpo(dados.resp, 60), naMatriz = dados.matriz !== false;
  let respNome = '';
  if (resp) {
    const p = (await auth.listarPublico()).find(x => k(x.usuario) === k(resp) && !x.excluido);
    if (!p) throw erro('Responsável não encontrado.');
    if (naMatriz && !auth.abasTeam(p).includes('matriz')) throw erro(`${p.nome || p.usuario} não tem a Matriz de Eisenhower liberada.`);
    respNome = p.nome || p.usuario;
  }
  const antigo = n.crono?.resp;
  if (antigo && (k(antigo) !== k(resp) || !naMatriz)) await matriz.soltarLigada(antigo, n.id, `A atividade do Cronograma anual passou para ${respNome || 'outra pessoa'}.`).catch(() => {});
  if (resp && naMatriz) await matriz.gravarLigada(resp, n.id, { titulo: n.titulo || n.texto, texto: textoTarefa, quando: prazoDe(fim) });
  await loja.alterar(d => {
    const x = (d.notas || []).find(y => y.id === n.id); if (!x) return;
    x.crono = { ini, fim, resp, respNome, matriz: !!(resp && naMatriz), por: u.nome || u.usuario, em: new Date().toISOString() };
    x.matrizDe = (x.matrizDe || []).filter(p => !antigo || k(p) !== k(antigo));
    if (resp && naMatriz) x.matrizDe = [...new Set([...x.matrizDe, k(resp)])];
  });
}
// Mudança feita na matriz (concluir, reabrir, novo prazo, apagar) volta para a anotação e o cronograma
matriz.ganchos.aoMudarLigada = async ({ notaId, acao, tarefa, quem: q }) => {
  await loja.alterar(d => {
    const n = (d.notas || []).find(x => x.id === notaId); if (!n) return;
    const nome = q.nome || q.usuario, agora = new Date().toISOString();
    const comentar = texto => { n.comentarios = [...(n.comentarios || []), { autor: quem(q), texto, em: agora }].slice(-50); };
    if (acao === 'concluir' && n.status !== 'feita') { n.status = 'feita'; n.feitaEm = agora; n.feitaPor = nome; comentar('✅ Concluída na Matriz de Eisenhower.'); }
    else if (acao === 'reabrir' && n.status === 'feita') { n.status = 'aberta'; delete n.feitaEm; delete n.feitaPor; comentar('↩️ Reaberta na Matriz de Eisenhower.'); }
    else if ((acao === 'prazo' || acao === 'editar') && tarefa && n.crono && k(n.crono.resp) === k(q.usuario)) {
      const novo = diaDe(tarefa.quando);
      if (novo && novo !== n.crono.fim) { comentar(`📅 Prazo alterado na matriz: fim passou de ${n.crono.fim.split('-').reverse().join('/')} para ${novo.split('-').reverse().join('/')}.`); n.crono.fim = novo; if (n.crono.ini > novo) n.crono.ini = novo; }
    } else if (acao === 'apagar') {
      n.matrizDe = (n.matrizDe || []).filter(p => k(p) !== k(q.usuario));
      if (n.crono && k(n.crono.resp) === k(q.usuario)) n.crono.matriz = false;
      comentar('🗑️ A tarefa ligada foi excluída da Matriz de Eisenhower.');
    }
  });
};

module.exports = { meuPedido, enviarMensagem, pedirAcesso, caixa, resumo, acaoMensagem, acaoNota, ehModerador };
