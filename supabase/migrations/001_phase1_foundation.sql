-- Study Companion — Phase 1 foundation (sc_ prefix, additive only)
create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create table if not exists public.sc_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  file_name text not null,
  storage_path text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 52428800),
  subject text not null default 'medicine',
  page_count int,
  status text not null default 'uploaded' check (status in ('uploaded','processing','processed','partial','failed')),
  pages_text int not null default 0,
  pages_ocr int not null default 0,
  pages_empty int not null default 0,
  pages_failed int not null default 0,
  images_total int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists sc_documents_user_idx on public.sc_documents(user_id, created_at desc);

create table if not exists public.sc_document_pages (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.sc_documents(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  page_number int not null check (page_number >= 1),
  text text not null default '',
  char_count int not null default 0,
  method text not null check (method in ('text','ocr','none')),
  status text not null check (status in ('ok','ocr','empty','failed')),
  image_count int not null default 0,
  table_hint boolean not null default false,
  ocr_confidence real,
  error text,
  created_at timestamptz not null default now(),
  unique (document_id, page_number)
);
create index if not exists sc_pages_user_idx on public.sc_document_pages(user_id);
create index if not exists sc_pages_text_trgm on public.sc_document_pages using gin (text extensions.gin_trgm_ops);

create table if not exists public.sc_document_headings (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.sc_documents(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  page_number int not null,
  level smallint not null check (level between 1 and 6),
  title text not null,
  source text not null check (source in ('bookmark','font')),
  ord int not null default 0
);
create index if not exists sc_headings_doc_idx on public.sc_document_headings(document_id, ord);
create index if not exists sc_headings_user_idx on public.sc_document_headings(user_id);

create table if not exists public.sc_learning_preferences (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  language text not null default 'hinglish' check (language in ('hinglish','english','hindi','marathi')),
  teaching_mode text not null default 'beginner' check (teaching_mode in ('beginner','detailed','exam','rapid','clinical','socratic')),
  daily_minutes int not null default 60 check (daily_minutes between 5 and 960),
  theme text not null default 'system' check (theme in ('system','light','dark')),
  updated_at timestamptz not null default now()
);

create table if not exists public.sc_audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  action text not null,
  entity text,
  entity_id uuid,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists sc_audit_user_idx on public.sc_audit_logs(user_id, created_at desc);

create or replace function public.sc_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;
drop trigger if exists sc_documents_touch on public.sc_documents;
create trigger sc_documents_touch before update on public.sc_documents
  for each row execute function public.sc_touch_updated_at();
drop trigger if exists sc_prefs_touch on public.sc_learning_preferences;
create trigger sc_prefs_touch before update on public.sc_learning_preferences
  for each row execute function public.sc_touch_updated_at();

-- Row Level Security: har user sirf apna data dekhe
alter table public.sc_documents enable row level security;
alter table public.sc_document_pages enable row level security;
alter table public.sc_document_headings enable row level security;
alter table public.sc_learning_preferences enable row level security;
alter table public.sc_audit_logs enable row level security;

create policy sc_documents_own on public.sc_documents for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sc_pages_own on public.sc_document_pages for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.sc_documents d where d.id = document_id and d.user_id = (select auth.uid())));
create policy sc_headings_own on public.sc_document_headings for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.sc_documents d where d.id = document_id and d.user_id = (select auth.uid())));
create policy sc_prefs_own on public.sc_learning_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sc_audit_select on public.sc_audit_logs for select to authenticated
  using (user_id = (select auth.uid()));
create policy sc_audit_insert on public.sc_audit_logs for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Private PDF bucket; folder name = user id
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sc-pdfs', 'sc-pdfs', false, 52428800, array['application/pdf'])
on conflict (id) do nothing;

create policy sc_pdfs_select on storage.objects for select to authenticated
  using (bucket_id = 'sc-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy sc_pdfs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'sc-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy sc_pdfs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'sc-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
