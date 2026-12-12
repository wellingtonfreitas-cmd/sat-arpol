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

function exigir(u) {
  if (!auth.abasTeam(u).includes('matriz')) throw Object.assign(new Error('A Matriz de Eisenhower não está liberada no seu cadastro. Peça ao CTA Administrador.'), { status: 403 });
}
const dataOuVazio = v => { if (!v) return ''; const d = new Date(v); if (isNaN(d)) throw new Error('Data inválida.'); return d.toISOString(); };

async function listar(u) {
  exigir(u);
  const d = await loja.ler();
  return { tarefas: (d.porUsuario || {})[k(u.usuario)] || [] };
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
    else if (a === 'apagar') { achar(); d.porUsuario[eu] = lista.filter(x => x.id !== dados.id); }
    else throw new Error('Ação desconhecida.');
  });
  return saida;
}

module.exports = { listar, acao };
