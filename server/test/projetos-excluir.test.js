// Excluir módulo do HUB: só o login Administrador; CyberBot protegido; módulo padrão excluído não volta
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.SAT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cta-excl-'));
process.env.SAT_SEGREDO = 'segredo-de-teste-com-mais-de-24-caracteres';
delete process.env.SUPABASE_URL; delete process.env.SUPABASE_KEY;
const projetos = require('../lib/projetos');
const dono = { usuario: 'Administrador', nivel: 'admin', papel: 'admin', modulos: ['*'] };
const outroAdmin = { usuario: 'outro', nivel: 'admin', papel: 'admin', modulos: ['*'] };

test('só o login Administrador vê a opção e consegue excluir', async () => {
  assert.ok((await projetos.listar(dono)).find(p => p.chave === 'tst').podeExcluir);
  assert.ok(!(await projetos.listar(dono)).find(p => p.chave === 'cyberbot').podeExcluir);
  assert.ok(!(await projetos.listar(outroAdmin)).some(p => p.podeExcluir));
  await assert.rejects(() => projetos.apagar('tst', outroAdmin), /Somente o login Administrador/);
  await assert.rejects(() => projetos.apagar('cyberbot', dono), /CyberBot/);
});

test('módulo excluído some da lista e não volta; abrir por endereço também é barrado', async () => {
  await projetos.apagar('tst', dono);
  assert.ok(!(await projetos.listar(dono)).some(p => p.chave === 'tst'));
  assert.ok(!(await projetos.listar({ usuario: 'x', nivel: 'tecnico', modulos: ['*'] })).some(p => p.chave === 'tst'));
  assert.equal(await projetos.podeAbrirOculto(dono, 'tst'), false);
  await assert.rejects(() => projetos.apagar('tst', dono), /não encontrado/);
});

test('módulo criado pelo dono pode ser excluído', async () => {
  const p = await projetos.salvar({ nome: 'Teste Temp' }, 'Administrador');
  assert.ok((await projetos.listar(dono)).find(x => x.chave === p.chave).podeExcluir);
  await projetos.apagar(p.chave, dono);
  assert.ok(!(await projetos.listar(dono)).some(x => x.chave === p.chave));
});

test('ocultar e reexibir: só o login Administrador; oculto some para os outros', async () => {
  await assert.rejects(() => projetos.ocultar('screen', true, outroAdmin), /Somente o login Administrador/);
  await assert.rejects(() => projetos.ocultar('cyberbot', true, dono), /CyberBot/);
  await projetos.ocultar('screen', true, dono);
  assert.equal((await projetos.listar(dono)).find(p => p.chave === 'screen').status, 'oculto');
  assert.ok(!(await projetos.listar(outroAdmin)).some(p => p.chave === 'screen'));
  await projetos.ocultar('screen', false, dono);
  assert.ok((await projetos.listar(outroAdmin)).some(p => p.chave === 'screen'));
});
