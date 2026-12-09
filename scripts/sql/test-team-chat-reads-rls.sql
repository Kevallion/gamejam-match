DO $t$
DECLARE
  o uuid := gen_random_uuid(); m uuid := gen_random_uuid(); s uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid();
  res text := ''; n int; v timestamptz; v2 timestamptz; mid uuid; old_mid uuid; msg2 uuid; cnt int;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (o,'o-'||o||'@example.invalid'),(m,'m-'||m||'@example.invalid'),(s,'s-'||s||'@example.invalid'),(x,'x-'||x||'@example.invalid');
  INSERT INTO public.profiles (id) SELECT id FROM auth.users WHERE id IN (o,m,s,x) ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.teams (id, user_id, team_name) VALUES (t1,o,'zz-unread-1'),(t2,o,'zz-unread-2');
  UPDATE public.teams SET created_at = now() - interval '3 hours' WHERE id IN (t1,t2);
  INSERT INTO public.team_members (team_id, user_id, joined_at) VALUES (t1,m,now()-interval '2 hours'),(t1,s,now()-interval '2 hours'),(t2,m,now()-interval '2 hours') ON CONFLICT (team_id,user_id) DO UPDATE SET joined_at = excluded.joined_at;
  INSERT INTO public.team_messages (team_id, sender_id, content, created_at) VALUES (t1,s,'a',now()-interval '90 min'),(t1,s,'b',now()-interval '80 min');
  SELECT id INTO old_mid FROM public.team_messages WHERE team_id=t1 AND content='b';
  INSERT INTO public.team_messages (team_id, sender_id, content, created_at) VALUES (t1,s,'c',now()-interval '70 min'),(t1,m,'mine',now()-interval '60 min');
  INSERT INTO public.team_messages (team_id, sender_id, content, created_at) SELECT t2, s, 'bulk'||g, now()-interval '1 hour' FROM generate_series(1,130) g;
  SELECT id INTO msg2 FROM public.team_messages WHERE team_id=t2 LIMIT 1;

  -- as member m
  PERFORM set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT unread_count INTO n FROM public.get_team_chat_unread_counts(ARRAY[t1]) WHERE team_id=t1;
  res := res || CASE WHEN n=3 THEN 'ok  ' ELSE 'FAIL' END || ' member counts 3 others msgs, own excluded (got '||coalesce(n::text,'null')||E')\n';
  SELECT unread_count INTO n FROM public.get_team_chat_unread_counts(ARRAY[t2]) WHERE team_id=t2;
  res := res || CASE WHEN n=100 THEN 'ok  ' ELSE 'FAIL' END || ' count capped at 100 (got '||coalesce(n::text,'null')||E')\n';
  SELECT count(*) INTO n FROM public.get_team_chat_unread_counts(NULL);
  res := res || CASE WHEN n=2 THEN 'ok  ' ELSE 'FAIL' END || ' NULL = all my squads (got '||n||E')\n';
  SELECT count(*) INTO n FROM public.get_team_chat_unread_counts(ARRAY[t1]);
  res := res || CASE WHEN n=1 THEN 'ok  ' ELSE 'FAIL' END || ' given ids filter (got '||n||E')\n';
  v := public.mark_team_chat_read(t1);
  SELECT unread_count INTO n FROM public.get_team_chat_unread_counts(ARRAY[t1]) WHERE team_id=t1;
  res := res || CASE WHEN n=0 THEN 'ok  ' ELSE 'FAIL' END || ' after mark -> 0 (got '||coalesce(n::text,'null')||E')\n';
  v2 := public.mark_team_chat_read(t1, old_mid);
  res := res || CASE WHEN v2 >= v THEN 'ok  ' ELSE 'FAIL' END || E' marker never moves backwards\n';
  BEGIN PERFORM public.mark_team_chat_read(t1, msg2); res := res||E'FAIL message of another squad accepted\n';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN res := res||E'ok   message of another squad refused (P0002)\n'; END;
  SELECT count(*) INTO n FROM public.team_chat_reads;
  res := res || CASE WHEN n=1 THEN 'ok  ' ELSE 'FAIL' END || ' member sees only own row (got '||n||E')\n';
  BEGIN INSERT INTO public.team_chat_reads (team_id,user_id) VALUES (t1,o); res := res||E'FAIL insert for another user\n';
  EXCEPTION WHEN insufficient_privilege THEN res := res||E'ok   insert for another user refused (RLS)\n'; END;
  BEGIN INSERT INTO public.team_chat_reads (team_id,user_id,last_read_at) VALUES (t2,m,now()+interval '1 day'); res := res||E'FAIL future marker insert\n';
  EXCEPTION WHEN insufficient_privilege THEN res := res||E'ok   future marker insert refused (RLS)\n'; END;
  BEGIN UPDATE public.team_chat_reads SET last_read_at = now()+interval '1 day' WHERE team_id=t1 AND user_id=m; GET DIAGNOSTICS cnt = ROW_COUNT; res := res||E'FAIL future marker update rows='||cnt||E'\n';
  EXCEPTION WHEN insufficient_privilege THEN res := res||E'ok   future marker update refused (RLS)\n'; END;
  BEGIN DELETE FROM public.team_chat_reads WHERE user_id=m; res := res||E'FAIL client delete allowed\n';
  EXCEPTION WHEN insufficient_privilege THEN res := res||E'ok   client delete refused (no grant)\n'; END;

  -- as outsider x
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.get_team_chat_unread_counts(ARRAY[t1,t2]);
  res := res || CASE WHEN n=0 THEN 'ok  ' ELSE 'FAIL' END || ' outsider gets no squad (got '||n||E')\n';
  BEGIN PERFORM public.mark_team_chat_read(t1); res := res||E'FAIL outsider marked\n';
  EXCEPTION WHEN SQLSTATE '42501' THEN res := res||E'ok   outsider mark refused (42501)\n'; END;
  BEGIN INSERT INTO public.team_chat_reads (team_id,user_id) VALUES (t1,x); res := res||E'FAIL outsider direct insert\n';
  EXCEPTION WHEN insufficient_privilege THEN res := res||E'ok   outsider direct insert refused (RLS)\n'; END;
  SELECT count(*) INTO n FROM public.team_chat_reads;
  res := res || CASE WHEN n=0 THEN 'ok  ' ELSE 'FAIL' END || ' outsider sees no read rows (got '||n||E')\n';

  -- owner o
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',o,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT unread_count INTO n FROM public.get_team_chat_unread_counts(ARRAY[t1]) WHERE team_id=t1;
  res := res || CASE WHEN n=4 THEN 'ok  ' ELSE 'FAIL' END || ' owner (no team_members row needed) counts 4 (got '||coalesce(n::text,'null')||E')\n';
  PERFORM public.mark_team_chat_read(t1);
  SELECT count(*) INTO n FROM public.team_chat_reads;
  res := res || CASE WHEN n=1 THEN 'ok  ' ELSE 'FAIL' END || ' owner sees only own row (got '||n||E')\n';

  -- anon
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  BEGIN PERFORM * FROM public.get_team_chat_unread_counts(NULL); res := res||E'FAIL anon rpc\n';
  EXCEPTION WHEN insufficient_privilege THEN res := res||E'ok   anon rpc refused\n'; END;
  BEGIN PERFORM public.mark_team_chat_read(t1); res := res||E'FAIL anon mark\n';
  EXCEPTION WHEN insufficient_privilege THEN res := res||E'ok   anon mark refused\n'; END;
  BEGIN PERFORM 1 FROM public.team_chat_reads; res := res||E'FAIL anon select\n';
  EXCEPTION WHEN insufficient_privilege THEN res := res||E'ok   anon table refused\n'; END;

  -- leave + rejoin
  RESET ROLE;
  SELECT count(*) INTO n FROM public.team_chat_reads WHERE team_id=t1 AND user_id=m;
  res := res || CASE WHEN n=1 THEN 'ok  ' ELSE 'FAIL' END || E' m has a marker before leaving\n';
  DELETE FROM public.team_members WHERE team_id=t1 AND user_id=m;
  SELECT count(*) INTO n FROM public.team_chat_reads WHERE team_id=t1 AND user_id=m;
  res := res || CASE WHEN n=0 THEN 'ok  ' ELSE 'FAIL' END || ' marker removed on leave (trigger) (got '||n||E')\n';
  INSERT INTO public.team_members (team_id,user_id) VALUES (t1,m);
  INSERT INTO public.team_messages (team_id, sender_id, content, created_at) VALUES (t1,s,'after rejoin',clock_timestamp());
  PERFORM set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT unread_count INTO n FROM public.get_team_chat_unread_counts(ARRAY[t1]) WHERE team_id=t1;
  res := res || CASE WHEN n=1 THEN 'ok  ' ELSE 'FAIL' END || ' rejoin restarts clean: only msg after rejoin counts (got '||coalesce(n::text,'null')||E')\n';
  RESET ROLE;
  RAISE EXCEPTION E'ROLLBACK-TEST-RESULT\n%', res;
END
$t$;
