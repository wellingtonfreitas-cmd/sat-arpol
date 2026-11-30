// Busca por relevância (BM25) em português, sem dependências externas.
const STOP = new Set(('a o e é de do da dos das em no na nos nas um uma uns umas para por com sem que se ' +
  'ao aos à às ou como mais menos muito qual quais quando onde porque pois isso esse essa este esta ' +
  'meu minha seu sua eu voce você ele ela eles elas nós nos tem ter ser sao são foi era está esta estao ' +
  'sobre entre ate até também tambem já ja não nao sim lhe me te gostaria quero saber preciso favor').split(' '));

function normalizar(txt) {
  return txt.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function tokens(txt) {
  return normalizar(txt)
    .split(/[^a-z0-9]+/)
    .filter(t => t && (t.length > 1 || /\d/.test(t)) && !STOP.has(t));
}

class IndiceBM25 {
  constructor(docs, campo = d => d.texto) {
    this.docs = docs;
    this.tf = docs.map(d => {
      const m = new Map();
      for (const t of tokens(campo(d))) m.set(t, (m.get(t) || 0) + 1);
      return m;
    });
    this.len = this.tf.map(m => [...m.values()].reduce((a, b) => a + b, 0));
    this.avg = this.len.reduce((a, b) => a + b, 0) / Math.max(1, docs.length);
    this.df = new Map();
    for (const m of this.tf) for (const t of m.keys()) this.df.set(t, (this.df.get(t) || 0) + 1);
  }

  buscar(consulta, limite = 5, minimo = 0.5) {
    const q = [...new Set(tokens(consulta))];
    const N = this.docs.length, k1 = 1.4, b = 0.75;
    const res = [];
    this.tf.forEach((m, i) => {
      let s = 0;
      for (const t of q) {
        const f = m.get(t);
        if (!f) continue;
        const idf = Math.log(1 + (N - this.df.get(t) + 0.5) / (this.df.get(t) + 0.5));
        s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * this.len[i] / this.avg));
      }
      if (s >= minimo) res.push({ doc: this.docs[i], score: s });
    });
    return res.sort((a, b) => b.score - a.score).slice(0, limite);
  }
}

module.exports = { IndiceBM25, normalizar, tokens };
