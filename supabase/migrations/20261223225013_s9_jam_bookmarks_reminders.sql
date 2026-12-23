-- S9: jam bookmarks and scheduled reminder flags per user.
-- Idempotent, strict RLS (user owns their own bookmarks, anon revoked).

CREATE TABLE IF NOT EXISTS public.jam_bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  jam_slug text NOT NULL CHECK (char_length(trim(jam_slug)) BETWEEN 1 AND 120),
  jam_title text NOT NULL CHECK (char_length(trim(jam_title)) BETWEEN 1 AND 120),
  starts_at timestamptz NULL,
  end_at timestamptz NULL,
  jam_url text NULL CHECK (jam_url IS NULL OR jam_url ~* '^https?://'),
  reminder_7d boolean NOT NULL DEFAULT true,
  reminder_1d boolean NOT NULL DEFAULT true,
  reminded_7d_at timestamptz NULL,
  reminded_1d_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, jam_slug)
);

CREATE INDEX IF NOT EXISTS idx_jam_bookmarks_user_starts_at
  ON public.jam_bookmarks (user_id, starts_at);

CREATE INDEX IF NOT EXISTS idx_jam_bookmarks_starts_at
  ON public.jam_bookmarks (starts_at);

ALTER TABLE public.jam_bookmarks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.jam_bookmarks FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.jam_bookmarks TO authenticated;
GRANT ALL ON TABLE public.jam_bookmarks TO service_role;

DROP POLICY IF EXISTS jam_bookmarks_select_own ON public.jam_bookmarks;
CREATE POLICY jam_bookmarks_select_own
  ON public.jam_bookmarks
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS jam_bookmarks_insert_own ON public.jam_bookmarks;
CREATE POLICY jam_bookmarks_insert_own
  ON public.jam_bookmarks
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS jam_bookmarks_update_own ON public.jam_bookmarks;
CREATE POLICY jam_bookmarks_update_own
  ON public.jam_bookmarks
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS jam_bookmarks_delete_own ON public.jam_bookmarks;
CREATE POLICY jam_bookmarks_delete_own
  ON public.jam_bookmarks
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);
