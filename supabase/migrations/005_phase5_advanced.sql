-- Study Companion — Phase 5: page visuals (diagram explanations), knowledge graph, image questions
alter table public.sc_questions add column if not exists image_path text;

create table if not exists public.sc_page_visuals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid not null references public.sc_documents(id) on delete cascade,
  page_number int not null,
  image_path text,
  explanation jsonb not null default '{}'::jsonb,
  model text,
  created_at timestamptz not null default now(),
  unique (document_id, page_number)
);
create index if not exists sc_visuals_user_idx on public.sc_page_visuals(user_id);

create table if not exists public.sc_concepts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid not null references public.sc_documents(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  name_key text generated always as (lower(regexp_replace(name, '\s+', ' ', 'g'))) stored,
  summary text not null default '',
  page_number int,
  high_yield boolean not null default false,
  created_at timestamptz not null default now(),
  unique (document_id, name_key)
);
create index if not exists sc_concepts_user_idx on public.sc_concepts(user_id, document_id);

create table if not exists public.sc_concept_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid not null references public.sc_documents(id) on delete cascade,
  from_id uuid not null references public.sc_concepts(id) on delete cascade,
  to_id uuid not null references public.sc_concepts(id) on delete cascade,
  relation text not null check (relation in ('causes','leads_to','part_of','prerequisite','treats','diagnosed_by','feature_of','related','contrast')),
  unique (from_id, to_id, relation)
);
create index if not exists sc_links_doc_idx on public.sc_concept_links(user_id, document_id);

alter table public.sc_page_visuals enable row level security;
alter table public.sc_concepts enable row level security;
alter table public.sc_concept_links enable row level security;
create policy sc_visuals_own on public.sc_page_visuals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sc_concepts_own on public.sc_concepts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sc_links_own on public.sc_concept_links for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Diagram images (JPEG) go in the same private bucket, inside the user's own folder
update storage.buckets set allowed_mime_types = array['application/pdf','image/jpeg'] where id = 'sc-pdfs';
create policy sc_pdfs_update on storage.objects for update to authenticated
  using (bucket_id = 'sc-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
