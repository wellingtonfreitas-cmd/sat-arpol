// Calculadoras do Cyber Bot. Quem calcula é o código; o bot só pede o cálculo e explica o resultado.
// Formato pedido pelo bot, uma por linha:  CALC: nome | chave=valor | chave=valor
// Nunca inventa dado: sem a entrada necessária, devolve o que falta. Tabela PT de fluido refrigerante NÃO é embutida
// (valores só de fonte confiável): para superaquecimento/sub-resfriamento o técnico informa a temperatura de saturação
// lida no manifold ou na tabela do fabricante.

const num = v => { const n = parseFloat(String(v ?? '').trim().replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmt = (n, d = 2) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: d });

// ---- pressão: valores em kPa absolutos; "g" no fim = manométrica (soma a pressão atmosférica padrão) ----
const ATM = 101.325;
const PRESSAO = { // fator para kPa, manométrica?
  psi: [6.894757, true], psig: [6.894757, true], psia: [6.894757, false],
  bar: [100, false], barg: [100, true], bara: [100, false],
  kpa: [1, false], kpag: [1, true], mpa: [1000, false],
  kgf: [98.0665, true], kgfcm2: [98.0665, true], 'kgf/cm2': [98.0665, true], 'kgf/cm²': [98.0665, true], atm: [ATM, false],
};
// Na prática de campo "psi" e "kgf/cm²" de manômetro são manométricos (psig); "bar" sem sufixo é tratado como absoluto
// apenas se o técnico escrever bara. Para evitar ambiguidade, bar sem sufixo é considerado manométrico no campo.
PRESSAO.bar = [100, true];

// ---- capacidade térmica: base em W ----
const CAPACIDADE = { 'btu/h': 0.29307107, btu: 0.29307107, btuh: 0.29307107, w: 1, kw: 1000, 'kcal/h': 1.163, kcal: 1.163, tr: 3516.8528 };
const normUn = u => String(u || '').trim().toLowerCase().replace(/\s+/g, '').replace('º', '').replace('°', '').replace('²', '2');

function converter({ valor, de, para }) {
  const v = num(valor), a = normUn(de), b = normUn(para);
  if (v === null || !a || !b) return { erro: 'Informe valor, de e para (ex.: valor=10, de=bar, para=psi).' };
  if (PRESSAO[a] && PRESSAO[b]) {
    const [fa, ga] = PRESSAO[a], [fb, gb] = PRESSAO[b];
    const abs = v * fa + (ga ? ATM : 0), r = (abs - (gb ? ATM : 0)) / fb;
    return { valor: r, texto: `${fmt(v)} ${de} = ${fmt(r, 2)} ${para}`, nota: ga !== gb ? 'Conversão entre manométrica e absoluta usa 101,325 kPa de pressão atmosférica padrão.' : '' };
  }
  if (CAPACIDADE[a] && CAPACIDADE[b]) {
    const r = v * CAPACIDADE[a] / CAPACIDADE[b];
    return { valor: r, texto: `${fmt(v)} ${de} = ${fmt(r, 2)} ${para}` };
  }
  const T = { c: x => x, f: x => (x - 32) * 5 / 9, k: x => x - 273.15 }, U = { c: x => x, f: x => x * 9 / 5 + 32, k: x => x + 273.15 };
  if (T[a] && U[b]) { const r = U[b](T[a](v)); return { valor: r, texto: `${fmt(v)} °${de.toUpperCase().replace('°', '')} = ${fmt(r, 2)} °${para.toUpperCase().replace('°', '')}` }; }
  return { erro: `Não sei converter de "${de}" para "${para}". Aceito pressão (psi, psig, psia, bar, kPa, MPa, kgf/cm², atm), capacidade (BTU/h, kW, W, kcal/h, TR) e temperatura (C, F, K).` };
}

function superaquecimento({ t_tubo, t_sat }) {
  const a = num(t_tubo), b = num(t_sat);
  if (a === null || b === null) return { erro: 'Informe t_tubo (temperatura medida na linha de sucção, °C) e t_sat (temperatura de saturação da pressão de sucção, °C, lida no manifold ou na tabela PT do fluido).' };
  return { valor: a - b, texto: `Superaquecimento = ${fmt(a)} − ${fmt(b)} = ${fmt(a - b, 1)} K`, nota: 'A faixa correta é a do fabricante do equipamento.' };
}
function subresfriamento({ t_sat, t_linha }) {
  const a = num(t_sat), b = num(t_linha);
  if (a === null || b === null) return { erro: 'Informe t_sat (temperatura de saturação da pressão de descarga/líquido, °C) e t_linha (temperatura medida na linha de líquido, °C).' };
  return { valor: a - b, texto: `Sub-resfriamento = ${fmt(a)} − ${fmt(b)} = ${fmt(a - b, 1)} K`, nota: 'A faixa correta é a do fabricante do equipamento.' };
}

const RHO = { cobre: 0.0172, aluminio: 0.0282 }; // Ω·mm²/m a 20 °C
function quedaTensao({ tensao, corrente, comprimento, secao, fases = 'tri', material = 'cobre' }) {
  const V = num(tensao), I = num(corrente), L = num(comprimento), S = num(secao), rho = RHO[normUn(material)] ?? RHO.cobre;
  if ([V, I, L, S].some(x => x === null || x <= 0)) return { erro: 'Informe tensao (V), corrente (A), comprimento (m, só ida), secao (mm²) e, se quiser, fases (mono ou tri) e material (cobre ou aluminio).' };
  const k = /^(mono|1|bi)/.test(normUn(fases)) ? 2 : Math.sqrt(3), dv = k * rho * L * I / S, pct = dv / V * 100;
  return { valor: pct, texto: `Queda de tensão = ${fmt(dv, 2)} V (${fmt(pct, 2)} % de ${fmt(V)} V), condutor de ${normUn(material)}, ${k === 2 ? 'monofásico' : 'trifásico'}`,
    nota: 'Cálculo resistivo (fator de potência 1, sem reatância, a 20 °C). Os limites aceitos são os da NBR 5410 e do projeto.' };
}

function corrente({ potencia_w, tensao, fases = 'tri', fp = 1, rendimento = 1 }) {
  const P = num(potencia_w), V = num(tensao), cos = num(fp) ?? 1, eta = num(rendimento) ?? 1;
  if (P === null || V === null || P <= 0 || V <= 0 || cos <= 0 || eta <= 0) return { erro: 'Informe potencia_w (W), tensao (V) e, se quiser, fases (mono ou tri), fp e rendimento.' };
  const k = /^(mono|1|bi)/.test(normUn(fases)) ? 1 : Math.sqrt(3), I = P / (k * V * cos * eta);
  return { valor: I, texto: `Corrente = ${fmt(P)} W ÷ (${k === 1 ? '' : '√3 × '}${fmt(V)} V × FP ${fmt(cos)} × rend. ${fmt(eta)}) = ${fmt(I, 2)} A` };
}

// Estimativa preliminar (regra prática usada em campo). Não substitui o cálculo de carga térmica da NBR 16401.
function cargaTermica({ area_m2, pessoas = 1, equipamentos = 0, sol = 'manha' }) {
  const A = num(area_m2), P = Math.max(0, num(pessoas) ?? 1), E = Math.max(0, num(equipamentos) ?? 0);
  if (A === null || A <= 0) return { erro: 'Informe area_m2 e, se quiser, pessoas e equipamentos (quantidade de aparelhos eletrônicos).' };
  const porM2 = normUn(sol) === 'tarde' ? 800 : 600, btu = A * porM2 + Math.max(0, P - 2) * 600 + E * 600;
  return { valor: btu, texto: `Estimativa: ${fmt(btu, 0)} BTU/h (${fmt(btu / 12000, 2)} TR; ${fmt(btu * 0.29307107 / 1000, 2)} kW)`,
    nota: `Regra prática: ${porM2} BTU/h por m² (sol ${normUn(sol) === 'tarde' ? 'da tarde' : 'da manhã ou sombra'}), +600 BTU/h por pessoa acima de 2 e +600 BTU/h por equipamento. É uma estimativa preliminar; o dimensionamento definitivo exige o cálculo de carga térmica (NBR 16401).` };
}

const CALCULADORAS = { converter, superaquecimento, subresfriamento, queda_tensao: quedaTensao, corrente, carga_termica: cargaTermica };

function executar(nome, args) {
  const f = CALCULADORAS[String(nome || '').trim().toLowerCase()];
  if (!f) return { erro: `Calculadora "${nome}" não existe. Disponíveis: ${Object.keys(CALCULADORAS).join(', ')}.` };
  try { return f(args || {}); } catch (e) { return { erro: e.message }; }
}

// Lê as linhas "CALC: nome | a=1 | b=2" de um texto
function extrairPedidos(texto) {
  const pedidos = [];
  for (const linha of String(texto || '').split('\n')) {
    const m = linha.match(/^\s*CALC:\s*([\w]+)\s*(?:\|(.*))?$/i); if (!m) continue;
    const args = {}; for (const par of String(m[2] || '').split('|')) { const i = par.indexOf('='); if (i > 0) args[par.slice(0, i).trim().toLowerCase()] = par.slice(i + 1).trim(); }
    pedidos.push({ nome: m[1], args, linha });
  }
  return pedidos;
}
const semPedidos = texto => String(texto || '').split('\n').filter(l => !/^\s*CALC:/i.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();

function resultadosParaPrompt(pedidos) {
  return pedidos.map(p => { const r = executar(p.nome, p.args); return `- ${p.nome}(${Object.entries(p.args).map(([k, v]) => k + '=' + v).join(', ')}): ${r.erro ? 'NÃO CALCULADO — ' + r.erro : r.texto + (r.nota ? ' | ' + r.nota : '')}`; }).join('\n');
}

const AJUDA_PROMPT = `CALCULADORAS (o código calcula; você NUNCA faz conta de cabeça com valores de campo): quando precisar converter unidades, calcular
superaquecimento, sub-resfriamento, queda de tensão, corrente ou estimar carga térmica, escreva no FIM da resposta, uma por linha,
  CALC: converter | valor=10 | de=bar | para=psi
  CALC: superaquecimento | t_tubo=12 | t_sat=5
  CALC: subresfriamento | t_sat=45 | t_linha=40
  CALC: queda_tensao | tensao=380 | corrente=30 | comprimento=50 | secao=10 | fases=tri
  CALC: corrente | potencia_w=5500 | tensao=380 | fases=tri | fp=0.85
  CALC: carga_termica | area_m2=20 | pessoas=3 | equipamentos=2
O servidor executa e devolve os números; só então você escreve a resposta final com esses resultados. Se faltar um dado, pergunte
ao técnico em vez de supor. Não existe tabela PT embutida: peça a temperatura de saturação lida no manifold ou na tabela do fabricante.`;

module.exports = { executar, extrairPedidos, semPedidos, resultadosParaPrompt, AJUDA_PROMPT, converter, CALCULADORAS };
