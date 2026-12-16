// Abre o app local (porta 8799) logado como admin e lê a lista de usuários. Requer Playwright e Chrome.
const { chromium } = require('playwright');
const B = 'http://localhost:8799';
(async () => {
  const r=await (await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario: 'admin', senha: 'teste-local-1' }) })).json();
  if(!r.token){console.log(r);process.exit(1)}
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const pg = await b.newPage({ viewport: { width: 1440, height: 950 } });
  pg.on('pageerror', e => console.log('ERRO', e.message));
  await pg.route(/googleapis\.com\/css|gstatic/, rt => rt.fulfill({ contentType: 'text/css', body: '' }));
  await pg.route(/jsdelivr|cdnjs/, rt => rt.fulfill({ contentType: 'text/javascript', body: '' }));
  await pg.goto(B); await pg.evaluate(t => { localStorage.setItem('sat_token', t); localStorage.setItem('sat_servidor', 'http://localhost:8799'); }, r.token);
  await pg.goto(B); await pg.waitForTimeout(2500);
  await pg.evaluate(() => document.querySelector('#btn-moderador').click()); await pg.waitForTimeout(1500);
  console.log(await pg.evaluate(() => [...document.querySelectorAll('#modal-moderador .papel')].slice(0,4).map(x=>x.textContent).join('\n')));
  const el=await pg.$('#modal-moderador .papel'); if(el) await el.screenshot({path:'/tmp/wt/ult.png'});
  await b.close();
})();
