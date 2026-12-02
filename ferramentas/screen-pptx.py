"""Aplica os extras do CTA HUB no CTA SCREEN: abrir PowerPoint (.pptx) e Mês/Ano do Relatório Mensal.
Uso: python3 ferramentas/screen-pptx.py <CTA_SCREEN.html original> <saída.html>
Pode ser rodado de novo sobre uma versão nova do CTA SCREEN (as trocas são idempotentes)."""
import sys, re
ent, sai = sys.argv[1], sys.argv[2]
s = open(ent, encoding='utf-8').read()
import os
pasta = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'server', 'modulos', 'screen')
js = ''.join('<script>' + open(os.path.join(pasta, n), encoding='utf-8').read() + '</script>' for n in ('formato-papel.js', 'pptx-importar.js', 'mes-ano.js'))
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
    trocas += [
        # PDF, PowerPoint, impressão e informação de dpi no tamanho real do papel (A0…A5)
        ("const a4=FORMATS[DOC.format]?.a4;let pw,ph,pdf;", "const a4=FORMATS[DOC.format]?.paper;let pw,ph,pdf;"),
        ("if(a4){pdf=new jsPDF({orientation:W>H?'landscape':'portrait',unit:'mm',format:'a4',compress:true});",
         "if(a4){pdf=new jsPDF({orientation:W>H?'landscape':'portrait',unit:'mm',format:[Math.min(...a4),Math.max(...a4)],compress:true});"),
        ("pdf.addPage(a4?'a4':[pw,ph],W>H?'landscape':'portrait')", "pdf.addPage(a4?[Math.min(...a4),Math.max(...a4)]:[pw,ph],W>H?'landscape':'portrait')"),
        ("const a4=FORMATS[DOC.format]?.a4;\n  if(a4){sw=W<H?8.27:11.69;sh=W<H?11.69:8.27}",
         "const a4=FORMATS[DOC.format]?.paper;\n  if(a4){const p0=Math.min(...a4)/25.4,p1=Math.max(...a4)/25.4;sw=W<H?p0:p1;sh=W<H?p1:p0}"),
        ("const a4=FORMATS[DOC.format]?.a4,land=W>=H,pw=land?297:210,", "const a4=FORMATS[DOC.format]?.paper,land=W>=H,pw=a4?(land?Math.max(...a4):Math.min(...a4)):(land?297:210),"),
        ("@page{size:${a4?'A4 '+(land?'landscape':'portrait'):pw+'mm '+ph+'mm'};margin:0}", "@page{size:${pw}mm ${ph}mm;margin:0}"),
        ("(FORMATS[DOC.format]?.a4?` (${Math.round(300*w/dims()[0])} dpi)`:'')", "(FORMATS[DOC.format]?.paper?` · ${FORMATS[DOC.format].pn} (${papelDpi(w)} dpi)`:'')"),
    ]
    for a, b in trocas:
        n = s.count(a)
        if n != 1: sys.exit(f'Trecho não encontrado (ou repetido {n}x): {a[:70]}')
        s = s.replace(a, b)
    fim = s.rfind('</body>')
    s = s[:fim] + MARCA + js + FIM + '\n' + s[fim:]
open(sai, 'w', encoding='utf-8').write(s)
print('ok', len(s))
