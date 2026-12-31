// Nome do usuário no CyberBot (texto e voz): vem SÓ do cadastro do CTA (login), injetado de forma explícita.
// Nunca inventar, nunca trocar por nome parecido, nunca usar nome de contrato, chamado ou conversa de outra pessoa.
// Cadastro vazio ou duvidoso = o bot fala sem chamar pelo nome. Correção feita pela própria pessoa na conversa vale só naquela conversa.
const sa = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// "maria" e "WELLINGTON" viram "Maria" e "Wellington"; grafia mista (McDonald) fica como está
const grafia = p => (p === p.toLowerCase() || p === p.toUpperCase() ? p.toLowerCase().replace(/(^|[-'])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : p);

// primeiro nome seguro do cadastro; '' quando vazio ou incerto (números, símbolos, e-mail, uma letra só)
function primeiroNome(nome) {
  const cru = String(nome || '').replace(/\s+/g, ' ').trim();
  if (!cru || /[\d@_/\\<>{}[\]|]/.test(cru)) return '';
  const p = cru.split(' ')[0].replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  return /^\p{L}[\p{L}'-]{1,29}$/u.test(p) ? grafia(p) : '';
}

// Nome que a PRÓPRIA pessoa disse sobre si ("meu nome é Fulano", "meu nome não é Beltrano, é Fulano"). Restrito para não pegar
// frase técnica ("não é o motor, é o compressor") nem texto colado: só mensagem curta, de uma linha, com a declaração logo no começo.
// "Não é X, é Y" só vale se X é um nome que o próprio bot usou ao chamar a pessoa (saudação/vocativo) ou se a frase fala de "nome".
const INICIO = '^\\s*(?:(?:oi|ol[áa]|opa|bom dia|boa tarde|boa noite|então|na verdade|desculpa|ei)[,!.\\s]+)*';
const NOME = "(\\p{Lu}[\\p{L}'-]{1,29})";
const DECLARA = new RegExp(INICIO + "(?:meu nome\\s+(?:é|e)|me chamo|pode me chamar de|me chame de)\\s+" + NOME, 'iu');
const CORRIGE_NOME = new RegExp(INICIO + "(?:meu nome\\s+n[ãa]o\\s+(?:é|e)|n[ãa]o\\s+me chamo|n[ãa]o\\s+é meu nome)\\s+\\p{L}+\\s*[,;.]?\\s*(?:meu nome\\s+(?:é|e)|(?:é|e)|me chamo)\\s+" + NOME, 'iu');
const CORRIGE_VOCATIVO = new RegExp(INICIO + "n[ãa]o\\s+(?:é|e|sou)\\s+(?:o\\s+|a\\s+)?(\\p{L}+)\\s*[,;.]?\\s*(?:é|e|sou|me chamo)\\s+(?:o\\s+|a\\s+)?" + NOME, 'iu');
const usadoComoVocativo = (x, historico) => (historico || []).some(m => m && m.role === 'assistant' && new RegExp('(?:\\b(?:ol[áa]|oi|opa|certo|claro|entendi|obrigad[oa]|desculpe|desculpa|bom dia|boa tarde|boa noite)[,!]?\\s+' + x + '\\b|,\\s*' + x + '\\s*[.!?]?\\s*$)', 'iu').test(String(m.content || '')));
function dizSobreSi(fala, historico) {
  const f = String(fala || '').trim();
  if (!f || f.length > 140 || /\n/.test(f) || /["“”]/.test(f)) return '';                 // texto colado, longo ou citado não vale
  let m = CORRIGE_NOME.exec(f) || DECLARA.exec(f); if (m) return primeiroNome(m[1]);
  m = CORRIGE_VOCATIVO.exec(f);
  return m && usadoComoVocativo(m[1].replace(/[^\p{L}]/gu, ''), historico) ? primeiroNome(m[2]) : '';
}
function nomeDitoPelaPessoa(pergunta, historico) {
  const falas = [...(historico || []).filter(m => m && m.role === 'user').map(m => String(m.content || '')), String(pergunta || '')];
  let achado = ''; for (const f of falas) { const n = dizSobreSi(f, historico); if (n) achado = n; }                    // a mais recente vale
  return achado;
}

function blocoNome(nomeCadastro, { pergunta, historico } = {}) {
  const cad = primeiroNome(nomeCadastro), dito = nomeDitoPelaPessoa(pergunta, historico);
  const REGRA = 'Nunca invente nome, nunca troque por um nome parecido e nunca use o nome que apareceu em contrato, chamado, equipamento ou conversa de outra pessoa.';
  if (dito && sa(dito) !== sa(cad)) {
    return `\n\nNOME DO USUÁRIO (obrigatório): nesta conversa a própria pessoa informou que se chama "${dito}"${cad ? ` (o cadastro do CTA diz "${cad}")` : ''}. Chame-a SOMENTE de "${dito}" daqui em diante. Ignore qualquer outro nome que você mesmo tenha usado antes nesta conversa: estava errado. Se ela acabou de corrigir você, peça desculpa uma única vez e siga em frente, sem repetir o pedido de desculpa.${cad ? ` Como é diferente do cadastro, ofereça uma vez atualizar o cadastro; NÃO grave nada sem a confirmação dela.` : ''} ${REGRA}`;
  }
  if (cad) return `\n\nNOME DO USUÁRIO (obrigatório; vem do cadastro do CTA): "${cad}". Ao se dirigir a ela, use EXATAMENTE "${cad}", com esta grafia. Ignore qualquer nome diferente que você mesmo tenha usado antes nesta conversa: estava errado. ${REGRA} Se a pessoa disser que o nome está errado, peça desculpa uma única vez, use o nome que ela informar nesta conversa e ofereça atualizar o cadastro, sem gravar nada sem confirmação.`;
  return `\n\nNOME DO USUÁRIO: não há nome confiável no cadastro. NÃO chame a pessoa por nenhum nome e não chute: fale sem usar nome. Se ela disser como quer ser chamada, use esse nome nesta conversa. ${REGRA}`;
}

module.exports = { primeiroNome, nomeDitoPelaPessoa, blocoNome };
