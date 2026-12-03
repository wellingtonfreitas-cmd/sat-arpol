/* CTA HUB · mescla de alterações dos projetos de implantação (usado no servidor e dentro da página do projeto).
   Cada usuário envia só o que mudou desde a última sincronização (um "patch"); o servidor aplica sobre a versão
   mais nova. Assim duas pessoas editando ao mesmo tempo não apagam o trabalho uma da outra.
   - listas de objetos (atividades, ativos, premissas, spare parts…): por item, com chave estável "_k", campo a campo;
   - objetos simples (empreendimento, controle consolidado…): campo a campo;
   - demais valores (pavimentos, datas…): valor inteiro. */
(function () {
  'use strict';
  var IGNORAR = { rev: 1 };
  var J = function (v) { return JSON.stringify(v === undefined ? null : v); };
  var ehObj = function (v) { return v !== null && typeof v === 'object' && !Array.isArray(v); };
  var ehLista = function (v) { return Array.isArray(v) && v.length > 0 && v.every(ehObj); };
  var novaChave = function () { return 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  // garante a chave estável "_k" em todos os itens das listas de objetos; devolve true se mudou algo
  function garantirChaves(d) {
    var mudou = false;
    Object.keys(d || {}).forEach(function (k) {
      if (IGNORAR[k] || !Array.isArray(d[k])) return;
      var vistos = {};
      d[k].forEach(function (it) {
        if (!ehObj(it)) return;
        if (!it._k || vistos[it._k]) { it._k = novaChave(); mudou = true; }
        vistos[it._k] = 1;
      });
    });
    return mudou;
  }

  function diff(base, atual) {
    base = base || {}; atual = atual || {};
    var p = { set: {}, obj: {}, arr: {} }, vazio = true;
    var chaves = {}; Object.keys(base).concat(Object.keys(atual)).forEach(function (k) { chaves[k] = 1; });
    Object.keys(chaves).forEach(function (k) {
      if (IGNORAR[k]) return;
      var a = base[k], b = atual[k];
      if (J(a) === J(b)) return;
      var listaA = Array.isArray(a) && (a.length === 0 || ehLista(a)), listaB = Array.isArray(b) && (b.length === 0 || ehLista(b));
      if (listaA && listaB && (ehLista(a) || ehLista(b))) {
        garantirChaves({ x: b });
        var ma = {}; a.forEach(function (it) { if (it._k) ma[it._k] = it; });
        var mb = {}; b.forEach(function (it) { mb[it._k] = it; });
        var r = { add: [], del: [], upd: {}, ord: b.map(function (it) { return it._k; }) };
        b.forEach(function (it) {
          var velho = ma[it._k];
          if (!velho) { r.add.push(it); return; }
          var campos = {}; Object.keys(velho).concat(Object.keys(it)).forEach(function (c) { campos[c] = 1; });
          Object.keys(campos).forEach(function (c) { if (J(velho[c]) !== J(it[c])) { (r.upd[it._k] = r.upd[it._k] || {})[c] = it[c] === undefined ? null : it[c]; } });
        });
        a.forEach(function (it) { if (it._k && !mb[it._k]) r.del.push(it._k); });
        var ordA = a.map(function (it) { return it._k; }).filter(function (x) { return mb[x]; });
        var ordB = r.ord.filter(function (x) { return ma[x]; });
        if (J(ordA) === J(ordB) && !r.add.length) delete r.ord;
        p.arr[k] = r; vazio = false;
      } else if (ehObj(a) && ehObj(b)) {
        var o = {}; var cs = {}; Object.keys(a).concat(Object.keys(b)).forEach(function (c) { cs[c] = 1; });
        Object.keys(cs).forEach(function (c) { if (J(a[c]) !== J(b[c])) o[c] = b[c] === undefined ? { __del: 1 } : b[c]; });
        p.obj[k] = o; vazio = false;
      } else {
        p.set[k] = b === undefined ? { __del: 1 } : b; vazio = false;
      }
    });
    return vazio ? null : p;
  }

  // aplica o patch sobre "alvo" (alterado no lugar) e devolve o próprio alvo
  function aplicar(alvo, p) {
    if (!p) return alvo;
    Object.keys(p.set || {}).forEach(function (k) {
      var v = p.set[k];
      if (ehObj(v) && v.__del) delete alvo[k]; else alvo[k] = v;
    });
    Object.keys(p.obj || {}).forEach(function (k) {
      if (!ehObj(alvo[k])) alvo[k] = {};
      var o = p.obj[k];
      Object.keys(o).forEach(function (c) { var v = o[c]; if (ehObj(v) && v.__del && Object.keys(v).length === 1) delete alvo[k][c]; else alvo[k][c] = v; });
    });
    Object.keys(p.arr || {}).forEach(function (k) {
      var r = p.arr[k];
      if (!Array.isArray(alvo[k])) alvo[k] = [];
      garantirChaves({ x: alvo[k] });
      var lista = alvo[k];
      var del = {}; (r.del || []).forEach(function (x) { del[x] = 1; });
      lista = lista.filter(function (it) { return !del[it._k]; });
      var mapa = {}; lista.forEach(function (it) { mapa[it._k] = it; });
      Object.keys(r.upd || {}).forEach(function (x) {
        var it = mapa[x]; if (!it) return; // item apagado por outra pessoa: a edição dele é descartada
        var u = r.upd[x]; Object.keys(u).forEach(function (c) { if (u[c] === null) delete it[c]; else it[c] = u[c]; });
      });
      (r.add || []).forEach(function (it) { if (!mapa[it._k]) { lista.push(it); mapa[it._k] = it; } });
      if (r.ord) {
        var pos = {}; r.ord.forEach(function (x, i) { pos[x] = i; });
        var conhecidos = lista.filter(function (it) { return pos[it._k] != null; }).sort(function (x, y) { return pos[x._k] - pos[y._k]; });
        var outros = lista.filter(function (it) { return pos[it._k] == null; });
        lista = conhecidos.concat(outros);
      }
      alvo[k] = lista;
    });
    return alvo;
  }

  var api = { diff: diff, aplicar: aplicar, garantirChaves: garantirChaves };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.CTA_MESCLA = api;
})();
