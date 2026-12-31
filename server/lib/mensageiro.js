// Envio dos dados de primeiro acesso por WhatsApp e e-mail.
// - WhatsApp automático: WhatsApp Business (API oficial da Meta). Precisa das variáveis
//   WHATSAPP_TOKEN, WHATSAPP_PHONE_ID e (para iniciar conversa) um modelo aprovado em WHATSAPP_TEMPLATE.
//   Sem isso, devolve um link wa.me com a mensagem pronta: quem cadastrou envia com um toque.
// - E-mail automático: Resend (RESEND_API_KEY e EMAIL_REMETENTE). Sem isso, devolve um link mailto.
const SITE = process.env.CTA_SITE || 'https://cta-arpol.onrender.com';

// Celular brasileiro → só dígitos com 55 na frente (ex.: 5511987654321). Vazio = sem celular.
function normalizarCelular(c) {
  let d = String(c || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (!/^55\d{10,11}$/.test(d)) throw new Error('Celular inválido. Use DDD + número, ex.: (11) 98765-4321.');
  return d;
}
function normalizarEmail(e) {
  e = String(e || '').trim().toLowerCase();
  if (!e) return '';
  if (e.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw new Error('E-mail inválido.');
  return e;
}
const formatarCelular = d => { const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d || ''); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : d || ''; };

function textoBoasVindas({ nome, usuario, senhaPadrao, senha }) {
  const primeiro = String(nome || usuario).split(' ')[0];
  return `Olá, ${primeiro}! Seu acesso ao *CTA – Central Técnica Arpol* foi criado.\n\n`
    + `👤 Login: *${usuario}*\n`
    + (senha === senhaPadrao ? `🔑 Senha inicial: *${senhaPadrao}* (no primeiro acesso você cria a sua senha pessoal)\n` : `🔑 Senha: a que foi combinada com quem te cadastrou\n`)
    + `🌐 Acesse: ${SITE}\n\nNo site você também baixa o app para Android e Windows.`;
}

// Modelo (template) aprovado na Meta, categoria Utilidade, com 4 variáveis: {{1}} nome, {{2}} login, {{3}} senha inicial, {{4}} site
async function whatsappApi(celular, texto, nome, usuario, senhaTxt) {
  const token = process.env.WHATSAPP_TOKEN, id = process.env.WHATSAPP_PHONE_ID, modelo = process.env.WHATSAPP_TEMPLATE;
  if (!token || !id) return null;
  const corpo = modelo
    ? { messaging_product: 'whatsapp', to: celular, type: 'template', template: { name: modelo, language: { code: process.env.WHATSAPP_IDIOMA || 'pt_BR' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: String(nome || usuario).split(' ')[0] }, { type: 'text', text: usuario }, { type: 'text', text: senhaTxt }, { type: 'text', text: SITE }] }] } }
    : { messaging_product: 'whatsapp', to: celular, type: 'text', text: { body: texto } };
  const r = await fetch(`https://graph.facebook.com/v21.0/${id}/messages`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`WhatsApp ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return true;
}
async function emailApi(email, assunto, texto) {
  const chave = process.env.RESEND_API_KEY, de = process.env.EMAIL_REMETENTE;
  if (!chave || !de) return null;
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: de, to: [email], subject: assunto, text: texto.replace(/\*/g, '') }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`E-mail ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return true;
}

// Resultado por canal: 'enviado' (automático), 'link' (envio com um toque por quem cadastrou) ou 'falhou'.
async function boasVindas(dados) {
  const texto = textoBoasVindas(dados), assunto = 'Seu acesso ao CTA – Central Técnica Arpol', res = {};
  if (dados.celular) {
    res.whatsappLink = `https://wa.me/${dados.celular}?text=${encodeURIComponent(texto)}`;
    try { res.whatsapp = (await whatsappApi(dados.celular, texto, dados.nome, dados.usuario, dados.senha === dados.senhaPadrao ? dados.senhaPadrao : 'a combinada com quem te cadastrou')) ? 'enviado' : 'link'; }
    catch (e) { console.warn('[CTA] WhatsApp:', e.message); res.whatsapp = 'falhou'; }
  }
  if (dados.email) {
    res.emailLink = `mailto:${dados.email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto.replace(/\*/g, ''))}`;
    try { res.email = (await emailApi(dados.email, assunto, texto)) ? 'enviado' : 'link'; }
    catch (e) { console.warn('[CTA] e-mail:', e.message); res.email = 'falhou'; }
  }
  return res;
}

// E-mail ao cliente (CTA Thermal Twin): só sai com remetente configurado (RESEND_API_KEY + EMAIL_REMETENTE).
// Sem isso devolve { modo: 'copiar' } e NADA é enviado: o supervisor copia o texto. Falha de envio lança erro.
const emailConfigurado = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_REMETENTE);
async function enviarEmailCliente({ para, assunto, texto, responderPara, fetchFn = globalThis.fetch }) {
  if (!emailConfigurado()) return { modo: 'copiar' };
  const corpo = { from: process.env.EMAIL_REMETENTE, to: [normalizarEmail(para)], subject: String(assunto).slice(0, 200), text: String(texto) };
  if (responderPara) corpo.reply_to = normalizarEmail(responderPara);
  const r = await fetchFn('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`O serviço de e-mail recusou o envio (${r.status}). Confira o remetente verificado no Render.`);
  return { modo: 'enviado' };
}

module.exports = { emailConfigurado, enviarEmailCliente, normalizarCelular, normalizarEmail, formatarCelular, boasVindas, textoBoasVindas };
