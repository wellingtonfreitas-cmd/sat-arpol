"""Aplica os extras do CTA HUB no CTA SCREEN: abrir PowerPoint (.pptx) e Mês/Ano do Relatório Mensal.
Uso: python3 ferramentas/screen-pptx.py <CTA_SCREEN.html original> <saída.html>
Pode ser rodado de novo sobre uma versão nova do CTA SCREEN (as trocas são idempotentes)."""
import sys, re
ent, sai = sys.argv[1], sys.argv[2]
s = open(ent, encoding='utf-8').read()
import os
pasta = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'server', 'modulos', 'screen')
js = ''.join('<script>' + open(os.path.join(pasta, n), encoding='utf-8').read() + '</script>' for n in ('pptx-importar.js', 'mes-ano.js'))
MARCA, FIM = '<!-- CTA SCREEN: extras do CTA HUB -->', '<!-- /extras -->'
if MARCA in s:  # já aplicado: troca só os scripts
    s = re.sub(re.escape(MARCA) + '.*?' + re.escape(FIM), lambda m: MARCA + js + FIM, s, flags=re.S)
else:
    trocas = [
        ("await openFromText(await f.text(),f.name,h)}", "await abrirArquivoProjeto(f,f.name,h)}"),
        ("$('#fProj').onchange=async ev=>{const f=ev.target.files[0];ev.target.value='';if(f)await openFromText(await f.text(),f.name,null)};",
         "$('#fProj').onchange=async ev=>{const f=ev.target.files[0];ev.target.value='';if(f)await abrirArquivoProjeto(f,f.name,null)};"),
        ("await openFromText(await f.text(),f.name,h&&h.kind==='file'?h:null)},true);", "await abrirArquivoProjeto(f,f.name,h&&h.kind==='file'?h:null)},true);"),
        ("const PROJ_RX=/\\.(ctas|screen|nexus)$/i;", "const PROJ_RX=/\\.(ctas|screen|nexus|pptx)$/i;"),
        ("accept:{'application/x-cta-screen':['.ctas','.screen','.nexus','.json']}}]});",
         "accept:{'application/x-cta-screen':['.ctas','.screen','.nexus','.json'],'application/vnd.openxmlformats-officedocument.presentationml.presentation':['.pptx']}}]});"),
        ('id="fProj" accept=".ctas,.screen,.nexus,.json"', 'id="fProj" accept=".ctas,.screen,.nexus,.json,.pptx"'),
        ('📂 Abrir arquivo (.ctas)', '📂 Abrir arquivo (.ctas ou PowerPoint)'),
    ]
    for a, b in trocas:
        n = s.count(a)
        if n != 1: sys.exit(f'Trecho não encontrado (ou repetido {n}x): {a[:70]}')
        s = s.replace(a, b)
    fim = s.rfind('</body>')
    s = s[:fim] + MARCA + js + FIM + '\n' + s[fim:]
open(sai, 'w', encoding='utf-8').write(s)
print('ok', len(s))
