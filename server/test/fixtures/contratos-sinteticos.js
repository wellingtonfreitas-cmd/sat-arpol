// Planilha SINTÉTICA (nomes e dados inventados) para os testes. A planilha real não fica no repositório.
const CAB = ',Nº,Contrato,Gerente,Aniversário,Telefone,E-mail Gerente,Referência,Região,Equipe,Função,Colaboradores do contrato,Cobertura,Horário,Supervisão,Visita Fábrica,Apoio,Coordenador';
const lin = (n, ctr, o = {}) => `,${n},${ctr},${o.ger || ''},,,${o.mail || ''},,Zona X,"${o.eq || '1,0'}",${o.fn || '1 Mecânico'},${o.col || ''},${o.cob || ''},,${o.sup},${o.vis || ''},${o.apoio || ''},${o.coord}`;
const cont = (col, cob = '', apoio = '') => `,,,,,,,,,,,${col},${cob},,,,${apoio},`;
const DIVISAO = ['', ',DIVISÃO DE TESTE', '', CAB,
  ',ALFA UM · RESIDENTE · 6 contratos',
  lin(1, 'Atlas Teste', { sup: 'Alfa Um', coord: 'Chefe Alfa', eq: '3,0', col: 'Carlos Teste Alfa', cob: 'Dora Cobre Beta' }), cont('Eva Teste Gama'), cont('Definir'),
  lin(2, 'River One', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: 'Fabio Teste Delta Neto' }),
  lin(3, 'Edificio Passareli', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: 'Gil Teste Epsilon' }),
  lin(4, 'Sulamérica Asset', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: 'Iris Teste Zeta Segunda a sexta das 07 as 16h36' }),
  lin(5, 'Obra Teste', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: 'Iran' }), lin(6, 'Obra Teste', { sup: 'Alfa Um', coord: 'Chefe Alfa', col: '-' }),
  ',DUPLA · RESIDENTE · 1 contrato',
  lin(1, 'Unidade Dupla', { sup: 'Beto Um + Caio Dois', coord: 'Chefe Beta', eq: '15,0', col: 'Hugo Teste Eta' }),
  ',ALFA DOIS · VOLANTE · 2 contratos',
  lin(1, 'Icon Alphaville', { sup: 'Alfa Dois', coord: 'Chefe Beta', fn: 'Volante', col: 'Zeca Souza' }),
  lin(2, 'Volante Dois', { sup: 'Alfa Dois', coord: 'Chefe Beta', fn: 'Volante', col: 'Zeca Tavares Silva Sena', apoio: 'N/A' })].join('\n');
const PAINEL = ',,,,,,\n,RESUMO POR SUPERVISOR,,,,,\n,Supervisor,Tipo,Contratos residentes,Contratos volantes,Total de contratos,Equipe alocada (HC)\n' +
  ',Alfa Um,Residente,6,-,6,"8,0"\n,Beto Um + Caio Dois,Residente,2,-,2,"30,0"\n,Alfa Dois,Volante,-,2,2,"2,0"\n,TOTAL,,8,2,10,"40,0"\n' +
  ',,,,,,\n,TOTAL DE CONTRATOS,,CONTRATOS RESIDENTES,,CONTRATOS VOLANTES,\n,10,,8,,2,\n';
const FERR = 'Ferramentas Individuais (PMOC),Vida Util,Ferramentas Coletivas,Vida Util,Ferramentas Apoio,Vida Util,Ferramentas Preventiva Volante,Vida Util,Ferramentas Corretiva (PMOC + Corretiva),Ferramentas Especiais / Uso Coletivo,Insumos,fração/equip\n' +
  '3 itens,,1 itens,,1 itens,,1 itens,,1 itens,1 itens,2 itens,Considerando 200 equipamentos\nAlicate teste,2 anos,Bolsa teste,1,5 ano,Pá teste,2 anos,Chave teste,2 anos,Bomba teste,Medidor teste,Graxa teste,1 / 3 meses\n,,,,,,,,,,Pano teste,1 / 6 meses\n';
const TEMPOS = ' Tipo de equipamento,min\nQuadro Teste,10\nChiller Teste,60\n';
const ORIGEM = { divisao: DIVISAO, painel: PAINEL, ferramentas: FERR, tempos: TEMPOS };
module.exports = { ORIGEM, DIVISAO, PAINEL, FERR, TEMPOS };
