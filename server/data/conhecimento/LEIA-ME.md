# Base de conhecimento do S.A.T

Coloque aqui os manuais em texto (.md ou .txt). Pode organizar em pastas, por exemplo:

    conhecimento/
      daikin/
        vrv-ii-manual-servico.md
        vrv-ii-codigos-erro.md
      produtos/
        catalogo-arpol.md

O nome da pasta e do arquivo também ajuda a busca, então use nomes descritivos.

## Como transformar um PDF em texto

    python tools/pdf_para_texto.py "Manual VRV II.pdf" data/conhecimento/daikin/vrv-ii-manual-servico.md

A ferramenta marca o número de cada página (`[[pagina 12]]`). Assim o S.A.T pode citar a página nas respostas.

PDFs escaneados (imagem) precisam de OCR antes da conversão.

Depois de adicionar arquivos, reinicie o servidor ou chame `POST /api/admin/recarregar`.
