// Muda a versão do S.A.T em todos os lugares de uma vez.
//   node definir-versao.js 2 "Novidades desta versão"
//   node definir-versao.js 1.1 "Correção no modo conversa"
// Depois faça commit e push: o GitHub gera o .exe e o .apk e publica a atualização.
const fs = require('fs');
const [versao, notas] = process.argv.slice(2);
if (!/^\d+(\.\d+){0,2}$/.test(versao || '')) {
  console.error('Uso: node definir-versao.js <versao> "novidades"   (ex.: 2  ou  1.1)');
  process.exit(1);
}
const atual = fs.readFileSync('web/versao.js', 'utf8').match(/'([\d.]+)'/)[1];
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
if (cmp(versao, atual) <= 0) { console.error(`A nova versão precisa ser maior que a atual (${atual}).`); process.exit(1); }

fs.writeFileSync('web/versao.js', fs.readFileSync('web/versao.js', 'utf8').replace(/'[\d.]+'/, `'${versao}'`));

// número da versão nos endereços dos arquivos da web: o navegador busca os arquivos novos logo após publicar
const idx = fs.readFileSync('web/index.html', 'utf8').replace(/\?v=[\d.]+/g, `?v=${versao}`);
fs.writeFileSync('web/index.html', idx);

const semver = (versao.split('.').concat(['0', '0'])).slice(0, 3).join('.');
const pkg = JSON.parse(fs.readFileSync('desktop/package.json', 'utf8'));
pkg.version = semver;
fs.writeFileSync('desktop/package.json', JSON.stringify(pkg, null, 2) + '\n');

fs.writeFileSync('NOVIDADES.txt', `CTA V.${versao}\n\n${notas || 'Melhorias e correções.'}\n`);
console.log(`Versão alterada: CTA V.${atual} -> CTA V.${versao}. Agora faça commit e push.`);
