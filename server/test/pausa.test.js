const test = require('node:test');
const assert = require('node:assert');
const { pausa, antesDaApi } = require('../lib/pausa');

test('pausa espera o tempo pedido', async () => {
  const t = Date.now(); await pausa(120);
  assert.ok(Date.now() - t >= 110);
});

test('antesDaApi espaça chamadas seguidas à mesma API e não atrasa outra API', async () => {
  process.env.API_INTERVALO_TESTE_MS = '150';
  const t = Date.now();
  await Promise.all([antesDaApi('teste'), antesDaApi('teste'), antesDaApi('teste')]);
  assert.ok(Date.now() - t >= 290, 'a 3ª chamada espera 2 intervalos');
  const t2 = Date.now(); await antesDaApi('outra');
  assert.ok(Date.now() - t2 < 50);
});
