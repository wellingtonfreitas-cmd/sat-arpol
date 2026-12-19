/* CTA SCREEN · abrir PowerPoint (.pptx) como apresentação editável.
   Cada slide vira um slide do CTA SCREEN: caixas de texto (com fontes, tamanhos, cores, negrito/itálico,
   alinhamento e marcadores), formas, linhas/setas, imagens, tabelas, fundo e anotações do apresentador.
   Gráficos e objetos que o navegador não sabe desenhar (EMF/WMF) ficam de fora, com aviso. */
(function () {
  'use strict';
  const EMU_PT = 12700;
  const kids = (el, n) => (el ? [...el.children].filter(c => c.localName === n) : []);
  const kid = (el, n) => kids(el, n)[0] || null;
  const path = (el, ...ns) => { for (const n of ns) { el = kid(el, n); if (!el) return null; } return el; };
  const deep = (el, n) => (el ? [...el.getElementsByTagName('*')].filter(c => c.localName === n) : []);
  const num = (v, d = 0) => (v == null || v === '' ? d : Number(v));
  const xml = t => new DOMParser().parseFromString(t, 'application/xml');

  // ---------- cores ----------
  const hex2rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const rgb2hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
    if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    if (!s) return [l * 255, l * 255, l * 255];
    const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
  }
  const PRST = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', orange: '#ffa500' };

  function Conversor(zip) {
    this.zip = zip; this.cache = {}; this.avisos = { graficos: 0, imagens: 0 };
  }
  const C = Conversor.prototype;

  C.parte = async function (p) {
    if (p in this.cache) return this.cache[p];
    const f = this.zip.file(p); this.cache[p] = f ? xml(await f.async('string')) : null; return this.cache[p];
  };
  C.rels = async function (p) {
    const i = p.lastIndexOf('/'), rp = p.slice(0, i) + '/_rels/' + p.slice(i + 1) + '.rels';
    const d = await this.parte(rp), m = {};
    if (d) for (const r of deep(d.documentElement, 'Relationship')) m[r.getAttribute('Id')] = { alvo: resolver(p, r.getAttribute('Target')), tipo: r.getAttribute('Type') || '', externo: r.getAttribute('TargetMode') === 'External' };
    return m;
  };
  function resolver(base, alvo) {
    if (alvo.startsWith('/')) return alvo.slice(1);
    const partes = base.split('/'); partes.pop();
    for (const s of alvo.split('/')) { if (s === '..') partes.pop(); else if (s !== '.') partes.push(s); }
    return partes.join('/');
  }

  // Cor de um elemento que contém srgbClr/schemeClr/... → { c: '#rrggbb', a: 0..1 }
  C.cor = function (el, ctx) {
    if (!el) return null;
    const c = [...el.children].find(x => ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr'].includes(x.localName));
    if (!c) return null;
    let hex;
    if (c.localName === 'srgbClr') hex = '#' + c.getAttribute('val');
    else if (c.localName === 'sysClr') hex = '#' + (c.getAttribute('lastClr') || '000000');
    else if (c.localName === 'prstClr') hex = PRST[c.getAttribute('val')] || '#000000';
    else if (c.localName === 'scrgbClr') hex = rgb2hex(num(c.getAttribute('r')) / 1e5 * 255, num(c.getAttribute('g')) / 1e5 * 255, num(c.getAttribute('b')) / 1e5 * 255);
    else if (c.localName === 'hslClr') hex = rgb2hex(...hsl2rgb(num(c.getAttribute('hue')) / 21600000, num(c.getAttribute('sat')) / 1e5, num(c.getAttribute('lum')) / 1e5));
    else {
      let v = c.getAttribute('val');
      if (v === 'phClr' && ctx && ctx.phClr) hex = ctx.phClr;
      else { v = (this.clrMap && this.clrMap[v]) || v; hex = (this.tema && this.tema[v]) || '#000000'; }
    }
    let [r, g, b] = hex2rgb(hex), a = 1;
    for (const m of c.children) {
      const val = num(m.getAttribute('val')) / 1e5;
      if (m.localName === 'alpha') a = val;
      else if (m.localName === 'lumMod' || m.localName === 'lumOff') {
        const [h, s, l] = rgb2hsl(r, g, b); const nl = m.localName === 'lumMod' ? l * val : l + val;[r, g, b] = hsl2rgb(h, s, Math.max(0, Math.min(1, nl)));
      } else if (m.localName === 'tint') { r += (255 - r) * (1 - val); g += (255 - g) * (1 - val); b += (255 - b) * (1 - val); }
      else if (m.localName === 'shade') { r *= val; g *= val; b *= val; }
    }
    return { c: rgb2hex(r, g, b), a };
  };

  // ---------- tema e modelos (mestre / layout) ----------
  C.carregarMestre = async function (mestrePath) {
    if (this.mestres && this.mestres[mestrePath]) return this.mestres[mestrePath];
    this.mestres = this.mestres || {};
    const doc = await this.parte(mestrePath), rels = await this.rels(mestrePath);
    const m = { path: mestrePath, doc, rels, tema: {}, clrMap: {}, fontes: { mj: 'Calibri', mn: 'Calibri' } };
    const cm = path(doc.documentElement, 'clrMap');
    if (cm) for (const at of cm.attributes) m.clrMap[at.name] = at.value;
    const relTema = Object.values(rels).find(r => /\/theme$/.test(r.tipo));
    if (relTema) {
      const t = await this.parte(relTema.alvo);
      const cs = t && deep(t.documentElement, 'clrScheme')[0];
      if (cs) for (const e of cs.children) { const c = e.firstElementChild; if (c) m.tema[e.localName] = '#' + (c.getAttribute('lastClr') || c.getAttribute('val') || '000000'); }
      const fs = t && deep(t.documentElement, 'fontScheme')[0];
      if (fs) { const mj = path(fs, 'majorFont', 'latin'), mn = path(fs, 'minorFont', 'latin');
        if (mj) m.fontes.mj = mj.getAttribute('typeface') || 'Calibri'; if (mn) m.fontes.mn = mn.getAttribute('typeface') || 'Calibri'; }
    }
    this.mestres[mestrePath] = m; return m;
  };

  // ---------- conversão de um slide ----------
  C.slide = async function (sp, W, H) {
    const sdoc = await this.parte(sp), srels = await this.rels(sp);
    const relLayout = Object.values(srels).find(r => /\/slideLayout$/.test(r.tipo));
    const lpath = relLayout && relLayout.alvo, ldoc = lpath ? await this.parte(lpath) : null, lrels = lpath ? await this.rels(lpath) : {};
    const relMestre = Object.values(lrels).find(r => /\/slideMaster$/.test(r.tipo));
    const mest = relMestre ? await this.carregarMestre(relMestre.alvo) : { doc: null, rels: {}, tema: {}, clrMap: {}, fontes: { mj: 'Calibri', mn: 'Calibri' } };
    this.tema = mest.tema; this.clrMap = Object.assign({}, mest.clrMap);
    const lcm = ldoc && path(ldoc.documentElement, 'clrMapOvr', 'overrideClrMapping');
    if (lcm) for (const at of lcm.attributes) this.clrMap[at.name] = at.value;
    this.fontes = mest.fontes;
    this.niveis = { slide: { doc: sdoc, rels: srels, path: sp }, layout: { doc: ldoc, rels: lrels, path: lpath }, mestre: mest };

    const sl = { elements: [], bg: 'white', bgUpload: null, base: '#ffffff' };
    // fundo: slide → layout → mestre
    for (const n of ['slide', 'layout', 'mestre']) {
      const d = this.niveis[n].doc; if (!d) continue;
      const bg = path(d.documentElement, 'cSld', 'bg'); if (!bg) continue;
      await this.fundo(bg, this.niveis[n], sl); break;
    }
    // formas do mestre e do layout que não são espaços reservados (logos, faixas…)
    const mostrar = d => !d || d.documentElement.getAttribute('showMasterSp') !== '0';
    if (mest.doc && mostrar(sdoc) && mostrar(ldoc)) await this.arvore(path(mest.doc.documentElement, 'cSld', 'spTree'), this.niveis.mestre, sl, W, H, IDENT, true);
    if (ldoc && mostrar(sdoc)) await this.arvore(path(ldoc.documentElement, 'cSld', 'spTree'), this.niveis.layout, sl, W, H, IDENT, true);
    await this.arvore(path(sdoc.documentElement, 'cSld', 'spTree'), this.niveis.slide, sl, W, H, IDENT, false);
    // anotações do apresentador
    const relNotas = Object.values(srels).find(r => /\/notesSlide$/.test(r.tipo));
    let notas = '';
    if (relNotas) {
      const nd = await this.parte(relNotas.alvo);
      if (nd) for (const s of deep(nd.documentElement, 'sp')) {
        const ph = deep(s, 'ph')[0]; if (!ph || ph.getAttribute('type') !== 'body') continue;
        notas = deep(s, 'p').map(p => deep(p, 't').map(t => t.textContent).join('')).join('\n').trim();
      }
    }
    sl.notes = notas;
    return sl;
  };

  C.fundo = async function (bg, nivel, sl) {
    const pr = kid(bg, 'bgPr');
    if (pr) {
      const sf = kid(pr, 'solidFill'), gf = kid(pr, 'gradFill'), bf = kid(pr, 'blipFill');
      if (sf) { sl.base = (this.cor(sf) || { c: '#ffffff' }).c; return; }
      if (gf) { const st = deep(gf, 'gs'); sl.bg = 'solid'; sl.base = (this.cor(st[0]) || { c: '#ffffff' }).c; sl.base2 = (this.cor(st[st.length - 1]) || { c: sl.base }).c; return; }
      if (bf) { const key = await this.imagem(deep(bf, 'blip')[0], nivel.rels); if (key) { sl.bg = 'photo'; sl.bgUpload = key; } return; }
    }
    const ref = kid(bg, 'bgRef');
    if (ref) { const c = this.cor(ref); if (c) sl.base = c.c; }
  };

  C.imagem = async function (blip, rels) {
    if (!blip) return null;
    const r = rels[blip.getAttribute('r:embed')];
    if (!r || r.externo) return null;
    const f = this.zip.file(r.alvo);
    if (!f) return null;
    const ext = (r.alvo.split('.').pop() || '').toLowerCase();
    const tipo = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff' }[ext];
    if (!tipo || ext === 'tif' || ext === 'tiff') { this.avisos.imagens++; return null; }
    if (!this.imgs) this.imgs = {};
    if (this.imgs[r.alvo]) return this.imgs[r.alvo];
    try {
      const blob = await f.async('blob');
      const key = await addUpload(new File([blob], r.alvo.split('/').pop(), { type: tipo }), 'u_');
      this.imgs[r.alvo] = key; return key;
    } catch (e) { this.avisos.imagens++; return null; }
  };

  // Transformação de grupos: X = x*sx + dx
  const IDENT = { sx: 1, sy: 1, dx: 0, dy: 0 };
  function geom(xfrm, tf) {
    if (!xfrm) return null;
    const off = kid(xfrm, 'off'), ext = kid(xfrm, 'ext');
    if (!off || !ext) return null;
    const x = num(off.getAttribute('x')) * tf.sx + tf.dx, y = num(off.getAttribute('y')) * tf.sy + tf.dy;
    const cx = num(ext.getAttribute('cx')) * tf.sx, cy = num(ext.getAttribute('cy')) * tf.sy;
    return { x, y, cx, cy, rot: num(xfrm.getAttribute('rot')) / 60000, flipH: xfrm.getAttribute('flipH') === '1', flipV: xfrm.getAttribute('flipV') === '1' };
  }

  C.arvore = async function (arv, nivel, sl, W, H, tf, soDecoracao) {
    if (!arv) return;
    for (const el of arv.children) {
      const n = el.localName;
      try {
        if (n === 'grpSp') {
          const x = path(el, 'grpSpPr', 'xfrm');
          if (!x) continue;
          const off = kid(x, 'off'), ext = kid(x, 'ext'), co = kid(x, 'chOff'), ce = kid(x, 'chExt');
          const sx = ce && num(ce.getAttribute('cx')) ? num(ext.getAttribute('cx')) / num(ce.getAttribute('cx')) : 1;
          const sy = ce && num(ce.getAttribute('cy')) ? num(ext.getAttribute('cy')) / num(ce.getAttribute('cy')) : 1;
          const ntf = { sx: tf.sx * sx, sy: tf.sy * sy,
            dx: tf.dx + tf.sx * (num(off.getAttribute('x')) - num(co && co.getAttribute('x')) * sx),
            dy: tf.dy + tf.sy * (num(off.getAttribute('y')) - num(co && co.getAttribute('y')) * sy) };
          await this.arvore(el, nivel, sl, W, H, ntf, soDecoracao);
        } else if (n === 'sp' || n === 'cxnSp') {
          const ph = path(el, n === 'sp' ? 'nvSpPr' : 'nvCxnSpPr', 'nvPr', 'ph');
          if (soDecoracao && ph) continue;
          await this.forma(el, ph, nivel, sl, W, H, tf);
        } else if (n === 'pic') {
          const ph = path(el, 'nvPicPr', 'nvPr', 'ph');
          if (soDecoracao && ph) continue;
          const g = geom(path(el, 'spPr', 'xfrm'), tf) || (ph && geom(await this.xfrmHerdado(ph), tf));
          const key = await this.imagem(deep(kid(el, 'blipFill'), 'blip')[0], nivel.rels);
          if (!g || !key) continue;
          sl.elements.push(I({ name: nomeDe(el, 'Imagem'), src: key, frame: true, fit: 'cover', border: 0, mRadius: 0, shadow: false,
            x: (g.x + g.cx / 2) / this.cx, y: (g.y + g.cy / 2) / this.cy, w: g.cx / this.cx, h: g.cy / this.cy, rot: g.rot, flip: g.flipH, flipV: g.flipV }));
        } else if (n === 'graphicFrame') {
          if (soDecoracao) continue;
          const tbl = deep(el, 'tbl')[0];
          const g = geom(kid(el, 'xfrm'), tf);
          if (tbl && g) this.tabela(tbl, g, sl, W, H);
          else this.avisos.graficos++;
        } else if (n === 'AlternateContent') {
          const fb = kid(el, 'Fallback') || kid(el, 'Choice');
          if (fb) await this.arvore(fb, nivel, sl, W, H, tf, soDecoracao);
        }
      } catch (e) { console.warn('[pptx] item ignorado', e); }
    }
  };

  function nomeDe(el, padrao) { const c = deep(el, 'cNvPr')[0]; return (c && c.getAttribute('name')) || padrao; }
  const unidade = (W, H, cx) => (W / cx) / (Math.min(W, H) / 1080); // unidades do CTA SCREEN por EMU (U = lado menor / 1080)

  // Espaço reservado: procura o correspondente no layout e no mestre
  C.phCorresp = function (ph) {
    const tipo = ph.getAttribute('type') || 'body', idx = ph.getAttribute('idx');
    const res = [];
    for (const n of ['layout', 'mestre']) {
      const d = this.niveis[n].doc; if (!d) continue;
      const cands = deep(d.documentElement, 'sp').filter(s => deep(s, 'ph')[0]);
      let m = idx != null ? cands.find(s => deep(s, 'ph')[0].getAttribute('idx') === idx) : null;
      const tipoDe = s => deep(s, 'ph')[0].getAttribute('type') || 'body';
      if (!m) m = cands.find(s => tipoDe(s) === tipo) || (tipo === 'ctrTitle' ? cands.find(s => tipoDe(s) === 'title') : null) || (tipo === 'subTitle' || tipo === 'obj' ? cands.find(s => tipoDe(s) === 'body') : null);
      if (m) res.push(m);
    }
    return res;
  };
  C.xfrmHerdado = async function (ph) { for (const s of this.phCorresp(ph)) { const x = path(s, 'spPr', 'xfrm'); if (x) return x; } return null; };

  // estilo de texto padrão (por nível) da cadeia: forma → espaço reservado do layout/mestre → estilos do mestre
  C.estiloPadrao = function (sp, ph, nivelPar) {
    const lvl = 'lvl' + (nivelPar + 1) + 'pPr', cadeia = [];
    const ls = path(sp, 'txBody', 'lstStyle'); if (ls && kid(ls, lvl)) cadeia.push(kid(ls, lvl));
    if (ph) for (const s of this.phCorresp(ph)) { const l = path(s, 'txBody', 'lstStyle'); if (l && kid(l, lvl)) cadeia.push(kid(l, lvl)); }
    const md = this.niveis.mestre.doc;
    if (md) {
      const tipo = ph ? ph.getAttribute('type') || 'body' : null;
      const nome = !ph ? 'otherStyle' : (tipo === 'title' || tipo === 'ctrTitle') ? 'titleStyle' : ['body', 'subTitle', 'obj'].includes(tipo) || !ph.getAttribute('type') ? 'bodyStyle' : 'otherStyle';
      const st = path(md.documentElement, 'txStyles', nome); if (st && kid(st, lvl)) cadeia.push(kid(st, lvl));
    }
    return cadeia;
  };

  C.forma = async function (el, ph, nivel, sl, W, H, tf) {
    const spPr = kid(el, 'spPr');
    let g = geom(path(spPr, 'xfrm'), tf);
    if (!g && ph) g = geom(await this.xfrmHerdado(ph), tf);
    if (!g) return;
    const K = unidade(W, H, this.cx);
    const estilo = kid(el, 'style');
    const prst = (path(spPr, 'prstGeom') || { getAttribute: () => 'rect' }).getAttribute('prst') || 'rect';
    const ehLinha = el.localName === 'cxnSp' || /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/.test(prst);

    // contorno
    let stroke = null, strokeW = 0, seta = false;
    const ln = kid(spPr, 'ln');
    if (ln && kid(ln, 'noFill')) stroke = null;
    else if (ln && kid(ln, 'solidFill')) stroke = this.cor(kid(ln, 'solidFill'));
    else if (estilo && num((kid(estilo, 'lnRef') || { getAttribute: () => 0 }).getAttribute('idx')) > 0) stroke = this.cor(kid(estilo, 'lnRef'));
    if (stroke) strokeW = Math.max(1, num(ln && ln.getAttribute('w'), 12700) * K);
    if (ln) seta = [kid(ln, 'tailEnd'), kid(ln, 'headEnd')].some(e => e && e.getAttribute('type') && e.getAttribute('type') !== 'none');

    if (ehLinha) {
      if (!stroke) return;
      const L = Math.hypot(g.cx, g.cy);
      let ang = Math.atan2(g.cy * (g.flipV ? -1 : 1), g.cx * (g.flipH ? -1 : 1)) * 180 / Math.PI + g.rot;
      const h = Math.max(strokeW * 6, 12) / K; // altura da caixa em EMU (só para poder selecionar)
      sl.elements.push(B({ name: nomeDe(el, 'Linha'), kind: seta ? 'arrowLine' : 'line', x: (g.x + g.cx / 2) / this.cx, y: (g.y + g.cy / 2) / this.cy,
        w: L / this.cx, h: h / this.cy, rot: ang, fillType: 'none', stroke: stroke.c, strokeAlpha: stroke.a, strokeW, text: '', autoGrow: false }));
      return;
    }

    // preenchimento
    let fillType = 'none', fill = '#000000', fill2 = '#000000', fillAlpha = 1, fillAngle = 90;
    const sf = kid(spPr, 'solidFill'), gf = kid(spPr, 'gradFill'), bf = kid(spPr, 'blipFill');
    if (bf) {
      const key = await this.imagem(deep(bf, 'blip')[0], nivel.rels);
      if (key) sl.elements.push(I({ name: nomeDe(el, 'Imagem'), src: key, frame: true, fit: 'cover', border: 0, mRadius: 0, shadow: false,
        mask: prst === 'ellipse' ? 'ellipse' : 'none', x: (g.x + g.cx / 2) / this.cx, y: (g.y + g.cy / 2) / this.cy, w: g.cx / this.cx, h: g.cy / this.cy, rot: g.rot }));
    } else if (sf) { const c = this.cor(sf); fillType = 'solid'; fill = c.c; fillAlpha = c.a; }
    else if (gf) {
      const st = deep(gf, 'gs'); const a = this.cor(st[0]), b = this.cor(st[st.length - 1]);
      fillType = deep(gf, 'path')[0] ? 'radial' : 'linear'; fill = a ? a.c : '#000000'; fill2 = b ? b.c : fill; fillAlpha = a ? a.a : 1;
      const lin = kid(gf, 'lin'); fillAngle = lin ? num(lin.getAttribute('ang')) / 60000 : 90;
    } else if (!kid(spPr, 'noFill') && estilo && num((kid(estilo, 'fillRef') || { getAttribute: () => 0 }).getAttribute('idx')) > 0) {
      const c = this.cor(kid(estilo, 'fillRef')); if (c) { fillType = 'solid'; fill = c.c; fillAlpha = c.a; }
    }

    const texto = this.texto(el, ph, estilo, K);
    if (fillType === 'none' && !stroke && !texto) return; // espaço reservado vazio ou forma invisível

    const KIND = { rect: 'rect', roundRect: 'round', ellipse: 'ellipse', triangle: 'triangle', rtTriangle: 'rtriangle', diamond: 'diamond', pentagon: 'pentagon',
      homePlate: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', star5: 'star', rightArrow: 'arrowR', leftArrow: 'arrowL', chevron: 'chevron',
      parallelogram: 'parallelogram', plus: 'plus', mathPlus: 'plus' };
    const e = B(Object.assign({
      name: nomeDe(el, texto ? 'Caixa de texto' : 'Forma'), kind: KIND[prst] || 'rect',
      x: (g.x + g.cx / 2) / this.cx, y: (g.y + g.cy / 2) / this.cy, w: g.cx / this.cx, h: g.cy / this.cy, rot: g.rot,
      fillType, fill, fill2, fillAlpha, fillAngle, stroke: stroke ? stroke.c : '#000000', strokeAlpha: stroke ? stroke.a : 1, strokeW,
      radius: prst === 'roundRect' ? Math.min(g.cx, g.cy) * .1667 * K : 0, autoGrow: false, text: '',
    }, texto || {}));
    sl.elements.push(e);
  };

  // Texto de uma forma → propriedades de caixa do CTA SCREEN (texto, parágrafos com trechos, fonte, alinhamento…)
  C.texto = function (el, ph, estilo, K) {
    const tx = kid(el, 'txBody'); if (!tx) return null;
    const ps = kids(tx, 'p');
    if (!ps.some(p => deep(p, 't').some(t => t.textContent.trim()))) return null;
    const tipo = ph ? ph.getAttribute('type') || 'body' : null;
    const titulo = tipo === 'title' || tipo === 'ctrTitle';
    // corpo (anchor, margens) herdado
    let body = kid(tx, 'bodyPr');
    const bodies = [body, ...(ph ? this.phCorresp(ph).map(s => path(s, 'txBody', 'bodyPr')) : [])].filter(Boolean);
    const attr = n => { for (const b of bodies) if (b.getAttribute(n) != null) return b.getAttribute(n); return null; };
    const anchor = attr('anchor') || (titulo ? 'ctr' : 't');
    const fonteRef = estilo && kid(estilo, 'fontRef') ? this.cor(kid(estilo, 'fontRef')) : null;
    const paras = [], tamanhos = {}, cores = {};
    let alinh = null, comMarcador = 0, fonte0 = null;
    for (const p of ps) {
      const pPr = kid(p, 'pPr'), lvl = num(pPr && pPr.getAttribute('lvl'));
      const cadeia = this.estiloPadrao(el, ph, lvl);
      const pegar = (fn) => { const own = fn(pPr); if (own != null) return own; for (const c of cadeia) { const v = fn(c); if (v != null) return v; } return null; };
      const algn = pegar(x => x && x.getAttribute('algn'));
      const a = { ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[algn] || 'left';
      if (!alinh) alinh = a;
      const temBu = pegar(x => x && (kid(x, 'buNone') ? false : (kid(x, 'buChar') || kid(x, 'buAutoNum')) ? true : null));
      const defR = c => c && kid(c, 'defRPr');
      const padraoRun = n => pegar(x => { const d = x === pPr ? defR(x) : defR(x); return d ? d.getAttribute(n) : null; });
      const padraoCor = () => { const d = [defR(pPr), ...cadeia.map(defR)].find(d => d && kid(d, 'solidFill')); return d ? this.cor(kid(d, 'solidFill')) : null; };
      const padraoFonte = () => { const d = [defR(pPr), ...cadeia.map(defR)].find(d => d && kid(d, 'latin')); return d ? kid(d, 'latin').getAttribute('typeface') : null; };
      let atual = { a: a === 'left' ? undefined : a, r: [] };
      const fecharLinha = () => { if (!atual.r.length) atual.r.push({ t: '' }); paras.push(atual); atual = { a: atual.a, r: [] }; };
      let algumTexto = false;
      for (const r of p.children) {
        if (r.localName === 'br') { fecharLinha(); continue; }
        if (r.localName !== 'r' && r.localName !== 'fld') continue;
        const t = (kid(r, 't') || { textContent: '' }).textContent; if (!t) continue;
        algumTexto = true;
        const rPr = kid(r, 'rPr');
        const g = n => (rPr && rPr.getAttribute(n) != null ? rPr.getAttribute(n) : padraoRun(n));
        const pt = num(g('sz'), titulo ? 4400 : 1800) / 100;
        const z = Math.round(pt * EMU_PT * K * 10) / 10;
        let fnt = (rPr && kid(rPr, 'latin') && kid(rPr, 'latin').getAttribute('typeface')) || padraoFonte() || (titulo ? '+mj-lt' : '+mn-lt');
        if (fnt === '+mj-lt') fnt = this.fontes.mj; else if (fnt === '+mn-lt') fnt = this.fontes.mn;
        const cor = (rPr && kid(rPr, 'solidFill') && this.cor(kid(rPr, 'solidFill'))) || padraoCor() || fonteRef || this.cor({ children: [{ localName: 'schemeClr', getAttribute: () => 'tx1', children: [] }] }) || { c: '#000000' };
        const run = { t, z, c: cor.c, f: fnt, w: g('b') === '1' || g('b') === 'true' ? 700 : 400, i: g('i') === '1' || g('i') === 'true' };
        const u = g('u'); if (u && u !== 'none') run.u = true;
        const s = g('strike'); if (s && s !== 'noStrike') run.s = true;
        atual.r.push(run);
        tamanhos[z] = (tamanhos[z] || 0) + t.length; cores[cor.c] = (cores[cor.c] || 0) + t.length; fonte0 = fonte0 || fnt;
      }
      if (algumTexto && temBu) comMarcador++;
      fecharLinha();
    }
    // tira parágrafos vazios do fim
    while (paras.length > 1 && !paras[paras.length - 1].r.some(r => r.t)) paras.pop();
    const maisUsado = o => Object.keys(o).sort((a, b) => o[b] - o[a])[0];
    const fsize = Number(maisUsado(tamanhos)) || 36;
    const ins = attr('lIns');
    return {
      text: paras.map(p => p.r.map(r => r.t).join('')).join('\n'), paras,
      font: fonte0 || 'Arial', fsize, tcolor: maisUsado(cores) || '#000000', weight: 400, italic: false,
      align: alinh || 'left', valign: anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top',
      pad: Math.round(num(ins, 91440) * K), lineH: 1.15, letter: 0,
      bullets: comMarcador && comMarcador >= paras.filter(p => p.r.some(r => r.t)).length / 2 ? 'dot' : 'none',
    };
  };

  // Tabela → uma caixa por célula (texto, fundo e borda fina)
  C.tabela = function (tbl, g, sl, W, H) {
    const K = unidade(W, H, this.cx);
    const cols = deep(kid(tbl, 'tblGrid'), 'gridCol').map(c => num(c.getAttribute('w')));
    const linhas = kids(tbl, 'tr');
    const somaC = cols.reduce((a, b) => a + b, 0) || 1, somaL = linhas.reduce((a, r) => a + num(r.getAttribute('h')), 0) || 1;
    const fx = g.cx / somaC, fy = g.cy / somaL;
    let y = g.y;
    for (const tr of linhas) {
      const h = num(tr.getAttribute('h')) * fy; let x = g.x, ci = 0;
      for (const tc of kids(tr, 'tc')) {
        const span = num(tc.getAttribute('gridSpan'), 1), w = cols.slice(ci, ci + span).reduce((a, b) => a + b, 0) * fx; ci += span;
        if (tc.getAttribute('hMerge') === '1' || tc.getAttribute('vMerge') === '1') { x += w; continue; }
        const tcPr = kid(tc, 'tcPr'), sf = tcPr && kid(tcPr, 'solidFill'), c = sf ? this.cor(sf) : null;
        const t = kid(tc, 'txBody') ? this.texto({ children: [kid(tc, 'txBody')], localName: 'sp' }, null, null, K) : null;
        sl.elements.push(B(Object.assign({ name: 'Célula da tabela', kind: 'rect', x: (x + w / 2) / this.cx, y: (y + h / 2) / this.cy, w: w / this.cx, h: h / this.cy,
          fillType: c ? 'solid' : 'none', fill: c ? c.c : '#ffffff', fillAlpha: c ? c.a : 1, stroke: '#9aa6b2', strokeAlpha: 1, strokeW: Math.max(1, 9525 * K),
          autoGrow: false, text: '', valign: 'middle' }, t || {})));
        x += w;
      }
      y += h;
    }
  };

  // ---------- arquivo inteiro ----------
  async function converterPPTX(arquivo) {
    if (!window.JSZip) await loadScript(JSZIP);
    const zip = await JSZip.loadAsync(arquivo);
    const conv = new Conversor(zip);
    const pres = await conv.parte('ppt/presentation.xml');
    if (!pres) throw new Error('Este arquivo não é uma apresentação do PowerPoint (.pptx).');
    const sz = deep(pres.documentElement, 'sldSz')[0];
    conv.cx = num(sz && sz.getAttribute('cx'), 12192000); conv.cy = num(sz && sz.getAttribute('cy'), 6858000);
    // formato: um dos formatos do CTA SCREEN com a mesma proporção, ou personalizado
    const ar = conv.cx / conv.cy;
    // papel (A0…A5): compara o tamanho real em mm; tela: compara a proporção
    const mmW = conv.cx / 36000, mmH = conv.cy / 36000;
    let format = Object.keys(FORMATS).find(k => { const f = FORMATS[k]; if (!f.paper) return false;
      const [a, b] = mmW < mmH ? [Math.min(...f.paper), Math.max(...f.paper)] : [Math.max(...f.paper), Math.min(...f.paper)];
      return (f.w > f.h) === (mmW > mmH) && Math.abs(a - mmW) / a < .03 && Math.abs(b - mmH) / b < .03; })
      || Object.keys(FORMATS).find(k => !FORMATS[k].paper && Math.abs(FORMATS[k].w / FORMATS[k].h - ar) < .01 && Math.min(FORMATS[k].w, FORMATS[k].h) >= 2000)
      || Object.keys(FORMATS).find(k => Math.abs(FORMATS[k].w / FORMATS[k].h - ar) < .01);
    let cw, ch;
    if (format) { cw = FORMATS[format].w; ch = FORMATS[format].h; }
    else { format = 'custom'; if (ar >= 1) { ch = 2160; cw = Math.round(2160 * ar); } else { cw = 2160; ch = Math.round(2160 / ar); } }
    const prels = await conv.rels('ppt/presentation.xml');
    const ids = deep(pres.documentElement, 'sldId').map(s => prels[s.getAttribute('r:id')]).filter(Boolean).map(r => r.alvo);
    const slides = [];
    for (let i = 0; i < ids.length; i++) {
      busy(true, `Convertendo slide ${i + 1} de ${ids.length}…`); await tick();
      const s = await conv.slide(ids[i], cw, ch);
      const op = { all: 1, base: 1, texture: 0, detail: 0, network: 0, glow: 0, particles: 0, vignette: 0, grain: 0, header: 0, footer: 0 };
      slides.push(SL(s.bg, s.elements, { bgUpload: s.bgUpload, notes: s.notes, bgp: BGP({ base1: s.base, base2: s.base2 || s.base, op }) }));
    }
    if (!slides.length) throw new Error('Não encontrei slides neste arquivo.');
    return { DOC: { v: 1, mode: 'tec', name: arquivo.name.replace(/\.pptx$/i, ''), format, cw, ch, slides }, avisos: conv.avisos };
  }

  window.importarPPTX = async function (arquivo) {
    const antes = { DOC, UP };
    busy(true, 'Abrindo PowerPoint…'); await tick();
    try {
      UP = {};
      const r = await converterPPTX(arquivo);
      hideStart(); HAS_SAVED = true;
      await loadProjectObj({ DOC: r.DOC, UP, cur: 0 });
      FILEH = null; IDB.set('fileh', null); FILENAME = ''; SAVEDSNAP = null; updSave();
      const av = [];
      if (r.avisos.graficos) av.push(`${r.avisos.graficos} gráfico(s)/objeto(s) especial(is)`);
      if (r.avisos.imagens) av.push(`${r.avisos.imagens} imagem(ns) em formato não suportado`);
      toast(`PowerPoint aberto: ${r.DOC.slides.length} slides editáveis.` + (av.length ? ` Ficaram de fora: ${av.join(' e ')}.` : '') + ' Salve para guardar como .pptx.');
    } catch (e) {
      DOC = antes.DOC; UP = antes.UP;
      console.error(e); alert('Não foi possível abrir o PowerPoint: ' + (e.message || e));
    } finally { busy(false); }
  };

  // Ponto único de abertura: .pptx é convertido; o resto segue como projeto do CTA SCREEN
  window.abrirArquivoProjeto = async function (f, nome, h) {
    if (/\.pptx$/i.test(nome || f.name)) return window.importarPPTX(f);
    return openFromText(await f.text(), nome, h);
  };
})();
