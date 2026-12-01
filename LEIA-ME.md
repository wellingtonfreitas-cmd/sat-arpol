# S.A.T. — Sistema Arpol Tecnológico · versão inicial **SAT V.1**

Assistente técnico com login, conversa por voz, consulta aos manuais, vídeos exclusivos e atualização por botão.
Um único servidor online atende o app de Windows (.exe), o app Android (.apk) e o navegador.

```
 App Windows (.exe) ─┐                               ┌─► IA Claude (respostas)
 App Android (.apk) ─┼─► Servidor S.A.T (online) ────┼─► GitHub Releases (atualizações)
 Navegador ──────────┘   login · manuais · vídeos    └─► YouTube (vídeos não listados)
```

| Pasta | O que é |
|---|---|
| `server/` | Servidor: login, busca nos manuais, vídeos protegidos, IA, voz e atualizações |
| `web/` | Interface (a mesma nos dois apps). `config.js` = endereço do servidor e boas-vindas |
| `desktop/` | App de Windows (gera o instalador `.exe`) |
| `mobile/` | App Android (gera o `.apk`), com o plugin nativo de atualização em `nativo/` |
| `definir-versao.js` | Muda a versão de tudo de uma vez |
| `.github/workflows/` | Compila e publica cada versão automaticamente |

---

## 1. Configurar o servidor

Requer o [Node.js 20+](https://nodejs.org). Copie `server/.env.example` para `server/.env` e preencha:

| Variável | Para quê |
|---|---|
| `ANTHROPIC_API_KEY` | IA (obrigatória), criada em <https://console.anthropic.com> |
| `OPENAI_API_KEY` | Voz no app de Windows (o Android não precisa) |
| `SAT_SEGREDO` | Assina os logins e os passes de vídeo. Invente um texto com 40 ou mais caracteres |
| `SAT_ADMIN_KEY` | Senha para recarregar a base sem reiniciar |
| `GITHUB_REPO` | Repositório onde saem as atualizações (ex.: `arpol/sat`) |
| `GITHUB_TOKEN` | Token com permissão de leitura do repositório (necessário se ele for privado) |

Teste no PC: `cd server` → `npm start` → abra <http://localhost:8787>.

## 2. Usuários (login)

Só entra quem você cadastrar. No terminal, dentro de `server/`:

```
node tools/usuarios.js adicionar joao Senha#2026 "João Silva"
node tools/usuarios.js senha     joao NovaSenha#1
node tools/usuarios.js desativar joao        (bloqueia na hora, mesmo se ele estiver logado)
node tools/usuarios.js listar
```
Depois faça commit e push do `server/data/usuarios.json`. Ele guarda só as senhas criptografadas.
O login fica salvo no aparelho por 30 dias (`SAT_DIAS_LOGIN`).

### Moderador
A conta **Administrador** (senha definida por você) já vem cadastrada como moderador.
Dentro do app: ⚙ → **🛡️ Painel do moderador**. Ali você adiciona técnicos e outros moderadores, troca senhas, desativa ou reativa contas e recarrega os manuais e vídeos.
⚠️ No Render, ative um **disco persistente** (*Disks*, montado em `/app/server/data`). Sem ele, os usuários criados pelo painel se perdem quando o servidor é publicado de novo.

## 3. Manuais

```
python server/tools/pdf_para_texto.py "manual.pdf" server/data/conhecimento/daikin/vrv-ii-manual.md
```
Use pastas e nomes descritivos (marca/modelo/tipo). PDFs escaneados precisam de OCR antes da conversão.

## 4. Vídeos do canal dedicado do YouTube

1. Crie a conta e o canal do YouTube dedicados ao S.A.T.
2. Envie cada vídeo com a visibilidade **"Não listado"**. Nunca use "Público".
   Não use "Privado": vídeo privado não toca fora da conta dona.
3. Em YouTube Studio → vídeo → *Detalhes* → *Mostrar mais*, deixe **"Permitir incorporação" ligado**.
4. Cadastre em `server/data/videos.json`:

```json
{
  "id": "vrv-erro-u4",
  "youtube": "https://youtu.be/XXXXXXXXXXX",
  "titulo": "Diagnóstico do erro U4",
  "marca": "Daikin", "modelo": "VRV II", "categoria": "Diagnóstico",
  "tags": ["erro", "comunicação", "U4"]
}
```
Se deixar o título vazio, o servidor busca o título no YouTube. Para links comuns (catálogo, site), use `"url"` no lugar de `"youtube"`: eles abrem no navegador.

**Como fica a proteção:** o app nunca recebe o link do vídeo. Quem está logado pede para assistir e o servidor entrega um passe válido por 10 minutos, que abre o player interno com o título e os botões de compartilhar bloqueados. Sem login ou com o passe vencido, o vídeo não abre. Cada vídeo aberto fica registrado no log do servidor com o nome do usuário.
⚠️ Limite: o YouTube não oferece bloqueio absoluto. Um usuário logado e com conhecimento técnico ainda consegue descobrir o link. Para bloqueio total é preciso hospedar os vídeos num serviço privado (ex.: Bunny Stream ou Cloudflare Stream).

## 5. Colocar o servidor online

Exemplo com o Render: suba o projeto para um repositório no GitHub → *New Web Service* → **Docker** (usa o `Dockerfile` da raiz) → cadastre as variáveis do passo 1 → anote o endereço (ex.: `https://sat-arpol.onrender.com`).
Coloque esse endereço em `web/config.js` → `servidor`.

## 6. Gerar os apps e publicar atualizações

### Uma única vez: chave de assinatura do Android
O Android só aceita atualizar um app assinado sempre com a **mesma chave**. Ela veio junto com este projeto, mas separada dele (`ANDROID_KEYSTORE_BASE64.txt`).
No GitHub: *Settings → Secrets and variables → Actions → New repository secret*
- Nome: `ANDROID_KEYSTORE_BASE64`
- Valor: todo o conteúdo do arquivo `.txt`

Guarde o `sat-assinatura.keystore` em local seguro. **Nunca coloque essa chave no repositório.** Se ela for perdida, os celulares terão de desinstalar e instalar o app de novo.

### Primeira versão (SAT V.1)
Faça o commit e o push para a branch `main`. Em *Actions*, o workflow "Gerar e publicar S.A.T" compila os dois apps (~10 min) e cria a release **SAT V.1** com `SAT-Instalador.exe` e `SAT-Android.apk`. Instale esses arquivos nos computadores e celulares.

### Cada nova atualização
```
node definir-versao.js 2 "O que mudou nesta versão"
git commit -am "SAT V.2" && git push
```
Pronto. Quando o GitHub terminar, todos os apps mostram a **bolinha laranja na engrenagem ⚙**. Ao tocar em **Atualizar agora**:
- **Windows:** o app baixa a nova versão, instala sozinho, fecha e reabre já como SAT V.2.
- **Android:** o app baixa o `.apk` e abre a tela de instalação do Android, onde o usuário toca em "Instalar". Essa confirmação é regra do Android e não pode ser pulada.
  Na primeira atualização, o Android pede para liberar "Instalar apps desconhecidos" para o S.A.T.

Versões aceitas: `2`, `3`, `1.1`, `2.5`… sempre maiores que a atual.
Manuais, vídeos e usuários **não precisam de atualização do app**: ficam no servidor e mudam na hora.

**Observações**
- O Windows pode mostrar o aviso do SmartScreen na primeira instalação, porque o instalador não tem assinatura digital. Clique em *Mais informações → Executar assim mesmo*.
- O `.apk` é para instalação direta na equipe. Para publicar na Play Store seria preciso gerar uma versão *release* e configurar a loja.

## Uso da voz
🎤 microfone (uma pergunta) · 〰️ modo conversa (contínuo; diga "encerrar" para sair) · caixa "Responder em voz alta".

## Links de nuvem (Google Drive, OneDrive/SharePoint, Dropbox)

No Painel do moderador → **Base**, cole o link de um **arquivo** ou escolha **📁 Pasta da nuvem** e cole o link da pasta
(importa até 40 arquivos por vez: PDF, TXT, áudios e vídeos; Google Docs vira PDF). As respostas ganham o botão **Abrir ↗**.

- **Links públicos** ("qualquer pessoa com o link"): funcionam sem configuração.
- **Arquivos e pastas restritos** — conexões autorizadas (nunca senhas):

| Nuvem | Configuração (uma vez) | Variáveis no Render |
|---|---|---|
| Google Drive (Workspace) | Crie uma *conta de serviço* no Google Cloud (API do Google Drive ativada), baixe a chave JSON e **compartilhe as pastas** com o e-mail da conta de serviço como *Leitor* | `GOOGLE_SERVICE_ACCOUNT_JSON` (conteúdo do JSON) |
| OneDrive / SharePoint (Microsoft 365) | O administrador de TI registra um aplicativo no **Microsoft Entra ID** com permissão de aplicativo **Files.Read.All** (+ **Sites.Read.All**) e concede consentimento de administrador | `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` |
| Dropbox (Business) | Crie um app em dropbox.com/developers (permissões `files.content.read`, `sharing.read`), cadastre o redirect `https://sat-arpol.onrender.com/conectar/dropbox/retorno` e toque em **Conectar Dropbox** no painel | `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET` |

Rode também a parte **7) Conexões** do `server/db/schema.sql` no SQL Editor do Supabase (cria a tabela `conexoes`).
