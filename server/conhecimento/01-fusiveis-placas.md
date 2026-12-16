# Procedimento CTA: teste de fusíveis em placas eletrônicas (VRF/VRV, inverter, split)
Assunto: diagnóstico elétrico · Equipamento: VRF, VRV, Set Free, inverter, split, placas eletrônicas
Palavras-chave: fusível, fusivel, F1, F2, F1U, FU1, EF, queimado, aberto, continuidade, placa, PCB, Hitachi Set Free, Daikin VRV, LG Multi V, Samsung DVM, Midea, Gree

## 1. Segurança antes do teste (obrigatório)
1. Desligue o disjuntor/seccionadora da unidade (condensadora ou evaporadora) e faça bloqueio e etiquetagem (NR-10).
2. Placas inverter (condensadora, placa de filtro, placa do inversor, placa do ventilador DC) guardam tensão alta no barramento DC (capacitores eletrolíticos grandes): em 380/400 V trifásico o barramento chega a cerca de 540 a 650 V CC; em 220 V, cerca de 310 V CC.
3. Espere a descarga (normalmente 5 a 10 minutos; o manual de serviço de cada fabricante informa o tempo) e NÃO confie só no LED de carga apagado: MEÇA com o multímetro em V CC nos terminais do barramento (P/N, + / − dos capacitores ou pontos indicados no manual). Só toque na placa com menos de 10 V CC (alguns manuais aceitam até 50 V CC).
4. Use multímetro CAT III ou superior, pontas em bom estado e EPI para eletricidade.

## 2. Como medir o fusível
1. Com tudo desenergizado e descarregado, isole o fusível do circuito: retire o fusível do porta-fusível (vidro ou cerâmico de encaixe). Se for soldado na placa, desconecte os conectores ligados àquele circuito ou levante um dos terminais, para a leitura não passar por outro caminho da placa.
2. Multímetro na escala de continuidade (bip) ou na menor escala de resistência (Ω). Encoste as pontas uma na outra antes: o valor lido é a resistência das pontas (desconte da medida).
3. Uma ponta em cada extremidade metálica do fusível:
   - Fusível bom: bipa e mostra praticamente 0 Ω (tipicamente abaixo de 0,5 Ω, já descontadas as pontas).
   - Fusível aberto (queimado): não bipa e o visor mostra OL ou 1 (circuito aberto).
4. Medida de tensão como teste complementar (com a placa energizada, só para técnico habilitado e com a tampa/proteções no lugar): tensão de entrada presente de um lado do fusível e ausente do outro lado indica fusível aberto. O teste definitivo é a continuidade com tudo desligado.
5. Fusível de vidro escurecido ou com o filamento vaporizado indica curto forte (corrente muito acima da nominal); filamento só rompido no meio indica sobrecarga moderada ou fadiga.

## 3. Valor do fusível: sempre o da placa
- O valor correto está serigrafado na placa ao lado do fusível (ex.: "F1 3,15A 250V", "T5AL250V") e no diagrama elétrico colado na tampa da unidade e no manual de serviço. Confira as três informações: corrente (A), tensão (V) e tipo de atuação (T = retardado/temporizado, F = rápido).
- Faixas que aparecem com frequência (só como referência, nunca para escolher a peça): fusível de comando da placa principal 3,15 A a 5 A / 250 V; fusíveis de entrada/potência de placa inverter de dezenas de ampères, variando com a capacidade (HP) da unidade.
- Nunca substitua por um fusível de corrente maior, de tipo diferente (rápido no lugar de retardado ou o contrário) ou por fio/"jumper": além de perder a proteção, isso transforma um defeito barato (fusível) em perda da placa e risco de incêndio.

## 4. Fusível queimado: ache a causa antes de trocar
Nunca troque o fusível e religue sem investigar. Se ele abrir de novo, a placa ou a carga a jusante tem defeito:
- Fusível de comando (placa principal/evaporadora) aberto: verifique curto na fonte chaveada (transistor/MOSFET chaveador, diodos, CI regulador), varistor em curto (estourado ou rachado, típico de surto na rede), bobina de válvula (EEV, válvula 4 vias, solenoides) em curto, motor do ventilador/flap em curto, ou fiação de comunicação ligada por engano na alimentação (ex.: 220 V nos bornes de comunicação).
- Fusível de entrada/potência de placa inverter aberto: teste a ponte retificadora e o módulo IPM em escala de diodo (procedimento CTA de IPM), o capacitor do barramento, o reator/indutor, o compressor (enrolamentos e isolamento com megômetro) e o motor do ventilador DC.
- Placa do ventilador DC: teste o motor (enrolamentos equilibrados entre fases e isolamento para a carcaça) antes de trocar placa ou fusível.
- Rede elétrica: confira tensão, desequilíbrio entre fases (no trifásico, normalmente até 2% a 3% conforme fabricante), sequência de fase, aterramento e se houve surto (raio, manobra da concessionária). Varistor estourado é forte sinal de surto.
