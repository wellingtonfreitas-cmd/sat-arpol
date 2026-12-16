// Notas técnicas curadas pelo CTA (pasta server/conhecimento/*.md): entram na base do bot sozinhas ao iniciar o servidor.
// Cada nota tem uma "impressão digital" do texto: se o arquivo mudar, a versão antiga sai e a nova entra.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');

const PASTA = path.join(__dirname, '..', 'conhecimento');

async function semear() {
  if (!db.ativo || !fs.existsSync(PASTA)) return;
  const baseDados = require('./baseDados');
  for (const arq of fs.readdirSync(PASTA).filter(f => f.endsWith('.md')).sort()) {
    try {
      const texto = fs.readFileSync(path.join(PASTA, arq), 'utf8');
      const hash = crypto.createHash('sha1').update(texto).digest('hex').slice(0, 10);
      const origem = `cta-curado:${arq}:${hash}`;
      const titulo = (/^#\s+(.+)$/m.exec(texto) || [, arq])[1].trim();
      const assunto = (/^Assunto:\s*([^·\n]+)/m.exec(texto) || [, ''])[1].trim();
      const equipamento = (/Equipamento:\s*(.+)$/m.exec(texto) || [, ''])[1].trim().slice(0, 200);
      const antigos = await db.selecionar('documentos', `select=id,origem,status&origem=like.${encodeURIComponent(`cta-curado:${arq}:*`)}`);
      if (antigos.some(d => d.origem === origem && d.status !== 'erro')) continue;   // já está e igual
      for (const d of antigos) await db.apagar('documentos', `id=eq.${d.id}`);
      await baseDados.cadastrar({ tipo: 'nota', titulo, assunto, equipamento, link: origem, texto }, {}, 'cta');
      console.log(`[CTA] nota técnica curada ${antigos.length ? 'atualizada' : 'incluída'} na base: ${titulo}`);
    } catch (e) { console.error('[CTA] nota curada', arq, e.message); }
  }
}

module.exports = { semear };
