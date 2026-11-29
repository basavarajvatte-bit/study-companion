-- Study Companion — Phase 2: chunks + embeddings (RAG), chat/teach sessions, AI usage
alter table public.sc_documents
  add column if not exists index_status text not null default 'none'
    check (index_status in ('none','indexing','ready','partial','failed')),
  add column if not exists chunks_count int not null default 0,
  add column if not exists pages_indexed int not null default 0;

create table if not exists public.sc_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.sc_documents(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  page_number int not null,
  chunk_index int not null,
  content text not null,
  embedding extensions.vector(768),
  fts tsvector generated always as (to_tsvector('simple', content)) stored,
  created_at timestamptz not null default now(),
  unique (document_id, page_number, chunk_index)
);
create index if not exists sc_chunks_doc_idx on public.sc_chunks(document_id, page_number);
create index if not exists sc_chunks_user_idx on public.sc_chunks(user_id);
create index if not exists sc_chunks_fts_idx on public.sc_chunks using gin (fts);
create index if not exists sc_chunks_emb_idx on public.sc_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

create table if not exists public.sc_chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid references public.sc_documents(id) on delete cascade,
  kind text not null check (kind in ('ask','teach')),
  title text not null default 'Nayi baat',
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sc_sessions_user_idx on public.sc_chat_sessions(user_id, updated_at desc);

create table if not exists public.sc_chat_messages (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sc_chat_sessions(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists sc_messages_session_idx on public.sc_chat_messages(session_id, id);
create index if not exists sc_messages_user_idx on public.sc_chat_messages(user_id);

create table if not exists public.sc_ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  provider text not null,
  model text not null,
  kind text not null,
  input_tokens int,
  output_tokens int,
  ok boolean not null,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists sc_ai_usage_user_idx on public.sc_ai_usage(user_id, created_at desc);

drop trigger if exists sc_sessions_touch on public.sc_chat_sessions;
create trigger sc_sessions_touch before update on public.sc_chat_sessions
  for each row execute function public.sc_touch_updated_at();

alter table public.sc_chunks enable row level security;
alter table public.sc_chat_sessions enable row level security;
alter table public.sc_chat_messages enable row level security;
alter table public.sc_ai_usage enable row level security;

create policy sc_chunks_own on public.sc_chunks for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.sc_documents d where d.id = document_id and d.user_id = (select auth.uid())));
create policy sc_sessions_own on public.sc_chat_sessions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sc_messages_own on public.sc_chat_messages for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.sc_chat_sessions s where s.id = session_id and s.user_id = (select auth.uid())));
create policy sc_ai_usage_select on public.sc_ai_usage for select to authenticated
  using (user_id = (select auth.uid()));
create policy sc_ai_usage_insert on public.sc_ai_usage for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Hybrid search: vector + keyword, merged with Reciprocal Rank Fusion (idea ported from OpenTutor services/search/fusion.py, MIT)
create or replace function public.sc_search(
  p_document uuid, p_embedding extensions.vector(768), p_query text, p_k int default 8,
  p_page_from int default null, p_page_to int default null)
returns table (id uuid, document_id uuid, page_number int, content text, score float)
language sql stable security invoker set search_path = '' as $$
  with base as (
    select c.* from public.sc_chunks c
    where (p_document is null or c.document_id = p_document)
      and (p_page_from is null or c.page_number >= p_page_from)
      and (p_page_to is null or c.page_number <= p_page_to)
  ),
  v as (
    select b.id, row_number() over (order by b.embedding operator(extensions.<=>) p_embedding) r
    from base b where b.embedding is not null
    order by b.embedding operator(extensions.<=>) p_embedding limit 40
  ),
  k as (
    select b.id, row_number() over (order by ts_rank_cd(b.fts, q) desc) r
    from base b, websearch_to_tsquery('simple', coalesce(p_query, '')) q
    where b.fts @@ q
    order by ts_rank_cd(b.fts, q) desc limit 40
  ),
  f as (
    select id, sum(1.0 / (60 + r)) s from (select * from v union all select * from k) u group by id
  )
  select b.id, b.document_id, b.page_number, b.content, f.s::float
  from f join base b on b.id = f.id
  order by f.s desc limit greatest(1, least(p_k, 20));
$$;
