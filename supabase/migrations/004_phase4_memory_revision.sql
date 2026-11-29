-- Study Companion — Phase 4: study time, daily plans, exam date
alter table public.sc_learning_preferences add column if not exists exam_date date, add column if not exists exam_name text;

create table if not exists public.sc_study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('tutor','ask','test','review','reading','other')),
  document_id uuid references public.sc_documents(id) on delete set null,
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  seconds int not null default 0 check (seconds >= 0 and seconds <= 86400),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sc_study_sessions_user_day on public.sc_study_sessions(user_id, day desc);

create table if not exists public.sc_study_plans (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

drop trigger if exists sc_sessions2_touch on public.sc_study_sessions;
create trigger sc_sessions2_touch before update on public.sc_study_sessions for each row execute function public.sc_touch_updated_at();
drop trigger if exists sc_plans_touch on public.sc_study_plans;
create trigger sc_plans_touch before update on public.sc_study_plans for each row execute function public.sc_touch_updated_at();

alter table public.sc_study_sessions enable row level security;
alter table public.sc_study_plans enable row level security;
create policy sc_study_sessions_own on public.sc_study_sessions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sc_study_plans_own on public.sc_study_plans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
