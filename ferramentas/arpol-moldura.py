from PIL import Image, ImageDraw, ImageFilter, ImageChops
import math, random
S=1024; R=150
# background
bg=Image.new('RGB',(S,S))
px=bg.load()
for y in range(S):
  for x in range(S):
    d=math.hypot(x-S*.5,y-S*.42)/(S*.75)
    t=max(0,1-d)
    px[x,y]=(int(4+18*t),int(12+50*t),int(36+120*t))
d=ImageDraw.Draw(bg,'RGBA')
# faint tech grid
for i in range(0,S,64):
  d.line([(i,0),(i,S)],fill=(90,160,255,14)); d.line([(0,i),(S,i)],fill=(90,160,255,14))
random.seed(3)
for _ in range(90):
  x,y=random.randint(80,S-80),random.randint(80,S-80); r=random.choice([1,1,2])
  d.ellipse([x-r,y-r,x+r,y+r],fill=(150,200,255,random.randint(40,110)))
# glow ring
glow=Image.new('L',(S,S),0); g=ImageDraw.Draw(glow)
g.rounded_rectangle([40,40,S-40,S-40],radius=R-30,outline=255,width=18)
glow=glow.filter(ImageFilter.GaussianBlur(22))
bg=Image.composite(Image.new('RGB',(S,S),(60,150,255)),bg,glow.point(lambda v:int(v*.8)))
d=ImageDraw.Draw(bg,'RGBA')
# sombra de fora para dentro (vinheta interna)
vm=Image.new('L',(S,S),0); ImageDraw.Draw(vm).rounded_rectangle([150,150,S-150,S-150],radius=R+40,fill=255)
vm=vm.filter(ImageFilter.GaussianBlur(85))
bg=Image.composite(bg,Image.new('RGB',(S,S),(1,4,14)),vm.point(lambda v:int(35+220*v/255)))
d=ImageDraw.Draw(bg,'RGBA')
# metallic borders
d.rounded_rectangle([14,14,S-14,S-14],radius=R,outline=(30,70,150),width=22)
d.rounded_rectangle([22,22,S-22,S-22],radius=R-8,outline=(120,190,255),width=5)
d.rounded_rectangle([44,44,S-44,S-44],radius=R-30,outline=(80,170,255),width=4)
d.rounded_rectangle([50,50,S-50,S-50],radius=R-36,outline=(200,235,255,160),width=2)
# logo
lg=Image.open('web/assets/arpol-logo.png').convert('RGBA')
w,h=lg.size; L=lg.load()
out=Image.new('RGBA',lg.size)
O=out.load()
for y in range(h):
  for x in range(w):
    r,g_,b,a=L[x,y]
    if a==0: continue
    if r>150 and r>b+40:  # orange triangle
      O[x,y]=(r,g_,b,a)
    else:  # navy text -> silver gradient
      t=y/h
      v=int(255-70*abs(t-0.75)*2.2)
      O[x,y]=(v,min(255,v+6),255,a)
scale=760/w; out=out.resize((760,int(h*scale)),Image.LANCZOS)
sh=Image.new('RGBA',out.size,(0,0,0,0)); sh.putalpha(out.getchannel('A').point(lambda v:int(v*.8)))
sh=sh.filter(ImageFilter.GaussianBlur(10))
gl=Image.new('RGBA',out.size,(80,160,255,0)); gl.putalpha(out.getchannel('A').point(lambda v:int(v*.5))); gl=gl.filter(ImageFilter.GaussianBlur(18))
ox=(S-out.width)//2; oy=(S-out.height)//2+10
bg=bg.convert('RGBA')
bg.alpha_composite(gl,(ox,oy)); bg.alpha_composite(sh,(ox+6,oy+10)); bg.alpha_composite(out,(ox,oy))
# rounded mask
m=Image.new('L',(S,S),0); ImageDraw.Draw(m).rounded_rectangle([4,4,S-4,S-4],radius=R+6,fill=255)
bg.putalpha(m)
bg.resize((512,512),Image.LANCZOS).save('web/assets/arpol-moldura.webp',quality=92)

