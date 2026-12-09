-- SQUAD-UNREAD (item H of the squad audit): unread counter for the squad chat.
--
-- team_chat_reads stores, per member and per squad, the moment up to which the chat was read.
-- Unread = messages of that squad written by someone else after that moment (capped at 100 per
-- squad so a long backlog stays cheap). No row yet = everything since the member joined (or since
-- the squad was created for the owner) counts, so a new member is not buried under old history.
--
-- RLS: a member reads and writes only their own row, and only for a squad they currently belong
-- to (team_members row, or owner = teams.user_id: the same test as team_messages). anon has no access;
-- clients cannot delete (the trigger and the cascades do).
-- A member who leaves or is removed: AFTER DELETE trigger on team_members drops their row, so a
-- member who rejoins starts clean. Squad deleted / account deleted: ON DELETE CASCADE.
--
-- Two SECURITY INVOKER functions with a fixed search_path (RLS applies to every table they touch):
--   get_team_chat_unread_counts(p_team_ids uuid[] default null) -> (team_id, unread_count)
--   mark_team_chat_read(p_team_id uuid, p_message_id uuid default null) -> last_read_at
-- mark_team_chat_read never moves the marker backwards, and with a message id it marks up to that
-- message (not "now"), so a message that arrives between the load and the mark stays unread.
--
-- Index: team_messages(team_id, created_at) INCLUDE (sender_id) did not exist; it serves the count.
-- Staging first; production only on explicit approval. Idempotent.

CREATE TABLE IF NOT EXISTS public.team_chat_reads (
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);

COMMENT ON TABLE public.team_chat_reads IS
  'Per member and squad: the chat was read up to last_read_at. Own row only, current members only.';

CREATE INDEX IF NOT EXISTS idx_team_chat_reads_user_id ON public.team_chat_reads (user_id);
CREATE INDEX IF NOT EXISTS idx_team_messages_team_created_at
  ON public.team_messages (team_id, created_at) INCLUDE (sender_id);

ALTER TABLE public.team_chat_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS team_chat_reads_select_own ON public.team_chat_reads;
CREATE POLICY team_chat_reads_select_own ON public.team_chat_reads
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    AND (
      EXISTS (SELECT 1 FROM public.team_members tm
              WHERE tm.team_id = team_chat_reads.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.teams t
                 WHERE t.id = team_chat_reads.team_id AND t.user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS team_chat_reads_insert_own ON public.team_chat_reads;
CREATE POLICY team_chat_reads_insert_own ON public.team_chat_reads
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND last_read_at <= pg_catalog.now() + interval '1 minute'
    AND (
      EXISTS (SELECT 1 FROM public.team_members tm
              WHERE tm.team_id = team_chat_reads.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.teams t
                 WHERE t.id = team_chat_reads.team_id AND t.user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS team_chat_reads_update_own ON public.team_chat_reads;
CREATE POLICY team_chat_reads_update_own ON public.team_chat_reads
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    AND (
      EXISTS (SELECT 1 FROM public.team_members tm
              WHERE tm.team_id = team_chat_reads.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.teams t
                 WHERE t.id = team_chat_reads.team_id AND t.user_id = auth.uid())
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND last_read_at <= pg_catalog.now() + interval '1 minute'
    AND (
      EXISTS (SELECT 1 FROM public.team_members tm
              WHERE tm.team_id = team_chat_reads.team_id AND tm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.teams t
                 WHERE t.id = team_chat_reads.team_id AND t.user_id = auth.uid())
    )
  );

-- Privileges: Supabase default privileges give every API role ALL on new tables.
REVOKE ALL ON TABLE public.team_chat_reads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.team_chat_reads TO authenticated;
GRANT ALL ON TABLE public.team_chat_reads TO service_role;

-- A member who leaves (or is removed) loses their read marker; a rejoin starts clean.
CREATE OR REPLACE FUNCTION public.team_chat_reads_forget_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.team_chat_reads r
  WHERE r.team_id = OLD.team_id AND r.user_id = OLD.user_id;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.team_chat_reads_forget_member() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS team_chat_reads_forget_member ON public.team_members;
CREATE TRIGGER team_chat_reads_forget_member
  AFTER DELETE ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION public.team_chat_reads_forget_member();

-- Unread per squad for the signed-in user. p_team_ids NULL = all their squads; ids they do not
-- belong to are simply absent from the result. At most 100 counted per squad.
CREATE OR REPLACE FUNCTION public.get_team_chat_unread_counts(p_team_ids uuid[] DEFAULT NULL)
RETURNS TABLE (team_id uuid, unread_count integer)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    mt.team_id,
    (
      SELECT pg_catalog.count(*)::integer
      FROM (
        SELECT 1
        FROM public.team_messages msg
        WHERE msg.team_id = mt.team_id
          AND msg.sender_id <> auth.uid()
          AND msg.created_at > COALESCE(r.last_read_at, mt.baseline)
        LIMIT 100
      ) capped
    ) AS unread_count
  FROM (
    SELECT t.id AS team_id, COALESCE(tm.joined_at, t.created_at) AS baseline
    FROM public.teams t
    LEFT JOIN public.team_members tm
      ON tm.team_id = t.id AND tm.user_id = auth.uid()
    WHERE auth.uid() IS NOT NULL
      AND (t.user_id = auth.uid() OR tm.user_id IS NOT NULL)
      AND (p_team_ids IS NULL OR t.id = ANY (p_team_ids))
  ) mt
  LEFT JOIN public.team_chat_reads r
    ON r.team_id = mt.team_id AND r.user_id = auth.uid();
$$;

-- Marks the chat of one squad as read for the signed-in user. Never moves backwards.
-- With p_message_id: up to that message's created_at (it must belong to the squad).
CREATE OR REPLACE FUNCTION public.mark_team_chat_read(p_team_id uuid, p_message_id uuid DEFAULT NULL)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_at timestamptz;
  v_result timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT (
    EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.team_id = p_team_id AND tm.user_id = v_uid)
    OR EXISTS (SELECT 1 FROM public.teams t WHERE t.id = p_team_id AND t.user_id = v_uid)
  ) THEN
    RAISE EXCEPTION 'not a member of this squad' USING ERRCODE = '42501';
  END IF;

  IF p_message_id IS NULL THEN
    v_at := pg_catalog.now();
  ELSE
    SELECT m.created_at INTO v_at
    FROM public.team_messages m
    WHERE m.id = p_message_id AND m.team_id = p_team_id;
    IF v_at IS NULL THEN
      RAISE EXCEPTION 'message not found in this squad' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  INSERT INTO public.team_chat_reads AS r (team_id, user_id, last_read_at, updated_at)
  VALUES (p_team_id, v_uid, v_at, pg_catalog.now())
  ON CONFLICT (team_id, user_id) DO UPDATE
    SET last_read_at = GREATEST(r.last_read_at, EXCLUDED.last_read_at),
        updated_at = pg_catalog.now()
  RETURNING r.last_read_at INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_team_chat_unread_counts(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_team_chat_unread_counts(uuid[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.mark_team_chat_read(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_team_chat_read(uuid, uuid) TO authenticated, service_role;