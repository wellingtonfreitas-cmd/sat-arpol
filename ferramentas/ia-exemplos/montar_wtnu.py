# Exemplo real (V.209): transforma recs.json no pacote server/dados/wtnu-lista-wtorre.json.
import json,re,base64,collections
R=json.load(open('recs.json'))
ORIG='Lista de Equipamentos WTorre (Heating Cooling) – cadastro 04/11/2026'
NUM=lambda x: '' if x in ('–','-','') else x
# correções só de leitura (quebra de linha da tabela e TAG repetida no nome)
for r in R:
    r['ser']=NUM(r['ser']).replace(' ','')
    r['fab']=NUM(r['fab']); r['mod']=NUM(r['mod']); r['dad']=NUM(r['dad'])
    if r['item']=='0176': r['nome']='VENTILADOR EXAUSTOR'
assert len(R)==180
PAV=[('4º SUBSOLO','4º Subsolo'),('3º SUBSOLO','3º Subsolo'),('2º SUBSOLO','2º Subsolo'),('1º SUBSOLO','1º Subsolo'),('TÉRREO','Térreo'),('MEZANINO','Mezanino')]+[(f'{n}º PAVIMENTO',f'{n}º Pavimento') for n in range(1,14)]+[('ÁTICO','Ático'),('COBERTURA','Cobertura')]
def pav(tag):
    z=tag.split('-')
    for c in z[2:]:
        m=re.fullmatch(r'(\d)SS',c)
        if m: return f'{m[1]}º SUBSOLO'
        if c=='TER': return 'TÉRREO'
        if c=='MEZ': return 'MEZANINO'
        if c=='ATC': return 'ÁTICO'
        if c=='COB': return 'COBERTURA'
        m=re.fullmatch(r'(\d+)P',c)
        if m: return f'{m[1]}º PAVIMENTO'
    raise Exception(tag)
def edif(tag):
    m=re.match(r'WT-(FC|VE|VI|TR)([12])-',tag)
    return m and m[2]
def tipo(r):
    t,n=r['tag'],r['nome']
    if t.startswith('WT-VI'): return 'VENTILADOR (PRESSURIZAÇÃO DE ESCADA)'
    if t.startswith('WT-VE'): return 'EXAUSTOR'
    if t.startswith('WT-UR'): return 'CHILLER'
    if t.startswith('WT-BAGP'): return 'BAGP (BOMBA DE ÁGUA GELADA)'
    if t.startswith('WT-BAGS'): return 'BAGS (BOMBA DE ÁGUA GELADA)'
    if t.startswith('WT-BAC'): return 'BAC (BOMBA DE ÁGUA DE CONDENSAÇÃO)'
    if t.startswith('WT-TR'): return 'TORRE DE RESFRIAMENTO'
    if 'FANCOLETE' in n: return 'FANCOLETE'
    if t.startswith('WT-FC'): return 'FANCOIL'
    if t.startswith('WT-UE-VRF'): return 'Evaporadora (VRF)'
    if t.startswith('WT-UC-VRF'): return 'Condensadora (VRF)'
    if t.startswith('WT-UC'): return 'Condensadora'
    if 'PISO TETO' in n: return 'Evaporadora (PISO TETO -SPLIT)'
    if 'CASSETE' in n: return 'Evaporadora (CASSETE - SPLIT)'
    raise Exception(t)
def local(r):
    t,n=r['tag'],r['nome']
    if 'GARAGEM' in n: return 'Garagem'
    if 'REFEITORIO' in n: return 'Refeitório'
    if 'SALA ADM' in n: return 'Sala ADM'
    if 'SINDICA' in n: return 'Sala da Síndica'
    if 'SEGURANCA' in n: return 'Segurança'
    if 'NET PARK' in n: return 'Net Park'
    if t.startswith('WT-VI-1SS'): return 'Pressurização de escadas'
    e=edif(t)
    if e: return f'Edifício {e}'
    return ''
NOMES={'COND. DE AR TIPO FANCOLETE':'FANCOLETE','COND. DE AR TIPO FANCOIL':'FANCOIL','COND. DE AR TIPO FAN-COIL':'FANCOIL'}
def desc(r):
    n=NOMES.get(r['nome'],r['nome']).replace('PRESSURIZACAO','PRESSURIZAÇÃO').replace('REFEITORIO','REFEITÓRIO').replace('SEGURANCA','SEGURANÇA').replace('SINDICA','SÍNDICA').replace('AGUA','ÁGUA').replace('PRIMARIA','PRIMÁRIA').replace('SECUNDARIA','SECUNDÁRIA')
    fab=r['fab']
    if fab and fab not in n: n+=' '+fab
    if r['mod']: n+=' '+r['mod']
    return n
def obs(r):
    d=r['dad']
    if not d: return ''
    if 'M³/H' in d.upper(): return 'Vazão: '+d.upper().replace('M³/H','m³/h').replace('158.4','158,4')
    if 'TR' in d: return 'Capacidade: '+d
    if 'BTU' in d.upper(): return 'Capacidade: '+d.upper().replace('BTU/H','BTU/h')
    if 'EDIF' in d: return 'Local indicado na lista: Edif. 1 – 14º pavimento'
    return d
# apontamentos específicos (pendências da lista, um por ativo)
AP={}
def ap(tag,txt): AP.setdefault(tag,[]).append('• Lista WTorre 04/11: '+txt)
ap('WT-UR-1SS-02','nº de série "390B26368" com um dígito a menos que o do WT-UR-1SS-01 (3907B26369); confirmar na placa.')
ap('WT-FC1-3P-01','nº de série "4607B7380" fora do padrão dos demais (4607B47xxx); confirmar na placa.')
ap('WT-FC1-4P-02','nº de série "4607B42378" fora do padrão (4607B47xxx); confirmar na placa.')
for t,m in [('WT-FC1-MEZ-02','190/25'),('WT-FC1-MEZ-03','225/30'),('WT-FC1-COB-01','300/40'),('WT-FC1-COB-02','300/40'),('WT-FC2-2P-01','39CM 190/25'),('WT-FC2-2P-02','39CM 190/25'),('WT-FC2-MEZ-01','39CM 190/25'),('WT-FC2-TER-03','39CM 058')]:
    ap(t,f'modelo anotado como "{m}", sem fabricante nem capacidade; confirmar na placa.')
ap('WT-FC2-MEZ-02','sem fabricante, modelo, série ou capacidade; levantar na placa.')
for n,t in enumerate(['WT-VI2-MEZ-01','WT-VI2-MEZ-02','WT-VI2-MEZ-03','WT-VI2-MEZ-04']):
    ap(t,f'modelo "GTD {450+n}" (sequência 450–453 nos 4 itens sugere preenchimento automático); sem fabricante e vazão; confirmar na placa.')
for t in ['WT-VI1-MEZ-01','WT-VI1-MEZ-02','WT-VI1-MEZ-03','WT-VI1-MEZ-04']:
    ap(t,'GTD 630 com 2310 m³/h, vazão menor que a dos GTD 500 do 1º subsolo (9180 m³/h); conferir a vazão na placa.')
ap('WT-VE2-11P-01','sem modelo, fabricante e vazão.'); ap('WT-VE2-11P-02','sem modelo, fabricante e vazão.')
ap('WT-UE-VRF-8P-01','sem fabricante (as demais evaporadoras VRF são LG) e sem modelo.')
for t in ['WT-UE-MEZ-01','WT-UE-MEZ-02','WT-UE-MEZ-03','WT-UE-MEZ-04']:
    ap(t,'evaporadora sem fabricante, modelo e capacidade; condensadora correspondente (WT-UC-MEZ-01 a 04) não indicada.')
ap('WT-VE2-2P-02','o campo nome trazia a TAG repetida ("VENTILADOR EXAUSTOR VE2-2P-02"); lançado como "VENTILADOR EXAUSTOR".')
AT=[]
for r in R:
    t=r['tag']
    AT.append(dict(p=pav(t),l=local(r),t=t,d=desc(r),s=r['ser'],te=tipo(r),f='HVAC',c='Arpol',st='',v='',r=f"{ORIG} – item {r['item']}",o=obs(r),a='\n'.join(AP.get(t,[]))))
assert all(t in {a['t'] for a in AT} for t in AP), [t for t in AP if t not in {a['t'] for a in AT}]
# pavimentos com resumo do que a lista traz em cada um
porp=collections.defaultdict(collections.Counter)
for a in AT: porp[a['p']][a['te']]+=1
CURTO={'EXAUSTOR':'exaustor','VENTILADOR (PRESSURIZAÇÃO DE ESCADA)':'ventilador de pressurização','CHILLER':'chiller','BAGP (BOMBA DE ÁGUA GELADA)':'BAGP','BAGS (BOMBA DE ÁGUA GELADA)':'BAGS','BAC (BOMBA DE ÁGUA DE CONDENSAÇÃO)':'BAC','TORRE DE RESFRIAMENTO':'torre de resfriamento','FANCOLETE':'fancolete','FANCOIL':'fancoil','Evaporadora (VRF)':'evaporadora VRF','Condensadora (VRF)':'condensadora VRF','Condensadora':'condensadora split','Evaporadora (PISO TETO -SPLIT)':'evaporadora piso-teto','Evaporadora (CASSETE - SPLIT)':'evaporadora cassete'}
def plural(n,s):
    if n==1: return f'1 {s}'
    w=s.split(' ');w[0]={'exaustor':'exaustores','ventilador':'ventiladores','chiller':'chillers','torre':'torres','fancolete':'fancoletes','fancoil':'fancoils','evaporadora':'evaporadoras','condensadora':'condensadoras'}.get(w[0],w[0])
    return f'{n} '+' '.join(w)
pavs=[]
for c,nome in PAV:
    cnt=porp.get(c)
    if not cnt: continue
    pavs.append([c,nome,'Lista WTorre 04/11/2026: '+', '.join(plural(n,CURTO[k]) for k,n in cnt.items())])
assert sum(sum(c.values()) for c in porp.values())==180
# premissas
cnt=collections.Counter(a['te'] for a in AT)
def tags(pref): return sorted(a['t'] for a in AT if a['t'].startswith(pref))
falt=[f'{i:04d}' for i in range(1,193) if f'{i:04d}' not in {r['item'] for r in R}]
fc1=[a for a in AT if a['te']=='FANCOIL' and a['t'].startswith('WT-FC1')]; fc2=[a for a in AT if a['te']=='FANCOIL' and a['t'].startswith('WT-FC2')]
P=[]
def pr(b,c,d): P.append(dict(b=b,c=c,d=d))
pr('LISTA DE EQUIPAMENTOS WTORRE (HEATING COOLING) — CADASTRO DE 04/11/2026',None,None)
pr('Composição da lista: 180 equipamentos','Informativo','; '.join(f'{CURTO[k]}: {n}' for k,n in cnt.most_common())+'. Os dados de cada equipamento (fabricante, modelo, série, vazão/capacidade) estão na aba Ativos.')
pr('Convenção das TAGs','Premissa','Prefixo "WT-". O dígito após o tipo (FC1/FC2, VE1/VE2, VI1/VI2, TR1) foi lido como Edifício 1 / Edifício 2 — o item 0128 (WT-FC1-COB-01) traz a anotação "EDIF. 1 - 14º PAVIMENTO". Pavimentos: 1SS a 4SS = subsolos, TER = térreo, MEZ = mezanino, 1P a 13P = pavimentos, ATC = ático, COB = cobertura (14º pavimento do Edifício 1). TAGs sem dígito (exaustores de garagem, VI-1SS, chillers, bombas, VRF e splits) ficaram sem edifício no campo Local.')
pr('Central de água gelada (condensação a água)','Informativo','2 chillers Carrier 30HXC de 299,40 TR cada (598,80 TR nominais somados); 3 BAGP KSB Megachem 100-200 de 158,4 m³/h; 6 BAGS Megachem (3× 100-315 e 3× 80-315); 3 BAC Megachem 125-250; 4 torres de resfriamento ASP-1400/4/12,5/4-BG-A-E na cobertura do Edifício 1.')
pr('Fancoils e fancoletes por edifício','Informativo',f'Edifício 1: {len(fc1)} fancoils — 2 por pavimento do 1º ao 13º, 3 no mezanino e 2 na cobertura — e 2 fancoletes Carrier 42BC-044 no térreo. Edifício 2: {len(fc2)} fancoils — 2 por pavimento do 2º ao 12º, 2 no mezanino, 1 no ático e 1 (WT-FC2-TER-03) no térreo. Modelo predominante: Carrier 39CM190T de 25 TR.')
pr('Ventilação e exaustão','Informativo','Garagem: 16 exaustores Berliner Luft BSD 710-3 de 3100 m³/h (4 por subsolo). Refeitório: 1 exaustor Berliner Luft BSS 280-3. Pavimentos: exaustores VE1 (Edifício 1, BBS 200, 1º ao 13º, 2 por pavimento) e VE2 (Edifício 2, BBS 180, 1º ao 11º, 2 por pavimento). Pressurização de escadas: 8 no 1º subsolo (GTD 500-3, 9180 m³/h), 4 no mezanino do Edifício 1 (GTD 630-3) e 4 no mezanino do Edifício 2 (GTD 450 a 453).')
pr('Expansão direta (VRF e splits)','Informativo','VRF LG: 8 evaporadoras (2 por pavimento do 8º ao 11º, listadas na sequência dos itens do Edifício 1 — confirmar o edifício) e 1 conjunto de condensadoras mestre/escrava na cobertura (WT-UC-VRF-COB-01A/01B). Mezanino: 2 cassetes (Sala ADM e Sala da Síndica) e 2 piso-teto (Segurança), com 4 condensadoras Carrier — 2× 38CCVA30515MC (30.000 BTU/h) e 2× 38CCVA48515MC (48.000 BTU/h). 1º subsolo (Net Park): 2 cassetes Carrier 40KWQX24C5 e 2 condensadoras 38TFCA24515MC, de 24.000 BTU/h.')
pr('Numeração da lista com 12 posições ausentes','Pendência',f'A lista vai até o item 0192 com 180 equipamentos. Faltam: {", ".join(falt)}. As posições 0116, 0119, 0122 e 0125 ficam onde estariam evaporadoras VRF do 12º e 13º pavimentos, seguindo o padrão do 8º ao 11º. Confirmar se são equipamentos retirados ou excluídos da lista.')
pr('Números de série a confirmar','Pendência','WT-UR-1SS-02, WT-FC1-3P-01 e WT-FC1-4P-02 — fora do padrão dos equipamentos iguais (detalhe no apontamento de cada ativo). Séries quebradas em duas linhas no PDF (itens 0185, 0189 a 0192) foram unidas.')
pr('Modelos e dados incompletos','Pendência','Sem fabricante ou capacidade: 8 fancoils com modelo abreviado (FC1-MEZ-02/03, FC1-COB-01/02, FC2-2P-01/02, FC2-MEZ-01, FC2-TER-03) e FC2-MEZ-02 sem nenhum dado; BAGS e BAC sem fabricante e vazão; torres sem fabricante; VRF e evaporadoras do mezanino sem modelo; exaustores VE1 do 5º ao 13º e todos os VE2 sem fabricante e vazão (VE2-11P-01/02 também sem modelo); pressurização VI2 sem fabricante e vazão.')
pr('Correspondências não indicadas na lista','Pendência','Evaporadora × condensadora dos splits do mezanino (UE-MEZ-01 a 04 × UC-MEZ-01 a 04) e do Net Park (UE-1SS-01/02 × UC-1SS-01/02). Sem par na lista: FC2-12P-01/02 e FC2-ATC-01 não têm exaustor VE2; VE2-1P-01/02 não têm fancoil FC2 no 1º pavimento; WT-FC2-TER-03 não tem os itens 01 e 02.')
# atividades
T=lambda *x:[dict(t=t,p='',ok=False) for t in x]
ROWS=[
 dict(id='WT-INV-01',n='Carga da Lista de Equipamentos WTorre (04/11/2026) no cadastro de ativos',f='03 Comissionamento e Inventário',r='Contratada',e='Time de Implantação Arpol',st='Concluído',ob='180 equipamentos lançados na aba Ativos, com pavimentos e premissas. Pendências da lista nas Premissas.',ini='2026-12-16',fim='2026-12-16',tk=[dict(t='Lançar os 180 equipamentos com TAG, pavimento, local, fabricante, modelo, série e dados',p='2026-12-16',ok=True),dict(t='Registrar as pendências da lista nas Premissas e nos ativos',p='2026-12-16',ok=True)]),
 dict(id='WT-INV-02',n='Conferência em campo das pendências da Lista WTorre',f='03 Comissionamento e Inventário',r='Contratada',e='Time de Implantação Arpol',st='A Iniciar',ob='Ver premissas "Pendência" da Lista WTorre.',ini='2026-12-16',fim='',tk=T('Confirmar na placa os 3 números de série fora do padrão','Levantar fabricante, modelo e capacidade dos itens incompletos','Vincular evaporadora × condensadora dos splits do mezanino e do Net Park','Confirmar com a WTorre as 12 posições ausentes na numeração','Confirmar a leitura dos dígitos 1/2 das TAGs como Edifício 1/2')),
 dict(id='WT-PMOC-01',n='Incluir as torres WT-TR1-COB-01 a 04 no tratamento de água e controle de Legionella',f='03 Comissionamento e Inventário',r='Contratada',e='Equipe Gestora Contratada',st='A Iniciar',ob='Torres da cobertura do Edifício 1 (central de água gelada). Exigência do PMOC — Lei 13.589/2018.',ini='2026-12-16',fim='',tk=T('Verificar o contrato e o registro do tratamento químico atual','Definir rotina de cloro/bromo, pH e análises de Legionella','Programar limpeza e desinfecção periódica','Registrar as torres no PMOC')),
]
img='data:image/jpeg;base64,'+base64.b64encode(open('fachada.jpg','rb').read()).decode()
pkg=dict(chave='wtnu-lista-wtorre-2026-11-04',projeto='wtnu',origem='Lista de Equipamentos WTorre 04/11/2026',prefixoTag='WT-',mesclar=True,
 emp=dict(nome='WTNU',cliente='WTorre',local='',img=img),pav=pavs,pavAlias={'COBERTURA':['14º PAVIMENTO']},at=AT,prem=P,rows=ROWS)
json.dump(pkg,open('../server/dados/wtnu-lista-wtorre.json','w'),ensure_ascii=False,indent=1)
print(len(AT),len(pavs),len(P),len(ROWS),falt)
for p in pavs: print(p)
for x in P: print('-',x['b'],'|',(x['d'] or '')[:3000])
