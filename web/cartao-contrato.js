// Cartão padrão de contrato (CTA HUB › Contratos): o mesmo desenho para todo contrato oficial, venha do CTA Team ou do PMOC.
// Só apresentação: lê o que o servidor já entrega (nada é gravado nem copiado). Ativos e unidades do PMOC entram como informação secundária.
(function (raiz) {
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  // origem: 'team' (data-ct) ou 'pmoc' (data-pm); o clique continua abrindo o detalhe de cada origem
  function cartaoContrato(c, origem) {
    const tecnicos = (c.tecnicos || []).length, sups = (c.supervisoresNomes && c.supervisoresNomes.length ? c.supervisoresNomes : [c.supervisorNome || c.supervisor]).filter(Boolean);
    const pcs = (c.pcs || []).map(p => p.numero);
    const sec = origem === 'pmoc' ? `<span class="m ct-sec">${plural((c.ativos || []).length, 'ativo', 'ativos')} · ${plural((c.unidades || []).length, 'unidade/área', 'unidades/áreas')}</span>` : '';
    return `<button type="button" class="ct-card" data-${origem === 'pmoc' ? 'pm' : 'ct'}="${esc(c.id)}">`
      + `<span class="ct-foto" data-cf="${esc(c.id)}" data-v="${+c.fotoV || 0}">${c.fotoV ? '' : '🖼️'}</span>`
      + `<b>${esc(c.nome)}</b><span>${esc(c.cliente || 'Cliente não informado')}</span><span class="m">${esc(c.local || '')}</span>`
      + `<span class="m">Supervisor: ${esc(sups.join(' e ') || 'não informado')}</span>`
      + `<span class="m">👷 ${tecnicos ? plural(tecnicos, 'técnico', 'técnicos') : 'sem equipe alocada'}</span>`
      + `<span class="m ct-pc" title="PC(s) ligada(s) ao contrato">${pcs.length ? 'PC ' + esc(pcs.join(' · ')) : ''}</span>${sec}</button>`;
  }
  raiz.cartaoContrato = cartaoContrato;
  if (typeof module !== 'undefined' && module.exports) module.exports = { cartaoContrato };
})(typeof window !== 'undefined' ? window : globalThis);
