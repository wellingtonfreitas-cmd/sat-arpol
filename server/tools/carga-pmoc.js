// Carga dos contratos de PMOC. Uso:  node tools/carga-pmoc.js            (simulação, não grava nada)
//                                    node tools/carga-pmoc.js --gravar    (grava; só depois da aprovação do dry-run)
// Local: SAT_DATA_DIR=/tmp/cta-dados node tools/carga-pmoc.js
const pmoc = require('../lib/pmoc');
const { CONTRATOS, carregar, conferir } = require('../lib/pmocCarga');

(async () => {
  const gravar = process.argv.includes('--gravar');
  const linhas = carregar();
  const rel = await pmoc.cargaEmMassa('sistema', linhas, CONTRATOS, { gravar });
  console.log(gravar ? 'GRAVADO' : 'SIMULAÇÃO (nada foi gravado)', `· ${linhas.length} linhas no arquivo`);
  for (const [nome, r] of Object.entries(rel.contratos)) {
    const esp = CONTRATOS.find(c => c.nome === nome).esperado;
    console.log(`${nome.padEnd(20)} ${r.clienteNovo ? 'contrato novo ' : 'contrato já existe'} | origem ${String(r.ativosNaOrigem).padStart(3)} (esperado ${esp}) | ativos novos ${r.ativosNovos}, atualizados ${r.ativosAtualizados} | unidades novas ${r.unidadesNovas.length} | sem modelo ${r.semModelo}, sem série ${r.semSerie}, sem capacidade ${r.semCapacidade}`);
    if (r.unidadesNovas.length) console.log('   unidades:', r.unidadesNovas.join(' · '));
  }
  console.log('Repetidos dentro do arquivo (ignorados):', rel.total.repetidosNaOrigem, '| rejeitadas:', rel.rejeitadas.length);
  rel.rejeitadas.forEach(x => console.log('   rejeitada:', x.cliente, x.tag, x.motivo));
  const div = conferir(rel);
  if (div.length) { console.log('DIVERGÊNCIA:\n - ' + div.join('\n - ')); process.exitCode = 2; } else console.log('Totais batem com o esperado (1.071 ativos).');
})().catch(e => { console.error('Erro:', e.message); process.exit(1); });
