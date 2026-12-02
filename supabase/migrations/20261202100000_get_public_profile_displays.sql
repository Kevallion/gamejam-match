-- PIX-ANON-1: public username + avatar for signed-out visitors (squad cards,
-- captain labels). No table GRANT and no RLS change. SECURITY DEFINER reads
-- profiles and returns only id, username, avatar_url. Idempotent.
-- Do not apply on production without Wisllor's approval. Staging is OK so
-- the preview can be verified.

CREATE OR REPLACE FUNCTION public.get_public_profile_displays(p_user_ids uuid[])
RETURNS TABLE (id uuid, username text, avatar_url text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH wanted AS (
    SELECT DISTINCT u AS user_id
    FROM unnest(COALESCE(p_user_ids, ARRAY[]::uuid[])) AS u
    WHERE u IS NOT NULL
    LIMIT 200
  )
  SELECT p.id, p.username, p.avatar_url
  FROM public.profiles AS p
  JOIN wanted AS w ON w.user_id = p.id;
$$;

REVOKE ALL ON FUNCTION public.get_public_profile_displays(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_profile_displays(uuid[]) TO anon, authenticated, service_role;
