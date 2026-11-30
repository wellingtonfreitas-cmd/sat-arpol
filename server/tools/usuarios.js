// Gerencia os usuários que podem entrar no S.A.T.
//
//   node tools/usuarios.js adicionar <usuario> <senha> "Nome Completo" [admin]
//   node tools/usuarios.js senha     <usuario> <nova-senha>
//   node tools/usuarios.js desativar <usuario>
//   node tools/usuarios.js ativar    <usuario>
//   node tools/usuarios.js listar
//
// Depois de alterar, faça commit/push do arquivo data/usuarios.json (só contém senhas criptografadas).
const { lerUsuarios, salvarUsuarios, hashSenha } = require('../lib/auth');

const [cmd, usuario, arg, nome, papel] = process.argv.slice(2);
const lista = lerUsuarios();
const achar = () => {
  const u = lista.find(x => x.usuario.toLowerCase() === String(usuario).toLowerCase());
  if (!u) { console.error('Usuário não encontrado:', usuario); process.exit(1); }
  return u;
};

switch (cmd) {
  case 'adicionar':
    if (!usuario || !arg) { console.error('Uso: adicionar <usuario> <senha> "Nome"'); process.exit(1); }
    if (arg.length < 6) { console.error('Use uma senha com pelo menos 6 caracteres.'); process.exit(1); }
    if (lista.some(x => x.usuario.toLowerCase() === usuario.toLowerCase())) { console.error('Usuário já existe.'); process.exit(1); }
    lista.push({ usuario, nome: nome || usuario, senha: hashSenha(arg), papel: papel === 'admin' ? 'admin' : 'tecnico', ativo: true, criado: new Date().toISOString() });
    break;
  case 'senha': achar().senha = hashSenha(arg); break;
  case 'desativar': achar().ativo = false; break;
  case 'ativar': achar().ativo = true; break;
  case 'listar':
    for (const u of lista) console.log(`${u.ativo ? '✔' : '✖'} ${u.usuario.padEnd(20)} ${(u.papel || 'tecnico').padEnd(8)} ${u.nome}`);
    process.exit(0);
  default:
    console.log(require('fs').readFileSync(__filename, 'utf8').split('\n').slice(0, 10).join('\n'));
    process.exit(0);
}
salvarUsuarios(lista);
console.log('OK.');
