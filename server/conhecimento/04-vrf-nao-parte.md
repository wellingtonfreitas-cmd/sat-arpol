# Procedimento CTA: VRF/VRV em teste (test run) com compressores que não partem
Assunto: comissionamento e diagnóstico · Equipamento: VRF, VRV, Daikin VRV III, VRV IV, Hitachi Set Free, LG Multi V, Samsung DVM, Midea, Gree, Toshiba SMMS
Palavras-chave: modo teste, test run, teste de funcionamento, operação de teste, compressor não parte, não liga, BS4, pré-aquecimento, cárter, válvula de serviço, U3, UF, U4, U1, U2, E3, E4, L5, L8, L9, LC, H2P

## Roteiro geral (qualquer fabricante)
1. Leia o código de erro e o estado dos LEDs/display da placa da condensadora antes de qualquer coisa: o código diz onde procurar. Anote também o código no controle das evaporadoras.
2. Pré-aquecimento do cárter: a maioria dos fabricantes exige a unidade energizada várias horas antes da primeira partida (Daikin VRV: 6 horas) para evaporar o refrigerante acumulado no óleo. Sem isso a placa pode bloquear a partida ou o compressor sofre golpe de líquido.
3. Alimentação: tensão nas três fases dentro da faixa, desequilíbrio baixo, sequência de fase correta (erro de fase invertida/falta de fase bloqueia a partida) e aterramento.
4. Válvulas de serviço (líquido e gás, e equalização quando houver) totalmente abertas. Muitos testes de comissionamento detectam válvula fechada e param com erro.
5. Comunicação e configuração: fiação de comunicação no borne certo (ex.: Daikin F1/F2 sem polaridade invertida entre sistemas, sem misturar alimentação), endereçamento e quantidade de evaporadoras reconhecidas igual à instalada, controle central e configurações de campo corretas.
6. Proteções e sensores: pressostatos de alta/baixa fechados, sensores de pressão e termistores lendo coerente com a pressão e a temperatura reais (compare com o manifold), carga de refrigerante adicional feita conforme o cálculo do projeto (comprimento de tubulação).
7. Inverter: se a placa manda partir e o compressor não parte, ou aparece código de sobrecorrente/inverter, siga o Procedimento CTA de IPM e compressor (enrolamentos, isolamento, IPM, placa inverter).

## Daikin VRV III: pontos específicos (confirme sempre no manual de serviço do modelo)
- Antes do teste: unidade energizada há pelo menos 6 horas (pré-aquecimento do cárter). Logo depois de energizar, a unidade não parte enquanto o LED de inicialização H2P estiver aceso/piscando (pode levar cerca de 12 minutos).
- Operação de teste (check operation): na placa principal da condensadora (A1P), em modo de ajuste 1 (H1P apagado, BS1 MODE), mantenha o botão BS4 (TEST) pressionado por 5 segundos ou mais com a unidade parada. H2P pisca durante o teste, que roda sozinho (em geral até cerca de 30 minutos) e verifica válvulas de serviço, carga de fluido e o reconhecimento das evaporadoras. Para interromper: BS3 (RETURN); o compressor ainda roda cerca de 30 segundos.
- Resultado nos LEDs da placa: H3P aceso = concluído normal; H2P aceso = concluído com anormalidade (veja o código no controle remoto). Feche os painéis frontais durante o teste para não falsear a leitura. Em alguns modelos o teste não roda com temperatura externa abaixo de −5 °C.
- Códigos Daikin frequentes quando o sistema não parte ou para no teste: U1 (fase invertida ou falta de fase), U2 (tensão de alimentação anormal), U3 (operação de teste não concluída), U4 (falha de comunicação entre interna e externa), UF (sistema não configurado: fiação de comunicação interna-externa errada, operação de teste não feita, válvula de serviço fechada ou placa da evaporadora com defeito), E3 (alta pressão), E4 (baixa pressão), F3 (temperatura de descarga alta); L5/L8/L9 (sobrecorrente ou travamento do compressor inverter), LC (falha de comunicação entre placa principal e placa inverter), P1 (desequilíbrio de tensão). No teste, E3, E4, F3 e UF também aparecem por válvula de serviço fechada ou carga de fluido errada.
- Com U3: execute ou repita a operação de teste até concluir sem erro; o sistema não opera normalmente sem ela.

## Como responder em campo
Peça o código de erro e o LED da placa, se a unidade ficou energizada pelo tempo de pré-aquecimento, se as válvulas estão abertas e a tensão/sequência de fase. Com o código em mãos, siga o caminho específico daquele código no manual de serviço.
