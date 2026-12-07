import base64, html
W,H=1189,841
def b64(p,m): return f"data:{m};base64,"+base64.b64encode(open(p,'rb').read()).decode()
CTA=b64('/home/claude/sat/web/assets/cta-logo.webp','image/webp')
HUB=b64('/home/claude/sat/web/assets/hub.jpg','image/jpeg')
ARP=b64('/home/claude/sat/web/assets/arpol-moldura.webp','image/webp')
els=[]; setas=[]
def box(x,y,w,h,titulo,texto='',k='tela',n=None,g=False):
    num=f'<i class="n">{n}</i>' if n else ''
    t=f'<b>{num}{html.escape(titulo)}</b>' if titulo else ''
    corpo=texto
    els.append(f'<div class="bx {k}{" g" if g else ""}" style="left:{x}mm;top:{y}mm;width:{w}mm;height:{h}mm">{t}<span>{corpo}</span></div>')
def dec(x,y,w,h,texto):
    els.append(f'<div class="dc" style="left:{x}mm;top:{y}mm;width:{w}mm;height:{h}mm"><div class="dcf"></div><span>{html.escape(texto)}</span></div>')
def sec(x,y,w,h,titulo,num):
    els.append(f'<div class="sec" style="left:{x}mm;top:{y}mm;width:{w}mm;height:{h}mm"><div class="sech"><i>{num}</i>{html.escape(titulo)}</div></div>')
def seta(pts,rot=None,lx=None,ly=None,cls=''):
    d='M'+' L'.join(f'{a},{b}' for a,b in pts)
    setas.append(f'<path class="sa {cls}" d="{d}" marker-end="url(#m{"2" if cls else ""})"/>')
    if rot:
        if lx is None: (a,b),(c,d2)=pts[0],pts[1]; lx,ly=(a+c)/2,(b+d2)/2-1.6
        setas.append(f'<text class="rot" x="{lx}" y="{ly}" text-anchor="middle">{html.escape(rot)}</text>')
def nota(x,y,w,texto):
    els.append(f'<div class="nota" style="left:{x}mm;top:{y}mm;width:{w}mm">{texto}</div>')

# ---------------- seções ----------------
sec(15,66,575,186,'Infraestrutura, dados e atualização','1')
sec(605,66,569,186,'Abertura do app e login','2')
sec(15,264,1159,140,'Tela principal — CTA HUB','3')
sec(15,416,1159,226,'Módulos do CTA HUB','4')
sec(15,654,805,174,'Assistente por voz, registro de dados e transcrições','5')
sec(835,654,339,174,'Configurações (botão ⚙)','6')

# ---------------- 1. infraestrutura ----------------
box(25,82,105,40,'Técnico / usuário','Usa o CTA HUB no computador, no celular ou no navegador, com login próprio.','ator')
box(145,82,140,36,'Windows (.exe)','Electron · abre em tela cheia (Esc sai, F11 alterna) · duplo clique na barra não maximiza.','tela')
box(145,124,140,36,'Android (.apk)','Capacitor · microfone, câmera (QR Code), voz e arquivos do celular.','tela')
box(145,166,140,26,'Navegador','sat-arpol.onrender.com (versão web).','tela')
box(300,82,140,110,'Servidor CTA (Render)','Node.js em Docker · plano gratuito: hiberna sem uso e leva até ~50 s para acordar.<br><br>APIs: login e tokens, HUB e acessos por usuário, chat com IA, voz, casos, vídeos, CTA Supply, implantação e transcrições.<br><br>Também entrega os módulos CTA Screen e Implantação dentro do app (passe temporário).','srv')
box(455,82,125,52,'Supabase (banco)','PostgreSQL + pgvector + Storage: usuários, módulos, documentos e trechos, mensagens, casos, ferramentas, implantações.','dados')
box(455,140,125,52,'OpenAI','GPT (respostas) · Realtime (conversa por voz, ligada direto do app por WebRTC) · Whisper (transcrição) · voz On/Ona · busca por significado.','ext')
seta([(130,100),(145,100)])
seta([(285,100),(300,100)]); seta([(285,142),(300,142)]); seta([(285,179),(300,179)])
seta([(440,108),(455,108)],'dados'); seta([(440,166),(455,166)],'IA')
box(25,204,110,44,'GitHub (privado)','Código do servidor, da web e dos apps. Cada versão: “CTA V.N”.','srv')
box(150,204,135,20,'GitHub Actions','Gera Windows, Android e Play Store.','srv')
box(300,204,140,20,'Release vN','Instaladores publicados.','srv')
box(455,204,125,20,'Botão “Atualizar” no app','Instala a nova versão.','ator')
box(150,228,290,20,'Render: Manual Deploy','“Deploy latest commit” publica o servidor e a versão web.','srv')
seta([(135,214),(150,214)]); seta([(285,214),(300,214)]); seta([(440,214),(455,214)])
seta([(135,238),(150,238)])

# ---------------- 2. abertura e login ----------------
box(615,80,90,36,'Abrir o app','Windows, Android ou navegador.','ator')
box(720,80,95,36,'Tela de abertura','Logo CTA + “Conectando…” (não mostra o CyberBot antes).','tela')
dec(830,78,100,40,'Sessão salva e válida?')
box(945,80,95,36,'Carrega perfil','Nome, papel (moderador ou técnico) e módulos liberados.','srv')
box(1055,80,110,36,'CTA HUB','Tela principal (seção 3).','tela')
seta([(705,98),(720,98)]); seta([(815,98),(830,98)]); seta([(930,98),(945,98)],'sim'); seta([(1040,98),(1055,98)])
box(830,142,100,40,'Login','Usuário e senha criados pelo moderador.','tela')
dec(945,142,95,40,'Senha provisória?')
box(1055,144,110,36,'Trocar senha','Obrigatório no 1º acesso; moderador informa o nome.','tela')
seta([(880,118),(880,142)],'não',886,131)
seta([(930,162),(945,162)])
seta([(992.5,142),(992.5,116)],'não',999,131)
seta([(1040,162),(1055,162)],'sim')
seta([(1110,144),(1110,116)])
box(615,142,200,40,'Sem conexão','Hoje o app precisa de internet: sem servidor, mostra “Sem conexão com o servidor” no login.','alerta')
box(615,194,550,48,'Ao entrar no HUB, em segundo plano','<ul><li>Liga o botão flutuante do CyberBot e a escuta de “CyberBot ativar”.</li><li>Sincroniza as transcrições compartilhadas pela equipe (sem avisos).</li><li>Verifica o servidor (ponto verde = online, vermelho = fora) e se há versão nova. Sair da conta apaga a sessão do aparelho.</li></ul>','nota2')

# ---------------- 3. HUB ----------------
Y=280; HH=114
box(25,Y,160,HH,'Cabeçalho','Logo CTA pequeno · “Central Técnica Arpol” · ponto de status do servidor · ⚙ Configurações (seção 6).','tela','A',True)
box(195,Y,150,HH,'Logo CTA (faixa)','Toque: abre a janela da missão — “CTA - Central Técnica Arpol. Nossa missão é modernizar o acesso a dados e informações estratégicas…”.','tela','B',True)
box(355,Y,150,HH,'Logo CTA HUB (centro)','Toque: abre o Painel CTA HUB, com as abas Visão geral e Implantação (seção 4, coluna 4).','tela','C',True)
box(515,Y,160,HH,'Logo ARPOL (moldura)','Toque: menu do site da Arpol — Home, Arpol, O que fazemos (Clientes, Obras), Soluções, Contato, Ações Arpol (Relatório de Transparência Salarial, Política de Privacidade) e Área Restrita.','tela','D',True)
box(685,Y,160,HH,'Cartões dos módulos','Cada cartão: imagem, nome, selo ARPOL e descrição.<br>Estados: <strong>liberado</strong> · <strong>🔒 sem acesso</strong> (cinza) · <strong>em desenvolvimento</strong>.<br>Toque: abre o módulo (seção 4).','tela','E',True)
box(855,Y,150,HH,'Usuários e acessos','Somente moderador: cria usuários com senha provisória e marca quais módulos cada um pode abrir. “+ Novo projeto” cria módulos.','admin','F',True)
box(1015,Y,150,HH,'Botão flutuante do CyberBot','Fica ao lado do logo CTA; pode ser arrastado (posição salva; duplo clique volta ao padrão). Toque: conversa por voz. Ponto verde: ouvindo “CyberBot ativar” (seção 5).','tela','G',True)

# ---------------- 4. módulos ----------------
cols=[25,257,489,721,953]; cw=222
heads=[('CTA CyberBot','Assistente técnico HVAC-R (On e Ona)'),('CTA Screen','Apresentações e relatórios técnicos'),('CTA Supply','Ferramentas e transferência por QR Code'),('Painel CTA HUB','Aberto pelo logo CTA HUB'),('CTA Team','Em desenvolvimento')]
for (t,s),x in zip(heads,cols): box(x,430,cw,22,t,s,'mod')
itens=[
 [('Chat técnico','Pergunta por texto ou microfone → busca nos manuais, casos e transcrições → a IA responde com as fontes; avaliação 👍/👎.','tela'),
  ('Conversa por voz','Tempo real com On/Ona: consulta manuais e vídeos em silêncio; encerra após 90 s sem atividade ou 15 min.','tela'),
  ('Vídeos e casos','Biblioteca de vídeos. “Registrar caso” → moderador aprova → vira conhecimento do bot.','tela'),
  ('Painel do moderador','Cadastra manuais (PDF), vídeos, áudios e notas; aprova casos; vê dúvidas sem resposta e avaliações.','admin')],
 [('Editor de relatórios','Relatório Técnico, Relatório Mensal (seletor 📅 Mês/Ano) e slides.','tela'),
  ('Arquivos','Abre e salva .ctas e .pptx (PowerPoint), nos dois sentidos.','tela'),
  ('Papel e exportação','Formatos A0 a A5, retrato ou paisagem · exporta PDF, PPTX ou imprime.','tela'),
  ('Dentro do HUB','Roda dentro do app; o botão HUB volta para a tela principal.','tela')],
 [('Ferramentas','Mosaico com foto e código (FER-0001). Filtros: todas, comigo, em estoque, com outras pessoas, manutenção.','tela'),
  ('Transferir','Quem está com a ferramenta gera um QR Code + código de 6 letras (vale 10 min, uso único).','tela'),
  ('Receber','Quem recebe lê o QR (celular) ou digita o código (PC) → o responsável é atualizado.','tela'),
  ('Movimentações e cadastro','Histórico de cada ferramenta; o moderador cadastra, edita, atribui e apaga.','admin')],
 [('Visão geral','Indicadores: projetos, atividades, % concluído, em andamento, aguardando, atrasadas, ativos.','tela'),
  ('Implantação','Projetos (ex.: UACE). Novo projeto a partir do modelo em branco ou de estrutura (ex.: MELICIDADE).','tela'),
  ('Projeto editável','Aba Empreendimento: imagem do prédio, pavimentos, importação de ativos (CSV).','tela'),
  ('Salvamento','Automático no servidor; o moderador renomeia e apaga projetos.','admin')],
 [('Em desenvolvimento','Módulo reservado para a gestão de equipes; aparece com o selo “EM DESENVOLVIMENTO”.','tela'),
  ('+ Novo projeto','O moderador cria novos módulos no HUB (nome, descrição, imagem e status).','admin'),
  ('Acesso por usuário','Cada módulo só abre se o moderador o liberou para aquele usuário; os demais ficam com 🔒.','tela'),
  ('Próximos módulos','Entram no HUB com o mesmo padrão de cartão, selo ARPOL e controle de acesso.','tela')],
]
ys=[460,504,548,592]
for x,lista in zip(cols,itens):
    for i,(t,tx,k) in enumerate(lista):
        box(x,ys[i],cw,40,t,tx,k)
        if i: seta([(x+cw/2,ys[i]-4),(x+cw/2,ys[i])])
    seta([(x+cw/2,452),(x+cw/2,460)])

# ---------------- 5. voz ----------------
box(25,672,125,44,'Escuta ativa','Com o app aberto, o microfone ouve frases curtas; só trechos de 0,4–4,5 s são transcritos (economia).','ator')
dec(165,670,110,48,'O que foi dito?')
box(290,672,125,44,'Conversa com On/Ona','Diga “CyberBot ativar” ou toque no botão flutuante.','tela')
seta([(150,694),(165,694)]); seta([(275,694),(290,694)],'“CyberBot ativar”',276,688)
box(25,732,125,40,'Pedido sem “por favor”','On/Ona responde: “Registro sim! É só pedir com um por favor.”','alerta')
seta([(220,718),(220,726),(87.5,726),(87.5,732)],'“registrar dados” (sem “por favor”)',150,724.2)
box(290,732,125,40,'Bloco de notas por voz','Tudo o que o técnico fala vira texto (pode editar, pausar ou cancelar).','tela')
seta([(220,726),(220,752),(290,752)],'“por favor, registrar dados”',255,749.6)
seta([(352.5,716),(352.5,732)],'“por favor, registrar dados”',384,725.4)
box(430,732,140,40,'Finalizar','Diga “finalizar registro” ou toque ✅. “Cancelar registro” descarta.','ator')
box(585,732,225,40,'Salvo no CyberBot','Arquivo de texto com cabeçalho: “CTA CYBERBOT — TRANSCRIÇÃO DE CAMPO”, nome do técnico e data.','dados')
seta([(415,752),(430,752)]); seta([(570,752),(585,752)])
dec(430,782,140,42,'On/Ona: é relevante salvar no banco de dados?')
seta([(640,772),(640,777),(500,777),(500,782)])
box(290,784,125,38,'Não','Fica só no CyberBot do técnico (Configurações → Transcrições).','dados')
box(585,784,225,38,'Sim','Vira caso na base de conhecimento (o bot pesquisa nele) e vai para todos os usuários em segundo plano, sem avisos.','srv')
seta([(430,803),(415,803)],'não'); seta([(570,803),(585,803)],'sim')
box(25,784,250,38,'Dentro da conversa','On/Ona entende “por favor, registrar dados” e abre o bloco de notas; sem “por favor”, pede com simpatia. Responda “sim” ou “não” por voz ou toque.','nota2')

# ---------------- 6. config ----------------
box(845,672,155,150,'Aba Geral','<ul><li>Assistente: On (masculino) ou Ona (feminino).</li><li>Aparência: 🌙 Escuro ou ☀️ Claro (só muda as cores, sem fala).</li><li>Ativar por voz: “CyberBot ativar”.</li><li>Verificar e instalar atualizações.</li><li>Painel do moderador (somente moderador).</li><li>Como quero ser chamado · Trocar senha · Sair da conta.</li></ul>','tela')
box(1010,672,155,150,'Aba Transcrições','<ul><li>Novo registro por voz.</li><li>Minhas transcrições: 🔒 só minhas · ☁️ compartilhadas · ⏳ enviando.</li><li>Compartilhadas pela equipe (sincronização automática).</li><li>Ao abrir uma: 💾 Salvar .txt (PC: Downloads · Android: Documentos/CTA), 📤 Compartilhar, ☁️ Enviar para a equipe, 🗑 Apagar.</li></ul>','tela')

legenda='''<div class="leg">
<div class="legt">Legenda</div>
<div><i class="sw ator"></i>Ação do usuário</div><div><i class="sw tela"></i>Tela ou função do app</div>
<div><i class="sw srv"></i>Servidor, API ou publicação</div><div><i class="sw dados"></i>Dados salvos</div>
<div><i class="sw ext"></i>Serviço externo (OpenAI)</div><div><i class="sw admin"></i>Somente moderador</div>
<div><i class="sw alerta"></i>Aviso ou limitação</div><div><i class="sw dcl"></i>Decisão (losango)</div>
<div><svg width="14mm" height="4mm" viewBox="0 0 14 4"><path d="M0,2 L11,2" stroke="#4b6584" stroke-width=".5" marker-end="url(#m)"/></svg>Fluxo / próximo passo</div>
<div><i class="sw nn">A</i>Elemento da tela (seção 3)</div>
</div>'''

css='''
@page{size:1189mm 841mm;margin:0}
*{box-sizing:border-box}
html,body{margin:0;width:1189mm;height:841mm;font-family:Inter,"DejaVu Sans",sans-serif;color:#12243a;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{position:relative;background:#f4f7fb;overflow:hidden}
.topo{position:absolute;left:0;top:0;width:1189mm;height:58mm;background:linear-gradient(90deg,#050f26,#0c2f68 55%,#050f26);color:#fff}
.topo img{position:absolute}
.tt{position:absolute;left:150mm;top:12mm;font-size:17mm;font-weight:800;letter-spacing:.4mm}
.ts{position:absolute;left:151mm;top:33mm;font-size:6mm;color:#a9c3e4}
.ts b{color:#f2c862}
.sec{position:absolute;border:.6mm solid #b9cbe0;border-radius:5mm;background:#fff}
.sech{position:absolute;left:5mm;top:-5mm;background:#0c2f68;color:#fff;font-weight:700;font-size:5.2mm;padding:1.6mm 5mm 1.6mm 2mm;border-radius:3mm;display:flex;align-items:center;gap:2.5mm}
.sech i{font-style:normal;background:#f2c862;color:#1a1205;width:7mm;height:7mm;border-radius:50%;display:grid;place-items:center;font-size:4.4mm}
.bx{position:absolute;border:.45mm solid;border-radius:2.6mm;padding:2.2mm 3mm;font-size:5mm;line-height:1.3;overflow:hidden;display:flex;flex-direction:column;gap:.8mm}
.bx>b{font-size:5.6mm;line-height:1.2;display:flex;align-items:center;gap:1.6mm}
.g{font-size:5.6mm} .g>b{font-size:6.2mm} .bx ul{margin:.5mm 0 0;padding-left:4.5mm} .bx li{margin-bottom:1mm}
.n{font-style:normal;background:#0c2f68;color:#fff;border-radius:50%;width:6.4mm;height:6.4mm;display:grid;place-items:center;font-size:3.8mm;flex:none}
.ator{background:#e3efff;border-color:#2f6fd6}
.tela{background:#e6f7f4;border-color:#1b9a85}
.srv{background:#efe9fb;border-color:#7b52c7}
.dados{background:#e9f6e5;border-color:#3f9a3a}
.ext{background:#eef1f4;border-color:#6b7b8c}
.admin{background:#fff3e2;border-color:#e0891b;border-style:dashed}
.alerta{background:#fdeceb;border-color:#d2503f}
.mod{background:linear-gradient(90deg,#0c2f68,#164a9a);border-color:#0c2f68;color:#fff}
.mod>b{font-size:6.4mm} .mod span{color:#cfe0f6}
.nota2{background:#f7f9fc;border-color:#9fb3c8;border-style:dotted}
.dc{position:absolute;display:grid;place-items:center;text-align:center}
.dcf{position:absolute;inset:0;background:#b8892a;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.dcf::after{content:"";position:absolute;inset:.6mm;background:#fff6dc;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.dc span{position:relative;font-size:4.3mm;font-weight:700;padding:0 18%;line-height:1.2}
svg.setas{position:absolute;left:0;top:0;width:1189mm;height:841mm;pointer-events:none}
.sa{fill:none;stroke:#4b6584;stroke-width:.5}
.rot{font-size:3.6px;fill:#0c2f68;font-weight:700;paint-order:stroke;stroke:#fff;stroke-width:1.4px;font-family:Inter,sans-serif}
.leg{position:absolute;right:14mm;top:4mm;width:205mm;height:50mm;background:rgba(255,255,255,.96);border-radius:3mm;padding:2.5mm 4mm;display:grid;grid-template-columns:1fr 1fr;gap:1.2mm 5mm;font-size:3.9mm;color:#12243a;align-content:start}
.legt{grid-column:1/-1;font-weight:800;font-size:4.2mm;color:#0c2f68}
.leg div{display:flex;align-items:center;gap:2mm}
.sw{width:9mm;height:4.6mm;border-radius:1mm;border:.45mm solid;display:inline-block;flex:none}
.sw.dcl{background:#fff6dc;border-color:#b8892a;transform:rotate(45deg) scale(.6);width:6mm;height:6mm}
.sw.nn{background:#0c2f68;border-color:#0c2f68;color:#fff;font-style:normal;border-radius:50%;width:5mm;height:5mm;display:grid;place-items:center;font-size:3mm}
.rodape{position:absolute;left:15mm;bottom:3.5mm;font-size:3.9mm;color:#5b7088}
.rodape b{color:#0c2f68}
'''
svg=f'''<svg class="setas" viewBox="0 0 {W} {H}"><defs>
<marker id="m" viewBox="0 0 6 6" refX="5.5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#4b6584"/></marker>
<marker id="m2" viewBox="0 0 6 6" refX="5.5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#4b6584"/></marker>
</defs>{"".join(setas)}</svg>'''
doc=f'''<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>CTA HUB — Fluxograma</title><style>{css}</style></head><body>
<div class="topo">
<img src="{CTA}" style="left:14mm;top:6mm;height:46mm">
<img src="{HUB}" style="left:84mm;top:7mm;height:44mm;border-radius:7mm">
<div class="tt">CTA HUB — Fluxograma completo do software e do app</div>
<div class="ts">Central Técnica Arpol · Windows, Android e Web · <b>versão V.50</b> · dezembro de 2026</div>
<img src="{ARP}" style="right:222mm;top:7mm;height:44mm">
{legenda}
</div>
{"".join(els)}
{svg}
<div class="rodape"><b>Arpol · CTA — Central Técnica Arpol.</b> Nossa missão é modernizar o acesso a dados e informações estratégicas, impulsionando a produtividade da ARPOL na velocidade da era digital. · Documento gerado a partir do código do CTA HUB V.50 (03/12/2026).</div>
</body></html>'''
open('fluxograma.html','w').write(doc)
