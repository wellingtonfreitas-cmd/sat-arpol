// Treinamento NR-06 EAD (EPI e EPC) — ARPOL Conforto Térmico.
// Conteúdo das aulas e do "Vamos praticar": web/tst/treinamento.html (o gabarito de lá é só de treino).
// A AVALIAÇÃO FINAL fica aqui: as respostas certas nunca vão para o navegador antes de a pessoa responder.
module.exports = {
  id: 'nr6',
  titulo: 'Treinamento NR-06 EAD',
  subtitulo: 'Equipamento de Proteção Individual e Coletiva (EPI/EPC)',
  empresa: 'ARPOL Conforto Térmico',
  cargaMin: 30,          // carga horária planejada, como no curso original
  notaMinima: 70,        // % para aprovação e emissão do certificado
  modulos: ['Fundamentos: EPI, EPC e Normas', 'Hierarquia de Controle e Obrigações Legais', 'Auditiva, Respiratória e Olhos/Rosto', 'Mãos, Pés, Cabeça, Vestimenta e Cinto', 'Higienização, Conservação e Cultura'],
  prova: [
    { q: 'Segundo a NR-06, qual é a real finalidade do EPI?', o: ['Eliminar 100% os acidentes', 'Atuar no controle do risco (minimizar, reduzir, neutralizar e proteger)', 'Substituir a necessidade de treinamento'], c: 1, e: 'Mesmo com uso correto, o EPI não elimina 100% o risco de acidente; ele controla o risco e reduz lesões.' },
    { q: 'No fluxograma comparativo, como o EPC atua?', o: ['No homem, para evitar lesão', 'No ambiente, para eliminar/neutralizar o risco', 'Apenas na ficha de EPI'], c: 1, e: 'EPC → AMBIENTE → ELIMINA/NEUTRALIZA → RISCO.' },
    { q: 'Qual norma cita a inviabilidade técnica de EPCs como justificativa para uso complementar de EPIs?', o: ['NR-09', 'NR-35', 'NR-12'], c: 0, e: 'De acordo com a NR-09, quando comprovada inviabilidade técnica do EPC, adotam-se medidas administrativas e EPIs.' },
    { q: 'Qual é o nível 1 (mais prioritário) e o nível 5 (último recurso) na Hierarquia de Controle de Riscos?', o: ['1. EPI | 5. Eliminação', '1. Eliminação | 5. EPI', '1. Sinalização | 5. Substituição'], c: 1, e: 'A pirâmide invertida começa em 1. Eliminação e termina em 5. EPI.' },
    { q: 'A empresa pode descontar o valor de um EPI danificado ou entregue na folha de pagamento?', o: ['Sim, sempre', 'Não, é proibido realizar desconto na folha pela entrega de EPI', 'Apenas se for luva'], c: 1, e: 'O fornecimento do EPI é obrigatório e gratuito.' },
    { q: 'A recusa injustificada ao uso do EPI constitui ato faltoso previsto em qual artigo da CLT?', o: ['Art. 191 CLT', 'Art. 482 CLT', 'Art. 500 CLT'], c: 1, e: 'Art. 482 da CLT — sujeito a advertência até demissão por justa causa.' },
    { q: 'No protetor auricular tipo plug pré-moldado, quanto dele deve ficar dentro do canal auditivo?', o: ['Pelo menos 1/2 a 3/4', 'Apenas a pontinha', '100% escondido'], c: 0, e: 'Para melhor ajuste e vedação, pelo menos 1/2 a 3/4 deve estar inserido.' },
    { q: 'Ao colocar o respirador PFF2, como deve ser ajustado o clipe nasal metálico?', o: ['Com uma mão apenas', 'Com as duas mãos, do centro para as extremidades', 'Não precisa ajustar'], c: 1, e: 'O uso de apenas uma mão pode prejudicar a vedação.' },
    { q: 'Qual é a Classe do capacete que protege contra impacto de objetos E choques elétricos?', o: ['Classe A', 'Classe B', 'Classe C'], c: 1, e: 'Classe A: impacto. Classe B: impacto + choques elétricos.' },
    { q: 'Qual etiqueta no cinto paraquedista indica dois pontos simultâneos de engate contra queda?', o: ['Letra "A"', 'Letras "A/2"', 'Letra "Z"'], c: 1, e: '"A" = ponto único; "A/2" = dois pontos simultâneos.' },
  ],
};
