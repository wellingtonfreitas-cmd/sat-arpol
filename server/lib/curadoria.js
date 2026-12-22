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

// ---------------- Textos oficiais de legislação (domínio público: lei, portaria, NR, resolução) ----------------
// O servidor baixa direto da fonte do governo e grava o texto integral na base. Se a 1ª fonte falhar, tenta a próxima.
const FONTES_OFICIAIS = [
  { chave: 'lei-13589-2018', titulo: 'Lei 13.589/2018 (PMOC) – texto oficial', assunto: 'legislação PMOC',
    urls: ['https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13589.htm'] },
  { chave: 'portaria-ms-3523-1998', titulo: 'Portaria MS 3.523/1998 (regulamento técnico de climatização e PMOC) – texto oficial', assunto: 'legislação PMOC',
    urls: ['https://bvsms.saude.gov.br/bvs/saudelegis/gm/1998/prt3523_28_08_1998.html', 'https://www.normasbrasil.com.br/norma/portaria-3523-1998_181096.html'] },
  { chave: 'nr-10-vigente', titulo: 'NR-10 – texto em vigor até 31/05/2027 (Portaria 598/2004 e alterações) – texto oficial', assunto: 'segurança em eletricidade',
    urls: ['https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/arquivos/normas-regulamentadoras/nr-10-atualizada-2019-1.pdf'] },
  { chave: 'nr-13-oficial', titulo: 'NR-13 (caldeiras, vasos de pressão, tubulações e tanques metálicos) – texto oficial do Ministério do Trabalho', assunto: 'segurança vasos de pressão',
    urls: ['https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/arquivos/normas-regulamentadoras/nr-13.pdf', 'https://www.normaslegais.com.br/legislacao/trabalhista/nr/nr13.htm'] },
  { chave: 'cdc-legionella-torres', titulo: 'CDC – Controlling Legionella in Cooling Towers (original em inglês, domínio público EUA)', assunto: 'Legionella torre de resfriamento',
    urls: ['https://www.cdc.gov/control-legionella/media/pdfs/Control-Toolkit-Cooling-Towers.pdf'] },
  { chave: 'cdc-legionella-wmp', titulo: 'CDC – Developing a Legionella Water Management Program (original em inglês, domínio público EUA)', assunto: 'Legionella plano de gestão da água',
    urls: ['https://www.cdc.gov/control-legionella/media/pdfs/toolkit.pdf'] },
  { chave: 'ecdc-legionella-pt', titulo: 'ECDC – Legionella: prevenção em alojamentos (folheto em português) – © ECDC, licença CC BY 4.0 (creativecommons.org/licenses/by/4.0), texto original sem modificação', assunto: 'Legionella prevenção',
    urls: ['https://ecdc.europa.eu/sites/default/files/documents/ECDC_2016_00190000_PT_TRA-rev.pdf'] },
  { chave: 'conama-267-2000', titulo: 'Resolução CONAMA 267/2000 (substâncias que destroem a camada de ozônio) – texto oficial', assunto: 'legislação ambiental fluidos refrigerantes',
    urls: ['https://cetesb.sp.gov.br/inventario-gee-sp/wp-content/uploads/sites/34/2014/08/resolucao_conama_n_267_14_setembro_2000.pdf'] },
];

// HTML de página de legislação → texto limpo (sem menus, sem trechos revogados riscados)
function textoDeHtml(buf, tipo = '') {
  let cs = (/charset=([\w-]+)/i.exec(tipo) || [])[1];
  const bruto = buf.toString('latin1');
  if (!cs) cs = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(bruto) || [])[1] || 'utf-8';
  let html;
  try { html = new TextDecoder(/1252|8859|latin/i.test(cs) ? 'windows-1252' : cs).decode(buf); } catch { html = buf.toString('utf8'); }
  const ent = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ordm: 'º', ordf: 'ª', sect: '§', deg: '°', ndash: '–', mdash: '—',
    laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', middot: '·', sup2: '²', sup3: '³', frac12: '½', plusmn: '±', micro: 'µ' };
  // letras acentuadas: &aacute; &Atilde; &ccedil; &ocirc; &uuml; ...
  const acento = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327' };
  return html
    .replace(/<(script|style|head|nav|footer|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(strike|s|del)\b[\s\S]*?<\/\1>/gi, ' ')                 // texto revogado aparece riscado
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d|table)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-zA-Z])(acute|grave|circ|tilde|uml|cedil);/g, (_, l, a) => (l + acento[a]).normalize('NFC'))
    .replace(/&([a-z0-9]+);/gi, (m, n) => ent[n] ?? ent[n.toLowerCase()] ?? m)
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function semearFontes() {
  if (!db.ativo) return;
  const baseDados = require('./baseDados');
  for (const f of FONTES_OFICIAIS) {
    try {
      const ja = await db.selecionar('documentos', `select=id,status&titulo=eq.${encodeURIComponent(f.titulo)}`);
      if (ja.some(d => d.status !== 'erro')) continue;
      for (const d of ja) await db.apagar('documentos', `id=eq.${d.id}`);
      let feito = false, ultimoErro = '';
      for (const url of f.urls) {
        try {
          const r = await fetch(url, { signal: AbortSignal.timeout(45000), headers: { 'user-agent': 'Mozilla/5.0 (CTA Arpol)' } });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const tipo = r.headers.get('content-type') || '', buf = Buffer.from(await r.arrayBuffer());
          const meta = { tipo: 'manual', titulo: f.titulo, assunto: f.assunto, link: url };   // a fonte abre o texto no site do governo
          if (/pdf/i.test(tipo) || /\.pdf($|\?)/i.test(url)) await baseDados.cadastrar(meta, { buffer: buf, nomeArquivo: f.chave + '.pdf', tipoArquivo: 'application/pdf' }, 'cta');
          else {
            const texto = textoDeHtml(buf, tipo);
            if (texto.length < 800) throw new Error('página sem o texto da norma');
            await baseDados.cadastrar({ ...meta, texto: `Fonte oficial: ${url}\n\n${texto}` }, {}, 'cta');
          }
          console.log(`[CTA] texto oficial incluído na base: ${f.titulo}`);
          feito = true; break;
        } catch (e) { ultimoErro = `${url}: ${e.message}`; }
      }
      if (!feito) console.warn(`[CTA] não consegui baixar "${f.titulo}" (${ultimoErro}); tento de novo no próximo início`);
    } catch (e) { console.error('[CTA] fonte oficial', f.chave, e.message); }
  }
}

module.exports = { semear, semearFontes, textoDeHtml, FONTES_OFICIAIS };
