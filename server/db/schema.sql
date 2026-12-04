-- =====================================================================
-- CTA CYBER BOT — Base de conhecimento HVAC-R (Supabase / PostgreSQL)
-- Cole TUDO no Supabase: SQL Editor → New query → Run.
-- Pode rodar de novo sem problema (não apaga dados).
-- =====================================================================

-- Busca por significado (vetores)
create extension if not exists vector;

-- ---------------------------------------------------------------------
-- 1) Conteúdos da base: manuais, áudios, vídeos, notas e casos aprovados
-- ---------------------------------------------------------------------
create table if not exists documentos (
  id            uuid primary key default gen_random_uuid(),
  tipo          text not null check (tipo in ('manual','audio','video','nota','caso')),
  titulo        text not null,
  marca         text,
  modelo        text,
  equipamento   text,               -- ex.: VRV, split, chiller, câmara fria
  assunto       text,               -- ex.: diagnóstico, instalação, manutenção
  origem        text,               -- link (YouTube/site) ou nome do arquivo enviado
  arquivo       text,               -- caminho no Storage (bucket "arquivos")
  status        text not null default 'processando' check (status in ('processando','pronto','erro')),
  erro          text,
  paginas       int,
  duracao_seg   int,
  criado_por    text,
  criado_em     timestamptz not null default now()
);

-- Pedaços de texto de cada conteúdo, com página (manual) ou segundo (áudio/vídeo)
create table if not exists trechos (
  id            bigserial primary key,
  documento_id  uuid not null references documentos(id) on delete cascade,
  ordem         int not null,
  pagina        int,
  inicio_seg    int,
  texto         text not null,
  embedding     vector(1536),
  busca         tsvector generated always as (to_tsvector('portuguese', texto)) stored
);
create index if not exists trechos_doc_idx       on trechos (documento_id);
create index if not exists trechos_busca_idx     on trechos using gin (busca);
create index if not exists trechos_embedding_idx on trechos using hnsw (embedding vector_cosine_ops);

-- ---------------------------------------------------------------------
-- 2) Usuários (substitui o arquivo usuarios.json)
-- ---------------------------------------------------------------------
create table if not exists usuarios (
  usuario     text primary key,
  nome        text,
  senha       text not null,          -- criptografada (scrypt), nunca em texto puro
  papel       text not null default 'tecnico' check (papel in ('tecnico','admin')),
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3) Memória dos atendimentos
-- ---------------------------------------------------------------------
create table if not exists mensagens (
  id           bigserial primary key,
  usuario      text,
  papel        text not null check (papel in ('user','assistant')),
  texto        text not null,
  canal        text not null default 'texto' check (canal in ('texto','voz','tempo_real')),
  plataforma   text,                  -- windows / android / web
  fontes       jsonb,                 -- manuais/vídeos/casos usados na resposta
  avaliacao    smallint check (avaliacao in (-1, 1)),   -- 👎 / 👍
  comentario   text,
  criado_em    timestamptz not null default now()
);
create index if not exists mensagens_usuario_idx on mensagens (usuario, criado_em desc);
create index if not exists mensagens_avaliacao_idx on mensagens (avaliacao) where avaliacao is not null;

-- Problemas resolvidos em campo, aguardando aprovação do moderador
create table if not exists casos (
  id            uuid primary key default gen_random_uuid(),
  usuario       text,
  mensagem_id   bigint references mensagens(id) on delete set null,
  marca         text,
  modelo        text,
  equipamento   text,
  problema      text not null,
  causa         text,
  solucao       text not null,
  status        text not null default 'pendente' check (status in ('pendente','aprovado','rejeitado')),
  revisado_por  text,
  revisado_em   timestamptz,
  documento_id  uuid references documentos(id) on delete set null,   -- quando aprovado, vira conteúdo da base
  criado_em     timestamptz not null default now()
);
create index if not exists casos_status_idx on casos (status, criado_em desc);

-- Perguntas que a base não soube responder (mostra o que falta cadastrar)
create table if not exists lacunas (
  id          bigserial primary key,
  usuario     text,
  pergunta    text not null,
  criado_em   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4) Busca híbrida: significado (vetor) + palavras (texto)
-- ---------------------------------------------------------------------
create or replace function buscar_trechos(
  consulta_embedding vector(1536),
  consulta_texto     text,
  limite             int default 8
)
returns table (
  trecho_id bigint, documento_id uuid, tipo text, titulo text, marca text, modelo text,
  origem text, pagina int, inicio_seg int, texto text, similaridade float, pontuacao float
)
language sql stable
as $$
  with por_vetor as (
    select t.id, 1 - (t.embedding <=> consulta_embedding) as sim
    from trechos t
    where t.embedding is not null
    order by t.embedding <=> consulta_embedding
    limit limite * 4
  ),
  por_texto as (
    select t.id, ts_rank(t.busca, websearch_to_tsquery('portuguese', consulta_texto)) as rank
    from trechos t
    where consulta_texto is not null and consulta_texto <> ''
      and t.busca @@ websearch_to_tsquery('portuguese', consulta_texto)
    order by rank desc
    limit limite * 4
  ),
  juntos as (
    select coalesce(v.id, x.id) as id,
           coalesce(v.sim, 0) as sim,
           coalesce(x.rank, 0) as rank
    from por_vetor v full outer join por_texto x on x.id = v.id
  )
  select t.id, d.id, d.tipo, d.titulo, d.marca, d.modelo, d.origem, t.pagina, t.inicio_seg, t.texto,
         j.sim, (j.sim * 0.75 + least(j.rank, 1) * 0.25) as pontuacao
  from juntos j
  join trechos t on t.id = j.id
  join documentos d on d.id = t.documento_id
  where d.status = 'pronto'
  order by pontuacao desc
  limit limite;
$$;

-- Resumo para o painel de gestão
create or replace view painel_resumo as
select
  (select count(*) from documentos where status = 'pronto')                  as conteudos,
  (select count(*) from documentos where tipo = 'manual' and status='pronto') as manuais,
  (select count(*) from documentos where tipo in ('audio','video') and status='pronto') as midias,
  (select count(*) from documentos where tipo = 'caso')                      as casos_aprovados,
  (select count(*) from casos where status = 'pendente')                      as casos_pendentes,
  (select count(*) from mensagens where papel = 'user')                       as perguntas,
  (select count(*) from mensagens where avaliacao = 1)                        as avaliacoes_positivas,
  (select count(*) from mensagens where avaliacao = -1)                       as avaliacoes_negativas,
  (select count(*) from lacunas)                                              as perguntas_sem_resposta;

-- ---------------------------------------------------------------------
-- 5) Segurança: só o servidor do CTA (chave secreta) acessa as tabelas
-- ---------------------------------------------------------------------
alter table documentos enable row level security;
alter table trechos    enable row level security;
alter table usuarios   enable row level security;
alter table mensagens  enable row level security;
alter table casos      enable row level security;
alter table lacunas    enable row level security;
revoke all on painel_resumo from anon, authenticated;
revoke execute on function buscar_trechos(vector, text, int) from anon, authenticated, public;

-- ---------------------------------------------------------------------
-- 6) Pasta privada para os arquivos enviados (PDFs, áudios, vídeos)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('arquivos', 'arquivos', false, 52428800)   -- até 50 MB por arquivo
on conflict (id) do nothing;

select 'Base do CTA CYBER BOT criada com sucesso!' as resultado;

-- ---------------------------------------------------------------------
-- 7) Conexões com nuvens (autorizações; nunca senhas)  — adicionado na CTA V.12
-- ---------------------------------------------------------------------
create table if not exists conexoes (
  provedor        text primary key,          -- dropbox (Google e Microsoft usam variáveis no Render)
  dados           jsonb not null,
  atualizado_por  text,
  atualizado_em   timestamptz not null default now()
);
alter table conexoes enable row level security;

-- ---------------------------------------------------------------------
-- 8) Troca de senha obrigatória no primeiro acesso — adicionado na CTA V.14
-- ---------------------------------------------------------------------
alter table usuarios add column if not exists trocar_senha boolean not null default false;

-- ---------------------------------------------------------------------
-- CTA HUB: projetos (módulos) que aparecem na tela inicial
-- ---------------------------------------------------------------------
create table if not exists projetos (
  chave           text primary key,           -- cyberbot, screen, supply…
  nome            text not null,
  descricao       text not null default '',
  icone           text not null default '📁',
  imagem          text not null default '',
  cor             text not null default '#5ae1ff',
  status          text not null default 'desenvolvimento' check (status in ('ativo','desenvolvimento','oculto')),
  ordem           int  not null default 99,
  fixo            boolean not null default false,
  atualizado_por  text,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);
alter table projetos enable row level security;

-- CTA HUB: módulos que cada usuário pode abrir (null = contas antigas, só CTA CyberBot)
alter table usuarios add column if not exists modulos jsonb;

-- Painel do CTA HUB · Implantação: projetos (UACE, MELICIDADE…) com o estado completo do arquivo
create table if not exists implantacoes (
  id              text primary key,
  nome            text not null,
  modelo          text not null default 'vazio',   -- uace | vazio | estrutura
  dados           jsonb not null,
  rev             bigint not null default 0,
  criado_por      text,
  criado_em       timestamptz not null default now(),
  atualizado_por  text,
  atualizado_em   timestamptz not null default now()
);
alter table implantacoes enable row level security;

-- CTA SUPPLY · Ferramentas (foto, código, responsável) e histórico de movimentações
create table if not exists ferramentas (
  codigo          text primary key,          -- FER-0001…
  nome            text not null,
  categoria       text not null default '',
  descricao       text not null default '',
  foto            text,                      -- imagem reduzida (data URL)
  foto_rev        bigint,
  status          text not null default 'estoque' check (status in ('estoque','em_uso','manutencao')),
  responsavel     text,                      -- login de quem está com a ferramenta (null = estoque)
  atualizado_por  text,
  atualizado_em   timestamptz not null default now(),
  criado_em       timestamptz not null default now()
);
alter table ferramentas enable row level security;
create table if not exists ferramentas_mov (
  id      bigserial primary key,
  codigo  text not null,
  tipo    text not null,                     -- cadastro | retirada | transferencia | devolucao
  de      text, para text, por text, obs text,
  em      timestamptz not null default now()
);
alter table ferramentas_mov enable row level security;
create index if not exists ferramentas_mov_codigo on ferramentas_mov (codigo, em desc);

-- ---------------------------------------------------------------------
-- 10) CTA V.76 — níveis de acesso, bloqueio de senha, CTA Team e histórico
-- Nada a executar: os dados novos usam tabelas que já existem.
--   • conexoes (provedor = 'perfis'): nível (gerente/coordenador/supervisor), chefe imediato,
--     bloqueio após 10 tentativas, pedidos de "esqueci minha senha" e sessões
--   • conexoes (provedor = 'team'): contratos do CTA Team
--   • implantacoes (modelo = 'historico'): cópias de segurança dos projetos (40 por projeto)
--   • implantacoes (modelo = 'excluido'): o UACE excluído pelo painel (sai da lista, a base dos modelos continua)
-- ---------------------------------------------------------------------
