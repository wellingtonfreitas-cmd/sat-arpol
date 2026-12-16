# Procedimento CTA: teste de módulo IPM, ponte retificadora e compressor inverter
Assunto: diagnóstico elétrico inverter · Equipamento: VRF, VRV, split inverter, chiller inverter
Palavras-chave: IPM, módulo de potência, IGBT, ponte retificadora, diodo, compressor inverter, enrolamento, U V W, megômetro, isolamento, L5, sobrecorrente, compressor não parte

## Segurança
Desenergize, bloqueie e etiquete; espere a descarga e MEÇA a tensão do barramento DC (P/N) até ficar abaixo de 10 V CC antes de tocar na placa. Desconecte os cabos do compressor (U, V, W) da placa antes dos testes.

## Teste do IPM (escala de diodo do multímetro, placa desenergizada, cabos do compressor desligados)
1. Identifique os terminais: P (+ do barramento), N (− do barramento) e as saídas U, V, W.
2. Ponta vermelha no N e preta em U, depois V, depois W: deve conduzir, como diodo (tipicamente 0,3 a 0,7 V), com valores iguais nas três fases.
3. Ponta vermelha em U, V, W e preta no P: deve conduzir, com valores semelhantes nas três fases.
4. Invertendo as pontas nos dois casos: não deve conduzir (OL).
5. Leitura perto de 0 V em qualquer par indica IGBT/diodo em curto; OL nos dois sentidos indica aberto; fases com valores muito diferentes entre si indicam módulo danificado.
6. Ponte retificadora: mesmo raciocínio entre as entradas CA e os terminais + / − (conduz num sentido, OL no outro, valores parecidos entre as entradas).
Obs.: o teste de diodo detecta curto e aberto; um IPM pode passar nesse teste e falhar em carga. Se os códigos de sobrecorrente persistirem com compressor bom, a placa inverter é a suspeita.

## Teste do compressor inverter (motor DC trifásico sem escovas)
1. Resistência entre U-V, V-W e W-U com multímetro (menor escala de Ω): as três devem ser praticamente iguais. São valores baixos, geralmente de décimos de ohm a poucos ohms, conforme o modelo; o valor exato está no manual de serviço. Diferença maior que cerca de 5% a 10% entre fases, zero ou aberto indica enrolamento com defeito.
2. Isolamento com megômetro de 500 V CC (ou 1000 V CC, se o fabricante permitir) entre cada terminal e a carcaça/tubulação: o mínimo usual é 1 MΩ (ou o valor do manual). Com compressor frio e óleo/refrigerante acumulado no cárter, a leitura pode cair: energize a resistência de cárter pelo tempo indicado e meça de novo antes de condenar.
3. Nunca ligue um compressor inverter direto na rede: ele só funciona pela placa inverter.
4. Compressor que não parte com enrolamentos e isolamento bons: verifique travamento mecânico (corrente de partida alta e código de sobrecorrente ou travamento), sequência dos cabos U/V/W conforme o diagrama, pressões equalizadas e líquido no cárter (falta de pré-aquecimento).

## Compressor monofásico ou trifásico de velocidade fixa (on/off)
- Monofásico: meça C-R, C-S e R-S; deve valer R-S ≈ C-R + C-S (S tem a maior resistência entre C e o enrolamento de partida). Isolamento para a carcaça ≥ 1 MΩ.
- Trifásico: as três resistências entre fases devem ser iguais; isolamento ≥ 1 MΩ.
- Protetor térmico interno aberto (compressor quente) dá leitura aberta: espere esfriar antes de concluir que o enrolamento abriu.
