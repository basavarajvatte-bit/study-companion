-- Security test: run in Supabase SQL editor (or via MCP execute_sql). Everything is rolled back.
-- Expected: RESULT owner_pages>0 anon_docs=0 stranger_insert_blocked=yes: ... title_now=<unchanged>
do $$
declare owner uuid; doc uuid; n_owner int; n_anon int; blocked text := 'no';
begin
  select user_id, id into owner, doc from public.sc_documents limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', owner, 'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into n_owner from public.sc_document_pages;
  reset role;
  set local role anon;
  select count(*) into n_anon from public.sc_documents;
  reset role;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000999","role":"authenticated"}', true);
  set local role authenticated;
  begin insert into public.sc_flashcards(user_id, front, back) values (owner, 'hack', 'x');
  exception when others then blocked := 'yes: ' || sqlerrm; end;
  begin update public.sc_documents set title = 'hacked' where id = doc; exception when others then null; end;
  reset role;
  raise exception 'RESULT owner_pages=% anon_docs=% stranger_insert_blocked=% title_now=%', n_owner, n_anon, blocked, (select title from public.sc_documents where id = doc);
end $$;

-- Stranger read test (expect all zeros):
-- begin; set local role authenticated;
-- select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000999","role":"authenticated"}',true);
-- select (select count(*) from sc_documents),(select count(*) from sc_chunks),(select count(*) from storage.objects where bucket_id='sc-pdfs'); rollback;

-- Edge functions without a user login must answer 401 "Login zaroori hai" (sc-ai, sc-study, sc-plus, sc-tts).
