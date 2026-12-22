// Confiança das respostas do Cyber Bot: valores sem respaldo, ficha da conversa e grau de confiança.

const UNIDADES = '(?:psig|psia|psi|bar|kpa|mpa|kgf\\/cm²|kgf\\/cm2|btu\\/h|btu|kw|kva|hz|rpm|ohms?|ω|mω|kω|mΩ|µf|uf|vca|vcc|v|ma|a|w|°c|ºc|°f|k|%)';
const RX_VALOR = new RegExp(`(?<![\\w.,])(\\d{1,3}(?:\\.\\d{3})*(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)\\s?${UNIDADES}(?![\\wµ°º²/])`, 'gi');

// "1.234,5" / "1,5" / "380" → número canônico em texto ("1234.5", "1.5", "380")
const canon = s => { let x = String(s).trim(); if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(x)) x = x.replace(/\./g, ''); x = x.replace(',', '.'); const n = parseFloat(x); return Number.isFinite(n) ? String(n) : null; };
const numerosDe = texto => { const s = new Set(); for (const m of String(texto || '').matchAll(/\d{1,3}(?:\.\d{3})*(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g)) { const c = canon(m[0]); if (c !== null) s.add(c); } return s; };

// Valores com unidade que aparecem na resposta, mas em nenhum lugar do material que o bot recebeu
// (trechos da base, dados do CTA, o que o técnico escreveu, resultado das calculadoras).
function valoresSemFonte(resposta, material) {
  const conhecidos = numerosDe(material), faltam = [];
  for (const m of String(resposta || '').matchAll(RX_VALOR)) {
    const c = canon(m[1]); if (c === null || conhecidos.has(c)) continue;
    const rotulo = m[0].trim(); if (!faltam.includes(rotulo)) faltam.push(rotulo);
  }
  return faltam.slice(0, 6);
}

// Linha final "FICHA: ..." com o resumo da conversa (equipamento, sintoma, medições, decisões). Sai do texto e volta ao cliente.
function extrairFicha(texto) {
  let ficha = '';
  const limpo = String(texto || '').replace(/^\s*FICHA:\s*(.+)$/gim, (_, f) => { ficha = f.trim(); return ''; }).replace(/\n{3,}/g, '\n\n').trim();
  return { texto: limpo, ficha: ficha.slice(0, 900) };
}

const NAO_ACHEI = /n[ãa]o encontrei (isso |essa informa[çc][ãa]o |o que voc[êe] pediu )?na base/i;
// 'com-fonte': a resposta se apoia em trechos da base (ou em páginas da internet citadas); 'geral': conhecimento geral, confirmar em campo
function confianca({ texto, trechos = [], web = [], dadosCta = null }) {
  if (NAO_ACHEI.test(texto || '')) return 'geral';
  return (trechos.length || web.length || dadosCta) ? 'com-fonte' : 'geral';
}

const AVISO_VALORES = lista => `\n\n⚠️ Confirmar em campo: ${lista.join(', ')} ${lista.length === 1 ? 'não consta' : 'não constam'} no material consultado (base, dados do CTA ou o que foi informado).`;

// Plano B quando a IA falha: trechos mais relevantes da base, sem elaboração, com a fonte de cada um
function respostaDaBase(trechos = [], motivo = 'A IA está instável agora') {
  const bons = trechos.filter(t => t && t.texto).slice(0, 3);
  if (!bons.length) return '';
  const corpo = bons.map(t => `• ${String(t.texto).replace(/\s+/g, ' ').trim().slice(0, 650)}${String(t.texto).length > 650 ? '…' : ''}\n  (Fonte: ${t.fonte || 'base do CTA'}${t.pagina ? ', pág. ' + t.pagina : ''})`).join('\n\n');
  return `${motivo}, então não consegui elaborar a resposta. Segue o que a base do CTA tem sobre o assunto (trechos sem edição):\n\n${corpo}\n\nTente perguntar de novo em alguns instantes para receber a resposta completa.`;
}

module.exports = { respostaDaBase, valoresSemFonte, extrairFicha, confianca, AVISO_VALORES, NAO_ACHEI, canon };
