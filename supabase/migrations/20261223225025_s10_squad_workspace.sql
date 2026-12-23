-- S10: collaborative squad workspace (tasks, notes, links).
-- Idempotent, strict RLS gated by public.is_team_owner_or_member(team_id), anon revoked.

CREATE TABLE IF NOT EXISTS public.team_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
  assignee_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  due_label text NULL CHECK (due_label IS NULL OR char_length(due_label) <= 40),
  position integer NOT NULL DEFAULT 0,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(body) <= 4000),
  author_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 60),
  kind text NOT NULL DEFAULT 'other' CHECK (kind IN ('repo', 'design', 'discord', 'itch', 'other')),
  url text NOT NULL CHECK (url ~* '^https?://'),
  note text NULL CHECK (note IS NULL OR char_length(note) <= 140),
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_team_tasks_team_position
  ON public.team_tasks (team_id, position, created_at);

CREATE INDEX IF NOT EXISTS idx_team_notes_team_updated
  ON public.team_notes (team_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_team_links_team_created
  ON public.team_links (team_id, created_at);

CREATE OR REPLACE FUNCTION public.set_team_workspace_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_team_tasks_updated_at ON public.team_tasks;
CREATE TRIGGER trg_team_tasks_updated_at
  BEFORE UPDATE ON public.team_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_team_workspace_updated_at();

DROP TRIGGER IF EXISTS trg_team_notes_updated_at ON public.team_notes;
CREATE TRIGGER trg_team_notes_updated_at
  BEFORE UPDATE ON public.team_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_team_workspace_updated_at();

-- RLS + minimal grants
ALTER TABLE public.team_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.team_tasks FROM anon, public;
REVOKE ALL ON TABLE public.team_notes FROM anon, public;
REVOKE ALL ON TABLE public.team_links FROM anon, public;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_tasks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.team_notes TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.team_links TO authenticated;

GRANT ALL ON TABLE public.team_tasks TO service_role;
GRANT ALL ON TABLE public.team_notes TO service_role;
GRANT ALL ON TABLE public.team_links TO service_role;

-- team_tasks policies
DROP POLICY IF EXISTS team_tasks_select_member ON public.team_tasks;
CREATE POLICY team_tasks_select_member
  ON public.team_tasks FOR SELECT TO authenticated
  USING (public.is_team_owner_or_member(team_id));

DROP POLICY IF EXISTS team_tasks_insert_member ON public.team_tasks;
CREATE POLICY team_tasks_insert_member
  ON public.team_tasks FOR INSERT TO authenticated
  WITH CHECK (public.is_team_owner_or_member(team_id));

DROP POLICY IF EXISTS team_tasks_update_member ON public.team_tasks;
CREATE POLICY team_tasks_update_member
  ON public.team_tasks FOR UPDATE TO authenticated
  USING (public.is_team_owner_or_member(team_id))
  WITH CHECK (public.is_team_owner_or_member(team_id));

DROP POLICY IF EXISTS team_tasks_delete_member ON public.team_tasks;
CREATE POLICY team_tasks_delete_member
  ON public.team_tasks FOR DELETE TO authenticated
  USING (public.is_team_owner_or_member(team_id));

-- team_notes policies
DROP POLICY IF EXISTS team_notes_select_member ON public.team_notes;
CREATE POLICY team_notes_select_member
  ON public.team_notes FOR SELECT TO authenticated
  USING (public.is_team_owner_or_member(team_id));

DROP POLICY IF EXISTS team_notes_insert_member ON public.team_notes;
CREATE POLICY team_notes_insert_member
  ON public.team_notes FOR INSERT TO authenticated
  WITH CHECK (public.is_team_owner_or_member(team_id));

DROP POLICY IF EXISTS team_notes_update_member ON public.team_notes;
CREATE POLICY team_notes_update_member
  ON public.team_notes FOR UPDATE TO authenticated
  USING (public.is_team_owner_or_member(team_id))
  WITH CHECK (public.is_team_owner_or_member(team_id));

DROP POLICY IF EXISTS team_notes_delete_member ON public.team_notes;
CREATE POLICY team_notes_delete_member
  ON public.team_notes FOR DELETE TO authenticated
  USING (public.is_team_owner_or_member(team_id));

-- team_links policies (no UPDATE grant/policy needed)
DROP POLICY IF EXISTS team_links_select_member ON public.team_links;
CREATE POLICY team_links_select_member
  ON public.team_links FOR SELECT TO authenticated
  USING (public.is_team_owner_or_member(team_id));

DROP POLICY IF EXISTS team_links_insert_member ON public.team_links;
CREATE POLICY team_links_insert_member
  ON public.team_links FOR INSERT TO authenticated
  WITH CHECK (public.is_team_owner_or_member(team_id));

DROP POLICY IF EXISTS team_links_delete_member ON public.team_links;
CREATE POLICY team_links_delete_member
  ON public.team_links FOR DELETE TO authenticated
  USING (public.is_team_owner_or_member(team_id));

-- Add workspace tables to supabase_realtime publication (RLS is already active).
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['team_tasks', 'team_notes', 'team_links'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;
