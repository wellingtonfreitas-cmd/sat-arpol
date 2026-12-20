// TST: certificado e relatórios. Desenha em canvas (A4) e exporta em PDF ou imagem, sem biblioteca externa.
// Usado pelo treinamento (certificado ao concluir) e pelo painel do moderador (certificado e relatório de cada pessoa).
(function () {
  const AZUL = '#0b2552', OURO = '#c98a1a', OURO_CLARO = '#f5b942', CINZA = '#5b6b84';
  const base = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/[^/]*$/, '') : 'tst/';
  const FONTE = '"Segoe UI", Roboto, Helvetica, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
  const dataBR = iso => (iso ? new Date(iso) : new Date()).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const dataHoraBR = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }) : '—';
  const minutos = s => { s = Math.round(Number(s) || 0); return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`; };

  let seloImg = null;
  function carregarSelo() {
    if (seloImg) return seloImg;
    seloImg = new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error('Não consegui carregar o selo da Arpol.')); i.src = base + 'selo-arpol.png'; });
    return seloImg;
  }
  function criar(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function texto(ctx, t, x, y, { fonte = FONTE, tam = 28, peso = '400', cor = AZUL, alinhar = 'left', espaco = 0 } = {}) {
    ctx.font = `${peso} ${tam}px ${fonte}`; ctx.fillStyle = cor; ctx.textAlign = alinhar; ctx.textBaseline = 'alphabetic';
    if ('letterSpacing' in ctx) ctx.letterSpacing = espaco + 'px';
    ctx.fillText(t, x, y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }
  function quebrar(ctx, t, larg, fonte) {
    ctx.font = fonte; const linhas = []; let atual = '';
    for (const p of String(t).split(/\s+/)) { const x = atual ? atual + ' ' + p : p; if (ctx.measureText(x).width > larg && atual) { linhas.push(atual); atual = p; } else atual = x; }
    if (atual) linhas.push(atual); return linhas;
  }

  // ---------- Certificado (A4 paisagem, 1754 x 1240) ----------
  // d = { nome, funcao, curso:{titulo, subtitulo, cargaMin}, pct, em, codigo }
  async function certificado(d) {
    const selo = await carregarSelo();
    const W = 1754, H = 1240, c = criar(W, H), x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fffdf6'); g.addColorStop(1, '#f4f7fc'); x.fillStyle = g; x.fillRect(30, 30, W - 60, H - 60);
    // molduras
    x.lineWidth = 14; x.strokeStyle = AZUL; x.strokeRect(36, 36, W - 72, H - 72);
    x.lineWidth = 4; x.strokeStyle = OURO_CLARO; x.strokeRect(62, 62, W - 124, H - 124);
    x.lineWidth = 1.5; x.strokeStyle = OURO; x.strokeRect(74, 74, W - 148, H - 148);
    for (const [cx, cy] of [[74, 74], [W - 74, 74], [74, H - 74], [W - 74, H - 74]]) { x.fillStyle = OURO_CLARO; x.beginPath(); x.arc(cx, cy, 9, 0, 7); x.fill(); }
    // selo da Arpol e, embaixo, apenas "TST"
    const sw = 330, sh = Math.round(sw * selo.height / selo.width);
    x.drawImage(selo, (W - sw) / 2, 108, sw, sh);
    texto(x, 'TST', W / 2, 108 + sh + 52, { peso: '800', tam: 46, cor: AZUL, alinhar: 'center', espaco: 14 });
    // título
    texto(x, 'CERTIFICADO DE CONCLUSÃO', W / 2, 470, { fonte: SERIF, peso: '700', tam: 64, cor: OURO, alinhar: 'center', espaco: 6 });
    x.strokeStyle = OURO_CLARO; x.lineWidth = 3; x.beginPath(); x.moveTo(W / 2 - 210, 500); x.lineTo(W / 2 + 210, 500); x.stroke();
    texto(x, 'Certificamos que', W / 2, 568, { tam: 30, cor: CINZA, alinhar: 'center' });
    // nome (reduz a fonte se for comprido)
    let tam = 76; x.font = `700 ${tam}px ${SERIF}`; while (x.measureText(d.nome).width > W - 360 && tam > 36) { tam -= 4; x.font = `700 ${tam}px ${SERIF}`; }
    texto(x, d.nome, W / 2, 662, { fonte: SERIF, peso: '700', tam, cor: AZUL, alinhar: 'center' });
    x.strokeStyle = AZUL; x.lineWidth = 2; x.beginPath(); x.moveTo(300, 690); x.lineTo(W - 300, 690); x.stroke();
    if (d.funcao) texto(x, `Função: ${d.funcao}`, W / 2, 734, { tam: 28, cor: CINZA, alinhar: 'center' });
    // corpo
    const cm = d.curso.cargaMin;
    const corpo = `concluiu com êxito o treinamento EAD interativo ${d.curso.titulo.replace(/^Treinamento\s+/i, '').replace(/\s+EAD$/i, '')} — ${d.curso.subtitulo}, com carga horária planejada de ${cm} minutos, demonstrando domínio técnico sobre conceitos, hierarquia de controle de riscos, obrigações legais, uso adequado, higienização e conservação.`;
    const linhas = quebrar(x, corpo, W - 420, `400 30px ${FONTE}`); let y = 800;
    for (const l of linhas) { texto(x, l, W / 2, y, { tam: 30, cor: '#243552', alinhar: 'center' }); y += 44; }
    // métricas
    y = 980; const caixas = [['DATA DE CONCLUSÃO', dataBR(d.em)], ['AVALIAÇÃO FINAL', `${d.pct}%`], ['CÓDIGO DE VERIFICAÇÃO', d.codigo]];
    const cw = 430, gap = 40, ini = (W - (cw * 3 + gap * 2)) / 2;
    caixas.forEach(([r, v], i) => {
      const bx = ini + i * (cw + gap);
      x.fillStyle = '#eef3fb'; x.strokeStyle = '#c9d6ea'; x.lineWidth = 2; x.beginPath(); x.roundRect(bx, y, cw, 118, 16); x.fill(); x.stroke();
      texto(x, r, bx + cw / 2, y + 40, { tam: 20, peso: '700', cor: CINZA, alinhar: 'center', espaco: 2 });
      texto(x, v, bx + cw / 2, y + 90, { tam: i === 2 ? 34 : 44, peso: '800', cor: AZUL, alinhar: 'center' });
    });
    texto(x, 'ARPOL', W / 2, H - 100, { tam: 22, cor: CINZA, alinhar: 'center', espaco: 3 });
    return c;
  }

  // ---------- PDF (uma imagem JPEG por página, sem biblioteca) ----------
  const blobJpeg = (canvas, q = 0.92) => new Promise(ok => canvas.toBlob(ok, 'image/jpeg', q));
  async function pdfDeCanvas(canvases, paisagem = true) {
    const pw = paisagem ? 842 : 595, ph = paisagem ? 595 : 842, enc = new TextEncoder(), partes = [], offs = [];
    let tam = 0; const put = d => { const b = typeof d === 'string' ? enc.encode(d) : d; partes.push(b); tam += b.length; };
    const obj = (n, d) => { offs[n] = tam; put(`${n} 0 obj\n`); put(d); put('\nendobj\n'); };
    const n = canvases.length, imgs = [];
    for (const c of canvases) imgs.push({ w: c.width, h: c.height, bytes: new Uint8Array(await (await blobJpeg(c)).arrayBuffer()) });
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${imgs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>`);
    imgs.forEach((im, i) => {
      const p = 3 + i * 3, conteudo = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
      obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${p + 1} 0 R >> >> /Contents ${p + 2} 0 R >>`);
      offs[p + 1] = tam; put(`${p + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`); put(im.bytes); put('\nendstream\nendobj\n');
      obj(p + 2, `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`);
    });
    const total = 3 + n * 3, xref = tam;
    put(`xref\n0 ${total}\n0000000000 65535 f \n`);
    for (let i = 1; i < total; i++) put(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
    put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(partes, { type: 'application/pdf' });
  }

  // ---------- Relatório de uma pessoa (A4 retrato) ----------
  // r = { curso, pessoa:{nome,funcao}, resumo, tentativas:[{em,acertos,total,pct,aprovado,segundos}], modulos:[{n,nome,feito}] }
  const ESTADO = { 'nao-iniciado': 'Não iniciado', andamento: 'Em andamento', reprovado: 'Reprovado — precisa refazer a avaliação', concluido: 'Concluído' };
  async function relatorioPessoa(r) {
    const selo = await carregarSelo(), W = 1240, H = 1754, c = criar(W, H), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    const sw = 210, sh = Math.round(sw * selo.height / selo.width); x.drawImage(selo, 70, 60, sw, sh);
    texto(x, 'TST', 70 + sw / 2, 60 + sh + 40, { peso: '800', tam: 30, alinhar: 'center', espaco: 8 });
    texto(x, 'Relatório individual de treinamento', 330, 120, { fonte: SERIF, peso: '700', tam: 44 });
    texto(x, `${r.curso.titulo} — ${r.curso.subtitulo}`, 330, 168, { tam: 24, cor: CINZA });
    texto(x, `Emitido em ${dataHoraBR(new Date().toISOString())}`, 330, 204, { tam: 20, cor: CINZA });
    x.fillStyle = OURO_CLARO; x.fillRect(70, 290, W - 140, 5);
    let y = 360; const s = r.resumo;
    texto(x, r.pessoa.nome, 70, y, { fonte: SERIF, peso: '700', tam: 44 }); y += 40;
    texto(x, r.pessoa.funcao || '', 70, y, { tam: 24, cor: CINZA }); y += 70;
    const linhas = [['Situação', ESTADO[s.estado] || s.estado], ['Módulos concluídos', `${s.modulosFeitos} de ${s.totalModulos}`], ['Aproveitamento (melhor avaliação)', s.aproveitamento == null ? '—' : s.aproveitamento + '%'],
      ['Nota mínima para aprovação', r.curso.notaMinima + '%'], ['Tentativas na avaliação final', String(s.tentativas)], ['Início', dataHoraBR(s.iniciou)], ['Conclusão', s.concluiu ? dataHoraBR(s.concluiu) : '—'],
      ['Tempo de estudo registrado', minutos(s.tempo)], ['Código do certificado', s.codigo || '—']];
    for (const [a, b] of linhas) { texto(x, a, 70, y, { tam: 24, cor: CINZA }); texto(x, b, 520, y, { tam: 26, peso: '700' }); x.fillStyle = '#e3e9f3'; x.fillRect(70, y + 14, W - 140, 2); y += 56; }
    y += 30; texto(x, 'Módulos', 70, y, { fonte: SERIF, peso: '700', tam: 34 }); y += 52;
    for (const m of r.modulos) { texto(x, m.feito ? '✔' : '○', 70, y, { tam: 26, cor: m.feito ? '#16a34a' : CINZA, peso: '700' }); texto(x, `Módulo ${m.n} — ${m.nome}`, 120, y, { tam: 25 }); y += 44; }
    y += 36; texto(x, 'Histórico da avaliação final', 70, y, { fonte: SERIF, peso: '700', tam: 34 }); y += 54;
    if (!r.tentativas.length) texto(x, 'Nenhuma tentativa registrada.', 70, y, { tam: 24, cor: CINZA });
    else {
      ['Data', 'Acertos', 'Nota', 'Tempo', 'Resultado'].forEach((t, i) => texto(x, t, [70, 420, 590, 740, 940][i], y, { tam: 21, peso: '700', cor: CINZA, espaco: 1 })); y += 16;
      x.fillStyle = AZUL; x.fillRect(70, y, W - 140, 3); y += 40;
      r.tentativas.slice(-14).forEach(t => {
        texto(x, dataHoraBR(t.em), 70, y, { tam: 24 }); texto(x, `${t.acertos}/${t.total}`, 420, y, { tam: 24 }); texto(x, t.pct + '%', 590, y, { tam: 24, peso: '700' });
        texto(x, minutos(t.segundos), 740, y, { tam: 24 }); texto(x, t.aprovado ? 'Aprovado' : 'Reprovado', 940, y, { tam: 24, peso: '700', cor: t.aprovado ? '#16a34a' : '#c0392b' }); y += 46;
      });
    }
    texto(x, 'ARPOL • TST', W / 2, H - 60, { tam: 20, cor: CINZA, alinhar: 'center', espaco: 2 });
    return c;
  }

  // ---------- Relatório geral (todas as pessoas; várias páginas A4 retrato) ----------
  async function relatorioGeral(dados) {
    const selo = await carregarSelo(), W = 1240, H = 1754, paginas = [], porPag = 24;
    const linhas = dados.linhas, total = Math.max(1, Math.ceil(linhas.length / porPag));
    for (let pg = 0; pg < total; pg++) {
      const c = criar(W, H), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      const sw = 170, sh = Math.round(sw * selo.height / selo.width); x.drawImage(selo, 60, 50, sw, sh);
      texto(x, 'TST', 60 + sw / 2, 50 + sh + 34, { peso: '800', tam: 26, alinhar: 'center', espaco: 8 });
      texto(x, 'Relatório geral de treinamentos', 280, 100, { fonte: SERIF, peso: '700', tam: 40 });
      texto(x, `${dados.curso.titulo} — ${dados.curso.subtitulo}`, 280, 142, { tam: 22, cor: CINZA });
      texto(x, `Emitido em ${dataHoraBR(new Date().toISOString())} • Página ${pg + 1} de ${total}`, 280, 176, { tam: 19, cor: CINZA });
      let y = 290;
      if (pg === 0) {
        const k = dados.kpi, itens = [['Pessoas', k.pessoas], ['Concluídos', k.concluidos], ['Em andamento', k.andamento], ['Refazer avaliação', k.reprovados], ['Não iniciados', k.naoIniciados], ['Média dos aprovados', k.media == null ? '—' : k.media + '%']];
        itens.forEach(([r, v], i) => { const bx = 60 + i * 190; x.fillStyle = '#eef3fb'; x.beginPath(); x.roundRect(bx, 220, 176, 92, 12); x.fill(); texto(x, String(v), bx + 88, 270, { tam: 38, peso: '800', alinhar: 'center' }); texto(x, r, bx + 88, 300, { tam: 16, cor: CINZA, alinhar: 'center' }); });
        y = 380;
      }
      const cols = [['Nome', 60], ['Função', 400], ['Situação', 640], ['Módulos', 840], ['Nota', 950], ['Tent.', 1040], ['Conclusão', 1110]];
      cols.forEach(([t, px]) => texto(x, t, px, y, { tam: 18, peso: '700', cor: CINZA, espaco: 1 })); y += 14; x.fillStyle = AZUL; x.fillRect(60, y, W - 120, 3); y += 38;
      for (const l of linhas.slice(pg * porPag, (pg + 1) * porPag)) {
        const cor = l.estado === 'concluido' ? '#16a34a' : l.estado === 'reprovado' ? '#c0392b' : l.estado === 'andamento' ? '#b7791f' : CINZA;
        const corta = (t, max) => { x.font = `400 21px ${FONTE}`; let s = String(t || ''); while (x.measureText(s).width > max && s.length > 3) s = s.slice(0, -2); return s === String(t || '') ? s : s + '…'; };
        texto(x, corta(l.nome, 320), 60, y, { tam: 21, peso: '600' }); texto(x, corta(l.funcao, 220), 400, y, { tam: 21 });
        texto(x, { 'nao-iniciado': 'Não iniciado', andamento: 'Em andamento', reprovado: 'Refazer', concluido: 'Concluído' }[l.estado], 640, y, { tam: 21, peso: '700', cor });
        texto(x, `${l.modulosFeitos}/${l.totalModulos}`, 840, y, { tam: 21 }); texto(x, l.aproveitamento == null ? '—' : l.aproveitamento + '%', 950, y, { tam: 21, peso: '700' });
        texto(x, String(l.tentativas), 1040, y, { tam: 21 }); texto(x, l.concluiu ? dataBR(l.concluiu) : '—', 1110, y, { tam: 21 });
        x.fillStyle = '#e3e9f3'; x.fillRect(60, y + 14, W - 120, 1.5); y += 52;
      }
      texto(x, 'ARPOL • TST', W / 2, H - 50, { tam: 18, cor: CINZA, alinhar: 'center', espaco: 2 });
      paginas.push(c);
    }
    return paginas;
  }

  function csv(linhas) {
    const cab = ['Nome', 'Função', 'Situação', 'Módulos concluídos', 'Aproveitamento (%)', 'Última nota (%)', 'Tentativas', 'Início', 'Conclusão', 'Código do certificado', 'Tempo (min)'];
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const lin = linhas.map(l => [l.nome, l.funcao, ESTADO[l.estado], `${l.modulosFeitos}/${l.totalModulos}`, l.aproveitamento ?? '', l.ultimaNota ?? '', l.tentativas, l.iniciou ? dataHoraBR(l.iniciou) : '', l.concluiu ? dataHoraBR(l.concluiu) : '', l.codigo, Math.round((l.tempo || 0) / 60)].map(q).join(';'));
    return new Blob(['\uFEFF' + [cab.map(q).join(';'), ...lin].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  }
  // Baixar: no computador e no navegador do celular, download normal. No app Android (Capacitor) o WebView não
  // faz download de blob: grava em Documentos/CTA/TST e abre o "Compartilhar" para abrir, salvar ou enviar o arquivo.
  const emBase64 = blob => new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => falha(r.error); r.readAsDataURL(blob); });
  async function baixar(blob, nome) {
    nome = nome.replace(/[^\p{L}\p{N} ._-]/gu, '').trim();
    let cap = window.Capacitor; try { if (!cap?.isNativePlatform?.() && window.parent !== window) cap = window.parent.Capacitor || cap; } catch { /* outra origem */ }
    const fs = cap?.Plugins?.Filesystem, sh = cap?.Plugins?.Share;
    if (cap?.isNativePlatform?.() && fs) {
      const data = await emBase64(blob);
      let salvo = '';
      try { await fs.writeFile({ path: 'CTA/TST/' + nome, data, directory: 'DOCUMENTS', recursive: true }); salvo = `Salvo em Documentos/CTA/TST/${nome}.`; }
      catch (e) { console.warn('[TST] Documentos indisponível:', e.message); }
      if (sh) {
        try { const w = await fs.writeFile({ path: nome, data, directory: 'CACHE' }); await sh.share({ title: nome, files: [w.uri], dialogTitle: 'Abrir, salvar ou enviar' }); }
        catch (e) { if (!/cancel/i.test(e.message || '')) console.warn('[TST] compartilhar:', e.message); }
      }
      if (salvo) return salvo;
      if (sh) return 'Arquivo pronto: escolha onde salvar ou com quem compartilhar.';
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
    return `Arquivo baixado: ${nome}`;
  }
  const nomeArq = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim().replace(/\s+/g, ' ');
  window.TSTDoc = { certificado, pdfDeCanvas, relatorioPessoa, relatorioGeral, csv, baixar, nomeArq, blobJpeg, dataBR, dataHoraBR, minutos, ESTADO,
    async certificadoPDF(d) { return pdfDeCanvas([await certificado(d)], true); },
    async certificadoPNG(d) { return new Promise(ok => certificado(d).then(c => c.toBlob(ok, 'image/png'))); } };
})();
