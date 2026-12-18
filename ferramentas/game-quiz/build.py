# Gera web/game/quiz.html (arquivo único: Three.js, fontes, CSS e JS embutidos).
# Uso:  cd ferramentas/game-quiz && npm install && python3 build.py
# O banco de perguntas NÃO entra aqui: fica em web/game/banco.js e pode ser trocado sem recompilar.
import base64, pathlib, re
import sys
S = pathlib.Path(__file__).resolve().parent                      # esta pasta
D = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else S/'node_modules'   # npm install (veja package.json)
def b64(p): return base64.b64encode(pathlib.Path(p).read_bytes()).decode()
fonts = [
 ('Orbitron',700,'normal',D/'@fontsource/orbitron/files/orbitron-latin-700-normal.woff2'),
 ('Orbitron',900,'normal',D/'@fontsource/orbitron/files/orbitron-latin-900-normal.woff2'),
 ('Dancing Script',700,'normal',D/'@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff2'),
 ('Playfair Display',900,'italic',D/'@fontsource/playfair-display/files/playfair-display-latin-900-italic.woff2'),
 ('Inter',500,'normal',D/'@fontsource/inter/files/inter-latin-500-normal.woff2'),
 ('Inter',700,'normal',D/'@fontsource/inter/files/inter-latin-700-normal.woff2'),
]
css_fonts = '\n'.join(f"@font-face{{font-family:'{n}';font-weight:{w};font-style:{st};font-display:swap;src:url(data:font/woff2;base64,{b64(p)}) format('woff2')}}" for n,w,st,p in fonts)
t = (S/'template.html').read_text(encoding='utf-8')
three = (D/'three/build/three.min.js').read_text(encoding='utf-8').replace('</script','<\\/script')
parts = {'FONTS':css_fonts,'CSS':(S/'style.css').read_text(encoding='utf-8'),'THREE':three,'CORE':(S/'core.js').read_text(encoding='utf-8'),'GAME':(S/'game.js').read_text(encoding='utf-8')}
for k,v in parts.items(): t = t.replace(f'/*@@{k}@@*/', v)
out = S.parent.parent/'web'/'game'/'quiz.html'; out.parent.mkdir(exist_ok=True); out.write_text(t,encoding='utf-8')
print(out, round(out.stat().st_size/1024), 'KB')
