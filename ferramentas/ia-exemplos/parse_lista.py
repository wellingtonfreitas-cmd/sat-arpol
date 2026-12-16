# Lê uma lista de equipamentos em PDF (tabela) e gera recs.json, um registro por item.
import re,json
pages=open('l.txt')  # l.txt = saída de: pdftotext -layout ARQUIVO.pdf l.txt.read().split('\f')
recs=[]
for pg in pages:
    L=pg.split('\n'); cols=None; cur=None
    for ln in L:
        if 'NOME' in ln and 'DADOS' in ln:
            h=ln; cols=[h.index('T AG'), h.index('NOME'), h.index('FAB'), h.index('MODE'), h.index('Nº')-3, h.index('DADOS')]; continue
        if not cols: continue
        if re.match(r'^ *\d{4} ',ln):
            cur={'item':ln.split()[0],'parts':[[] for _ in range(6)]}; recs.append(cur)
        elif not ln.strip(): cur=None; continue
        if cur is None: continue
        b=cols+[10**6]
        for i in range(6):
            s=ln[b[i]:b[i+1]].strip() if i<5 else ln[b[i]:].strip()
            if s: cur['parts'][i].append(s)
out=[]
for r in recs:
    p=[' '.join(x) for x in r['parts']]
    out.append(dict(item=r['item'],tag=p[0],nome=p[1],fab=p[2],mod=p[3],ser=p[4],dad=p[5]))
json.dump(out,open('recs.json','w'),ensure_ascii=False,indent=0)
for o in out: print('|'.join(o.values()))
