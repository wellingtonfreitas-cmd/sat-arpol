// CTA ADMIN: caixa de mensagens para os administradores (pedidos de acesso, pedidos de senha, recados)
// e Anotações de trabalho (melhorias do CTA). Só quem é CTA Administrador vê.
// O "moderador" (controle do desenvolvedor) não aparece para ninguém: só libera ações extras de curadoria.
const crypto = require('crypto');
const perfis = require('./perfis');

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
  return { mensagens: d.mensagens || [], notas: (d.notas || []).map(n => ({ ...n, minha: k(n.autor.usuario) === k(u.usuario) })), podeModerar: mod,
    novas: (d.mensagens || []).filter(m => m.status === 'nova').length };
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
      d.notas = d.notas.filter(x => x.id !== n.id);
    } else if (a === 'feita' || a === 'reabrir') {
      const n = achar(); if (!dono(n) && !mod) throw erro('Só quem escreveu pode mudar a situação desta anotação.');
      n.status = a === 'feita' ? 'feita' : 'aberta'; if (a === 'feita') { n.feitaEm = new Date().toISOString(); n.feitaPor = u.nome || u.usuario; } else { delete n.feitaEm; delete n.feitaPor; }
    } else if (a === 'comentar') {
      const n = achar(), texto = limpo(dados.texto, 1000); if (!texto) throw erro('Escreva o comentário.');
      n.comentarios = [...(n.comentarios || []), { autor: quem(u), texto, em: new Date().toISOString() }].slice(-50);
    } else throw erro('Ação desconhecida.');
  });
  return saida;
}

module.exports = { meuPedido, enviarMensagem, pedirAcesso, caixa, resumo, acaoMensagem, acaoNota, ehModerador };
