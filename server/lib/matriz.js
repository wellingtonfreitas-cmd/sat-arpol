// Matriz de Eisenhower individual (CTA Team): cada pessoa tem a sua lista de tarefas, visível só para ela.
// Acesso: Supervisor ou acima automaticamente; abaixo disso, só se o CTA Administrador liberar no cadastro ("team-matriz").
const crypto = require('crypto');
const perfis = require('./perfis');
const auth = require('./auth');

const loja = perfis.criarLoja('matriz-eisenhower', () => ({ porUsuario: {} }));
const k = s => String(s || '').toLowerCase();
const limpo = (v, n) => String(v || '').replace(/[ \t]+/g, ' ').trim().slice(0, n);
const PRIOR = ['alta', 'media', 'baixa'];
const MAX = 400;
// Ligação com o Cronograma anual do CTA ADMIN: a tarefa guarda notaId; quando muda (concluir, reabrir, prazo,
// apagar), quem se registrou em aoMudarLigada (admin.js) atualiza a anotação. Assim matriz e cronograma andam juntos.
const ganchos = { aoMudarLigada: null };

function exigir(u) {
  if (!auth.abasTeam(u).includes('matriz')) throw Object.assign(new Error('A Matriz de Eisenhower não está liberada no seu cadastro. Peça ao CTA Administrador.'), { status: 403 });
}
const dataOuVazio = v => { if (!v) return ''; const d = new Date(v); if (isNaN(d)) throw new Error('Data inválida.'); return d.toISOString(); };

async function listar(u) {
  exigir(u);
  const d = await loja.ler();
  // observações que os administradores deixaram para esta pessoa (alerta no CTA Team até ela dar ciente)
  let equipe = 0; try { equipe = (await visiveisPara(u, d)).length; } catch { /* sem lista de pessoas: só esconde o botão */ }
  return { tarefas: (d.porUsuario || {})[k(u.usuario)] || [], observacoes: ((d.avisos || {})[k(u.usuario)] || []), visivel: !!(d.visivel || {})[k(u.usuario)], equipe };
}

// ---------- Visualização autorizada pela própria pessoa: superior imediato e quem está acima dele ----------
// Cadeia de superiores (campo "superior" do cadastro), subindo até o topo.
function cadeiaSuperiores(login, lista) {
  const por = new Map(lista.map(p => [k(p.usuario), p])), fora = new Set(), saida = [];
  let atual = por.get(k(login));
  while (atual && atual.superior && !fora.has(k(atual.superior))) { const s = k(atual.superior); fora.add(s); saida.push(s); atual = por.get(s); }
  return saida;
}
async function visiveisPara(u, d, lista) {
  lista = lista || await auth.listarPublico();
  const vis = d.visivel || {};
  return lista.filter(p => !p.excluido && vis[k(p.usuario)] && k(p.usuario) !== k(u.usuario) && auth.abasTeam(p).includes('matriz') && cadeiaSuperiores(p.usuario, lista).includes(k(u.usuario)));
}

// ---------- Administradores: veem a matriz de qualquer pessoa (só leitura) e deixam observações ----------
const ehAdmin = u => u && u.nivel === 'admin';
async function pessoasAdm(u) {
  const d = await loja.ler(), lista = await auth.listarPublico(), adm = ehAdmin(u);
  if (!adm) exigir(u);
  const base = adm ? lista.filter(p => !p.excluido && auth.abasTeam(p).includes('matriz')) : await visiveisPara(u, d, lista);
  return { admin: adm, pessoas: base.map(p => {
    const t = (d.porUsuario || {})[k(p.usuario)] || [];
    return { usuario: p.usuario, nome: p.nome || p.usuario, nivel: perfis.ROTULO[p.nivel] || p.nivel, abertas: t.filter(x => !x.feito).length, concluidas: t.filter(x => x.feito).length,
      observacoesPendentes: ((d.avisos || {})[k(p.usuario)] || []).length, visivel: !!(d.visivel || {})[k(p.usuario)] };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) };
}
async function verAdm(login, u) {
  const d = await loja.ler(), lista = await auth.listarPublico(), p = lista.find(x => k(x.usuario) === k(login));
  if (!p) throw new Error('Pessoa não encontrada.');
  if (!ehAdmin(u)) {
    exigir(u);
    if (!(await visiveisPara(u, d, lista)).some(x => k(x.usuario) === k(login)))
      throw Object.assign(new Error('Essa pessoa não autorizou a visualização da matriz, ou você não está acima dela na hierarquia.'), { status: 403 });
  }
  return { pessoa: { usuario: p.usuario, nome: p.nome || p.usuario, nivel: perfis.ROTULO[p.nivel] || p.nivel }, tarefas: (d.porUsuario || {})[k(p.usuario)] || [] };
}
async function observarAdm({ usuario, id, texto }, u) {
  if (!ehAdmin(u)) throw Object.assign(new Error('Só o CTA Administrador.'), { status: 403 });
  const txt = limpo(texto, 1000); if (txt.length < 2) throw new Error('Escreva a observação.');
  const dono = k(usuario), agora = new Date().toISOString(), de = u.nome || u.usuario;
  await loja.alterar(d => {
    const lista = (d.porUsuario || {})[dono] || [];
    const t = id ? lista.find(x => x.id === id) : null;
    if (id && !t) throw new Error('Tarefa não encontrada.');
    if (t) t.obs = [...(t.obs || []), { em: agora, texto: `👁️ Observação de ${de} (administrador): ${txt}`, adm: true }].slice(-50);
    d.avisos = d.avisos || {};
    d.avisos[dono] = [...(d.avisos[dono] || []), { id: crypto.randomUUID(), tarefaId: t ? t.id : '', titulo: t ? t.titulo : '', texto: txt, de, em: agora }].slice(-100);
  });
  return { ok: true };
}

async function acao(dados, u) {
  exigir(u);
  const a = String(dados.acao || ''), eu = k(u.usuario);
  let saida = { ok: true };
  await loja.alterar(d => {
    d.porUsuario = d.porUsuario || {};
    const lista = d.porUsuario[eu] = d.porUsuario[eu] || [];
    const achar = () => { const t = lista.find(x => x.id === dados.id); if (!t) throw new Error('Tarefa não encontrada.'); return t; };
    if (a === 'criar' || a === 'editar') {
      const titulo = limpo(dados.titulo, 120);
      if (titulo.length < 2) throw new Error('Informe o título da tarefa.');
      const campos = { titulo, texto: limpo(dados.texto, 1000), quando: dataOuVazio(dados.quando), prioridade: PRIOR.includes(dados.prioridade) ? dados.prioridade : 'media' };
      if (a === 'criar') {
        if (lista.length >= MAX) throw new Error(`Limite de ${MAX} tarefas. Exclua as concluídas antigas.`);
        const nova = { id: crypto.randomUUID(), ...campos, feito: false, criadoEm: new Date().toISOString() };
        lista.push(nova); saida.tarefa = nova;
      } else { const t = achar(); if ((t.quando || '') !== campos.quando) delete t.alertas; Object.assign(t, campos); }
    } else if (a === 'prazo') { const t = achar(), q = dataOuVazio(dados.quando); if ((t.quando || '') !== q) delete t.alertas; t.quando = q; }
    else if (a === 'visibilidade') {
      // a própria pessoa autoriza (ou retira) a visualização pelos superiores na hierarquia
      d.visivel = d.visivel || {}; if (dados.ativo) d.visivel[eu] = new Date().toISOString(); else delete d.visivel[eu];
      saida.visivel = !!dados.ativo;
    }
    else if (a === 'ciente-obs') {
      // a pessoa confirma que viu a observação do administrador
      d.avisos = d.avisos || {}; d.avisos[eu] = (d.avisos[eu] || []).filter(x => x.id !== dados.id);
    }
    else if (a === 'ciente') {
      // alerta de prazo (5 dias antes / último dia): só some com o "Ciente", e fica registrado como observação da tarefa
      const t = achar(), tipo = dados.tipo === 'd0' ? 'd0' : 'd5', agora = new Date();
      t.alertas = t.alertas || {};
      if (!t.alertas[tipo]) {
        t.alertas[tipo] = agora.toISOString();
        const br = d => new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
        const hora = agora.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
        const venceu = br(t.quando) !== br(agora) && new Date(t.quando) < agora;
        const txt = tipo === 'd5' ? `🔔 Alerta: prazo em até 5 dias (${br(t.quando)})` : venceu ? `⏰ Alerta: prazo vencido (${br(t.quando)})` : `⏰ Alerta: último dia do prazo (${br(t.quando)})`;
        t.obs = [...(t.obs || []), { em: agora.toISOString(), texto: `${txt} — ciente em ${br(agora)} às ${hora}` }].slice(-50);
      }
    }
    else if (a === 'concluir') { const t = achar(); t.feito = true; t.feitoEm = new Date().toISOString(); }
    else if (a === 'reabrir') { const t = achar(); t.feito = false; delete t.feitoEm; }
    else if (a === 'apagar') { saida.ligada = achar().notaId; d.porUsuario[eu] = lista.filter(x => x.id !== dados.id); }
    else throw new Error('Ação desconhecida.');
    if (a !== 'apagar' && dados.id) { const t = lista.find(x => x.id === dados.id); if (t && t.notaId) saida.ligada = t.notaId; }
  });
  if (saida.ligada && ['concluir', 'reabrir', 'prazo', 'editar', 'apagar'].includes(a) && ganchos.aoMudarLigada) {
    const t = a === 'apagar' ? null : ((await loja.ler()).porUsuario[eu] || []).find(x => x.id === dados.id);
    try { await ganchos.aoMudarLigada({ notaId: saida.ligada, acao: a, tarefa: t, quem: u }); } catch (e) { console.warn('[matriz] cronograma não atualizado:', e.message); }
  }
  delete saida.ligada;
  return saida;
}

// ---------- Usadas pelo Cronograma anual (CTA ADMIN) ----------
// Cria ou atualiza, na matriz de "login", a tarefa ligada à anotação notaId.
async function gravarLigada(login, notaId, { titulo, texto, quando, prioridade }) {
  const dono = k(login); let tarefa;
  await loja.alterar(d => {
    d.porUsuario = d.porUsuario || {};
    const lista = d.porUsuario[dono] = d.porUsuario[dono] || [];
    let t = lista.find(x => x.notaId === notaId);
    const campos = { titulo: limpo(titulo, 120) || 'Anotação de trabalho', texto: limpo(texto, 1000), quando: dataOuVazio(quando) };
    if (prioridade && PRIOR.includes(prioridade)) campos.prioridade = prioridade;
    if (t) { if ((t.quando || '') !== campos.quando) delete t.alertas; Object.assign(t, campos); }
    else {
      if (lista.length >= MAX) throw new Error(`A matriz dessa pessoa chegou ao limite de ${MAX} tarefas.`);
      t = { id: crypto.randomUUID(), prioridade: 'media', ...campos, feito: false, criadoEm: new Date().toISOString(), notaId };
      lista.push(t);
    }
    tarefa = { ...t };
  });
  return tarefa;
}
async function marcarLigada(login, notaId, feito) {
  await loja.alterar(d => {
    const t = ((d.porUsuario || {})[k(login)] || []).find(x => x.notaId === notaId); if (!t || !!t.feito === !!feito) return;
    t.feito = !!feito; if (feito) t.feitoEm = new Date().toISOString(); else delete t.feitoEm;
  });
}
// A anotação foi excluída ou trocou de responsável: a tarefa continua na matriz, só perde a ligação (com registro).
async function soltarLigada(login, notaId, motivo) {
  await loja.alterar(d => {
    const t = ((d.porUsuario || {})[k(login)] || []).find(x => x.notaId === notaId); if (!t) return;
    delete t.notaId; t.obs = [...(t.obs || []), { em: new Date().toISOString(), texto: `📅 ${motivo}` }].slice(-50);
  });
}
async function lerLigadas() {
  const d = await loja.ler(), mapa = {};
  for (const [dono, lista] of Object.entries(d.porUsuario || {})) for (const t of lista || []) if (t.notaId) mapa[t.notaId] = { usuario: dono, id: t.id, quando: t.quando || '', feito: !!t.feito, feitoEm: t.feitoEm || '', prioridade: t.prioridade || 'media' };
  return mapa;
}

module.exports = { listar, acao, pessoasAdm, verAdm, observarAdm, ganchos, gravarLigada, marcarLigada, soltarLigada, lerLigadas };
