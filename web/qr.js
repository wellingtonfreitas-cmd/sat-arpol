/* Gerador de QR Code (modelo 2, modo byte, correção M, versões 1–10), sem bibliotecas externas.
   Uso: CTAQR.svg('texto', 6) → string <svg>…  |  CTAQR.matriz('texto') → linhas de booleanos */
(function (global) {
  'use strict';
  const TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];   // codewords por versão
  const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];            // ECC por bloco (nível M)
  const BLOCOS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];                    // nº de blocos (nível M)

  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 0xFF; };
  function divisor(grau) {
    const r = new Array(grau).fill(0); r[grau - 1] = 1; let raiz = 1;
    for (let i = 0; i < grau; i++) { for (let j = 0; j < r.length; j++) { r[j] = mul(r[j], raiz); if (j + 1 < r.length) r[j] ^= r[j + 1]; } raiz = mul(raiz, 0x02); }
    return r;
  }
  function resto(dados, div) {
    const r = new Array(div.length).fill(0);
    for (const b of dados) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }
    return r;
  }
  const bit = (x, i) => ((x >>> i) & 1) !== 0;

  function matriz(texto) {
    const bytes = Array.from(new TextEncoder().encode(String(texto)));
    let ver = 1;
    for (; ver <= 10; ver++) { const cap = (TOTAL[ver] - ECC[ver] * BLOCOS[ver]) * 8; if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap) break; }
    if (ver > 10) throw new Error('Texto longo demais para o QR Code');
    const capBytes = TOTAL[ver] - ECC[ver] * BLOCOS[ver], capBits = capBytes * 8;
    // bits de dados
    const bb = []; const add = (v, n) => { for (let i = n - 1; i >= 0; i--) bb.push((v >>> i) & 1); };
    add(4, 4); add(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => add(b, 8));
    add(0, Math.min(4, capBits - bb.length)); add(0, (8 - bb.length % 8) % 8);
    for (let p = 0xEC; bb.length < capBits; p ^= 0xEC ^ 0x11) add(p, 8);
    const dados = []; for (let i = 0; i < bb.length; i += 8) dados.push(parseInt(bb.slice(i, i + 8).join(''), 2));
    // blocos + correção de erros, intercalados
    const nb = BLOCOS[ver], ecl = ECC[ver], raw = TOTAL[ver], curtos = nb - raw % nb, lenCurto = Math.floor(raw / nb);
    const div = divisor(ecl), blocos = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const d = dados.slice(k, k + lenCurto - ecl + (i < curtos ? 0 : 1)); k += d.length;
      const e = resto(d, div); if (i < curtos) d.push(0); blocos.push(d.concat(e));
    }
    const final = [];
    for (let i = 0; i < blocos[0].length; i++) blocos.forEach((b, j) => { if (i !== lenCurto - ecl || j >= curtos) final.push(b[i]); });
    // matriz e padrões fixos
    const n = ver * 4 + 17, M = Array.from({ length: n }, () => new Array(n).fill(false)), F = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (x, y, v) => { M[y][x] = v; F[y][x] = true; };
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4); } };
    finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
    if (ver > 1) {
      const na = Math.floor(ver / 7) + 2, passo = Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2, pos = [6];
      for (let p = n - 7; pos.length < na; p -= passo) pos.splice(1, 0, p);
      for (let i = 0; i < na; i++) for (let j = 0; j < na; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
    const formato = mask => {
      const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412;
      for (let i = 0; i <= 5; i++) set(8, i, bit(b, i));
      set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
      for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(b, i));
      for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(b, i));
      set(8, n - 8, true);
    };
    formato(0);
    if (ver >= 7) {
      let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
      const b = (ver << 12) | r;
      for (let i = 0; i < 18; i++) { const v = bit(b, i), a = n - 11 + i % 3, c = Math.floor(i / 3); set(a, c, v); set(c, a, v); }
    }
    // dados em zigue-zague
    let i = 0;
    for (let dir = n - 1; dir >= 1; dir -= 2) {
      if (dir === 6) dir = 5;
      for (let v = 0; v < n; v++) for (let j = 0; j < 2; j++) {
        const x = dir - j, sobe = ((dir + 1) & 2) === 0, y = sobe ? n - 1 - v : v;
        if (!F[y][x] && i < final.length * 8) { M[y][x] = bit(final[i >>> 3], 7 - (i & 7)); i++; }
      }
    }
    // máscara: escolhe a de menor penalidade
    const mascaras = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
      (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const aplicar = m => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!F[y][x] && mascaras[m](x, y)) M[y][x] = !M[y][x]; };
    const penalidade = () => {
      let p = 0;
      for (let y = 0; y < n; y++) { let c = 1; for (let x = 1; x <= n; x++) { if (x < n && M[y][x] === M[y][x - 1]) c++; else { if (c >= 5) p += c - 2; c = 1; } } }
      for (let x = 0; x < n; x++) { let c = 1; for (let y = 1; y <= n; y++) { if (y < n && M[y][x] === M[y - 1][x]) c++; else { if (c >= 5) p += c - 2; c = 1; } } }
      for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
      let esc = 0; M.forEach(l => l.forEach(v => { if (v) esc++; })); p += Math.floor(Math.abs(esc * 20 - n * n * 10) / (n * n)) * 10;
      return p;
    };
    let melhor = 0, menor = Infinity;
    for (let m = 0; m < 8; m++) { aplicar(m); formato(m); const pe = penalidade(); if (pe < menor) { menor = pe; melhor = m; } aplicar(m); }
    aplicar(melhor); formato(melhor);
    return M;
  }

  function svg(texto, escala = 6, margem = 4) {
    const M = matriz(texto), n = M.length, t = (n + margem * 2) * escala;
    let d = '';
    M.forEach((l, y) => l.forEach((v, x) => { if (v) d += `M${(x + margem) * escala},${(y + margem) * escala}h${escala}v${escala}h-${escala}z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${t}" height="${t}" viewBox="0 0 ${t} ${t}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }
  global.CTAQR = { matriz, svg };
  if (typeof module !== 'undefined') module.exports = global.CTAQR;
})(typeof window !== 'undefined' ? window : globalThis);
