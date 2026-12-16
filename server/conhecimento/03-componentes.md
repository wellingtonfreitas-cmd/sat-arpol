# Procedimento CTA: teste de capacitores, termistores, bobinas de válvula e motores
Assunto: diagnóstico de componentes · Equipamento: split, VRF, VRV, self, chiller
Palavras-chave: capacitor, capacímetro, µF, uF, termistor, sensor de temperatura, NTC, EEV, válvula de expansão eletrônica, bobina, válvula 4 vias, solenoide, motor ventilador, contator

## Capacitor (permanente/partida)
1. Desligue e descarregue o capacitor (resistor de descarga ou ponta isolada com resistor; nunca curto direto com chave de fenda).
2. Meça com capacímetro: deve estar dentro da tolerância da etiqueta (geralmente ±5% ou ±10%). Abaixo disso, substitua pelo mesmo µF e tensão igual ou maior.
3. Capacitor estufado, vazando ou com terminal oxidado: troque mesmo que a medida esteja boa.

## Termistor (sensor NTC)
1. Desconecte o sensor da placa e meça a resistência; compare com a tabela resistência × temperatura do fabricante para a temperatura real do ponto (meça com termômetro de contato). Valores comuns de referência a 25 °C: 5 kΩ, 10 kΩ, 15 kΩ, 20 kΩ ou 50 kΩ (sensor de descarga costuma ser de valor mais alto); a tabela do modelo é que vale.
2. Aberto (OL) ou em curto (perto de 0 Ω) = defeituoso. Valor fora da tabela com a temperatura medida = descalibrado.
3. Confira também o conector e se o sensor está bem fixado no tubo, com isolamento; sensor solto lê a temperatura errada e causa proteções.

## Bobina de válvula de expansão eletrônica (EEV)
1. Desconecte da placa e meça a resistência entre o comum e cada fase (bobina unipolar de 5 ou 6 fios) ou entre os pares (bipolar de 4 fios). As fases devem ter valores iguais entre si; o valor absoluto depende do fabricante (geralmente dezenas de ohms).
2. Fase aberta ou em curto = bobina com defeito. Bobina boa e válvula sem resposta: verifique a saída da placa e a mecânica da válvula (travada).
3. Ao energizar, a EEV faz o ruído de inicialização (clique ou zumbido de fechamento); ausência do ruído com bobina boa aponta para placa ou conector.

## Bobina de válvula 4 vias e solenoide
Resistência de dezenas a poucas centenas de ohms conforme a tensão da bobina; aberta ou em curto = defeituosa. Bobina boa e válvula sem comutar: verifique se chega tensão no conector e o diferencial de pressão mínimo para a válvula comutar.

## Motor do ventilador
- Motor CA: meça os enrolamentos e o capacitor; isolamento para a carcaça ≥ 1 MΩ.
- Motor DC (BLDC) com placa própria ou comandado pela placa: confira os enrolamentos (iguais entre fases), o isolamento e a girada livre do eixo; muitos motores DC trazem a eletrônica embutida e são testados medindo a alimentação (ex.: 310 V CC, 15 V CC) e o sinal de comando no conector, conforme o manual.

## Contator
Bobina com resistência coerente (não aberta, não em curto); contatos sem queima, com queda de tensão baixa em carga (alguns décimos de volt no máximo). Contato pitado ou colado: substitua.
