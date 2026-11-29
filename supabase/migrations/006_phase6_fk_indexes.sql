-- Study Companion — Phase 6: covering indexes for foreign keys (Supabase performance advisor)
create index if not exists sc_sessions_doc_idx on public.sc_chat_sessions(document_id);
create index if not exists sc_links_doc_fk_idx on public.sc_concept_links(document_id);
create index if not exists sc_links_to_idx on public.sc_concept_links(to_id);
create index if not exists sc_cards_doc_idx on public.sc_flashcards(document_id);
create index if not exists sc_attempts_test_idx on public.sc_question_attempts(test_id);
create index if not exists sc_questions_doc_idx on public.sc_questions(document_id);
create index if not exists sc_study_sessions_doc_idx on public.sc_study_sessions(document_id);
create index if not exists sc_tests_doc_idx on public.sc_tests(document_id);
