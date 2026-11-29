-- Study Companion — Phase 3: question bank, tests, attempts, flashcards (+ FSRS fields), reviews
create table if not exists public.sc_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid references public.sc_documents(id) on delete cascade,
  type text not null check (type in ('mcq','multi','tf','fill','oneliner','viva','case','why')),
  stem text not null check (char_length(stem) between 3 and 4000),
  options jsonb,                 -- ["A","B","C","D"] for mcq/multi/case-mcq
  answer jsonb not null,         -- mcq: 2 | multi: [0,2] | tf: true | text types: "model answer"
  explanation text not null default '',
  difficulty text not null default 'medium' check (difficulty in ('easy','medium','hard')),
  topic text,
  page_number int,
  objective text,
  source text not null default 'ai' check (source in ('ai','pyq','user')),
  bookmarked boolean not null default false,
  stem_key text generated always as (left(regexp_replace(lower(stem), '[^a-z0-9]+', '', 'g'), 200)) stored,
  created_at timestamptz not null default now()
);
create index if not exists sc_questions_user_doc_idx on public.sc_questions(user_id, document_id, page_number);
create unique index if not exists sc_questions_dedupe on public.sc_questions(user_id, document_id, stem_key);

create table if not exists public.sc_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid references public.sc_documents(id) on delete set null,
  title text not null,
  config jsonb not null default '{}'::jsonb,   -- {count, minutes, negative, types, page_from, page_to}
  question_ids uuid[] not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score numeric,
  max_score numeric,
  correct int, wrong int, skipped int
);
create index if not exists sc_tests_user_idx on public.sc_tests(user_id, started_at desc);

create table if not exists public.sc_question_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  question_id uuid not null references public.sc_questions(id) on delete cascade,
  test_id uuid references public.sc_tests(id) on delete cascade,
  answer jsonb,
  verdict text not null check (verdict in ('correct','partial','wrong','skipped')),
  time_ms int,
  confidence smallint check (confidence between 1 and 3),
  feedback text,
  created_at timestamptz not null default now()
);
create index if not exists sc_attempts_user_idx on public.sc_question_attempts(user_id, created_at desc);
create index if not exists sc_attempts_q_idx on public.sc_question_attempts(question_id);

create table if not exists public.sc_flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid references public.sc_documents(id) on delete set null,
  type text not null default 'qa' check (type in ('qa','cloze','clinical','comparison','numeric','image')),
  front text not null check (char_length(front) between 1 and 2000),
  back text not null default '' check (char_length(back) <= 4000),
  tags text[] not null default '{}',
  page_number int,
  source text not null default 'ai' check (source in ('ai','user','import','wrong')),
  front_key text generated always as (left(regexp_replace(lower(front), '[^a-z0-9]+', '', 'g'), 200)) stored,
  -- FSRS state
  state text not null default 'new' check (state in ('new','learning','review','relearning')),
  due timestamptz not null default now(),
  stability real not null default 0,
  difficulty real not null default 5,
  reps int not null default 0,
  lapses int not null default 0,
  last_review timestamptz,
  suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sc_cards_due_idx on public.sc_flashcards(user_id, due) where not suspended;
create unique index if not exists sc_cards_dedupe on public.sc_flashcards(user_id, front_key);
drop trigger if exists sc_cards_touch on public.sc_flashcards;
create trigger sc_cards_touch before update on public.sc_flashcards
  for each row execute function public.sc_touch_updated_at();

create table if not exists public.sc_flashcard_reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  card_id uuid not null references public.sc_flashcards(id) on delete cascade,
  rating smallint not null check (rating between 1 and 4),
  state_before text not null,
  elapsed_days real,
  scheduled_days real,
  stability real, difficulty real,
  time_ms int,
  reviewed_at timestamptz not null default now()
);
create index if not exists sc_reviews_user_idx on public.sc_flashcard_reviews(user_id, reviewed_at desc);
create index if not exists sc_reviews_card_idx on public.sc_flashcard_reviews(card_id);

alter table public.sc_questions enable row level security;
alter table public.sc_tests enable row level security;
alter table public.sc_question_attempts enable row level security;
alter table public.sc_flashcards enable row level security;
alter table public.sc_flashcard_reviews enable row level security;

create policy sc_questions_own on public.sc_questions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sc_tests_own on public.sc_tests for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sc_attempts_own on public.sc_question_attempts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.sc_questions q where q.id = question_id and q.user_id = (select auth.uid())));
create policy sc_cards_own on public.sc_flashcards for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sc_reviews_own on public.sc_flashcard_reviews for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.sc_flashcards c where c.id = card_id and c.user_id = (select auth.uid())));
