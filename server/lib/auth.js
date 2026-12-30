// Contas de usuário do CTA HUB (criadas pelo administrador) e tokens de acesso assinados.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DATA = process.env.SAT_DATA_DIR || path.join(__dirname, '..', 'data');
const ARQ = path.join(DATA, 'usuarios.json');
const DIAS_TOKEN = Number(process.env.SAT_DIAS_LOGIN || 30);

function segredo() {
  const s = process.env.SAT_SEGREDO;
  if (!s || s.length < 24) throw new Error('Defina SAT_SEGREDO (mínimo 24 caracteres) no servidor.');
  return s;
}

const lerUsuarios = () => (fs.existsSync(ARQ) ? JSON.parse(fs.readFileSync(ARQ, 'utf8')) : []);
const salvarUsuarios = lista => fs.writeFileSync(ARQ, JSON.stringify(lista, null, 2));

function hashSenha(senha, sal = crypto.randomBytes(16).toString('hex')) {
  return `${sal}:${crypto.scryptSync(senha, sal, 32).toString('hex')}`;
}

function senhaConfere(senha, guardado) {
  const [sal, h] = guardado.split(':');
  const calc = crypto.scryptSync(senha, sal, 32);
  return crypto.timingSafeEqual(calc, Buffer.from(h, 'hex'));
}

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const assinar = dados => crypto.createHmac('sha256', segredo()).update(dados).digest('base64url');

// Token genérico assinado: usado no login (dias) e no passe do player de vídeo (minutos)
function criarToken(conteudo, segundos) {
  const corpo = b64({ ...conteudo, exp: Math.floor(Date.now() / 1000) + segundos });
  return `${corpo}.${assinar(corpo)}`;
}

function lerToken(token) {
  if (!token || !token.includes('.')) return null;
  const [corpo, ass = ''] = String(token).split('.');
  const esperado = assinar(corpo);
  if (ass.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(ass), Buffer.from(esperado))) return null;
  let dados; try { dados = JSON.parse(Buffer.from(corpo, 'base64url').toString()); } catch { return null; }
  return dados && dados.exp > Date.now() / 1000 ? dados : null;
}

// ---------------- usuários: banco (Supabase) ou arquivo local ----------------
const db = require('./db');
const perfis = require('./perfis');
const mensageiro = require('./mensageiro');
let cache = { quando: 0, lista: null };

async function usuarios() {
  if (!db.ativo) return lerUsuarios();
  if (cache.lista && Date.now() - cache.quando < 30_000) return cache.lista;
  try {
    const lista = await db.selecionar('usuarios', 'select=*');
    cache = { quando: Date.now(), lista };
    return lista;
  } catch (e) {
    // Banco indisponível ou mal configurado: o login continua funcionando com o arquivo local
    console.error('[CTA] banco de usuários indisponível, usando arquivo local:', e.message.replace(/sb_\w+/g, '[chave]'));
    return cache.lista || lerUsuarios();
  }
}

async function salvarUsuario(u) {
  if (db.ativo) {
    const linha = { usuario: u.usuario, nome: u.nome, senha: u.senha, papel: u.papel || 'tecnico', ativo: !!u.ativo, trocar_senha: !!u.trocar_senha };
    if (Array.isArray(u.modulos)) linha.modulos = u.modulos;
    // Banco antigo sem alguma coluna nova (trocar_senha, modulos): grava o resto
    for (let tentativa = 0; ; tentativa++) {
      try { await db.inserir('usuarios', [linha], { upsert: true, retornar: false }); break; }
      catch (e) {
        const col = ['trocar_senha', 'modulos'].find(c => c in linha && e.message.includes(c));
        if (!col || tentativa > 2) throw e;
        delete linha[col];
      }
    }
    cache = { quando: 0, lista: null };
  } else {
    const lista = lerUsuarios();
    const i = lista.findIndex(x => x.usuario === u.usuario);
    if (i >= 0) lista[i] = u; else lista.push(u);
    salvarUsuarios(lista);
  }
}

// Na primeira vez com banco: copia os usuários do arquivo para o banco (mantém as senhas)
async function migrarParaBanco() {
  if (!db.ativo) return;
  const noBanco = new Set((await db.selecionar('usuarios', 'select=usuario')).map(x => x.usuario.toLowerCase()));
  const novos = lerUsuarios().filter(u => !noBanco.has(u.usuario.toLowerCase()));
  for (const u of novos) await salvarUsuario(u);
  if (novos.length) console.log(`[CTA] ${novos.length} usuário(s) copiado(s) para o banco de dados.`);
}

const acharUsuario = (lista, nome) => lista.find(x => x.usuario.toLowerCase() === String(nome || '').trim().toLowerCase());

const MAX_TENTATIVAS = 10;
// Senha padrão de cadastros novos e restaurações (troca obrigatória no 1º acesso).
// Não usar senhas de listas de vazamento (ex.: 123456): o Chrome avisa "senha encontrada em violação de dados".
const SENHA_PADRAO = process.env.SENHA_PADRAO || 'Cta@Arpol';

// Login: conta bloqueada após 10 senhas erradas seguidas (só o administrador/gerente/coordenador desbloqueia)
async function login(usuario, senha) {
  const u = acharUsuario(await usuarios(), usuario);
  const erro = (m, extra = {}) => Object.assign(new Error(m), { status: 401, ...extra });
  if (!u) throw erro('Usuário ou senha incorretos.');
  const p = await perfis.perfil(u.usuario);
  if (p.excluido) throw erro('Usuário ou senha incorretos.');
  if (p.bloqueado) throw erro(p.bloqueadoPor ? 'Acesso bloqueado. Fale com o seu supervisor ou com o administrador.' : 'Acesso bloqueado após 10 tentativas com senha errada. Peça ao administrador para desbloquear.', { status: 423, bloqueado: true });
  if (!u.ativo) throw erro('Esta conta está desativada. Fale com o administrador.');
  if (!senhaConfere(String(senha || ''), u.senha)) {
    const n = await perfis.mudarPerfil(u.usuario, q => {
      q.tentativas = (q.tentativas || 0) + 1;
      if (q.tentativas >= MAX_TENTATIVAS) { q.bloqueado = true; q.bloqueadoEm = new Date().toISOString(); }
      return q.tentativas;
    });
    if (n >= MAX_TENTATIVAS) throw erro('Acesso bloqueado após 10 tentativas com senha errada. O administrador foi avisado.', { status: 423, bloqueado: true });
    const resta = MAX_TENTATIVAS - n;
    throw erro(resta <= 3 ? `Usuário ou senha incorretos. Restam ${resta} tentativa${resta > 1 ? 's' : ''} antes do bloqueio.` : 'Usuário ou senha incorretos.');
  }
  // registra o acesso (✓ verificado e contador de acessos em Cadastros) e zera as tentativas erradas
  await registrarAcesso(u.usuario, true);
  return { token: criarToken({ u: u.usuario, t: 'login', s: p.sessao || 0 }, DIAS_TOKEN * 86400), ...publico(u, p) };
}

// Dados da sessão que o app usa
function publico(u, p) {
  const nivel = perfis.nivelDe(u, p);
  return { usuario: u.usuario, nome: u.nome, papel: u.papel || 'tecnico', nivel, gerencia: GERENCIA.includes(nivel),
    somenteLeitura: nivel === 'cliente', trocarSenha: !!u.trocar_senha, pedirNome: semNome(u), modulos: modulosDe(u) };
}
// Quem gerencia cadastros: administrador, gerente, coordenador e supervisor, sempre só de níveis ABAIXO do seu
const GERENCIA = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor'];
const RANK = { admin: 0, diretor: 1, gerente: 2, coordenador: 3, supervisor: 4 };
const rank = n => RANK[n] ?? 5; // campo (técnico, mecânico…) e cliente
const acimaDe = (meu, alvo) => meu === 'admin' || rank(meu) < rank(alvo);
// Login no padrão "Nome_L": nome com inicial maiúscula + _ + inicial do sobrenome (ex.: Wellington_A); em caso de repetição, até 3 letras (ex.: Nome_TS)
const RX_LOGIN = /^\p{Lu}\p{Ll}+_\p{Lu}{1,3}$/u;

// Confere o token, se a conta continua ativa e se a sessão não foi encerrada (troca/restauração de senha, bloqueio)
async function usuarioPorLogin(login, sessao) {
  const u = acharUsuario(await usuarios(), login);
  if (!u || !u.ativo) return null;
  const p = await perfis.perfil(u.usuario);
  if (p.excluido || p.bloqueado) return null;
  if (sessao !== undefined && (Number(sessao) || 0) !== (p.sessao || 0)) return null;
  return publico(u, p);
}
async function usuarioDaRequisicao(req) {
  const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const d = lerToken(tok);
  if (!d || d.t !== 'login') return null;
  return usuarioPorLogin(d.u, d.s || 0);
}

// Conta os acessos: cada login e cada abertura do CTA (o mesmo aparelho reaberto em menos de 30 min não conta de novo)
async function registrarAcesso(login, forcar) {
  const agora = Date.now();
  await perfis.mudarPerfil(login, q => {
    const ult = q.ultimoAcesso ? Date.parse(q.ultimoAcesso) : 0;
    if (forcar || !ult || agora - ult > 30 * 60_000) q.acessos = (q.acessos || 0) + 1;
    if (!q.primeiroAcesso) q.primeiroAcesso = new Date(agora).toISOString();
    q.ultimoAcesso = new Date(agora).toISOString(); q.tentativas = 0;
  }).catch(e => console.warn('[CTA] registro de acesso:', e.message));
}

// "Esqueci minha senha": registra o pedido para o administrador (resposta sempre igual, para não revelar contas)
async function pedirRestauracao(login) {
  const u = acharUsuario(await usuarios(), login);
  if (!u) return;
  await perfis.mudarPerfil(u.usuario, p => { p.pedido = new Date().toISOString(); });
  // também vai para a caixa do CTA ADMIN
  require('./admin').enviarMensagem({ tipo: 'senha', de: { usuario: u.usuario, nome: u.nome || u.usuario }, texto: 'Pediu para restaurar a senha ("Esqueci minha senha").' }).catch(() => {});
}

// Senha de qualquer administrador ativo (para confirmar exclusões)
async function senhaDeAdmin(senha) {
  if (!senha) return false;
  for (const u of await usuarios()) {
    if (u.papel === 'admin' && u.ativo && senhaConfere(String(senha), u.senha)) return true;
  }
  return false;
}

// Acesso ao Hub (Painel): sub-abas e projetos de implantação. "implantacao" é o acesso antigo (vale tudo).
const tem = (u, k) => u.modulos.includes('*') || u.modulos.includes(k);
const hubTotal = u => tem(u, 'implantacao');
const podeHub = u => hubTotal(u) || tem(u, 'hub');
const podeAbaHub = (u, aba) => hubTotal(u) || (tem(u, 'hub') && tem(u, 'hub-' + aba));
const todosProjetosImpl = u => hubTotal(u) || (podeAbaHub(u, 'impl') && tem(u, 'impl-todos'));
const podeProjetoImpl = (u, id) => todosProjetosImpl(u) || (podeAbaHub(u, 'impl') && tem(u, ('impl-' + id).slice(0, 40)));

// Módulos do CTA HUB que a pessoa pode abrir. Moderador: todos ('*').
// Contas criadas antes do HUB (sem lista definida) continuam com o CTA CyberBot.
function modulosDe(u) {
  if ((u.papel || 'tecnico') === 'admin') return ['*'];
  return Array.isArray(u.modulos) ? u.modulos : ['cyberbot'];
}
const podeAbrir = (usuario, chave) => chave === 'hub' ? podeHub(usuario) : (usuario.modulos.includes('*') || usuario.modulos.includes(chave));
// Abas do CTA Team liberadas no cadastro ("team-estrutura", "team-reunioes"…). Cadastro antigo, só com o módulo, vê todas.
const ABAS_TEAM = ['estrutura', 'reunioes', 'chamados', 'matriz', 'crachas'];
const MATRIZ_AUTO = ['admin', 'diretor', 'gerente', 'coordenador', 'supervisor'];
function abasTeam(u) {
  const m = u.modulos || [];
  if (m.includes('*') || u.nivel === 'admin') return [...ABAS_TEAM];
  if (!m.includes('field')) return [];
  // Matriz de Eisenhower (individual): Supervisor ou acima sempre; abaixo, só com "team-matriz" (o CTA Administrador libera)
  const matriz = MATRIZ_AUTO.includes(u.nivel) || m.includes('team-matriz');
  const antigo = !m.some(x => String(x).startsWith('team-') && x !== 'team-matriz');
  return ABAS_TEAM.filter(a => a === 'matriz' ? matriz : antigo || m.includes('team-' + a));
}
// Edição com IA pelo bot: só o CTA Administrador libera ou tira, no cadastro de cada pessoa
const PARTES_IA = ['arquivos', 'impl', 'conhec', 'avisos', 'cracha'];
const podeIA = (u, parte) => u && (u.nivel === 'admin' || (u.modulos || []).includes('*') || (u.modulos || []).includes('ia-' + parte));
// Só o CTA Administrador mexe em "Editar com IA" (ia-*) e na Matriz de Eisenhower abaixo de Supervisor (team-matriz)
const soAdmin = m => String(m).startsWith('ia-') || m === 'team-matriz' || String(m).startsWith('tst-');
const manterIA = (novos, antigos, souAdmin) => (souAdmin ? novos : [...novos.filter(m => !soAdmin(m)), ...(antigos || []).filter(soAdmin)]).filter(m => m !== 'team-matriz-off');
const limparModulos = m => [...new Set((Array.isArray(m) ? m : []).map(x => String(x).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40)).filter(Boolean))];

// Moderador que ainda não informou o próprio nome (ex.: conta "Administrador")
function semNome(u) {
  const n = String(u.nome || '').trim().toLowerCase();
  return (u.papel === 'admin') && (!n || n === u.usuario.toLowerCase() || n === 'administrador' || n === 'admin');
}

// O próprio usuário define como quer ser chamado
async function definirNome(usuario, nome) {
  const limpo = String(nome || '').replace(/\s+/g, ' ').trim();
  if (limpo.length < 2 || limpo.length > 60) throw new Error('Informe um nome com 2 a 60 letras.');
  const u = { ...acharUsuario(await usuarios(), usuario) };
  if (!u.usuario) throw new Error('Usuário não encontrado.');
  u.nome = limpo;
  await salvarUsuario(u);
  return limpo;
}

// O próprio usuário troca a senha (obrigatório no primeiro acesso e após o moderador redefinir)
async function trocarPropriaSenha(usuario, nova, atual) {
  if (!nova || String(nova).length < 6) throw new Error('A nova senha precisa ter pelo menos 6 caracteres.');
  const u = { ...acharUsuario(await usuarios(), usuario) };
  if (!u.usuario) throw new Error('Usuário não encontrado.');
  if (!u.trocar_senha && !senhaConfere(String(atual || ''), u.senha)) throw new Error('A senha atual está incorreta.');
  if (senhaConfere(String(nova), u.senha)) throw new Error('A nova senha precisa ser diferente da atual.');
  u.senha = hashSenha(String(nova)); u.trocar_senha = false;
  await salvarUsuario(u);
  // encerra as sessões abertas em outros aparelhos e devolve um login novo para este
  const s = await perfis.mudarPerfil(u.usuario, p => { p.sessao = (p.sessao || 0) + 1; delete p.pedido; return p.sessao; });
  return criarToken({ u: u.usuario, t: 'login', s }, DIAS_TOKEN * 86400);
}

// Ações sobre as contas. Administrador: tudo. Gerente e coordenador: cadastros, exclusão, restauração de senha
// e níveis abaixo de administrador; não mexem em contas de administrador.
async function gerenciar(dados, quem) {
  const { acao, usuario, senha, nome, modulos } = dados || {};
  const quemObj = typeof quem === 'string' ? { usuario: quem, nivel: 'admin' } : quem;
  const souAdmin = quemObj.nivel === 'admin';
  if (!GERENCIA.includes(quemObj.nivel)) throw new Error('Sem permissão para gerenciar cadastros.');
  const lista = await usuarios();
  const alvo = acharUsuario(lista, usuario);
  const exigir = c => { if (!c) throw new Error('Usuário não encontrado.'); return { ...c }; };
  const validarSenha = s => { if (!s || String(s).length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.'); };
  const nivelPedido = String(dados.nivel || (dados.papel === 'admin' ? 'admin' : '') || 'tecnico');
  const validarNivel = n => {
    if (!perfis.NIVEIS.includes(n)) throw new Error('Nível inválido.');
    if (n === 'admin' && !souAdmin) throw new Error('Somente um CTA Administrador pode dar o acesso CTA Administrador.');
    if (!acimaDe(quemObj.nivel, n)) throw new Error(`Você só pode cadastrar níveis abaixo de ${perfis.ROTULO[quemObj.nivel] || quemObj.nivel}.`);
    return n;
  };
  if (alvo && alvo.papel === 'admin' && !souAdmin) throw new Error('Somente um CTA Administrador pode alterar a conta de outro CTA Administrador.');
  if (alvo && !souAdmin && acao !== 'adicionar') {
    const nAlvo = perfis.nivelDe(alvo, await perfis.perfil(alvo.usuario));
    if (!acimaDe(quemObj.nivel, nAlvo)) throw new Error(`Você só pode gerenciar cadastros de níveis abaixo de ${perfis.ROTULO[quemObj.nivel] || quemObj.nivel}.`);
  }
  const superiorOk = s => { s = String(s || '').trim(); if (!s) return ''; const x = acharUsuario(lista, s); if (!x) throw new Error('Superior imediato não encontrado.'); return x.usuario; };
  let u, mudarPerfil = null, encerrarSessao = false;
  switch (acao) {
    case 'adicionar': {
      if (!usuario || !RX_LOGIN.test(String(usuario).trim())) throw new Error('Login fora do padrão. Use Nome_L: nome com inicial maiúscula, sublinhado e a inicial do sobrenome (ex.: Wellington_A); em caso de repetição, até 3 letras (ex.: Nome_TS).');
      if (alvo) {
        const pa = await perfis.perfil(alvo.usuario);
        if (!pa.excluido) throw new Error('Esse usuário já existe.');
      }
      const senhaIni = senha ? String(senha) : SENHA_PADRAO; // sem senha informada: senha padrão (troca obrigatória no 1º acesso)
      validarSenha(senhaIni);
      const nivel = validarNivel(nivelPedido);
      // sem chefe informado, quem cadastrou (gerente, coordenador ou supervisor) vira o chefe imediato
      const sup = superiorOk(dados.superior) || (souAdmin ? '' : quemObj.usuario);
      const cel = mensageiro.normalizarCelular(dados.celular), mail = mensageiro.normalizarEmail(dados.email);
      u = { usuario: usuario.trim(), nome: String(nome || usuario).trim().slice(0, 60), senha: hashSenha(senhaIni), papel: nivel === 'admin' ? 'admin' : 'tecnico', ativo: true, trocar_senha: true, modulos: manterIA(limparModulos(modulos), [], souAdmin) };
      mudarPerfil = p => { for (const k of Object.keys(p)) delete p[k]; p.nivel = nivel; if (sup) p.superior = sup; p.criadoPor = quemObj.usuario; p.criadoEm = new Date().toISOString(); if (cel) p.celular = cel; if (mail) p.email = mail; };
      // dados do primeiro acesso, para enviar por WhatsApp / e-mail depois de salvar
      dados._boasVindas = (cel || mail) ? { usuario: u.usuario, nome: u.nome, celular: cel, email: mail, senha: senhaIni, senhaPadrao: SENHA_PADRAO } : null;
      // login reaproveitado de um cadastro excluído: a foto antiga não volta no cadastro novo
      try { const fotos = require('./fotos'); if ((await fotos.indice())[u.usuario.toLowerCase().replace(/[^a-z0-9_.-]/g, '')]) await fotos.definir(u.usuario, ''); } catch (e) { console.warn('[CTA] foto antiga do login não foi limpa:', e.message); }
      break;
    }
    case 'modulos': {
      u = exigir(alvo);
      // Abaixo de Supervisor, o acesso é definido pelo SUPERIOR IMEDIATO (ou pelo CTA Administrador)
      const pAlvo = await perfis.perfil(u.usuario), nA = perfis.nivelDe(u, pAlvo);
      if (!souAdmin && rank(nA) > rank('supervisor') && pAlvo.superior && String(pAlvo.superior).toLowerCase() !== quemObj.usuario.toLowerCase()) {
        const chefe = acharUsuario(lista, pAlvo.superior);
        throw new Error(`O acesso de ${u.nome || u.usuario} é definido pelo superior imediato${chefe ? ' (' + (chefe.nome || chefe.usuario) + ')' : ''}.`);
      }
      const antes = (u.modulos || []).includes('feedback-gestao');
      u.modulos = manterIA(limparModulos(modulos), u.modulos, souAdmin);
      // "Gerenciar feedbacks" só é dado ou tirado por gerente ou administrador; cliente nunca recebe
      const nAlvo = perfis.nivelDe(u, await perfis.perfil(u.usuario));
      const pode = ['admin', 'diretor', 'gerente'].includes(quemObj.nivel) && nAlvo !== 'cliente';
      const depois = pode ? u.modulos.includes('feedback-gestao') : antes && nAlvo !== 'cliente';
      u.modulos = u.modulos.filter(m => m !== 'feedback-gestao').concat(depois ? ['feedback-gestao'] : []);
      if (nAlvo === 'cliente' || rank(nAlvo) <= rank('supervisor')) u.modulos = u.modulos.filter(m => m !== 'hub-editar');
      break;
    }
    case 'senha': validarSenha(senha); u = exigir(alvo); u.senha = hashSenha(String(senha)); u.trocar_senha = u.usuario !== quemObj.usuario; encerrarSessao = u.usuario !== quemObj.usuario; mudarPerfil = p => { delete p.pedido; }; break;
    case 'restaurar':
      u = exigir(alvo); u.senha = hashSenha(SENHA_PADRAO); u.trocar_senha = true; u.ativo = true; encerrarSessao = true;
      mudarPerfil = p => { p.bloqueado = false; p.tentativas = 0; delete p.pedido; delete p.bloqueadoEm; delete p.bloqueadoPor; p.restauradoEm = new Date().toISOString(); p.restauradoPor = quemObj.usuario; };
      break;
    case 'desbloquear':
      u = exigir(alvo);
      mudarPerfil = p => { p.bloqueado = false; p.tentativas = 0; delete p.bloqueadoEm; delete p.bloqueadoPor; };
      break;
    case 'dispensar': u = exigir(alvo); mudarPerfil = p => { delete p.pedido; }; break;
    case 'desativar':
      u = exigir(alvo);
      if (u.usuario === quemObj.usuario) throw new Error('Você não pode desativar a sua própria conta.');
      u.ativo = false; encerrarSessao = true;
      {
        const just = String(dados.justificativa || '').replace(/\s+/g, ' ').trim();
        if (just.length < 3) throw new Error('Escreva uma breve justificativa para desativar o cadastro.');
        mudarPerfil = p => { p.desativadoPor = quemObj.usuario; p.desativadoEm = new Date().toISOString(); p.justificativa = just.slice(0, 300); };
      }
      break;
    case 'ativar':
      u = exigir(alvo); u.ativo = true;
      mudarPerfil = p => { delete p.desativadoPor; delete p.desativadoEm; delete p.justificativa; p.reativadoPor = quemObj.usuario; p.reativadoEm = new Date().toISOString(); };
      break;
    case 'justificativa': {
      u = exigir(alvo);
      const just = String(dados.justificativa || '').replace(/\s+/g, ' ').trim();
      if (just.length < 3) throw new Error('Escreva uma breve justificativa.');
      mudarPerfil = p => { p.justificativa = just.slice(0, 300); p.justificativaPor = quemObj.usuario; p.justificativaEm = new Date().toISOString(); };
      break;
    }
    case 'bloquear':
      u = exigir(alvo);
      if (u.usuario === quemObj.usuario) throw new Error('Você não pode bloquear a sua própria conta.');
      encerrarSessao = true;
      mudarPerfil = p => { p.bloqueado = true; p.bloqueadoEm = new Date().toISOString(); p.bloqueadoPor = quemObj.usuario; };
      break;
    case 'papel': case 'nivel': {
      u = exigir(alvo);
      if (u.usuario === quemObj.usuario) throw new Error('Você não pode mudar o seu próprio nível.');
      const nivel = validarNivel(nivelPedido);
      u.papel = nivel === 'admin' ? 'admin' : 'tecnico';
      mudarPerfil = p => { p.nivel = nivel; };
      break;
    }
    case 'contato': {
      u = exigir(alvo);
      const cel = mensageiro.normalizarCelular(dados.celular), mail = mensageiro.normalizarEmail(dados.email);
      mudarPerfil = p => { if (cel) p.celular = cel; else delete p.celular; if (mail) p.email = mail; else delete p.email; };
      break;
    }
    case 'superior': {
      u = exigir(alvo);
      const sup = superiorOk(dados.superior);
      if (sup && sup.toLowerCase() === u.usuario.toLowerCase()) throw new Error('A pessoa não pode ser superior imediato dela mesma.');
      mudarPerfil = p => { if (sup) p.superior = sup; else delete p.superior; };
      break;
    }
    case 'excluir': {
      u = exigir(alvo);
      if (u.usuario === quemObj.usuario) throw new Error('Você não pode excluir a sua própria conta.');
      if (u.papel === 'admin' && lista.filter(x => x.papel === 'admin' && x.ativo).length <= 1) throw new Error('Não é possível excluir o único CTA Administrador.');
      let apagou = false;
      if (db.ativo) { try { await db.apagar('usuarios', `usuario=eq.${db.q(u.usuario)}`); apagou = true; } catch (e) { console.warn('[CTA] não apaguei a linha do usuário, desativando:', e.message); } }
      else { salvarUsuarios(lerUsuarios().filter(x => x.usuario !== u.usuario)); apagou = true; }
      cache = { quando: 0, lista: null };
      if (apagou) await perfis.apagarPerfil(u.usuario);
      else { u.ativo = false; await salvarUsuario(u); await perfis.mudarPerfil(u.usuario, p => { p.excluido = true; p.sessao = (p.sessao || 0) + 1; }); }
      // a foto sai junto: um cadastro novo com o mesmo login não herda a foto antiga
      if (apagou) try { await require('./fotos').definir(u.usuario, ''); } catch (e) { console.warn('[CTA] foto do usuário excluído ficou:', e.message); }
      // quem tinha essa pessoa como chefe fica sem chefe
      for (const [k, p] of Object.entries(await perfis.todosPerfis())) if (p.superior && p.superior.toLowerCase() === u.usuario.toLowerCase()) await perfis.mudarPerfil(k, q => { delete q.superior; });
      return listarPublico();
    }
    default: throw new Error('Ação desconhecida.');
  }
  await salvarUsuario(u);
  if (mudarPerfil || encerrarSessao) await perfis.mudarPerfil(u.usuario, p => { if (mudarPerfil) mudarPerfil(p); if (encerrarSessao) p.sessao = (p.sessao || 0) + 1; });
  return listarPublico();
}
// Acrescenta módulos à conta (nunca tira). Usado quando o moderador libera um curso para a pessoa.
async function acrescentarModulos(login, chaves) {
  const u = (await usuarios()).find(x => String(x.usuario).toLowerCase() === String(login).toLowerCase());
  if (!u) return false;
  const atual = modulosDe(u);
  if (atual.includes('*')) return false;
  const novas = limparModulos(chaves).filter(c => !atual.includes(c));
  if (!novas.length) return false;
  u.modulos = [...atual, ...novas];
  await salvarUsuario(u);
  return true;
}
async function listarPublico() {
  const pf = await perfis.todosPerfis();
  return (await usuarios()).map(({ senha, ...u }) => {
    const p = pf[u.usuario.toLowerCase()] || {};
    return { ...u, papel: u.papel || 'tecnico', nivel: perfis.nivelDe(u, p), superior: p.superior || '', celular: p.celular || '', email: p.email || '', bloqueado: !!p.bloqueado, bloqueadoEm: p.bloqueadoEm || null, bloqueadoPor: p.bloqueadoPor || '',
      desativadoPor: p.desativadoPor || '', desativadoEm: p.desativadoEm || null, justificativa: p.justificativa || '',
      tentativas: p.tentativas || 0, pedido: p.pedido || null, excluido: !!p.excluido, modulos: modulosDe(u),
      // já fez o primeiro acesso: registrado no login (V.80) ou, para contas antigas, já trocou a senha inicial
      acessou: !!p.primeiroAcesso || !u.trocar_senha, primeiroAcesso: p.primeiroAcesso || null, ultimoAcesso: p.ultimoAcesso || null, acessos: p.acessos || 0 };
  }).filter(u => !u.excluido);
}

// CTA HUB: abaixo de Supervisor (técnico, campo, cliente) só visualiza; não altera nenhum arquivo
// (técnico e campo só alteram se o superior imediato liberar "hub-editar" no cadastro deles; cliente nunca)
function leituraHub(u) {
  if (!u) return true;
  if (u.somenteLeitura || u.nivel === 'cliente') return true;
  if (['admin', 'diretor', 'gerente', 'coordenador', 'supervisor'].includes(u.nivel)) return false;
  return !(Array.isArray(u.modulos) && u.modulos.includes('hub-editar'));
}
module.exports = { acrescentarModulos, podeIA, PARTES_IA, abasTeam, ABAS_TEAM, mensageiro, leituraHub, registrarAcesso, SENHA_PADRAO, GERENCIA, RX_LOGIN, rank, usuarioPorLogin, pedirRestauracao, senhaDeAdmin, podeHub, podeAbaHub, todosProjetosImpl, podeProjetoImpl, podeAbrir, definirNome, trocarPropriaSenha, gerenciar, listarPublico, lerUsuarios, salvarUsuarios, hashSenha, criarToken, lerToken, login, usuarioDaRequisicao, migrarParaBanco };
