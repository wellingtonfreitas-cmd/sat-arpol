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
  const [corpo, ass] = token.split('.');
  const esperado = assinar(corpo);
  if (ass.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(ass), Buffer.from(esperado))) return null;
  const dados = JSON.parse(Buffer.from(corpo, 'base64url').toString());
  return dados.exp > Date.now() / 1000 ? dados : null;
}

// ---------------- usuários: banco (Supabase) ou arquivo local ----------------
const db = require('./db');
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

async function login(usuario, senha) {
  const u = acharUsuario(await usuarios(), usuario);
  if (!u || !u.ativo || !senhaConfere(String(senha || ''), u.senha)) return null;
  return { token: criarToken({ u: u.usuario, t: 'login' }, DIAS_TOKEN * 86400), usuario: u.usuario, nome: u.nome, papel: u.papel || 'tecnico', trocarSenha: !!u.trocar_senha, pedirNome: semNome(u), modulos: modulosDe(u) };
}

// Confere o token da requisição e se o usuário continua ativo (desativar bloqueia em até 30 s)
async function usuarioDaRequisicao(req) {
  const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const d = lerToken(tok);
  if (!d || d.t !== 'login') return null;
  const u = (await usuarios()).find(x => x.usuario === d.u);
  return u && u.ativo ? { usuario: u.usuario, nome: u.nome, papel: u.papel || 'tecnico', trocarSenha: !!u.trocar_senha, pedirNome: semNome(u), modulos: modulosDe(u) } : null;
}

// Módulos do CTA HUB que a pessoa pode abrir. Moderador: todos ('*').
// Contas criadas antes do HUB (sem lista definida) continuam com o CTA CyberBot.
function modulosDe(u) {
  if ((u.papel || 'tecnico') === 'admin') return ['*'];
  return Array.isArray(u.modulos) ? u.modulos : ['cyberbot'];
}
const podeAbrir = (usuario, chave) => usuario.modulos.includes('*') || usuario.modulos.includes(chave);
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
}

// Ações do moderador sobre as contas
async function gerenciar({ acao, usuario, senha, nome, papel, modulos }, quem) {
  const alvo = acharUsuario(await usuarios(), usuario);
  const exigir = c => { if (!c) throw new Error('Usuário não encontrado.'); return { ...c }; };
  const validarSenha = s => { if (!s || String(s).length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.'); };
  let u;
  switch (acao) {
    case 'adicionar':
      if (!usuario || !/^[\w.@-]{3,40}$/.test(usuario)) throw new Error('Usuário inválido (use letras, números, ponto ou traço).');
      if (alvo) throw new Error('Esse usuário já existe.');
      validarSenha(senha);
      u = { usuario: usuario.trim(), nome: nome || usuario, senha: hashSenha(String(senha)), papel: papel === 'admin' ? 'admin' : 'tecnico', ativo: true, trocar_senha: true, modulos: limparModulos(modulos) };
      break;
    case 'modulos': u = exigir(alvo); u.modulos = limparModulos(modulos); break;
    case 'senha': validarSenha(senha); u = exigir(alvo); u.senha = hashSenha(String(senha)); u.trocar_senha = u.usuario !== quem; break;
    case 'desativar':
      u = exigir(alvo);
      if (u.usuario === quem) throw new Error('Você não pode desativar a sua própria conta.');
      u.ativo = false; break;
    case 'ativar': u = exigir(alvo); u.ativo = true; break;
    case 'papel':
      u = exigir(alvo);
      if (u.usuario === quem) throw new Error('Você não pode mudar o seu próprio papel.');
      u.papel = papel === 'admin' ? 'admin' : 'tecnico'; break;
    default: throw new Error('Ação desconhecida.');
  }
  await salvarUsuario(u);
  return listarPublico();
}
const listarPublico = async () => (await usuarios()).map(({ senha, ...u }) => ({ ...u, papel: u.papel || 'tecnico', modulos: modulosDe(u) }));

module.exports = { podeAbrir, definirNome, trocarPropriaSenha, gerenciar, listarPublico, lerUsuarios, salvarUsuarios, hashSenha, criarToken, lerToken, login, usuarioDaRequisicao, migrarParaBanco };
