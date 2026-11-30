"""Converte um manual em PDF para texto com marcação de páginas, pronto para o S.A.T.

Uso:  python pdf_para_texto.py entrada.pdf saida.md
Requer:  pip install pypdf
"""
import sys
from pypdf import PdfReader

if len(sys.argv) != 3:
    sys.exit(__doc__)

leitor = PdfReader(sys.argv[1])
partes, vazias = [], 0
for n, pagina in enumerate(leitor.pages, start=1):
    texto = (pagina.extract_text() or '').strip()
    if len(texto) < 20:
        vazias += 1
    partes.append(f'[[pagina {n}]]\n{texto}\n')

with open(sys.argv[2], 'w', encoding='utf-8') as f:
    f.write('\n'.join(partes))

print(f'OK: {len(leitor.pages)} páginas -> {sys.argv[2]}')
if vazias > len(leitor.pages) * 0.3:
    print(f'ATENÇÃO: {vazias} páginas sem texto. O PDF parece escaneado e precisa de OCR.')
