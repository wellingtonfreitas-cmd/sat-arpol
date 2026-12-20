// Aplicativos web dos módulos do CTA HUB (ex.: CTA SCREEN), servidos só para quem tem acesso.
// O HUB pede um passe curto (/api/hub/abrir) e abre /modulo/<chave>?passe=... dentro de um quadro.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PASTA = path.join(__dirname, '..', 'modulos');

// Script colocado no fim da página do módulo quando ela roda dentro do HUB
const PONTE = `<script>/* CTA HUB · ponte */(function(){
  if (window.top === window) return;
  var cruzado = false; try { void window.top.location.href; } catch (e) { cruzado = true; }
  // Em quadro de outro endereço (app do Windows/Android) o navegador bloqueia a janela "Salvar como":
  // o módulo usa o download comum e a escolha de arquivo comum.
  if (cruzado) { try { delete window.showSaveFilePicker; delete window.showOpenFilePicker; } catch (e) {} }
  window.addEventListener('load', function(){
    var b = document.getElementById('bHub');
    if (b) { b.title = 'Voltar ao CTA'; b.onclick = function(ev){ ev.preventDefault(); window.parent.postMessage({ type: 'cta-modulo:voltar-hub' }, '*'); }; }
  });
})();</script>`;

const cache = {};
function carregar(chave) {
  if (!/^[a-z0-9-]{2,40}$/.test(chave)) return null;
  if (cache[chave]) return cache[chave];
  const arq = path.join(PASTA, chave, 'index.html');
  if (!fs.existsSync(arq)) return null;
  let html = fs.readFileSync(arq, 'utf8');
  const fim = html.lastIndexOf('</body>');
  html = fim >= 0 ? html.slice(0, fim) + PONTE + html.slice(fim) : html + PONTE;
  const bruto = Buffer.from(html);
  cache[chave] = { bruto, gzip: zlib.gzipSync(bruto, { level: 9 }) };
  return cache[chave];
}

const temApp = chave => fs.existsSync(path.join(PASTA, String(chave).replace(/[^a-z0-9-]/g, ''), 'index.html'));

// Com "extra" (script de configuração da sessão, ex.: passe do ARInspec) a página é montada na hora, sem cache.
function servir(req, res, chave, extra) {
  if (extra) {
    const arq = path.join(PASTA, String(chave).replace(/[^a-z0-9-]/g, ''), 'index.html');
    if (!fs.existsSync(arq)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Módulo não encontrado.'); }
    let html = fs.readFileSync(arq, 'utf8');
    const i = html.indexOf('<script');
    html = i >= 0 ? html.slice(0, i) + extra + html.slice(i) : html + extra;
    return enviarHtml(req, res, comPonte(html));
  }
  const m = carregar(chave);
  if (!m) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Módulo não encontrado.'); }
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
    ...(gz ? { 'content-encoding': 'gzip' } : {}),
  });
  res.end(gz ? m.gzip : m.bruto);
}

// Envia um HTML montado na hora (com gzip quando o navegador aceita)
function enviarHtml(req, res, html) {
  const bruto = Buffer.from(html);
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
  res.end(gz ? zlib.gzipSync(bruto, { level: 6 }) : bruto);
}
const comPonte = html => { const fim = html.lastIndexOf('</body>'); return fim >= 0 ? html.slice(0, fim) + PONTE + html.slice(fim) : html + PONTE; };

module.exports = { servir, temApp, enviarHtml, comPonte };
