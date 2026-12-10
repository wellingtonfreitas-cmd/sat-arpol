// Leitura de conversas exportadas do WhatsApp (Android e iPhone) e agrupamento de chamados por semana
const test = require('node:test');
const assert = require('node:assert');
const wa = require('../lib/whatsapp');
const { semanaDe, acharTag } = require('../lib/analiseConversas');

test('conversa do Android vira linhas de planilha', () => {
  const r = wa.lerConversa('10/12/2026 08:01 - As mensagens são protegidas com a criptografia de ponta a ponta.\n10/12/2026 08:02 - João: FC-03 pingando\nna sala 2\n10/12/2026 08:15 - +55 11 98765-4321: <Mídia oculta>\n11/12/2026 14:00 - Carlos: resolvido');
  assert.strictEqual(r.ehWhatsapp, true);
  assert.strictEqual(r.msgs.length, 3);
  assert.deepStrictEqual([r.msgs[0].data, r.msgs[0].hora, r.msgs[0].autor, r.msgs[0].msg], ['2026-12-10', '08:02', 'João', 'FC-03 pingando\nna sala 2']);
  assert.strictEqual(r.msgs[1].autor, 'Contato …4321');
  assert.ok(r.msgs[1].anexo);
});

test('conversa do iPhone com AM/PM e ano de 2 dígitos', () => {
  const r = wa.lerConversa('[10/12/26, 8:02:11 PM] Ana: teste\n[10/12/26, 8:05:00 PM] Ana: outra\n[11/12/26, 12:10:00 AM] Bruno: ok');
  assert.deepStrictEqual(r.msgs.map(m => `${m.data} ${m.hora}`), ['2026-12-10 20:02', '2026-12-10 20:05', '2026-12-11 00:10']);
});

test('semana de segunda a domingo e TAG reconhecida', () => {
  assert.strictEqual(semanaDe('2026-12-10').rotulo, 'Chamados semana 07/12 a 13/12');
  assert.strictEqual(acharTag({ tag: 'fc 03', desc: '' }, ['FC-03', 'CH-02']), 'FC-03');
  assert.strictEqual(acharTag({ tag: '', desc: 'chiller CH-02 com ruído' }, ['FC-03', 'CH-02']), 'CH-02');
});
