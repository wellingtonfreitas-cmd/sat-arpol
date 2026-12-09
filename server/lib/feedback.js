// CTA Feedback: opiniões e sugestões de melhoria. Todos com acesso enviam; só a gerência vê tudo, responde, muda o status
// e libera cada mensagem para quem quiser (ex.: um supervisor).
// Anônimo: o nome não aparece para ninguém (nem para a gerência); só o próprio autor vê o seu em "Meus".
const crypto = require('crypto');
const perfis = require('./perfis');
// Anônimo de verdade: o login e o nome NÃO são gravados. Fica só uma marca cifrada (HMAC com o segredo do servidor)
// que permite ao próprio autor reconhecer o seu feedback em "Meus" e apagá-lo; ninguém consegue voltar dela ao nome.
const marca = usuario => 'h:' + crypto.createHmac('sha256', process.env.SAT_SEGREDO || 'cta').update('fb-anon:' + String(usuario || '').toLowerCase()).digest('hex').slice(0, 32);
const ehAutor = (f, u) => f.anonimo && f.autorMarca ? f.autorMarca === marca(u.usuario) : !!f.autor && f.autor.toLowerCase() === String(u.usuario).toLowerCase();
// Feedbacks anônimos antigos (gravados com nome): troca o nome pela marca
function anonimizar(itens) {
  let mudou = false;
  for (const f of itens) if (f.anonimo && (f.autor || f.autorNome)) { f.autorMarca = f.autorMarca || marca(f.autor); delete f.autor; delete f.autorNome; mudou = true; }
  return mudou;
}

const TIPOS = { opiniao: 'Opinião', sugestao: 'Sugestão de melhoria', problema: 'Problema / erro' };
const STATUS = { novo: 'Novo', analise: 'Em análise', planejado: 'Planejado', concluido: 'Concluído', recusado: 'Não será feito' };
const AREAS = ['Geral', 'CTA HUB', 'Implantação', 'CTA CyberBot', 'CTA Screen', 'CTA Supply', 'CTA Team', 'CTA Feedback', 'App Windows', 'App Android'];
const limpo = (v, n) => String(v || '').replace(/\r/g, '').trim().slice(0, n);
// Quem gerencia os feedbacks: administrador, gerente ou quem recebeu "Gerenciar feedbacks" no cadastro.
// Os demais só veem os próprios e os que a gerência liberou para eles.
const gestor = u => ['admin', 'diretor', 'gerente'].includes(u.nivel) || (u.modulos || []).includes('*') || (u.modulos || []).includes('feedback-gestao');
const k = s => String(s || '').toLowerCase();
const podeVer = (f, u) => gestor(u) || ehAutor(f, u) || (!ehClienteU(u) && (f.liberados || []).some(x => k(x) === k(u.usuario)));
function souAdmin(u) { return u.nivel === 'admin' || (u.modulos || []).includes('*'); }
function ehClienteU(u) { return !!u.somenteLeitura || u.nivel === 'cliente'; }
// Feedback de cliente: o perfil Cliente envia; ele só vê os próprios e a equipe vê todos na aba "Clientes"
const ehCliente = u => !!u.somenteLeitura || u.nivel === 'cliente';

function publico(f, u) {
  const meu = ehAutor(f, u);
  return { id: f.id, tipo: f.tipo, area: f.area, titulo: f.titulo, texto: f.texto, nota: f.nota || 0, status: f.status, criadoEm: f.criadoEm,
    // anônimo: o nome não aparece para NINGUÉM (nem administrador); só o próprio autor vê o seu em "Meus"
    autor: f.anonimo ? null : f.autorNome, anonimo: !!f.anonimo, meu,
    apoios: (f.apoios || []).length, apoiei: (f.apoios || []).some(a => a.toLowerCase() === u.usuario.toLowerCase()),
    resposta: f.resposta || '', respostaPor: f.respostaPor || '', respostaEm: f.respostaEm || null, cliente: !!f.cliente,
    liberados: gestor(u) ? (f.liberados || []) : [], liberadoPor: gestor(u) ? (f.liberadoPor || '') : '', liberadoParaMim: !meu && !gestor(u) };
}
async function listar(u) {
  let { itens = [] } = await perfis.feedback.ler();
  if (itens.some(f => f.anonimo && (f.autor || f.autorNome))) { await perfis.feedback.alterar(d => { anonimizar(d.itens || []); }); ({ itens = [] } = await perfis.feedback.ler()); }
  const visiveis = itens.filter(f => podeVer(f, u));
  // para liberar: pessoas ativas da equipe (sem clientes)
  const pessoas = gestor(u) ? (await require('./auth').listarPublico()).filter(x => x.ativo && x.nivel !== 'cliente' && !x.excluido)
    .map(x => ({ usuario: x.usuario, nome: x.nome || x.usuario, nivel: x.nivel })).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR')) : [];
  return { cliente: ehCliente(u), itens: visiveis.map(f => publico(f, u)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)), tipos: TIPOS, status: STATUS, areas: AREAS, gestor: gestor(u), pessoas };
}
async function acao(d, u) {
  const a = d.acao;
  await perfis.feedback.alterar(dados => {
    dados.itens = dados.itens || [];
    const f = d.id ? dados.itens.find(x => x.id === d.id) : null;
    if (a !== 'enviar' && (!f || !podeVer(f, u))) throw new Error('Feedback não encontrado.');
    if (a === 'enviar') {
      const titulo = limpo(d.titulo, 120), texto = limpo(d.texto, 3000);
      if (titulo.length < 3) throw new Error('Escreva um título curto para o seu feedback.');
      if (texto.length < 5) throw new Error('Conte um pouco mais no texto do feedback.');
      anonimizar(dados.itens);
      const minhosHoje = dados.itens.filter(x => ehAutor(x, u) && Date.now() - Date.parse(x.criadoEm) < 86400_000).length;
      if (minhosHoje >= 30) throw new Error('Limite de 30 feedbacks por dia.');
      dados.itens.push({ id: 'f' + Date.now().toString(36), tipo: TIPOS[d.tipo] ? d.tipo : 'sugestao', area: AREAS.includes(d.area) ? d.area : 'Geral',
        titulo, texto, nota: Math.max(0, Math.min(5, Number(d.nota) || 0)), anonimo: !!d.anonimo, status: 'novo',
        criadoEm: new Date().toISOString(), apoios: [], ...(ehCliente(u) ? { cliente: true, anonimo: false } : {}) });
      const novo = dados.itens[dados.itens.length - 1];
      if (novo.anonimo) novo.autorMarca = marca(u.usuario); else { novo.autor = u.usuario; novo.autorNome = u.nome || u.usuario; }
    } else if (a === 'liberar') {
      if (!gestor(u)) throw new Error('Somente a gerência (ou quem gerencia feedbacks) libera para outras pessoas.');
      f.liberados = [...new Set((Array.isArray(d.para) ? d.para : []).map(x => String(x).trim()).filter(Boolean))].slice(0, 200);
      f.liberadoPor = u.nome || u.usuario; f.liberadoEm = new Date().toISOString();
    } else if (a === 'apoiar') {
      f.apoios = f.apoios || [];
      const i = f.apoios.findIndex(x => x.toLowerCase() === u.usuario.toLowerCase());
      if (i >= 0) f.apoios.splice(i, 1); else f.apoios.push(u.usuario);
    } else if (a === 'responder') {
      if (!gestor(u)) throw new Error('Somente a gerência (ou quem gerencia feedbacks) responde.');
      if (d.status && STATUS[d.status]) f.status = d.status;
      if (d.resposta !== undefined) { f.resposta = limpo(d.resposta, 2000); f.respostaPor = u.nome || u.usuario; f.respostaEm = new Date().toISOString(); }
    } else if (a === 'apagar') {
      if (!gestor(u) && !ehAutor(f, u)) throw new Error('Você só pode apagar os seus feedbacks.');
      dados.itens.splice(dados.itens.indexOf(f), 1);
    } else throw new Error('Ação desconhecida.');
  });
  return listar(u);
}
module.exports = { listar, acao };
