// Contas de usuário do S.A.T (criadas pelo administrador) e tokens de acesso assinados.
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
  const [corpo, ass] = token.split('.');
  const esperado = assinar(corpo);
  if (ass.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(ass), Buffer.from(esperado))) return null;
  const dados = JSON.parse(Buffer.from(corpo, 'base64url').toString());
  return dados.exp > Date.now() / 1000 ? dados : null;
}

function login(usuario, senha) {
  const u = lerUsuarios().find(x => x.usuario.toLowerCase() === String(usuario || '').trim().toLowerCase());
  if (!u || !u.ativo || !senhaConfere(String(senha || ''), u.senha)) return null;
  return { token: criarToken({ u: u.usuario, t: 'login' }, DIAS_TOKEN * 86400), usuario: u.usuario, nome: u.nome, papel: u.papel || 'tecnico' };
}

// Confere o token da requisição e se o usuário continua ativo (desativar bloqueia na hora)
function usuarioDaRequisicao(req) {
  const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const d = lerToken(tok);
  if (!d || d.t !== 'login') return null;
  const u = lerUsuarios().find(x => x.usuario === d.u);
  return u && u.ativo ? { usuario: u.usuario, nome: u.nome, papel: u.papel || 'tecnico' } : null;
}

// Ações do moderador sobre as contas
function gerenciar({ acao, usuario, senha, nome, papel }, quem) {
  const lista = lerUsuarios();
  const alvo = lista.find(x => x.usuario.toLowerCase() === String(usuario || '').trim().toLowerCase());
  const exigir = c => { if (!c) throw new Error('Usuário não encontrado.'); return c; };
  const validarSenha = s => { if (!s || String(s).length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.'); };
  switch (acao) {
    case 'adicionar':
      if (!usuario || !/^[\w.@-]{3,40}$/.test(usuario)) throw new Error('Usuário inválido (use letras, números, ponto ou traço).');
      if (alvo) throw new Error('Esse usuário já existe.');
      validarSenha(senha);
      lista.push({ usuario: usuario.trim(), nome: nome || usuario, senha: hashSenha(String(senha)), papel: papel === 'admin' ? 'admin' : 'tecnico', ativo: true, criado: new Date().toISOString() });
      break;
    case 'senha': validarSenha(senha); exigir(alvo).senha = hashSenha(String(senha)); break;
    case 'desativar':
      if (exigir(alvo).usuario === quem) throw new Error('Você não pode desativar a sua própria conta.');
      alvo.ativo = false; break;
    case 'ativar': exigir(alvo).ativo = true; break;
    case 'papel':
      if (exigir(alvo).usuario === quem) throw new Error('Você não pode mudar o seu próprio papel.');
      alvo.papel = papel === 'admin' ? 'admin' : 'tecnico'; break;
    default: throw new Error('Ação desconhecida.');
  }
  salvarUsuarios(lista);
  return listarPublico();
}
const listarPublico = () => lerUsuarios().map(({ senha, ...u }) => ({ ...u, papel: u.papel || 'tecnico' }));

module.exports = { gerenciar, listarPublico, lerUsuarios, salvarUsuarios, hashSenha, criarToken, lerToken, login, usuarioDaRequisicao };
