// Vídeos do canal dedicado do YouTube (publicados como "Não listado").
// O ID do vídeo nunca é enviado na lista: o app só recebe um passe temporário para o player interno.
const { criarToken, lerToken } = require('./auth');

const MINUTOS_PASSE = 10;

function idYoutube(valor) {
  if (!valor) return null;
  const s = String(valor).trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

// Preenche título e miniatura automaticamente (funciona com vídeos não listados)
async function completarDados(videos) {
  await Promise.all(videos.map(async v => {
    const id = idYoutube(v.youtube);
    if (!id) return;
    v._yt = id;
    if (!v.miniatura) v.miniatura = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
    if (!v.titulo) {
      try {
        const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`);
        if (r.ok) v.titulo = (await r.json()).title;
      } catch {}
    }
    if (!v.titulo) v.titulo = 'Vídeo';
  }));
}

// Versão segura para enviar ao app: sem o link do YouTube
function publico(v) {
  const { youtube, _yt, ...resto } = v;
  return _yt ? { ...resto, url: undefined, tipo: 'interno' } : { ...resto, tipo: 'link' };
}

const criarPasse = (video, usuario) => criarToken({ t: 'video', v: video._yt, u: usuario }, MINUTOS_PASSE * 60);

function paginaPlayer(passe) {
  const d = lerToken(passe);
  if (!d || d.t !== 'video') return null;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>CTA CYBER BOT – Vídeo</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}
iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.trava{position:absolute;left:0;right:0;top:0;height:64px;z-index:2}</style></head>
<body oncontextmenu="return false">
<iframe src="https://www.youtube-nocookie.com/embed/${d.v}?rel=0&modestbranding=1&playsinline=1&iv_load_policy=3&autoplay=1"
  allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen
  referrerpolicy="strict-origin-when-cross-origin"></iframe>
<div class="trava" title=""></div>
</body></html>`;
}

module.exports = { idYoutube, completarDados, publico, criarPasse, paginaPlayer };
