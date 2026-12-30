// Carga dos contratos de PMOC (22/12/2026): lê o CSV versionado em server/dados-origem e aplica pelo cadastro do PMOC.
// Idempotente: contrato = cliente; ativo = contrato + tag; ativo existente só recebe campos vazios. Nada é inventado ("não consta" = vazio).
const fs = require('fs');
const path = require('path');

const CSV = path.join(__dirname, '..', 'dados-origem', 'pmoc-ativos-7-clientes-2026-12-22.csv');
const CONTRATOS = [
  { nome: 'SulAmérica', supervisor: 'Thiago Pereira', contato: 'Suellen Nery', email: 'suellen.nery@sulamerica.com.br', diaEnvio: 5, esperado: 72 },
  { nome: 'Evolution', supervisor: 'Diego Sampaio', contato: 'Leonardo (coordenador)', email: 'evolutioncoordenador@hersil.com.br', diaEnvio: 5, esperado: 43 },
  { nome: 'Edifício Passarelli', supervisor: 'Thiago Pereira', contato: 'Willian', email: 'passarelli@hersil.com.br', diaEnvio: 5, esperado: 179 },
  { nome: 'Capital Plaza', supervisor: 'Thiago Pereira', contato: 'Maíra / Elisangela', email: 'capitalplaza@hersil.com.br', diaEnvio: 5, esperado: 50 },
  { nome: 'Edifício Jatobá', supervisor: 'Diego Sampaio', contato: 'Nilza', email: 'jatoba@hersil.com.br', diaEnvio: 5, esperado: 60 },
  { nome: 'River One', supervisor: 'Thiago Pereira', contato: 'Erika', email: 'riverone@hersil.com.br', diaEnvio: 5, esperado: 359 },
  { nome: 'Icon Alphaville', supervisor: 'Thiago Pereira', contato: 'Flavio Adelis', email: 'gerencia@iconalphaville.com.br', diaEnvio: 5, esperado: 308 },
];

// CSV com aspas e quebras de linha dentro do campo (ex.: unidade "1º andar\nconjunto 13")
function linhasCsv(texto) {
  const linhas = []; let cel = '', lin = [], q = false;
  texto = texto.replace(/^\uFEFF/, '');
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (q) { if (ch === '"') { if (texto[i + 1] === '"') { cel += '"'; i++; } else q = false; } else cel += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { lin.push(cel); cel = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && texto[i + 1] === '\n') i++; lin.push(cel); cel = ''; if (lin.some(x => x !== '')) linhas.push(lin); lin = []; }
    else cel += ch;
  }
  if (cel !== '' || lin.length) { lin.push(cel); linhas.push(lin); }
  return linhas;
}
function lerCsv(texto) {
  const linhas = linhasCsv(texto);
  const cab = linhas.shift().map(h => h.trim());
  return linhas.map(l => Object.fromEntries(cab.map((h, i) => [h, (l[i] || '').replace(/\s+/g, ' ').trim()])));
}
const carregar = () => lerCsv(fs.readFileSync(CSV, 'utf8'));

// Compara o resultado da carga com as quantidades esperadas; devolve as divergências
function conferir(rel) {
  const div = [];
  for (const c of CONTRATOS) { const r = rel.contratos[c.nome]; if (!r || r.ativosNaOrigem !== c.esperado) div.push(`${c.nome}: esperado ${c.esperado}, origem ${r ? r.ativosNaOrigem : 0}`); }
  const total = Object.values(rel.contratos).reduce((s, r) => s + r.ativosNaOrigem, 0);
  if (total !== 1071) div.push(`Total: esperado 1071, origem ${total}`);
  return div;
}

module.exports = { CONTRATOS, CSV, linhasCsv, lerCsv, carregar, conferir };
