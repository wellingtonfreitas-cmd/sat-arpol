from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':4494,'height':3179})
    pg.goto('file://'+__import__('os').path.abspath('fluxograma.html')+''); pg.wait_for_timeout(800)
    # caixas com texto cortado
    print(pg.evaluate("[...document.querySelectorAll('.bx')].filter(e=>e.scrollHeight>e.clientHeight+1).map(e=>e.querySelector('b')?.textContent+' '+e.scrollHeight+'/'+e.clientHeight)"))
    pg.screenshot(path='prev.png')
    pg.pdf(path='CTA_HUB_Fluxograma_A0.pdf',width='1189mm',height='841mm',print_background=True,prefer_css_page_size=True)
    b.close()
