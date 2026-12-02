# Selo ARPOL dos cartões do HUB: moldura no padrão do CTA HUB (sem nuvem), formato horizontal
from PIL import Image, ImageDraw, ImageFilter
import math
W,H=960,560; R=120; k=1.6   # k engrossa as bordas porque o selo aparece pequeno
bg=Image.new('RGB',(W,H)); px=bg.load()
for y in range(H):
  for x in range(W):
    t=max(0,1-math.hypot((x-W*.5)/W,(y-H*.45)/H)/.75)
    px[x,y]=(int(4+18*t),int(12+50*t),int(36+120*t))
vm=Image.new('L',(W,H),0); ImageDraw.Draw(vm).rounded_rectangle([120,110,W-120,H-110],radius=R+30,fill=255)
vm=vm.filter(ImageFilter.GaussianBlur(70))
bg=Image.composite(bg,Image.new('RGB',(W,H),(1,4,14)),vm.point(lambda v:int(35+220*v/255)))
d=ImageDraw.Draw(bg,'RGBA')
d.rounded_rectangle([12,12,W-12,H-12],radius=R,outline=(30,70,150),width=int(22*k))
d.rounded_rectangle([20,20,W-20,H-20],radius=R-8,outline=(120,190,255),width=int(7*k))
d.rounded_rectangle([52,52,W-52,H-52],radius=R-36,outline=(80,170,255),width=int(5*k))
lg=Image.open('web/assets/arpol-logo.png').convert('RGBA'); w,h=lg.size; L=lg.load()
out=Image.new('RGBA',lg.size); O=out.load()
for y in range(h):
  for x in range(w):
    r,g,b,a=L[x,y]
    if a==0: continue
    if r>150 and r>b+40: O[x,y]=(r,g,b,a)
    else:
      v=int(255-70*abs(y/h-0.75)*2.2); O[x,y]=(v,min(255,v+6),255,a)
nw=640; out=out.resize((nw,int(h*nw/w)),Image.LANCZOS)
sh=Image.new('RGBA',out.size,(0,0,0,0)); sh.putalpha(out.getchannel('A').point(lambda v:int(v*.8))); sh=sh.filter(ImageFilter.GaussianBlur(8))
ox=(W-out.width)//2; oy=(H-out.height)//2+6
bg=bg.convert('RGBA'); bg.alpha_composite(sh,(ox+5,oy+8)); bg.alpha_composite(out,(ox,oy))
m=Image.new('L',(W,H),0); ImageDraw.Draw(m).rounded_rectangle([4,4,W-4,H-4],radius=R+6,fill=255); bg.putalpha(m)
bg.resize((240,140),Image.LANCZOS).save('web/assets/arpol-selo.webp',quality=92)
