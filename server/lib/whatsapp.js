// Conversa exportada do WhatsApp → linhas de planilha (data, hora, autor, mensagem, anexo).
// Aceita os formatos do Android ("10/12/2026 14:30 - Fulano: texto") e do iPhone ("[10/12/2026, 14:30:15] Fulano: texto"),
// com ano de 2 ou 4 dígitos, mensagens de várias linhas e avisos do sistema (entrou, saiu, criptografia…).
const crypto = require('crypto');

const RX_LINHA = /^‎?\[?(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([aApP]\.?\s?[mM]\.?)?\]?\s*(?:[-–—]\s*)?(.*)$/;
const RX_ANEXO = /<(m[ií]dia oculta|media omitted|anexado:[^>]*|attached:[^>]*)>|\(arquivo anexado\)|\b(IMG|VID|AUD|PTT|DOC|STK)-\d{8}-WA\d+\.\w+|\.(jpe?g|png|webp|mp4|opus|pdf|docx?|xlsx?) \(arquivo anexado\)/i;
const SISTEMA = /criptografia de ponta a ponta|end-to-end encrypted|criou o grupo|created group|adicionou|added|saiu$|left$|entrou usando|joined using|removeu|removed|mudou (o nome|a descrição|a imagem)|changed (the|this)|mensagem apagada|this message was deleted|mensagem foi apagada|você apagou|ligação de voz perdida|missed voice call|é um contato|security code/i;

function lerConversa(texto) {
  const linhas = String(texto || '').replace(/\r/g, '').split('\n');
  const msgs = [];
  let atual = null, reconhecidas = 0;
  for (const bruta of linhas) {
    const l = bruta.replace(/[‎‏‪-‮]/g, '');
    const m = RX_LINHA.exec(l);
    if (m) {
      let [, dd, mm, aa, hh, mi, , ampm, resto] = m;
      let ano = Number(aa); if (ano < 100) ano += 2000;
      let h = Number(hh);
      if (ampm) { const pm = /p/i.test(ampm); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
      const data = `${ano}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      const hora = `${String(h).padStart(2, '0')}:${mi}`;
      const p = resto.indexOf(': ');
      let autor = '', msg = resto;
      // "Fulano: texto"; avisos do sistema não têm autor
      if (p > 0 && p < 60) { autor = resto.slice(0, p).trim(); msg = resto.slice(p + 2); }
      atual = { data, hora, autor, msg, sistema: !autor || SISTEMA.test(msg) };
      msgs.push(atual); reconhecidas++;
    } else if (atual) {
      atual.msg += '\n' + l;
    }
  }
  // corrige dia/mês invertidos (exportação em inglês: MM/DD): se algum "mês" passa de 12, troca
  if (msgs.some(x => Number(x.data.slice(5, 7)) > 12)) for (const x of msgs) { const [a, m, d] = x.data.split('-'); x.data = `${a}-${d}-${m}`; }
  let n = 0;
  const saida = [];
  for (const x of msgs) {
    x.msg = x.msg.trim();
    if (x.sistema && !x.autor) continue;
    const anexo = RX_ANEXO.test(x.msg) ? (x.msg.match(RX_ANEXO)[0] || 'anexo') : '';
    saida.push({ n: ++n, data: x.data, hora: x.hora, autor: mascararAutor(x.autor), msg: x.msg, anexo });
  }
  return { msgs: saida, reconhecidas, linhas: linhas.length, ehWhatsapp: reconhecidas >= 3 && reconhecidas >= linhas.filter(l => l.trim()).length * 0.2 };
}

// autor salvo como número de telefone vira "Contato ...1234"
function mascararAutor(a) {
  const d = String(a || '').replace(/\D/g, '');
  if (d.length >= 8 && /^[+\d\s()-]+$/.test(a)) return 'Contato …' + d.slice(-4);
  return String(a || '').slice(0, 60);
}

// identifica a conversa (para lembrar até onde já foi lida): nome do arquivo sem extensão, cópias "(1)" e pastas
function chaveConversa(nome) {
  return String(nome || '').split('›').pop().replace(/\.(txt|zip)$/i, '').replace(/\s*\(\d+\)\s*$/, '')
    .replace(/^(conversa do whatsapp com|whatsapp chat with)\s*/i, '').trim().toLowerCase().slice(0, 80) || 'conversa';
}

const assinatura = m => crypto.createHash('sha1').update(`${m.data} ${m.hora} ${m.autor} ${m.msg}`).digest('hex').slice(0, 12);

module.exports = { lerConversa, chaveConversa, assinatura, mascararAutor };
