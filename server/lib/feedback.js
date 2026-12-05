// CTA Feedback: opiniões e sugestões de melhoria. Todos com acesso enviam e apoiam; a gerência responde e muda o status.
// Anônimo: o nome não aparece para ninguém (nem para a gerência); só o próprio autor vê o seu em "Meus".
const perfis = require('./perfis');

const TIPOS = { opiniao: 'Opinião', sugestao: 'Sugestão de melhoria', problema: 'Problema / erro' };
const STATUS = { novo: 'Novo', analise: 'Em análise', planejado: 'Planejado', concluido: 'Concluído', recusado: 'Não será feito' };
const AREAS = ['Geral', 'CTA HUB', 'Implantação', 'CTA CyberBot', 'CTA Screen', 'CTA Supply', 'CTA Team', 'CTA Feedback', 'App Windows', 'App Android'];
const limpo = (v, n) => String(v || '').replace(/\r/g, '').trim().slice(0, n);
const gestor = u => ['admin', 'gerente', 'coordenador'].includes(u.nivel);
// Feedback de cliente: o perfil Cliente envia; ele só vê os próprios e a equipe vê todos na aba "Clientes"
const ehCliente = u => !!u.somenteLeitura || u.nivel === 'cliente';

function publico(f, u) {
  const meu = f.autor && f.autor.toLowerCase() === u.usuario.toLowerCase();
  return { id: f.id, tipo: f.tipo, area: f.area, titulo: f.titulo, texto: f.texto, nota: f.nota || 0, status: f.status, criadoEm: f.criadoEm,
    autor: f.anonimo && !meu ? null : f.autorNome, anonimo: !!f.anonimo, meu,
    apoios: (f.apoios || []).length, apoiei: (f.apoios || []).some(a => a.toLowerCase() === u.usuario.toLowerCase()),
    resposta: f.resposta || '', respostaPor: f.respostaPor || '', respostaEm: f.respostaEm || null, cliente: !!f.cliente };
}
async function listar(u) {
  const { itens = [] } = await perfis.feedback.ler();
  const visiveis = ehCliente(u) ? itens.filter(f => f.autor && f.autor.toLowerCase() === u.usuario.toLowerCase()) : itens;
  return { cliente: ehCliente(u), itens: visiveis.map(f => publico(f, u)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)), tipos: TIPOS, status: STATUS, areas: AREAS, gestor: gestor(u) };
}
async function acao(d, u) {
  const a = d.acao;
  await perfis.feedback.alterar(dados => {
    dados.itens = dados.itens || [];
    const f = d.id ? dados.itens.find(x => x.id === d.id) : null;
    if (a !== 'enviar' && !f) throw new Error('Feedback não encontrado.');
    if (a === 'enviar') {
      const titulo = limpo(d.titulo, 120), texto = limpo(d.texto, 3000);
      if (titulo.length < 3) throw new Error('Escreva um título curto para o seu feedback.');
      if (texto.length < 5) throw new Error('Conte um pouco mais no texto do feedback.');
      const minhosHoje = dados.itens.filter(x => x.autor === u.usuario && Date.now() - Date.parse(x.criadoEm) < 86400_000).length;
      if (minhosHoje >= 30) throw new Error('Limite de 30 feedbacks por dia.');
      dados.itens.push({ id: 'f' + Date.now().toString(36), tipo: TIPOS[d.tipo] ? d.tipo : 'sugestao', area: AREAS.includes(d.area) ? d.area : 'Geral',
        titulo, texto, nota: Math.max(0, Math.min(5, Number(d.nota) || 0)), anonimo: !!d.anonimo, status: 'novo',
        autor: u.usuario, autorNome: u.nome || u.usuario, criadoEm: new Date().toISOString(), apoios: [], ...(ehCliente(u) ? { cliente: true, anonimo: false } : {}) });
    } else if (a === 'apoiar') {
      f.apoios = f.apoios || [];
      const i = f.apoios.findIndex(x => x.toLowerCase() === u.usuario.toLowerCase());
      if (i >= 0) f.apoios.splice(i, 1); else f.apoios.push(u.usuario);
    } else if (a === 'responder') {
      if (!gestor(u)) throw new Error('Somente administrador, gerente ou coordenador respondem.');
      if (d.status && STATUS[d.status]) f.status = d.status;
      if (d.resposta !== undefined) { f.resposta = limpo(d.resposta, 2000); f.respostaPor = u.nome || u.usuario; f.respostaEm = new Date().toISOString(); }
    } else if (a === 'apagar') {
      if (!gestor(u) && f.autor !== u.usuario) throw new Error('Você só pode apagar os seus feedbacks.');
      dados.itens.splice(dados.itens.indexOf(f), 1);
    } else throw new Error('Ação desconhecida.');
  });
  return listar(u);
}
module.exports = { listar, acao };
