// Prévia local da carga de contratos. NÃO grava nada e a planilha NÃO fica no repositório.
// Uso: node tools/contratos-previa.js <pasta-com-os-4-csv> [saida.md]   (divisao-por-supervisor.csv, painel.csv, ferramentas-padrao.csv, tempo-de-rotina-pmoc.csv)
const fs = require('fs');
const path = require('path');
const g = require('../lib/contratosGestao');
const [pasta, saida] = process.argv.slice(2);
if (!pasta) { console.error('Informe a pasta com os 4 CSV (fora do repositório).'); process.exit(1); }
const ler = f => fs.readFileSync(path.join(pasta, f), 'utf8');
const md = g.relatorioMd(g.previa(g.carregar({ divisao: ler('divisao-por-supervisor.csv'), painel: ler('painel.csv'), ferramentas: ler('ferramentas-padrao.csv'), tempos: ler('tempo-de-rotina-pmoc.csv') }), {}), 'vazio (sem banco)');
if (saida) fs.writeFileSync(saida, md); else console.log(md);
